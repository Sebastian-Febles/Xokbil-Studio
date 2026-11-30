-- Ejecutar después de la migración, en una base de desarrollo.
-- ROLLBACK elimina todos los datos de prueba.
begin;

do $$
declare
  workshop_a uuid;
  workshop_b uuid;
  customer_a uuid;
  fabric_a uuid;
  order_a uuid;
  request_a uuid := gen_random_uuid();
  garment_total bigint;
  paid_total bigint;
begin
  insert into public.workshops (slug, name)
  values ('a2-prueba-a', 'Taller de prueba A') returning id into workshop_a;
  insert into public.workshops (slug, name)
  values ('a2-prueba-b', 'Taller de prueba B') returning id into workshop_b;
  insert into public.customers (workshop_id, name)
  values (workshop_a, 'Cliente ficticio') returning id into customer_a;
  insert into public.fabrics (workshop_id, code, name, stock_meters)
  values (workshop_a, 'lino-a', 'Tela de prueba', 9.125) returning id into fabric_a;

  insert into public.orders (workshop_id, customer_id, folio, status, confirmed_at)
  values (workshop_a, customer_a, 'TK-TEST-01', 'confirmed', now()) returning id into order_a;
  insert into public.order_garments (
    workshop_id, order_id, fabric_id, garment, size, quantity, unit_price_cents, collar, sleeve, pockets
  ) values
    (workshop_a, order_a, fabric_a, 'Guayabera tradicional', '40', 1, 120000, 'Camisero', 'Larga', 4),
    (workshop_a, order_a, fabric_a, 'Guayamisa', '42', 1, 60000, 'Mao', 'Corta', 2);
  insert into public.payments (workshop_id, order_id, request_id, kind, amount_cents)
  values (workshop_a, order_a, request_a, 'deposit', 50000),
         (workshop_a, order_a, gen_random_uuid(), 'payment', 30000);
  insert into public.production_orders (workshop_id, order_id) values (workshop_a, order_a);
  insert into public.technical_sheets (workshop_id, order_id, revision, snapshot)
  values (workshop_a, order_a, 1, '{"folio":"TK-TEST-01","lineCount":2}');

  select sum(quantity::bigint * unit_price_cents) into garment_total
  from public.order_garments where workshop_id = workshop_a and order_id = order_a;
  select sum(amount_cents) into paid_total
  from public.payments where workshop_id = workshop_a and order_id = order_a;
  if garment_total is distinct from 180000 or paid_total is distinct from 80000 then
    raise exception 'El pedido de dos prendas y dos pagos tiene importes incorrectos';
  end if;

  begin
    insert into public.orders (workshop_id, customer_id, folio)
    values (workshop_a, gen_random_uuid(), 'TK-TEST-MISSING');
    raise exception 'Se permitió un cliente inexistente';
  exception when foreign_key_violation then null;
  end;

  begin
    insert into public.orders (workshop_id, customer_id, folio)
    values (workshop_b, customer_a, 'TK-TEST-CROSS');
    raise exception 'Se permitió un cliente de otro taller';
  exception when foreign_key_violation then null;
  end;

  begin
    insert into public.payments (workshop_id, order_id, request_id, kind, amount_cents)
    values (workshop_b, order_a, gen_random_uuid(), 'payment', 100);
    raise exception 'Se permitió un pago para un pedido de otro taller';
  exception when foreign_key_violation then null;
  end;

  begin
    insert into public.payments (workshop_id, order_id, request_id, kind, amount_cents)
    values (workshop_a, order_a, request_a, 'payment', 100);
    raise exception 'Se registró dos veces la misma solicitud de pago';
  exception when unique_violation then null;
  end;

  begin
    insert into public.payments (workshop_id, order_id, request_id, kind, amount_cents)
    values (workshop_a, order_a, gen_random_uuid(), 'payment', -1);
    raise exception 'Se permitió un pago negativo';
  exception when check_violation then null;
  end;

  begin
    insert into public.production_orders (workshop_id, order_id) values (workshop_a, order_a);
    raise exception 'Se creó una segunda orden de producción para el mismo pedido';
  exception when unique_violation then null;
  end;

  begin
    update public.fabrics set stock_meters = 'NaN'::numeric
    where workshop_id = workshop_a and id = fabric_a;
    raise exception 'Se permitió un metraje no numérico';
  exception when check_violation then null;
  end;
end
$$;

do $$
declare
  name text;
begin
  foreach name in array array[
    'workshops', 'workshop_members', 'customers', 'fabrics', 'threads', 'embroidery_designs',
    'garment_templates', 'orders', 'order_garments', 'payments', 'production_orders', 'technical_sheets',
    'inventory_adjustments'
  ]
  loop
    -- Los permisos de las cuentas con sesión se prueban por rol en supabase-a3.sql.
    if not (select relrowsecurity from pg_class where oid = to_regclass('public.' || name))
       or has_table_privilege('anon', 'public.' || name, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE') then
      raise exception 'public.% no tiene RLS o el rol anónimo tiene acceso', name;
    end if;
  end loop;
end
$$;

rollback;

