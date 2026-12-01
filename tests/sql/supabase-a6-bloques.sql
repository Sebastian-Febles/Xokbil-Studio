-- Bloques de color de los bordados. Las cuentas y los datos son ficticios y quedan en esta transacción.
begin;

insert into auth.users (id, email) values
  ('b6000000-0000-4000-8000-000000000001', 'admin-bloques@example.invalid'),
  ('b6000000-0000-4000-8000-000000000002', 'counter-bloques@example.invalid'),
  ('b6000000-0000-4000-8000-000000000003', 'production-bloques@example.invalid');

insert into public.workshops (id, slug, name) values
  ('b6100000-0000-4000-8000-000000000001', 'bloques-taller-uno', 'Taller de prueba 1'),
  ('b6100000-0000-4000-8000-000000000002', 'bloques-taller-dos', 'Taller de prueba 2');

insert into public.workshop_members (workshop_id, user_id, role) values
  ('b6100000-0000-4000-8000-000000000001', 'b6000000-0000-4000-8000-000000000001', 'admin'),
  ('b6100000-0000-4000-8000-000000000001', 'b6000000-0000-4000-8000-000000000002', 'counter'),
  ('b6100000-0000-4000-8000-000000000001', 'b6000000-0000-4000-8000-000000000003', 'production');

insert into public.customers (workshop_id, id, name) values
  ('b6100000-0000-4000-8000-000000000001', 'b6200000-0000-4000-8000-000000000001', 'Cliente bloques');
insert into public.fabrics (workshop_id, id, code, name) values
  ('b6100000-0000-4000-8000-000000000001', 'b6300000-0000-4000-8000-000000000001', 'lino', 'Lino');
insert into public.threads (workshop_id, id, code, name) values
  ('b6100000-0000-4000-8000-000000000001', 'b6400000-0000-4000-8000-000000000001', '1042', 'Azul'),
  ('b6100000-0000-4000-8000-000000000001', 'b6400000-0000-4000-8000-000000000002', '2210', 'Rojo'),
  ('b6100000-0000-4000-8000-000000000002', 'b6400000-0000-4000-8000-000000000009', '9999', 'Hilo ajeno');
insert into public.embroidery_designs (workshop_id, id, code, name) values
  ('b6100000-0000-4000-8000-000000000001', 'b6500000-0000-4000-8000-000000000001', 'meridana', 'Meridana'),
  ('b6100000-0000-4000-8000-000000000001', 'b6500000-0000-4000-8000-000000000002', 'estrella', 'Estrella');

set local role authenticated;

-- Administración guarda los datos del DST junto con su ruta. Sin archivo no hay bloques.
select set_config('request.jwt.claim.sub', 'b6000000-0000-4000-8000-000000000001', true);
do $$
begin
  begin
    update public.embroidery_designs set color_blocks = 3 where id = 'b6500000-0000-4000-8000-000000000001';
    raise exception 'Se guardaron bloques sin archivo DST';
  exception when check_violation then null;
  end;
  update public.embroidery_designs
    set dst_path = 'b6100000-0000-4000-8000-000000000001/b6500000-0000-4000-8000-000000000001/design.dst',
        stitch_count = 8626, color_blocks = 3, width_mm = 46, height_mm = 850.6
    where id = 'b6500000-0000-4000-8000-000000000001';
  if not found then raise exception 'Administración no pudo guardar los datos del DST'; end if;
  begin
    update public.embroidery_designs set color_blocks = 0 where id = 'b6500000-0000-4000-8000-000000000001';
    raise exception 'Se aceptó un diseño sin bloques';
  exception when check_violation then null;
  end;
end;
$$;

-- Mostrador elige un hilo por bloque; la base de datos exige uno por cada bloque del diseño.
select set_config('request.jwt.claim.sub', 'b6000000-0000-4000-8000-000000000002', true);
select set_config('bloques.prenda', jsonb_build_object(
  'garment', 'Guayabera tradicional', 'size', '40', 'quantity', 1, 'fabricId', 'b6300000-0000-4000-8000-000000000001',
  'collar', 'Camisero', 'sleeve', 'Larga', 'pockets', 4, 'frontPleats', 0, 'backPleats', 0,
  'pleatWidthCm', 0.3, 'pleatGapCm', 0.3, 'designId', 'b6500000-0000-4000-8000-000000000001',
  'threadId', 'b6400000-0000-4000-8000-000000000001', 'placement', 'front-left')::text, true);
