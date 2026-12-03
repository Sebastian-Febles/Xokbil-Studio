-- Acceso: creación de talleres por cuenta autenticada e invitaciones con código de 8 caracteres.

create table workshop_private.workshop_creations (
  workshop_id uuid primary key references public.workshops(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index workshop_creations_created_by_idx
  on workshop_private.workshop_creations (created_by);

revoke all on table workshop_private.workshop_creations from public, anon, authenticated;

create table public.workshop_invites (
  id uuid not null default gen_random_uuid(),
  workshop_id uuid not null references public.workshops(id) on delete cascade,
  code text not null unique check (code ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$'),
  role text not null check (role in ('counter', 'production')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_by uuid references auth.users(id),
  used_at timestamptz,
  revoked_at timestamptz,
  primary key (workshop_id, id),
  unique (id),
  check (expires_at > created_at),
  check ((used_by is null) = (used_at is null)),
  check (not (used_at is not null and revoked_at is not null))
);

create index workshop_invites_workshop_created_idx
  on public.workshop_invites (workshop_id, created_at desc);

alter table public.workshop_invites enable row level security;

revoke all on table public.workshop_invites from public, anon, authenticated;
grant select on public.workshop_invites to authenticated;

create policy invites_read_admin on public.workshop_invites
for select to authenticated
using (workshop_id in (select workshop_private.workshop_ids(array['admin'])));

-- Genera un código legible de 8 caracteres (sin 0/O ni 1/I) usando bytes aleatorios de UUIDv4.
create function workshop_private.generate_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  positions constant integer[] := array[0, 1, 2, 3, 4, 5, 7, 9];
  raw_bytes bytea := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  pos integer;
  code_out text := '';
begin
  foreach pos in array positions loop
    code_out := code_out || substr(alphabet, (get_byte(raw_bytes, pos) & 31) + 1, 1);
  end loop;
  return code_out;
end;
$$;

-- Crea un taller nuevo y registra al usuario autenticado como Administración (máximo 3 por cuenta).
create function workshop_private.create_workshop(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  clean_name text := btrim(coalesce(p_name, ''));
  base_slug text;
  candidate text;
  created_count integer;
  new_workshop uuid;
  attempt integer := 0;
begin
  if actor is null then
    raise exception using errcode = '42501', message = 'Inicia sesión para registrar tu taller.';
  end if;
  if char_length(clean_name) < 2 or char_length(clean_name) > 100 then
    raise exception using errcode = '22023', message = 'Escribe un nombre de taller de 2 a 100 caracteres.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('xokbil_create_workshop:' || actor::text, 0));

  select count(*) into created_count
  from workshop_private.workshop_creations
  where created_by = actor;

  if created_count >= 3 then
    raise exception using errcode = '22023', message = 'Cada cuenta puede crear como máximo 3 talleres.';
  end if;

  base_slug := translate(
    lower(clean_name),
    'áéíóúüñàèìòùâêîôûäëïöüç',
    'aeiouunaeiouaeiouaeiouc'
  );
  base_slug := regexp_replace(base_slug, '[^a-z0-9]+', '-', 'g');
  base_slug := btrim(left(btrim(base_slug, '-'), 48), '-');
  if base_slug = '' then
    base_slug := 'taller';
  end if;

  loop
    attempt := attempt + 1;
    if attempt = 1 then
      candidate := base_slug;
    else
      candidate := base_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
    end if;

    begin
      insert into public.workshops (slug, name)
      values (candidate, clean_name)
      returning id into new_workshop;
      exit;
    exception when unique_violation then
      if attempt >= 10 then
        raise exception using errcode = '22023', message = 'No pudimos generar un identificador único para el taller. Intenta con otro nombre.';
      end if;
    end;
  end loop;

  insert into workshop_private.workshop_creations (workshop_id, created_by)
  values (new_workshop, actor);

  insert into public.workshop_members (workshop_id, user_id, role)
  values (new_workshop, actor, 'admin');

  return new_workshop;
end;
$$;

-- Crea un código de invitación de 8 caracteres (solo Administración).
create function workshop_private.create_invite(p_workshop uuid, p_role text, p_days integer default 7)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := workshop_private.fase3_autor(p_workshop, array['admin']);
  new_code text;
  attempt integer := 0;
begin
  if p_role is null or p_role not in ('counter', 'production') then
    raise exception using errcode = '22023', message = 'Elige un rol válido: Mostrador o Producción.';
  end if;
  if p_days is null or p_days < 1 or p_days > 30 then
    raise exception using errcode = '22023', message = 'La vigencia de la invitación debe ser de 1 a 30 días.';
  end if;

  loop
    attempt := attempt + 1;
    new_code := workshop_private.generate_invite_code();
    begin
      insert into public.workshop_invites (workshop_id, code, role, created_by, expires_at)
      values (p_workshop, new_code, p_role, actor, now() + make_interval(days => p_days));
      return new_code;
    exception when unique_violation then
      if attempt >= 10 then
        raise exception using errcode = '22023', message = 'No pudimos generar un código de invitación. Intenta de nuevo.';
      end if;
    end;
  end loop;
end;
$$;

-- Acepta una invitación vigente y agrega al usuario autenticado al taller con el rol asignado.
create function workshop_private.accept_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  clean_code text := upper(regexp_replace(coalesce(p_code, ''), '[\s-]+', '', 'g'));
  invite public.workshop_invites%rowtype;
begin
  if actor is null then
    raise exception using errcode = '42501', message = 'Inicia sesión para aceptar una invitación.';
  end if;
  if clean_code !~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$' then
    raise exception using errcode = '22023', message = 'Escribe un código de invitación válido de 8 caracteres.';
  end if;

  select * into invite
  from public.workshop_invites
  where code = clean_code
  for update;

  if not found then
    raise exception using errcode = '22023', message = 'No encontramos ese código de invitación. Revísalo con Administración.';
  end if;
  if invite.revoked_at is not null then
    raise exception using errcode = '22023', message = 'Esta invitación fue revocada por Administración.';
  end if;
  if invite.used_at is not null then
    raise exception using errcode = '22023', message = 'Esta invitación ya fue utilizada.';
  end if;
  if invite.expires_at <= now() then
    raise exception using errcode = '22023', message = 'Esta invitación ya venció. Pide un código nuevo a Administración.';
  end if;

  if exists (
    select 1 from public.workshop_members
    where workshop_id = invite.workshop_id and user_id = actor
  ) then
    raise exception using errcode = '22023', message = 'Tu cuenta ya pertenece a este taller.';
  end if;

  insert into public.workshop_members (workshop_id, user_id, role)
  values (invite.workshop_id, actor, invite.role);

  update public.workshop_invites
  set used_by = actor, used_at = now()
  where workshop_id = invite.workshop_id and id = invite.id;

  return invite.workshop_id;
end;
$$;

-- Revoca una invitación abierta (solo Administración).
create function workshop_private.revoke_invite(p_workshop uuid, p_invite uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite public.workshop_invites%rowtype;
begin
  perform workshop_private.fase3_autor(p_workshop, array['admin']);

  if p_invite is null then
    raise exception using errcode = '22023', message = 'Selecciona la invitación que deseas revocar.';
  end if;

  select * into invite
  from public.workshop_invites
  where workshop_id = p_workshop and id = p_invite
  for update;

  if not found then
    raise exception using errcode = '22023', message = 'No se encontró la invitación en este taller.';
  end if;
  if invite.used_at is not null then
    raise exception using errcode = '22023', message = 'La invitación ya fue utilizada y no se puede revocar.';
  end if;
  if invite.revoked_at is not null then
    raise exception using errcode = '22023', message = 'La invitación ya estaba revocada.';
  end if;

  update public.workshop_invites
  set revoked_at = now()
  where workshop_id = p_workshop and id = p_invite;
end;
$$;

-- Envoltorios públicos security invoker.
create function public.create_workshop(p_name text)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select workshop_private.create_workshop(p_name);
$$;

create function public.create_workshop_invite(p_workshop uuid, p_role text, p_days integer default 7)
returns text
language sql
security invoker
set search_path = ''
as $$
  select workshop_private.create_invite(p_workshop, p_role, p_days);
$$;

create function public.accept_workshop_invite(p_code text)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select workshop_private.accept_invite(p_code);
$$;

create function public.revoke_workshop_invite(p_workshop uuid, p_invite uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select workshop_private.revoke_invite(p_workshop, p_invite);
$$;

revoke all on function workshop_private.generate_invite_code() from public, anon, authenticated;

revoke all on function workshop_private.create_workshop(text), public.create_workshop(text)
  from public, anon, authenticated;
grant execute on function workshop_private.create_workshop(text), public.create_workshop(text)
  to authenticated;

revoke all on function workshop_private.create_invite(uuid, text, integer), public.create_workshop_invite(uuid, text, integer)
  from public, anon, authenticated;
grant execute on function workshop_private.create_invite(uuid, text, integer), public.create_workshop_invite(uuid, text, integer)
  to authenticated;

revoke all on function workshop_private.accept_invite(text), public.accept_workshop_invite(text)
  from public, anon, authenticated;
grant execute on function workshop_private.accept_invite(text), public.accept_workshop_invite(text)
  to authenticated;

revoke all on function workshop_private.revoke_invite(uuid, uuid), public.revoke_workshop_invite(uuid, uuid)
  from public, anon, authenticated;
grant execute on function workshop_private.revoke_invite(uuid, uuid), public.revoke_workshop_invite(uuid, uuid)
  to authenticated;
