begin;

-- Pruebas de creación de talleres, límite de 3 e invitaciones por código. Termina en rollback.
insert into auth.users(id, email) values
  ('a5000000-0000-4000-8000-000000000001', 'fundador-a5@example.invalid'),
  ('a5000000-0000-4000-8000-000000000002', 'mostrador-a5@example.invalid'),
  ('a5000000-0000-4000-8000-000000000003', 'produccion-a5@example.invalid'),
  ('a5000000-0000-4000-8000-000000000004', 'externo-a5@example.invalid');

create function pg_temp.assert_acceso(p_ok boolean, p_message text) returns void
language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception '%', p_message; end if;
end;
$$;

create function pg_temp.expect_acceso(p_command text, p_state text) returns void
language plpgsql security invoker as $$
begin
  begin
    execute p_command;
  exception when others then
    if sqlstate <> p_state then raise; end if;
    return;
  end;
  raise exception 'Se esperaba el código % en %', p_state, p_command;
end;
$$;

grant execute on function pg_temp.assert_acceso(boolean, text), pg_temp.expect_acceso(text, text) to anon, authenticated;

-- 1) Anónimo no puede leer invitaciones ni llamar las funciones.
set local role anon;
do $$
begin
  perform pg_temp.expect_acceso('select count(*) from public.workshop_invites', '42501');
  perform pg_temp.expect_acceso('select public.create_workshop(''Taller Anónimo'')', '42501');
  perform pg_temp.expect_acceso('select public.accept_workshop_invite(''ABCDEFGH'')', '42501');
end;
$$;

-- 2) Fundador crea 3 talleres (con acentos y nombre repetido) y el 4.º se bloquea.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a5000000-0000-4000-8000-000000000001', true);
do $$
declare
  w1 uuid;
  w2 uuid;
  w3 uuid;
  slug1 text;
  slug2 text;
  role1 text;
  code_counter text;
  code_revoked text;
  code_expired text;
  code_prod text;
  invite_revoked_id uuid;
  invite_expired_id uuid;
begin
  perform pg_temp.expect_acceso('select public.create_workshop('' '')', '22023');

  w1 := public.create_workshop('Taller Tekit Ñandú');
  w2 := public.create_workshop('Taller Tekit Ñandú');
  w3 := public.create_workshop('Bordados del Sur');

  select slug into slug1 from public.workshops where id = w1;
  select slug into slug2 from public.workshops where id = w2;
  select role into role1 from public.workshop_members where workshop_id = w1 and user_id = 'a5000000-0000-4000-8000-000000000001';

  perform pg_temp.assert_acceso(slug1 = 'taller-tekit-nandu', 'El primer slug debe normalizar acentos');
  perform pg_temp.assert_acceso(slug2 <> slug1 and slug2 like 'taller-tekit-nandu-%', 'Nombres repetidos deben recibir slug único');
  perform pg_temp.assert_acceso(role1 = 'admin', 'Quien crea el taller debe quedar como admin');
  perform pg_temp.assert_acceso(w3 is not null, 'Debe permitir hasta 3 talleres');

  -- Límite de 3 talleres por cuenta.
  perform pg_temp.expect_acceso('select public.create_workshop(''Cuarto taller'')', '22023');

  -- Validación de rol y vigencia al invitar.
  perform pg_temp.expect_acceso(format('select public.create_workshop_invite(%L, ''admin'', 7)', w1), '22023');
  perform pg_temp.expect_acceso(format('select public.create_workshop_invite(%L, ''counter'', 0)', w1), '22023');
  perform pg_temp.expect_acceso(format('select public.create_workshop_invite(%L, ''counter'', 31)', w1), '22023');

  -- Genera invitaciones válidas.
  code_counter := public.create_workshop_invite(w1, 'counter', 7);
  code_revoked := public.create_workshop_invite(w1, 'production', 7);
  code_expired := public.create_workshop_invite(w1, 'production', 7);
  code_prod := public.create_workshop_invite(w1, 'production', 7);

  perform pg_temp.assert_acceso(code_counter ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$', 'Código sin 0/O ni 1/I de 8 caracteres');
  perform pg_temp.assert_acceso((select count(*) from public.workshop_invites where workshop_id = w1) = 4, 'Admin ve sus 4 invitaciones');

  -- No se puede escribir directamente en workshop_invites.
  perform pg_temp.expect_acceso(format('delete from public.workshop_invites where workshop_id = %L', w1), '42501');

  select id into invite_revoked_id from public.workshop_invites where code = code_revoked;
  select id into invite_expired_id from public.workshop_invites where code = code_expired;

  -- Revocar una invitación abierta y verificar rechazo si se vuelve a revocar.
  perform public.revoke_workshop_invite(w1, invite_revoked_id);
  perform pg_temp.expect_acceso(format('select public.revoke_workshop_invite(%L, %L)', w1, invite_revoked_id), '22023');

  -- El propio fundador ya es miembro: aceptar un código abierto falla sin consumirlo.
  perform pg_temp.expect_acceso(format('select public.accept_workshop_invite(%L)', code_prod), '22023');
  perform pg_temp.assert_acceso((select used_at is null from public.workshop_invites where code = code_prod), 'El código no debe consumirse si ya era miembro');

  perform set_config('a5.w1', w1::text, true);
  perform set_config('a5.code_counter', code_counter, true);
  perform set_config('a5.code_revoked', code_revoked, true);
  perform set_config('a5.code_expired', code_expired, true);
  perform set_config('a5.code_prod', code_prod, true);
  perform set_config('a5.expired_id', invite_expired_id::text, true);
end;
$$;

-- Forzar expiración de una invitación como rol dueño de la transacción para probar rechazo por vencimiento.
reset role;
update public.workshop_invites
set created_at = now() - interval '10 days', expires_at = now() - interval '1 minute'
where id = current_setting('a5.expired_id')::uuid;

-- 3) Usuario externo (de otro taller) no ve invitaciones ajenas ni puede invitar/revocar en w1.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a5000000-0000-4000-8000-000000000004', true);
do $$
declare
  w1 uuid := current_setting('a5.w1')::uuid;
  w_other uuid;