do $$
declare
  shop uuid := 'b6100000-0000-4000-8000-000000000001';
  client uuid := 'b6200000-0000-4000-8000-000000000001';
  azul text := 'b6400000-0000-4000-8000-000000000001';
  rojo text := 'b6400000-0000-4000-8000-000000000002';
  base jsonb := current_setting('bloques.prenda')::jsonb;
  v_folio text;
  sheet jsonb;
begin
  begin
    perform public.confirm_workshop_order(shop, gen_random_uuid(), client, base, 90000, 0);
    raise exception 'Se confirmó un diseño de 3 bloques con un solo hilo';
  exception when invalid_parameter_value then
    if sqlerrm not like '%3 bloques de color%' then raise; end if;
  end;
  begin
    perform public.confirm_workshop_order(shop, gen_random_uuid(), client,
      base || jsonb_build_object('threadIds', jsonb_build_array(azul, rojo)), 90000, 0);
    raise exception 'Se aceptaron 2 hilos para 3 bloques';
  exception when invalid_parameter_value then
    if sqlerrm not like '%3 bloques de color%' then raise; end if;
  end;
  begin
    perform public.confirm_workshop_order(shop, gen_random_uuid(), client,
      base || jsonb_build_object('threadIds', jsonb_build_array(azul, 'b6400000-0000-4000-8000-000000000009', azul)), 90000, 0);
    raise exception 'Se aceptó un hilo de otro taller';
  exception when invalid_parameter_value then
    if sqlerrm not like 'Elige un hilo del taller%' then raise; end if;
  end;
  begin
    perform public.confirm_workshop_order(shop, gen_random_uuid(), client,
      base || jsonb_build_object('threadIds', jsonb_build_array(rojo, azul, rojo)), 90000, 0);
    raise exception 'El primer bloque no coincide con el hilo del pedido';
  exception when invalid_parameter_value then
    if sqlerrm not like 'Elige un hilo del taller%' then raise; end if;
  end;

  v_folio := public.confirm_workshop_order(shop, gen_random_uuid(), client,
    base || jsonb_build_object('threadIds', jsonb_build_array(azul, rojo, azul)), 90000, 0);
  select t.snapshot into sheet from public.technical_sheets t join public.orders o on o.workshop_id = t.workshop_id and o.id = t.order_id
    where o.folio = v_folio;
  if jsonb_array_length(sheet->'threadBlocks') <> 3
     or sheet->'threadBlocks'->1->>'threadName' <> 'Rojo' or sheet->'threadBlocks'->1->>'threadCode' <> '2210'
     or (sheet->'threadBlocks'->2->>'block')::int <> 3 or (sheet->>'designStitches')::int <> 8626 then
    raise exception 'La ficha no guardó los hilos por bloque: %', sheet;
  end if;
  if (select cardinality(g.embroidery_thread_ids) from public.order_garments g join public.orders o
      on o.workshop_id = g.workshop_id and o.id = g.order_id where o.folio = v_folio) <> 3 then
    raise exception 'La prenda no guardó los hilos por bloque';
  end if;

  -- Un diseño sin DST sigue aceptando un solo hilo, como antes.
  perform public.confirm_workshop_order(shop, gen_random_uuid(), client,
    base || jsonb_build_object('designId', 'b6500000-0000-4000-8000-000000000002'), 90000, 0);
end;
$$;

-- Producción lee los hilos por bloque en la ficha y los datos del diseño, pero no los cambia.
select set_config('request.jwt.claim.sub', 'b6000000-0000-4000-8000-000000000003', true);
do $$
declare
  changed integer;
begin
  if not exists (select 1 from public.technical_sheets where jsonb_array_length(snapshot->'threadBlocks') = 3)
     or (select color_blocks from public.embroidery_designs where id = 'b6500000-0000-4000-8000-000000000001') <> 3 then
    raise exception 'Producción no puede consultar los bloques de color';
  end if;
  update public.embroidery_designs set color_blocks = 1 where id = 'b6500000-0000-4000-8000-000000000001';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Producción cambió los bloques de un diseño'; end if;
end;
$$;

rollback;
