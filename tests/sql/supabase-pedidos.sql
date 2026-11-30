-- Pruebas del flujo de pedido: confirmación, anticipo, abonos, avance de producción y entrega.
-- Usa las funciones que llama la web. Las cuentas y los datos son ficticios y quedan en esta transacción.
begin;

insert into auth.users (id, email) values
  ('f1000000-0000-4000-8000-000000000001', 'admin-flujo@example.invalid'),
  ('f1000000-0000-4000-8000-000000000002', 'counter-flujo@example.invalid'),
  ('f1000000-0000-4000-8000-000000000003', 'production-flujo@example.invalid'),
  ('f1000000-0000-4000-8000-000000000004', 'counter-otro-flujo@example.invalid');

insert into public.workshops (id, slug, name) values
  ('f1100000-0000-4000-8000-000000000001', 'flujo-taller-uno', 'Taller de prueba 1'),
  ('f1100000-0000-4000-8000-000000000002', 'flujo-taller-dos', 'Taller de prueba 2');

insert into public.workshop_members (workshop_id, user_id, role) values
  ('f1100000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000001', 'admin'),
  ('f1100000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000002', 'counter'),
  ('f1100000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000003', 'production'),
  ('f1100000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000004', 'counter');

insert into public.customers (workshop_id, id, name) values
  ('f1100000-0000-4000-8000-000000000001', 'f1200000-0000-4000-8000-000000000001', 'Cliente taller 1'),
  ('f1100000-0000-4000-8000-000000000002', 'f1200000-0000-4000-8000-000000000002', 'Cliente taller 2');
insert into public.fabrics (workshop_id, id, code, name) values
  ('f1100000-0000-4000-8000-000000000001', 'f1300000-0000-4000-8000-000000000001', 'lino', 'Lino de prueba');
insert into public.threads (workshop_id, id, code, name) values
  ('f1100000-0000-4000-8000-000000000001', 'f1400000-0000-4000-8000-000000000001', 'azul', 'Azul');
insert into public.embroidery_designs (workshop_id, id, code, name) values
  ('f1100000-0000-4000-8000-000000000001', 'f1500000-0000-4000-8000-000000000001', 'colibri', 'Colibrí');

-- Prenda base: 2 guayaberas de $900.00 con bordado. Total $1,800.00. Se comparte entre bloques con `flujo.prenda`.
select set_config('flujo.prenda', jsonb_build_object(
  'garment', 'Guayabera tradicional', 'size', '40', 'quantity', 2, 'fabricId', 'f1300000-0000-4000-8000-000000000001',
  'collar', 'Camisero', 'sleeve', 'Larga', 'pockets', 4, 'frontPleats', 10, 'backPleats', 10,
  'pleatWidthCm', 0.3, 'pleatGapCm', 0.3, 'designId', 'f1500000-0000-4000-8000-000000000001',
  'threadId', 'f1400000-0000-4000-8000-000000000001', 'placement', 'front-left')::text, true);

set local role authenticated;

-- Mostrador confirma el pedido con anticipo. Un reintento devuelve el mismo folio.
select set_config('request.jwt.claim.sub', 'f1000000-0000-4000-8000-000000000002', true);
do $$
declare
  shop uuid := 'f1100000-0000-4000-8000-000000000001';
  client uuid := 'f1200000-0000-4000-8000-000000000001';
  request uuid := 'f1600000-0000-4000-8000-000000000001';
  garment jsonb := current_setting('flujo.prenda')::jsonb;
  v_folio text;
begin
  v_folio := public.confirm_workshop_order(shop, request, client, garment, 90000, 50000);
  if v_folio !~ '^TK-[0-9]{4}-001$' then raise exception 'Folio inesperado: %', v_folio; end if;
  if public.confirm_workshop_order(shop, request, client, garment, 90000, 50000) is distinct from v_folio then
    raise exception 'El reintento de la confirmación creó otro pedido';
  end if;
  perform set_config('flujo.folio', v_folio, true);

  begin
    perform public.confirm_workshop_order(shop, request, client, garment, 90000, 60000);
    raise exception 'Se reutilizó una solicitud con otro anticipo';
  exception when invalid_parameter_value then
    if sqlerrm not like 'La solicitud ya se usó%' then raise; end if;
  end;
  begin
    perform public.confirm_workshop_order(shop, gen_random_uuid(), client, garment, 90000, 180001);
    raise exception 'Se aceptó un anticipo mayor que el total';
  exception when invalid_parameter_value then
    if sqlerrm not like 'Revisa el total%' then raise; end if;
  end;
  begin
    perform public.confirm_workshop_order(shop, gen_random_uuid(), client,
      garment || '{"frontPleats": 20, "pleatWidthCm": 1, "pleatGapCm": 0}', 90000, 0);
    raise exception 'Se aceptó un grupo de alforzas de 20 cm';
  exception when invalid_parameter_value then
    if sqlerrm not like '%16 cm%' then raise; end if;
  end;
  begin
    perform public.confirm_workshop_order(shop, gen_random_uuid(), 'f1200000-0000-4000-8000-000000000002', garment, 90000, 0);
    raise exception 'Se confirmó un pedido para un cliente de otro taller';
  exception when invalid_parameter_value then
    if sqlerrm not like 'Selecciona un cliente%' then raise; end if;
  end;

  if public.confirm_workshop_order(shop, gen_random_uuid(), client, garment - 'designId' - 'threadId' - 'placement', 50000, 0)
     !~ '-002$' then
    raise exception 'El segundo pedido no recibió el folio siguiente';
  end if;

  -- Abonos: no supera el saldo y un reintento no se duplica.
  begin
    perform public.record_workshop_payment(shop, v_folio, gen_random_uuid(), 130001);
    raise exception 'Se aceptó un abono mayor que el saldo';
  exception when invalid_parameter_value then
    if sqlerrm not like 'El abono supera el saldo%' then raise; end if;
  end;
  if public.record_workshop_payment(shop, v_folio, 'f1700000-0000-4000-8000-000000000001', 30000)
     is distinct from public.record_workshop_payment(shop, v_folio, 'f1700000-0000-4000-8000-000000000001', 30000) then
    raise exception 'El reintento del abono registró otro pago';
  end if;
  if (select sum(amount_cents) from public.payments p join public.orders o on o.workshop_id = p.workshop_id and o.id = p.order_id
      where o.folio = v_folio) <> 80000 then
    raise exception 'Los pagos del pedido no suman anticipo más abono';
  end if;

  begin
    perform public.advance_workshop_production(shop, v_folio, 'pending');
    raise exception 'Mostrador avanzó la producción';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- Producción avanza las etapas, no cobra y no entrega mientras quede saldo.
