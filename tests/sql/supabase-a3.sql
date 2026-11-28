-- Pruebas de acceso A3. Las cuentas y los datos son ficticios y quedan en esta transacción.
begin;

insert into auth.users (id, email) values
  ('a3000000-0000-4000-8000-000000000001', 'admin-a3@example.invalid'),
  ('a3000000-0000-4000-8000-000000000002', 'counter-a3@example.invalid'),
  ('a3000000-0000-4000-8000-000000000003', 'production-a3@example.invalid'),
  ('a3000000-0000-4000-8000-000000000004', 'outsider-a3@example.invalid');

insert into public.workshops (id, slug, name) values
  ('a3100000-0000-4000-8000-000000000001', 'a3-taller-uno', 'Taller de prueba 1'),
  ('a3100000-0000-4000-8000-000000000002', 'a3-taller-dos', 'Taller de prueba 2');

insert into public.workshop_members (workshop_id, user_id, role) values
  ('a3100000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001', 'admin'),
  ('a3100000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000002', 'counter'),
  ('a3100000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000003', 'production'),
  ('a3100000-0000-4000-8000-000000000002', 'a3000000-0000-4000-8000-000000000004', 'counter');

insert into public.customers (workshop_id, id, name) values
  ('a3100000-0000-4000-8000-000000000001', 'a3200000-0000-4000-8000-000000000001', 'Cliente taller 1'),
  ('a3100000-0000-4000-8000-000000000002', 'a3200000-0000-4000-8000-000000000002', 'Cliente taller 2');

insert into public.orders (workshop_id, id, customer_id, folio) values
  ('a3100000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001',
   'a3200000-0000-4000-8000-000000000001', 'A3-TEST');

insert into public.payments (workshop_id, order_id, request_id, kind, amount_cents) values
  ('a3100000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001', gen_random_uuid(), 'deposit', 5000);
insert into public.production_orders (workshop_id, order_id) values
  ('a3100000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001');
insert into public.technical_sheets (workshop_id, order_id, revision, snapshot) values
  ('a3100000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001', 1, '{"garment":"Guayabera"}');
insert into public.fabrics (workshop_id, code, name, stock_meters, cost_per_meter_cents) values
  ('a3100000-0000-4000-8000-000000000001', 'lino', 'Lino de prueba', 3, 19000);

set local role anon;
do $$
begin
  if has_table_privilege(current_user, 'public.workshops', 'select')
     or has_any_column_privilege(current_user, 'public.customers', 'select, insert')
     or has_schema_privilege(current_user, 'workshop_private', 'usage') then
    raise exception 'El rol anónimo recibió permisos del taller';
  end if;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'a3000000-0000-4000-8000-000000000002', true);
do $$
begin
  if (select count(*) from public.workshops) <> 1
     or (select count(*) from public.workshop_members where role = 'counter') <> 1
     or (select count(*) from public.customers) <> 1
     or (select count(*) from public.payments) <> 1 then
    raise exception 'Mostrador no quedó limitado al taller asignado';
  end if;
  insert into public.customers (workshop_id, name, phone, usual_size)
  values ('a3100000-0000-4000-8000-000000000001', 'Alta permitida', '9990000000', '40');
  begin
    insert into public.customers (workshop_id, name)
    values ('a3100000-0000-4000-8000-000000000002', 'Alta de otro taller');
    raise exception 'Mostrador pudo crear un cliente en otro taller';
  exception when insufficient_privilege then null;
  end;
  if has_table_privilege(current_user, 'public.workshop_members', 'insert, update, delete')
     or has_table_privilege(current_user, 'public.orders', 'insert, update, delete')
     or has_table_privilege(current_user, 'public.payments', 'insert, update, delete') then
    raise exception 'La API permite cambiar permisos, pedidos o pagos sin el flujo de negocio';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', 'a3000000-0000-4000-8000-000000000003', true);
do $$
begin
  if exists (select 1 from public.customers)
     or exists (select 1 from public.orders)
     or exists (select 1 from public.payments)
     or has_column_privilege(current_user, 'public.fabrics', 'cost_per_meter_cents', 'select') then
    raise exception 'Producción puede ver información de ventas';
  end if;
  if (select count(*) from public.production_orders) <> 1
     or (select count(*) from public.technical_sheets) <> 1
     or (select count(stock_meters) from public.fabrics) <> 1 then
    raise exception 'Producción no puede consultar sus órdenes, fichas o telas';
  end if;
  begin
    insert into public.customers (workshop_id, name)
    values ('a3100000-0000-4000-8000-000000000001', 'Alta de producción');
    raise exception 'Producción pudo registrar un cliente';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', 'a3000000-0000-4000-8000-000000000001', true);
do $$
begin
  if (select count(*) from public.customers) <> 2
     or (select count(*) from public.payments) <> 1
     or (select count(*) from public.production_orders) <> 1 then
    raise exception 'Administración no puede consultar las áreas de su taller';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
do $$
begin
  if exists (select 1 from public.workshops) or exists (select 1 from public.workshop_members)
     or exists (select 1 from public.production_orders) then
    raise exception 'Una cuenta sin membresía puede ver datos';
  end if;
end;
$$;

rollback;
