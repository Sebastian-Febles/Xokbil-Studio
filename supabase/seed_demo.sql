-- Datos ficticios para la entrega de Xokbil Studio. Ejecutar como postgres en el SQL Editor.
-- Requiere la migración workshop_embroidery_blocks. La carga de los archivos DST se hace desde la app.
begin;

select set_config('demo.shop', coalesce((
  select id::text from public.workshops where slug = 'xokbil-studio'
), ''), true);

select set_config('demo.admin', coalesce((
  select user_id::text from public.workshop_members
  where workshop_id = nullif(current_setting('demo.shop'), '')::uuid and role = 'admin'
  order by user_id limit 1
), ''), true);

do $$
begin
  if current_setting('demo.shop') = '' then
    raise exception 'No se encontró el taller xokbil-studio.';
  end if;
  if current_setting('demo.admin') = '' then
    raise exception 'El taller necesita una cuenta de Administración.';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('demo.admin'), true);
set local role authenticated;

-- Serializa dos ejecuciones de esta semilla para el mismo taller.
select pg_advisory_xact_lock(hashtextextended('xokbil:entrega:' || current_setting('demo.shop'), 0));

do $$
declare
  shop uuid := current_setting('demo.shop')::uuid;
  demo_customer record;
begin
  insert into public.fabrics (workshop_id, code, name)
  select shop, v.code, v.name
  from (values ('lino-blanco', 'Lino blanco'), ('lino-azul', 'Lino azul cielo'),
    ('popelina-crema', 'Popelina crema')) as v(code, name)
  where not exists (select 1 from public.fabrics f where f.workshop_id = shop and f.code = v.code)
  on conflict (workshop_id, code) do nothing;

  insert into public.threads (workshop_id, code, name)
  select shop, v.code, v.name
  from (values ('1042', 'Azul rey'), ('1147', 'Rojo'), ('1801', 'Blanco'),
    ('1951', 'Marfil'), ('1751', 'Verde')) as v(code, name)
  where not exists (select 1 from public.threads t where t.workshop_id = shop and t.code = v.code)
  on conflict (workshop_id, code) do nothing;

  insert into public.embroidery_designs (workshop_id, code, name)
  select shop, v.code, v.name
  from (values ('meridana', 'Tira Meridana'), ('tira-301', 'Tira 301'),
    ('estrella', 'Estrella de mar')) as v(code, name)
  where not exists (select 1 from public.embroidery_designs d where d.workshop_id = shop and d.code = v.code)
  on conflict (workshop_id, code) do nothing;

  for demo_customer in
    select * from (values
      ('9990000001', 'Mariana Poot Ceh', '38'),
      ('9990000002', 'Rodrigo Canul May', '42'),
      ('9990000003', 'Lucía Uc Pech', '36'),
      ('9990000004', 'Emanuel Balam Martín', '44'),
      ('9990000005', 'Itzel Chuc Díaz', '38'),
      ('9990000006', 'Guillermo Catzín Pat', '46'),
      ('9990000007', 'Aline Tun Chi', '40'),
      ('9990000008', 'Emilio Dzib Pacheco', '48')
    ) as v(phone, name, size)
  loop
    if exists (
      select 1 from public.customers c
      where c.workshop_id = shop and c.phone = demo_customer.phone and c.name <> demo_customer.name
    ) then
      raise exception 'El teléfono de demostración % ya pertenece a otro cliente.', demo_customer.phone;
    end if;
    if not exists (
      select 1 from public.customers c where c.workshop_id = shop and c.phone = demo_customer.phone
    ) then
      insert into public.customers (workshop_id, name, phone, usual_size)
      values (shop, demo_customer.name, demo_customer.phone, demo_customer.size);
    end if;
  end loop;
end;
$$;

do $$
declare
  shop uuid := current_setting('demo.shop')::uuid;
  item record;
  counted_note text := 'Datos de demostración: conteo inicial.';
