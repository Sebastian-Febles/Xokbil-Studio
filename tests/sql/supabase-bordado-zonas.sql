-- Bordado por zonas y colores reales de materiales. Las cuentas y los datos son ficticios y quedan en esta transacción.
begin;

insert into auth.users (id, email) values
  ('e7000000-0000-4000-8000-000000000001', 'admin-zonas@example.invalid'),
  ('e7000000-0000-4000-8000-000000000002', 'counter-zonas@example.invalid'),
  ('e7000000-0000-4000-8000-000000000003', 'production-zonas@example.invalid');

insert into public.workshops (id, slug, name) values
  ('e7100000-0000-4000-8000-000000000001', 'zonas-taller-uno', 'Taller de prueba zonas 1'),
  ('e7100000-0000-4000-8000-000000000002', 'zonas-taller-dos', 'Taller de prueba zonas 2');

insert into public.workshop_members (workshop_id, user_id, role) values
  ('e7100000-0000-4000-8000-000000000001', 'e7000000-0000-4000-8000-000000000001', 'admin'),
  ('e7100000-0000-4000-8000-000000000001', 'e7000000-0000-4000-8000-000000000002', 'counter'),
  ('e7100000-0000-4000-8000-000000000001', 'e7000000-0000-4000-8000-000000000003', 'production');

insert into public.customers (workshop_id, id, name) values
  ('e7100000-0000-4000-8000-000000000001', 'e7200000-0000-4000-8000-000000000001', 'Cliente zonas');
insert into public.fabrics (workshop_id, id, code, name) values
  ('e7100000-0000-4000-8000-000000000001', 'e7300000-0000-4000-8000-000000000001', 'lino', 'Lino blanco');
insert into public.threads (workshop_id, id, code, name) values
  ('e7100000-0000-4000-8000-000000000001', 'e7400000-0000-4000-8000-000000000001', '1042', 'Azul rey'),
  ('e7100000-0000-4000-8000-000000000001', 'e7400000-0000-4000-8000-000000000002', '1147', 'Rojo'),
  ('e7100000-0000-4000-8000-000000000002', 'e7400000-0000-4000-8000-000000000009', '9999', 'Hilo ajeno');
insert into public.embroidery_designs (workshop_id, id, code, name, dst_path, stitch_count, color_blocks, width_mm, height_mm) values
  ('e7100000-0000-4000-8000-000000000001', 'e7500000-0000-4000-8000-000000000001', 'meridana', 'Tira Meridana',
    'e7100000-0000-4000-8000-000000000001/e7500000-0000-4000-8000-000000000001/design.dst', 8626, 3, 46, 850.6),
  ('e7100000-0000-4000-8000-000000000001', 'e7500000-0000-4000-8000-000000000002', 'tira-301', 'Tira 301',
    null, null, null, null, null);

set local role authenticated;

-- Administración puede asignar y borrar colores en telas e hilos.
select set_config('request.jwt.claim.sub', 'e7000000-0000-4000-8000-000000000001', true);
do $$
declare
  shop uuid := 'e7100000-0000-4000-8000-000000000001';
  fabric uuid := 'e7300000-0000-4000-8000-000000000001';
  thread uuid := 'e7400000-0000-4000-8000-000000000001';
begin
  perform public.set_workshop_material_color(shop, 'fabrics', fabric, '#f7f4ec');
  perform public.set_workshop_material_color(shop, 'threads', thread, '#1d4f91');
  if (select color_hex from public.fabrics where id = fabric) <> '#F7F4EC'
     or (select color_hex from public.threads where id = thread) <> '#1D4F91' then
    raise exception 'No se guardaron los colores de tela e hilo';
  end if;
  perform public.set_workshop_material_color(shop, 'fabrics', fabric, null);
  if (select color_hex from public.fabrics where id = fabric) is not null then
    raise exception 'No se borró el color de la tela';
  end if;
  begin
    perform public.set_workshop_material_color(shop, 'threads', thread, 'azul');
    raise exception 'Se aceptó un color que no es hexadecimal';
  exception when invalid_parameter_value then null;
  end;
end;
$$;

-- Mostrador confirma un pedido con dos pecheras en espejo y cuello; valida rechazos.
select set_config('request.jwt.claim.sub', 'e7000000-0000-4000-8000-000000000002', true);
do $$
declare
  shop uuid := 'e7100000-0000-4000-8000-000000000001';
  client uuid := 'e7200000-0000-4000-8000-000000000001';
  fabric text := 'e7300000-0000-4000-8000-000000000001';
  azul text := 'e7400000-0000-4000-8000-000000000001';
  rojo text := 'e7400000-0000-4000-8000-000000000002';
  meridana text := 'e7500000-0000-4000-8000-000000000001';
  tira301 text := 'e7500000-0000-4000-8000-000000000002';
  base jsonb := jsonb_build_object(
    'garment', 'Guayabera tradicional', 'size', '40', 'quantity', 1, 'fabricId', fabric,
    'collar', 'Camisero', 'sleeve', 'Larga', 'pockets', 4, 'frontPleats', 0, 'backPleats', 0,
    'pleatWidthCm', 0.3, 'pleatGapCm', 0.3
  );
  v_folio text;
  v_empty_folio text;
  sheet jsonb;
