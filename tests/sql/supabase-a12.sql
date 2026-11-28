-- Pruebas de inventario A12. Las cuentas y los datos son ficticios y quedan en esta transacción.
begin;

insert into auth.users (id, email) values
  ('a1200000-0000-4000-8000-000000000001', 'admin-a12@example.invalid'),
  ('a1200000-0000-4000-8000-000000000002', 'counter-a12@example.invalid'),
  ('a1200000-0000-4000-8000-000000000003', 'production-a12@example.invalid'),
  ('a1200000-0000-4000-8000-000000000004', 'admin-otro-a12@example.invalid');

insert into public.workshops (id, slug, name) values
  ('a1210000-0000-4000-8000-000000000001', 'a12-taller-uno', 'Taller de prueba 1'),
  ('a1210000-0000-4000-8000-000000000002', 'a12-taller-dos', 'Taller de prueba 2');

insert into public.workshop_members (workshop_id, user_id, role) values
  ('a1210000-0000-4000-8000-000000000001', 'a1200000-0000-4000-8000-000000000001', 'admin'),
  ('a1210000-0000-4000-8000-000000000001', 'a1200000-0000-4000-8000-000000000002', 'counter'),
  ('a1210000-0000-4000-8000-000000000001', 'a1200000-0000-4000-8000-000000000003', 'production'),
  ('a1210000-0000-4000-8000-000000000002', 'a1200000-0000-4000-8000-000000000004', 'admin');

insert into public.fabrics (workshop_id, id, code, name, stock_meters, cost_per_meter_cents) values
  ('a1210000-0000-4000-8000-000000000001', 'a1220000-0000-4000-8000-000000000001', 'lino', 'Lino de prueba', 3, 19000);

set local role authenticated;

-- Administración da de alta, corrige existencias y no puede cambiar la clave ni el costo.
select set_config('request.jwt.claim.sub', 'a1200000-0000-4000-8000-000000000001', true);
do $$
declare
  changed integer;
begin
  insert into public.fabrics (workshop_id, id, code, name, stock_meters)
  values ('a1210000-0000-4000-8000-000000000001', 'a1220000-0000-4000-8000-000000000002', 'algodon', 'Algodón', 7.25);
  insert into public.threads (workshop_id, code, name, stock_spools)
  values ('a1210000-0000-4000-8000-000000000001', '1042', 'Azul', 4);
  insert into public.embroidery_designs (workshop_id, code, name)
  values ('a1210000-0000-4000-8000-000000000001', 'colibri', 'Colibrí');

  -- La corrección solo se aplica si la existencia no cambió desde que se consultó.
  update public.fabrics set stock_meters = 2.5
  where workshop_id = 'a1210000-0000-4000-8000-000000000001' and id = 'a1220000-0000-4000-8000-000000000001'
    and stock_meters = 3;
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Administración no pudo corregir la existencia'; end if;
  update public.fabrics set stock_meters = 9
  where workshop_id = 'a1210000-0000-4000-8000-000000000001' and id = 'a1220000-0000-4000-8000-000000000001'
    and stock_meters = 3;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Una corrección con existencia anterior sobrescribió el conteo'; end if;

  begin
    insert into public.fabrics (workshop_id, code, name) values ('a1210000-0000-4000-8000-000000000001', 'algodon', 'Repetida');
    raise exception 'Se aceptó una clave repetida';
  exception when unique_violation then null;
  end;
  begin
    update public.threads set stock_spools = -1 where workshop_id = 'a1210000-0000-4000-8000-000000000001';
    raise exception 'Se aceptó una existencia negativa';
  exception when check_violation then null;
  end;
  begin
    insert into public.fabrics (workshop_id, code, name) values ('a1210000-0000-4000-8000-000000000002', 'ajena', 'Otro taller');
    raise exception 'Administración dio de alta material en otro taller';
  exception when insufficient_privilege then null;
  end;
  if has_column_privilege(current_user, 'public.fabrics', 'code', 'update')
     or has_column_privilege(current_user, 'public.fabrics', 'cost_per_meter_cents', 'update')
     or has_column_privilege(current_user, 'public.fabrics', 'cost_per_meter_cents', 'insert')
     or has_column_privilege(current_user, 'public.embroidery_designs', 'dst_path', 'update')
     or has_table_privilege(current_user, 'public.fabrics', 'delete') then
    raise exception 'La API permite cambiar claves, costos, archivos o borrar materiales';
  end if;
end;
$$;

-- Mostrador y Producción consultan el catálogo sin modificarlo.
select set_config('request.jwt.claim.sub', 'a1200000-0000-4000-8000-000000000002', true);
do $$
declare
  changed integer;
begin
  begin
    insert into public.threads (workshop_id, code, name) values ('a1210000-0000-4000-8000-000000000001', 'mostrador', 'Alta de mostrador');
    raise exception 'Mostrador dio de alta un hilo';
  exception when insufficient_privilege then null;
  end;
  update public.fabrics set stock_meters = 100 where workshop_id = 'a1210000-0000-4000-8000-000000000001';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Mostrador corrigió existencias'; end if;
end;
$$;

select set_config('request.jwt.claim.sub', 'a1200000-0000-4000-8000-000000000003', true);
do $$
declare
  changed integer;
begin
  if (select count(*) from public.fabrics) <> 2 or (select count(*) from public.threads) <> 1 then
    raise exception 'Producción no puede consultar el inventario';
  end if;
  begin
    insert into public.embroidery_designs (workshop_id, code, name) values ('a1210000-0000-4000-8000-000000000001', 'prod', 'Alta de producción');
    raise exception 'Producción dio de alta un bordado';
  exception when insufficient_privilege then null;
  end;
  update public.threads set stock_spools = 50 where workshop_id = 'a1210000-0000-4000-8000-000000000001';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Producción corrigió existencias'; end if;
end;
$$;

-- Administración de otro taller no ve ni corrige este inventario.
select set_config('request.jwt.claim.sub', 'a1200000-0000-4000-8000-000000000004', true);
do $$
declare
  changed integer;
begin
  update public.fabrics set name = 'Cambio ajeno' where workshop_id = 'a1210000-0000-4000-8000-000000000001';
  get diagnostics changed = row_count;
  if changed <> 0 or exists (select 1 from public.fabrics) then
    raise exception 'Administración de otro taller accedió al inventario';
  end if;
end;
$$;

reset role;
do $$
begin
  if (select stock_meters from public.fabrics where id = 'a1220000-0000-4000-8000-000000000001') <> 2.5
     or (select name from public.fabrics where id = 'a1220000-0000-4000-8000-000000000001') <> 'Lino de prueba'
     or (select cost_per_meter_cents from public.fabrics where id = 'a1220000-0000-4000-8000-000000000001') <> 19000
     or (select stock_spools from public.threads where workshop_id = 'a1210000-0000-4000-8000-000000000001') <> 4 then
    raise exception 'El inventario final no coincide con las correcciones permitidas';
  end if;
end;
$$;

rollback;