begin
  -- Las existencias en cero del catálogo inicial reciben el conteo de la demo.
  -- Se respeta un conteo anterior y cualquier corrección hecha fuera de esta carga.
  for item in
    select 'fabrics' as kind, f.id, f.code, f.name, f.stock_meters as stock, v.target, v.delta, v.reason, v.note
    from (values
      ('cotton', 35.500, 0, null, null),
      ('linen-flame', 24.250, 0, null, null),
      ('linen-natural', 41.000, 0, null, null),
      ('lino-blanco', 32.000, 12.500, 'Compra recibida', 'Datos de demostración: rollo de lino de proveedor.'),
      ('lino-azul', 21.500, 0, null, null),
      ('popelina-crema', 18.750, 0, null, null)
    ) as v(code, target, delta, reason, note)
    join public.fabrics f on f.workshop_id = shop and f.code = v.code
    union all
    select 'threads', t.id, t.code, t.name, t.stock_spools, v.target, v.delta, v.reason, v.note
    from (values
      ('blue', 9, 0, null, null), ('ivory', 14, 0, null, null), ('green', 7, 0, null, null),
      ('1042', 13, 0, null, null),
      ('1147', 10, -2, 'Merma o daño', 'Datos de demostración: dos carretes se dañaron durante el traslado.'),
      ('1801', 20, 0, null, null), ('1951', 15, 0, null, null), ('1751', 6, 0, null, null)
    ) as v(code, target, delta, reason, note)
    join public.threads t on t.workshop_id = shop and t.code = v.code
  loop
    if item.stock <> 0 or exists (
      select 1 from public.inventory_adjustments a
      where a.workshop_id = shop and a.item_kind = item.kind and a.item_id = item.id
        and a.reason <> 'Alta del registro'
    ) then
      continue;
    end if;

    perform public.correct_workshop_stock(shop, item.kind, item.id, item.name, item.stock,
      item.name, item.target, 'Conteo físico', counted_note);

    if item.delta <> 0 then
      perform public.correct_workshop_stock(shop, item.kind, item.id, item.name, item.target,
        item.name, item.target + item.delta, item.reason, item.note);
    end if;
  end loop;
end;
$$;

do $$
declare
  shop uuid := current_setting('demo.shop')::uuid;
  stages text[] := array['pending', 'cutting', 'embroidery', 'assembly', 'ready', 'delivered'];
  recipe record;
  client_id uuid;
  fabric_id uuid;
  design_id uuid;
  thread_ids uuid[];
  garment jsonb;
  folio text;
  remaining_cents integer;
  stage_index integer;
begin
  for recipe in
    select * from (values
      -- Teléfono, prenda, talla, piezas, tela, cuello, manga, bolsas, alforzas frente/espalda,
      -- diseño, ubicación, hilos, precio unitario, anticipo, abono parcial, etapa y liquidación.
      ('9990000001', 'Guayabera tradicional', '38', 1, 'lino-blanco', 'Camisero', 'Corta', 4, 0, 0,
        null, null, null::text[], 99000, 0, 0, 'pending', false),
      ('9990000002', 'Guayamisa', '42', 2, 'linen-flame', 'Mao', 'Larga', 2, 8, 6,
        'hummingbird', 'back', array['1751'], 110000, 50000, 0, 'pending', false),
      ('9990000003', 'Filipina', '36', 1, 'popelina-crema', 'Francés', 'Corta', 0, 0, 0,
        'tira-301', 'front-left', array['1042'], 78000, 15000, 20000, 'cutting', false),
      ('9990000004', 'Guayabera tradicional', '44', 3, 'lino-blanco', 'Camisero', 'Larga', 4, 10, 10,
        'meridana', 'front-left', array['1042', '1147', '1042'], 145000, 85000, 0, 'cutting', false),
      ('9990000005', 'Guayabera tradicional', '38', 2, 'lino-azul', 'Mao', 'Tres cuartos', 2, 6, 0,
        'estrella', 'front-right', array['1951'], 112000, 45000, 30000, 'embroidery', false),
      ('9990000006', 'Guayamisa', '46', 4, 'cotton', 'Camisero', 'Corta', 2, 4, 4,
        null, null, null::text[], 65000, 120000, 0, 'assembly', false),
      ('9990000007', 'Guayabera tradicional', '40', 2, 'linen-natural', 'Camisero', 'Larga', 4, 10, 8,
        'meridana', 'front-left', array['1042', '1147', '1042'], 135000, 70000, 55000, 'ready', false),
      ('9990000008', 'Filipina', '48', 1, 'popelina-crema', 'Francés', 'Tres cuartos', 0, 0, 0,
        null, null, null::text[], 84000, 35000, 0, 'ready', true),
      ('9990000001', 'Guayamisa', '38', 2, 'lino-azul', 'Mao', 'Corta', 2, 5, 0,
        'estrella', 'front-right', array['1801'], 110000, 60000, 0, 'delivered', true),
      ('9990000002', 'Guayabera tradicional', '42', 1, 'linen-natural', 'Francés', 'Larga', 4, 12, 10,
        'geometric', 'front-left', array['1147'], 180000, 55000, 0, 'delivered', true)
    ) as v(phone, garment, size, pieces, fabric_code, collar, sleeve, pockets, front_pleats, back_pleats,
      design_code, placement, thread_codes, unit_cents, deposit_cents, partial_cents, final_stage, settle)
  loop
    select c.id into strict client_id from public.customers c where c.workshop_id = shop and c.phone = recipe.phone;

    -- Cada combinación de cliente de demo, tipo de prenda y cantidad aparece una sola vez en esta semilla.
    -- Un pedido ya creado conserva sus abonos y etapa, aunque hayan cambiado durante la presentación.
    if exists (
      select 1 from public.orders o
      join public.order_garments g on g.workshop_id = o.workshop_id and g.order_id = o.id
      where o.workshop_id = shop and o.customer_id = client_id
        and g.garment = recipe.garment and g.quantity = recipe.pieces
    ) then
      continue;
    end if;

    select f.id into strict fabric_id from public.fabrics f
      where f.workshop_id = shop and f.code = recipe.fabric_code;
    design_id := null;
    thread_ids := null;
    if recipe.design_code is not null then
      select d.id into strict design_id from public.embroidery_designs d
        where d.workshop_id = shop and d.code = recipe.design_code;
      select array_agg(t.id order by wanted.position) into thread_ids
      from unnest(recipe.thread_codes) with ordinality as wanted(code, position)
      join public.threads t on t.workshop_id = shop and t.code = wanted.code;
      if cardinality(thread_ids) is distinct from cardinality(recipe.thread_codes) then
        raise exception 'Faltan hilos para el bordado %.', recipe.design_code;
      end if;
    end if;

    garment := jsonb_build_object(
      'garment', recipe.garment, 'size', recipe.size, 'quantity', recipe.pieces, 'fabricId', fabric_id,
      'collar', recipe.collar, 'sleeve', recipe.sleeve, 'pockets', recipe.pockets,
      'frontPleats', recipe.front_pleats, 'backPleats', recipe.back_pleats,
      'pleatWidthCm', 0.3, 'pleatGapCm', 0.3, 'designId', design_id,
      'threadId', thread_ids[1], 'placement', recipe.placement
    );
    if thread_ids is not null then
      garment := garment || jsonb_build_object('threadIds', to_jsonb(thread_ids));
    end if;

    folio := public.confirm_workshop_order(shop, gen_random_uuid(), client_id, garment,
      recipe.unit_cents, recipe.deposit_cents);

    if recipe.partial_cents > 0 then
      perform public.record_workshop_payment(shop, folio, gen_random_uuid(), recipe.partial_cents);
    end if;
    remaining_cents := recipe.unit_cents * recipe.pieces - recipe.deposit_cents - recipe.partial_cents;
    if recipe.settle and remaining_cents > 0 then
      perform public.record_workshop_payment(shop, folio, gen_random_uuid(), remaining_cents);
    end if;

    for stage_index in 1 .. array_position(stages, recipe.final_stage) - 1 loop
      perform public.advance_workshop_production(shop, folio, stages[stage_index]);
    end loop;
  end loop;
