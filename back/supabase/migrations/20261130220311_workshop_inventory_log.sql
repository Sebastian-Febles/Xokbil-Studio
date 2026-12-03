-- A5: registro de correcciones de existencia de telas e hilos con motivo, autor y fecha.
-- Administración corrige con correct_workshop_stock, que aplica la corrección y la anota en una sola transacción.
-- La API ya no permite cambiar existencias directamente; el nombre sigue el mismo camino para conservar la comprobación de cambios.
-- El descuento automático de material por etapa sigue pendiente de acordar con el taller.

create table public.inventory_adjustments (
  workshop_id uuid not null references public.workshops(id),
  id uuid not null default gen_random_uuid(),
  item_kind text not null check (item_kind in ('fabrics', 'threads')),
  item_id uuid not null,
  previous_stock numeric check (previous_stock >= 0),
  new_stock numeric not null check (new_stock >= 0),
  reason text not null check (reason in ('Alta del registro', 'Conteo físico', 'Compra recibida', 'Uso en producción', 'Merma o daño', 'Otro')),
  note text check (note is null or (btrim(note) <> '' and char_length(note) <= 200)),
  adjusted_by uuid references auth.users(id) on delete set null,
  adjusted_by_email text,
  adjusted_at timestamptz not null default now(),
  primary key (workshop_id, id),
  check (reason <> 'Otro' or note is not null),
  check ((reason = 'Alta del registro') = (previous_stock is null))
);

create index inventory_adjustments_item_idx on public.inventory_adjustments (workshop_id, item_id, adjusted_at desc);

alter table public.inventory_adjustments enable row level security;
revoke all privileges on public.inventory_adjustments from public, anon, authenticated;
grant select, insert, update, delete on public.inventory_adjustments to service_role;
grant select on public.inventory_adjustments to authenticated;

-- El registro es solo de consulta para Administración. Las filas las escriben las funciones de este archivo.
create policy inventory_adjustments_read_admin on public.inventory_adjustments
for select to authenticated
using (workshop_id in (select workshop_private.workshop_ids(array['admin'])));

-- Las existencias solo cambian con correct_workshop_stock.
revoke update (stock_meters) on public.fabrics from authenticated;
revoke update (stock_spools) on public.threads from authenticated;
revoke update (name) on public.fabrics from authenticated;
revoke update (name) on public.threads from authenticated;

-- El alta deja la existencia inicial en el registro.
create function workshop_private.log_initial_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  insert into public.inventory_adjustments
    (workshop_id, item_kind, item_id, previous_stock, new_stock, reason, adjusted_by, adjusted_by_email)
  values (new.workshop_id, tg_table_name, new.id, null,
    coalesce((to_jsonb(new)->>'stock_meters')::numeric, (to_jsonb(new)->>'stock_spools')::numeric, 0),
    'Alta del registro', actor, (select u.email from auth.users u where u.id = actor));
  return null;
end;
$$;

revoke all on function workshop_private.log_initial_stock() from public, anon, authenticated;

create trigger fabrics_log_initial_stock after insert on public.fabrics
for each row execute function workshop_private.log_initial_stock();
create trigger threads_log_initial_stock after insert on public.threads
for each row execute function workshop_private.log_initial_stock();