begin
  -- Pedido con dos pecheras en espejo y cuello.
  v_folio := public.confirm_workshop_order(shop, gen_random_uuid(), client, base || jsonb_build_object(
    'embroideries', jsonb_build_array(
      jsonb_build_object('zone', 'front-left-strip', 'designId', meridana, 'threadIds', jsonb_build_array(azul, rojo, azul), 'repeat', 1, 'mirror', false),
      jsonb_build_object('zone', 'front-right-strip', 'designId', meridana, 'threadIds', jsonb_build_array(azul, rojo, azul), 'repeat', 1, 'mirror', true),
      jsonb_build_object('zone', 'collar', 'designId', tira301, 'threadIds', jsonb_build_array(azul), 'repeat', 3, 'mirror', false)
    )
  ), 120000, 40000);

  if (select count(*) from public.order_garment_embroideries e
      join public.order_garments g on g.workshop_id = e.workshop_id and g.id = e.order_garment_id
      join public.orders o on o.workshop_id = g.workshop_id and o.id = g.order_id
      where o.folio = v_folio) <> 3 then
    raise exception 'No se guardaron las 3 zonas de bordado en order_garment_embroideries';
  end if;

  select t.snapshot into sheet from public.technical_sheets t
    join public.orders o on o.workshop_id = t.workshop_id and o.id = t.order_id
    where o.folio = v_folio;
  if jsonb_array_length(sheet->'embroideries') <> 3
     or sheet->'embroideries'->1->>'zone' <> 'front-right-strip'
     or (sheet->'embroideries'->1->>'mirror')::boolean is not true
     or sheet->'embroideries'->0->>'design' <> 'Tira Meridana'
     or (sheet->'embroideries'->0->>'designStitches')::int <> 8626
     or sheet->'embroideries'->0->'threads'->1->>'code' <> '1147'
     or (sheet->'embroideries'->2->>'repeat')::int <> 3 then
    raise exception 'El snapshot de bordados por zona quedó incompleto: %', sheet;
  end if;

  -- Sin bordados, no agrega la clave embroideries al snapshot.
  v_empty_folio := public.confirm_workshop_order(shop, gen_random_uuid(), client,
    base || jsonb_build_object('embroideries', '[]'::jsonb), 80000, 0);
  select t.snapshot into sheet from public.technical_sheets t
    join public.orders o on o.workshop_id = t.workshop_id and o.id = t.order_id
    where o.folio = v_empty_folio;
  if sheet ? 'embroideries' then
    raise exception 'Se agregó embroideries al snapshot de una prenda sin bordado';
  end if;

  -- Zona repetida rechazada.
  begin
    perform public.confirm_workshop_order(shop, gen_random_uuid(), client, base || jsonb_build_object(
      'embroideries', jsonb_build_array(
        jsonb_build_object('zone', 'collar', 'designId', tira301, 'threadIds', jsonb_build_array(azul), 'repeat', 1, 'mirror', false),
        jsonb_build_object('zone', 'collar', 'designId', tira301, 'threadIds', jsonb_build_array(rojo), 'repeat', 1, 'mirror', false)
      )
    ), 100000, 0);
    raise exception 'Se permitió repetir una zona de bordado';
  exception when invalid_parameter_value then
    if sqlerrm not like '%sin repetir%' then raise; end if;
  end;

  -- Hilos de menos rechazados.
  begin
    perform public.confirm_workshop_order(shop, gen_random_uuid(), client, base || jsonb_build_object(
      'embroideries', jsonb_build_array(
        jsonb_build_object('zone', 'front-left-strip', 'designId', meridana, 'threadIds', jsonb_build_array(azul, rojo), 'repeat', 1, 'mirror', false)
      )
    ), 100000, 0);
    raise exception 'Se aceptaron 2 hilos para un diseño de 3 bloques';
  exception when invalid_parameter_value then
    if sqlerrm not like '%3 bloques de color%' then raise; end if;
  end;

  -- Claves antiguas y nuevas juntas rechazadas.
  begin
    perform public.confirm_workshop_order(shop, gen_random_uuid(), client, base || jsonb_build_object(
      'designId', tira301, 'threadId', azul, 'placement', 'front-left',
      'embroideries', jsonb_build_array(
        jsonb_build_object('zone', 'collar', 'designId', tira301, 'threadIds', jsonb_build_array(azul), 'repeat', 1, 'mirror', false)
      )
    ), 100000, 0);
    raise exception 'Se aceptaron claves antiguas y embroideries juntas';
  exception when invalid_parameter_value then
    if sqlerrm not like '%bordados por zonas o el formato anterior%' then raise; end if;
  end;
end;
$$;

-- Producción puede consultar bordados de la prenda pero NO puede cambiar colores.
select set_config('request.jwt.claim.sub', 'e7000000-0000-4000-8000-000000000003', true);
do $$
begin
  if (select count(*) from public.order_garment_embroideries where workshop_id = 'e7100000-0000-4000-8000-000000000001') <> 3 then
    raise exception 'Producción no puede leer order_garment_embroideries';
  end if;
  begin
    perform public.set_workshop_material_color('e7100000-0000-4000-8000-000000000001', 'threads',
      'e7400000-0000-4000-8000-000000000001', '#112233');
    raise exception 'Producción pudo cambiar el color de un hilo';
  exception when insufficient_privilege then null;
  end;
end;
$$;

rollback;