end;
$$;

commit;

-- Consultas opcionales de verificación como postgres.
-- Clientes de demostración. Esperado: 8.
-- select count(*) from public.customers c join public.workshops w on w.id = c.workshop_id
-- where w.slug = 'xokbil-studio' and c.phone between '9990000001' and '9990000008';

-- Pedidos de demostración por etapa. Esperado: pending 2, cutting 2, embroidery 1,
-- assembly 1, ready 2 y delivered 2, antes de mover pedidos durante la presentación.
-- select p.stage, count(*) from public.production_orders p
-- join public.workshops w on w.id = p.workshop_id
-- join public.orders o on (o.workshop_id, o.id) = (p.workshop_id, p.order_id)
-- join public.customers c on (c.workshop_id, c.id) = (o.workshop_id, o.customer_id)
-- where w.slug = 'xokbil-studio' and c.phone between '9990000001' and '9990000008'
-- group by p.stage order by p.stage;

-- Saldo total por cobrar de la demostración, en pesos. Esperado: 10960.00.
-- select sum(g.total_cents - p.paid_cents) / 100.0 as saldo_total_mxn
-- from public.orders o join public.workshops w on w.id = o.workshop_id
-- join public.customers c on (c.workshop_id, c.id) = (o.workshop_id, o.customer_id)
-- cross join lateral (
--   select coalesce(sum(x.quantity::bigint * x.unit_price_cents), 0) as total_cents
--   from public.order_garments x where (x.workshop_id, x.order_id) = (o.workshop_id, o.id)
-- ) g
-- cross join lateral (
--   select coalesce(sum(x.amount_cents), 0) as paid_cents
--   from public.payments x where (x.workshop_id, x.order_id) = (o.workshop_id, o.id)
-- ) p
-- where w.slug = 'xokbil-studio' and o.status = 'confirmed' and c.phone between '9990000001' and '9990000008';

-- Existencias del taller. Lino blanco: 44.500 m. Hilo rojo: 8 carretes.
-- select 'Tela (m)' as unidad, f.code, f.name, f.stock_meters as existencia
-- from public.fabrics f join public.workshops w on w.id = f.workshop_id where w.slug = 'xokbil-studio'
-- union all
-- select 'Hilo (carretes)', t.code, t.name, t.stock_spools
-- from public.threads t join public.workshops w on w.id = t.workshop_id where w.slug = 'xokbil-studio'
-- order by unidad, code;