select set_config('request.jwt.claim.sub', 'f1000000-0000-4000-8000-000000000003', true);
do $$
declare
  shop uuid := 'f1100000-0000-4000-8000-000000000001';
  v_folio text := current_setting('flujo.folio');
  stage text;
begin
  begin
    perform public.record_workshop_payment(shop, v_folio, gen_random_uuid(), 100);
    raise exception 'Producción registró un abono';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.confirm_workshop_order(shop, gen_random_uuid(), 'f1200000-0000-4000-8000-000000000001',
      current_setting('flujo.prenda')::jsonb, 90000, 0);
    raise exception 'Producción confirmó un pedido';
  exception when insufficient_privilege then null;
  end;

  foreach stage in array array['pending', 'cutting', 'embroidery', 'assembly'] loop
    perform public.advance_workshop_production(shop, v_folio, stage);
  end loop;
  -- Repetir el último paso no falla ni salta etapas; un paso con etapa vieja avisa del cambio.
  perform public.advance_workshop_production(shop, v_folio, 'assembly');
  begin
    perform public.advance_workshop_production(shop, v_folio, 'cutting');
    raise exception 'Se avanzó desde una etapa que ya cambió';
  exception when invalid_parameter_value then
    if sqlerrm not like 'Otra cuenta cambió la etapa%' then raise; end if;
  end;

  if (select delivery_ready from public.workshop_production_board(shop) b where b.folio = v_folio) is distinct from false then
    raise exception 'El tablero permite entregar con saldo';
  end if;
  begin
    perform public.advance_workshop_production(shop, v_folio, 'ready');
    raise exception 'Se entregó un pedido con saldo';
  exception when invalid_parameter_value then
    if sqlerrm <> 'Liquida el saldo antes de entregar.' then raise; end if;
  end;
end;
$$;

-- Mostrador liquida el saldo y Producción entrega.
select set_config('request.jwt.claim.sub', 'f1000000-0000-4000-8000-000000000002', true);
select public.record_workshop_payment('f1100000-0000-4000-8000-000000000001',
  current_setting('flujo.folio'), gen_random_uuid(), 100000);

select set_config('request.jwt.claim.sub', 'f1000000-0000-4000-8000-000000000003', true);
do $$
declare
  shop uuid := 'f1100000-0000-4000-8000-000000000001';
  v_folio text := current_setting('flujo.folio');
begin
  if (select delivery_ready from public.workshop_production_board(shop) b where b.folio = v_folio) is distinct from true then
    raise exception 'El tablero no habilitó la entrega del pedido liquidado';
  end if;
  if public.advance_workshop_production(shop, v_folio, 'ready')->>'stage' <> 'delivered' then
    raise exception 'El pedido liquidado no se pudo entregar';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', 'f1000000-0000-4000-8000-000000000002', true);
do $$
begin
  perform public.record_workshop_payment('f1100000-0000-4000-8000-000000000001',
    current_setting('flujo.folio'), gen_random_uuid(), 100);
  raise exception 'Se registró un abono después de la entrega';
exception when invalid_parameter_value then
  if sqlerrm <> 'El pedido ya está entregado.' then raise; end if;
end;
$$;

-- Mostrador de otro taller no ve ni modifica el pedido.
select set_config('request.jwt.claim.sub', 'f1000000-0000-4000-8000-000000000004', true);
do $$
begin
  if exists (select 1 from public.orders) or exists (select 1 from public.payments) then
    raise exception 'Mostrador de otro taller ve pedidos ajenos';
  end if;
  begin
    perform public.record_workshop_payment('f1100000-0000-4000-8000-000000000001', 'TK-2026-001', gen_random_uuid(), 100);
    raise exception 'Mostrador de otro taller registró un abono';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
do $$
declare
  shop uuid := 'f1100000-0000-4000-8000-000000000001';
  target uuid := (select o.id from public.orders o where o.workshop_id = shop
    and o.folio = current_setting('flujo.folio'));
begin
  if workshop_private.order_balance(shop, target) <> 0
     or (select stage from public.production_orders where workshop_id = shop and order_id = target) <> 'delivered'
     or (select count(*) from public.technical_sheets where workshop_id = shop and order_id = target) <> 1 then
    raise exception 'El pedido final no quedó liquidado, entregado y con su ficha';
  end if;
end;
$$;

rollback;