create function workshop_private.correct_stock(
  p_workshop uuid, p_kind text, p_item uuid, p_expected_name text, p_expected_stock numeric,
  p_name text, p_stock numeric, p_reason text, p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  clean_name text := btrim(coalesce(p_name, ''));
  clean_note text := nullif(btrim(coalesce(p_note, '')), '');
  current_name text;
  current_stock numeric;
  item_code text;
begin
  if actor is null or not exists (select 1 from public.workshop_members m
    where m.workshop_id = p_workshop and m.user_id = actor and m.role = 'admin') then
    raise exception using errcode = '42501', message = 'Tu cuenta no tiene permiso para corregir el inventario de este taller.';
  end if;
  if p_kind not in ('fabrics', 'threads') then
    raise exception using errcode = '22023', message = 'Elige una tela o un hilo del inventario.';
  end if;
  if clean_name = '' or char_length(clean_name) > 100 then
    raise exception using errcode = '22023', message = 'Escribe un nombre de hasta 100 caracteres.';
  end if;
  if p_stock is null or p_stock < 0
     or (p_kind = 'fabrics' and (p_stock > 999999999.999 or p_stock <> round(p_stock, 3)))
     or (p_kind = 'threads' and (p_stock > 999999 or p_stock <> trunc(p_stock))) then
    raise exception using errcode = '22023', message = 'Revisa la existencia contada.';
  end if;
  if clean_note is not null and char_length(clean_note) > 200 then
    raise exception using errcode = '22023', message = 'El detalle admite hasta 200 caracteres.';
  end if;

  if p_kind = 'fabrics' then
    select f.code, f.name, f.stock_meters into item_code, current_name, current_stock
    from public.fabrics f where f.workshop_id = p_workshop and f.id = p_item for update;
  else
    select t.code, t.name, t.stock_spools into item_code, current_name, current_stock
    from public.threads t where t.workshop_id = p_workshop and t.id = p_item for update;
  end if;
  if not found then
    raise exception using errcode = '22023', message = 'El registro ya no está disponible. Recarga el inventario.';
  end if;

  -- Un reintento de la misma corrección devuelve el registro sin anotarla dos veces.
  if current_name = clean_name and current_stock = p_stock then
    return jsonb_build_object('id', p_item, 'code', item_code, 'name', current_name, 'stock', current_stock);
  end if;
  if current_name is distinct from p_expected_name or current_stock is distinct from p_expected_stock then
    raise exception using errcode = '22023',
      message = 'Otra cuenta cambió este registro. Revisa los datos actuales y vuelve a guardar si hace falta.';
  end if;
  if current_stock <> p_stock then
    if p_reason is null or p_reason not in ('Conteo físico', 'Compra recibida', 'Uso en producción', 'Merma o daño', 'Otro') then
      raise exception using errcode = '22023', message = 'Elige el motivo de la corrección.';
    end if;
    if p_reason = 'Otro' and clean_note is null then
      raise exception using errcode = '22023', message = 'Explica el motivo en el detalle.';
    end if;
  end if;

  if p_kind = 'fabrics' then
    update public.fabrics f set name = clean_name, stock_meters = p_stock where f.workshop_id = p_workshop and f.id = p_item;
  else
    update public.threads t set name = clean_name, stock_spools = p_stock::integer where t.workshop_id = p_workshop and t.id = p_item;
  end if;

  if current_stock <> p_stock then
    insert into public.inventory_adjustments
      (workshop_id, item_kind, item_id, previous_stock, new_stock, reason, note, adjusted_by, adjusted_by_email)
    values (p_workshop, p_kind, p_item, current_stock, p_stock, p_reason, clean_note, actor,
      (select u.email from auth.users u where u.id = actor));
  end if;

  return jsonb_build_object('id', p_item, 'code', item_code, 'name', clean_name, 'stock', p_stock);
end;
$$;

create function public.correct_workshop_stock(
  p_workshop uuid, p_kind text, p_item uuid, p_expected_name text, p_expected_stock numeric,
  p_name text, p_stock numeric, p_reason text default null, p_note text default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select workshop_private.correct_stock(p_workshop, p_kind, p_item, p_expected_name, p_expected_stock,
    p_name, p_stock, p_reason, p_note);
$$;

revoke all on function workshop_private.correct_stock(uuid, text, uuid, text, numeric, text, numeric, text, text)
  from public, anon, authenticated;
revoke all on function public.correct_workshop_stock(uuid, text, uuid, text, numeric, text, numeric, text, text)
  from public, anon, authenticated;
grant execute on function workshop_private.correct_stock(uuid, text, uuid, text, numeric, text, numeric, text, text)
  to authenticated;
grant execute on function public.correct_workshop_stock(uuid, text, uuid, text, numeric, text, numeric, text, text)
  to authenticated;