begin
  w_other := public.create_workshop('Taller Ajeno');
  perform pg_temp.assert_acceso(w_other is not null, 'El usuario externo crea su propio taller');
  perform pg_temp.assert_acceso((select count(*) from public.workshop_invites where workshop_id = w1) = 0, 'Otro taller no debe ver invitaciones ajenas');
  perform pg_temp.expect_acceso(format('select public.create_workshop_invite(%L, ''counter'', 7)', w1), '42501');
  perform pg_temp.expect_acceso(format('select public.revoke_workshop_invite(%L, %L)', w1, current_setting('a5.expired_id')::uuid), '42501');
end;
$$;

-- 4) Mostrador acepta su código (con minúsculas y guion), luego se prueban rechazos y permisos de Mostrador.
select set_config('request.jwt.claim.sub', 'a5000000-0000-4000-8000-000000000002', true);
do $$
declare
  w1 uuid := current_setting('a5.w1')::uuid;
  code_counter text := current_setting('a5.code_counter');
  code_revoked text := current_setting('a5.code_revoked');
  code_expired text := current_setting('a5.code_expired');
  joined uuid;
  assigned_role text;
begin
  -- Códigos revocados, vencidos o inválidos fallan.
  perform pg_temp.expect_acceso(format('select public.accept_workshop_invite(%L)', code_revoked), '22023');
  perform pg_temp.expect_acceso(format('select public.accept_workshop_invite(%L)', code_expired), '22023');
  perform pg_temp.expect_acceso('select public.accept_workshop_invite(''00000000'')', '22023');

  -- Acepta con formato legible con guion y minúsculas.
  joined := public.accept_workshop_invite(lower(left(code_counter, 4) || '-' || right(code_counter, 4)));
  perform pg_temp.assert_acceso(joined = w1, 'Debe devolver el taller de la invitación');

  select role into assigned_role
  from public.workshop_members
  where workshop_id = w1 and user_id = 'a5000000-0000-4000-8000-000000000002';
  perform pg_temp.assert_acceso(assigned_role = 'counter', 'Debe recibir rol Mostrador');

  -- Mostrador NO puede ver invitaciones, NO puede invitar ni revocar.
  perform pg_temp.assert_acceso((select count(*) from public.workshop_invites) = 0, 'Mostrador no debe ver invitaciones');
  perform pg_temp.expect_acceso(format('select public.create_workshop_invite(%L, ''counter'', 7)', w1), '42501');
  perform pg_temp.expect_acceso(format('select public.revoke_workshop_invite(%L, %L)', w1, current_setting('a5.expired_id')::uuid), '42501');
end;
$$;

-- 5) Producción intenta usar el código ya usado (falla) y luego acepta su propio código.
select set_config('request.jwt.claim.sub', 'a5000000-0000-4000-8000-000000000003', true);
do $$
declare
  w1 uuid := current_setting('a5.w1')::uuid;
  code_counter text := current_setting('a5.code_counter');
  code_prod text := current_setting('a5.code_prod');
  joined uuid;
begin
  perform pg_temp.expect_acceso(format('select public.accept_workshop_invite(%L)', code_counter), '22023');
  joined := public.accept_workshop_invite(code_prod);
  perform pg_temp.assert_acceso(joined = w1, 'Producción entra con su código vigente');
  perform pg_temp.assert_acceso((select count(*) from public.workshop_invites) = 0, 'Producción no debe ver invitaciones');
end;
$$;

-- 6) Admin no puede revocar una invitación ya usada.
select set_config('request.jwt.claim.sub', 'a5000000-0000-4000-8000-000000000001', true);
do $$
declare
  w1 uuid := current_setting('a5.w1')::uuid;
  used_invite_id uuid;
begin
  select id into used_invite_id from public.workshop_invites where code = current_setting('a5.code_counter');
  perform pg_temp.expect_acceso(format('select public.revoke_workshop_invite(%L, %L)', w1, used_invite_id), '22023');
end;
$$;

rollback;
