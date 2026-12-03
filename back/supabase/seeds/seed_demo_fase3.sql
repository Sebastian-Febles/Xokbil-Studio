-- Datos ficticios de la fase 3 para el taller xokbil-studio.
-- Requiere seed_demo.sql y las migraciones workshop_embroidery_zones y workshop_quotes_finished_garments.
-- Ejecutar como postgres. Las operaciones del taller se ejecutan con la identidad de Administración.
-- El bloque final incluye un informe con fecha de Mérida real o simulada.
begin;

select set_config('demo_fase3.shop', coalesce((
  select id::text from public.workshops where slug = 'xokbil-studio'
), ''), true);

select set_config('demo_fase3.admin', coalesce((
  select user_id::text from public.workshop_members
  where workshop_id = nullif(current_setting('demo_fase3.shop'), '')::uuid and role = 'admin'
  order by user_id limit 1
), ''), true);

do $$
begin
  if current_setting('demo_fase3.shop') = '' or current_setting('demo_fase3.admin') = '' then
    raise exception 'La carga requiere el taller xokbil-studio y una cuenta de Administración.';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('demo_fase3.admin'), true);
set local role authenticated;
select pg_advisory_xact_lock(hashtextextended('xokbil:entrega:' || current_setting('demo_fase3.shop'), 0));

do $$
declare
  shop uuid := current_setting('demo_fase3.shop')::uuid;
  material record;
  nombre text;
  color text;
begin
  for material in
    select 'fabrics' as kind, f.id, f.name from public.fabrics f
      where f.workshop_id = shop and f.color_hex is null
    union all
    select 'threads', t.id, t.name from public.threads t
      where t.workshop_id = shop and t.color_hex is null
    order by kind, id
  loop
    nombre := translate(lower(material.name), 'áéíóúü', 'aeiouu');
    color := case
      when nombre like '%azul rey%' then '#224D9B'
      when nombre like '%azul cielo%' then '#B7D9ED'
      when nombre like '%marino%' then '#1D3657'
      when nombre like '%azul%' then case when material.kind = 'threads' then '#2F5F8F' else '#CDDBE8' end
      when nombre like '%blanc%' then case when material.kind = 'threads' then '#FFFFFF' else '#FCFBF7' end
      when nombre like '%marfil%' then '#F3EAD2'
      when nombre like '%crema%' then '#F4E9D4'
      when nombre ~ 'natural|crudo|beige' then '#E7D9BF'
      when nombre like '%flame%' then '#EEE6D6'
      when nombre like '%negr%' then '#2B2B2B'
      when nombre like '%gris%' then '#8D918C'
      when nombre ~ 'vino|guinda' then '#742735'
      when nombre like '%roj%' then '#B13B33'
      when nombre like '%verde%' then case when material.kind = 'threads' then '#3C7A4F' else '#D5E3D3' end
      when nombre like '%rosa%' then '#CF7A93'
      when nombre ~ 'morad|lila' then '#6E4F90'
      when nombre ~ 'oro|dorad|amarill' then '#C49B3D'
      when nombre like '%naranja%' then '#D07A36'
      else case when material.kind = 'threads' then '#4C6F75' else '#F4E9D4' end
    end;
    perform public.set_workshop_material_color(shop, material.kind, material.id, color);
  end loop;

  if not exists (select 1 from public.price_lists p where p.workshop_id = shop) then
    -- MXN: bases de 520, 390 y 420; manga larga 95; alforza 2.50; bolsa 12;
    -- mil puntadas 7.00; margen de 25 %. La tarifa de tela sigue en el catálogo.
    perform public.set_workshop_price_list(shop, 52000, 39000, 42000, 9500, 250, 1200, 700, 25);
  end if;
end;
$$;

do $$
declare
  shop uuid := current_setting('demo_fase3.shop')::uuid;
  recipe record;
  design record;
  client_id uuid;
  fabric_id uuid;
  thread_ids uuid[];
  designs jsonb := '{}'::jsonb;
  garments jsonb := '{}'::jsonb;
  garment jsonb;
  zones jsonb;
  breakdown jsonb;
  prospect jsonb;
  quote_folio text;
  accepted_order_folio text;
begin
  -- Conserva el orden de los hilos que requiere cada DST. Si se vuelve a cargar
  -- un diseño, la asignación se adapta a su número de bloques.
  for design in
    select r.code, r.palette, d.id, coalesce(d.color_blocks, 1) as blocks
    from (values
      ('meridana', array['1042','1147','1042']),
      ('tira-301', array['1951','1042']),
      ('estrella', array['1801','1951'])
    ) r(code,palette)
    left join public.embroidery_designs d on d.workshop_id = shop and d.code = r.code
  loop
    if design.id is null then
      raise exception 'Falta el diseño % del catálogo de demostración.', design.code;
    end if;
    select array_agg(t.id order by block.number) into thread_ids
      from generate_series(1, design.blocks::integer) block(number)
      join public.threads t on t.workshop_id = shop
        and t.code = design.palette[1 + (block.number - 1) % cardinality(design.palette)];
    if cardinality(thread_ids) is distinct from design.blocks::integer then
      raise exception 'Faltan hilos de demostración para el diseño %.', design.code;
    end if;
    designs := designs || jsonb_build_object(design.code,
      jsonb_build_object('designId', design.id, 'threadIds', thread_ids));
  end loop;

  for recipe in
    select * from (values
      ('pecheras','d5300000-0abc-4d25-8000-000000000001'::uuid,'9990000001','Guayabera tradicional','40',
        'lino-blanco','Camisero','Larga',4,8,6,99000,30000,
        '[{"zone":"front-left-strip","design":"meridana","repeat":1,"mirror":false},
          {"zone":"front-right-strip","design":"meridana","repeat":1,"mirror":true}]'::jsonb),
      ('cuello-punos','d5300000-0abc-4d25-8000-000000000002'::uuid,'9990000002','Guayamisa','42',
        'lino-azul','Francés','Larga',2,5,4,80000,20000,
        '[{"zone":"collar","design":"tira-301","repeat":1,"mirror":false},
          {"zone":"cuffs","design":"tira-301","repeat":1,"mirror":false}]'::jsonb),
      ('pecho-espalda','d5300000-0abc-4d25-8000-000000000003'::uuid,'9990000005','Filipina','38',
        'popelina-crema','Mao','Corta',0,4,4,87000,25000,
        '[{"zone":"chest-left","design":"estrella","repeat":1,"mirror":false},
          {"zone":"back-center","design":"meridana","repeat":1,"mirror":false}]'::jsonb)
    ) r(key, request_id, phone, garment, size, fabric_code, collar, sleeve, pockets, front_pleats, back_pleats,
        unit_cents, deposit_cents, embroideries)
  loop
    select f.id into fabric_id from public.fabrics f where f.workshop_id = shop and f.code = recipe.fabric_code;
    select c.id into client_id from public.customers c where c.workshop_id = shop and c.phone = recipe.phone;
    if fabric_id is null or client_id is null then
      raise exception 'Faltan la tela o el cliente para el pedido de demostración %. Revisa seed_demo.sql.', recipe.key;
    end if;

    select jsonb_agg((e.item - 'design') || (designs->(e.item->>'design')) order by e.position) into zones
      from jsonb_array_elements(recipe.embroideries) with ordinality e(item, position);
    garment := jsonb_build_object(
      'garment', recipe.garment, 'size', recipe.size, 'quantity', 1, 'fabricId', fabric_id,
      'collar', recipe.collar, 'sleeve', recipe.sleeve, 'pockets', recipe.pockets,
      'frontPleats', recipe.front_pleats, 'backPleats', recipe.back_pleats,
      'pleatWidthCm', 0.3, 'pleatGapCm', 0.3, 'embroideries', zones
    );
    garments := garments || jsonb_build_object(recipe.key, garment);

    -- El UUID de solicitud es también el id del pedido. Un pedido existente
    -- conserva su ficha, sus abonos y su etapa si ya se usó en un ensayo.
    if not exists (select 1 from public.orders o where o.workshop_id = shop and o.id = recipe.request_id) then
      perform public.confirm_workshop_order(shop, recipe.request_id, client_id, garment,
        recipe.unit_cents, recipe.deposit_cents);
    end if;
  end loop;

  select o.folio into strict accepted_order_folio from public.orders o
    where o.workshop_id = shop and o.id = 'd5300000-0abc-4d25-8000-000000000001'::uuid;

  for recipe in
    select * from (values
      ('d5300000-0abc-4d25-8000-000000000011'::uuid,'9990000004',null,null,
        'pecheras',2,'open',15,106000,52000,23000,17000),
      ('d5300000-0abc-4d25-8000-000000000012'::uuid,null,'Prospecto demo · Elisa','0000000015',
        'cuello-punos',1,'open',15,82000,39000,20000,8500),
      ('d5300000-0abc-4d25-8000-000000000013'::uuid,null,'Prospecto demo · Daniel','0000000016',
        'pecho-espalda',1,'open',1,87000,42000,19000,13000),
      ('d5300000-0abc-4d25-8000-000000000014'::uuid,'9990000001',null,null,
        'pecheras',1,'accepted',15,99000,52000,22000,14000),
      ('d5300000-0abc-4d25-8000-000000000015'::uuid,'9990000003',null,null,
        'cuello-punos',1,'cancelled',15,79000,39000,19000,8000)
    ) r(request_id, phone, prospect_name, prospect_phone, garment_key, quantity, status, valid_days,
        unit_cents, base_cents, fabric_cents, embroidery_cents)
  loop
    -- Incluye cotizaciones abiertas que se aceptaron o cancelaron después de la carga.
    if exists (select 1 from public.quotes q where q.workshop_id = shop and q.id = recipe.request_id) then
      continue;
    end if;

    client_id := null;
    prospect := null;
    if recipe.phone is not null then
      select c.id into client_id from public.customers c where c.workshop_id = shop and c.phone = recipe.phone;
      if client_id is null then
        raise exception 'Falta un cliente de demostración para la cotización %. Revisa seed_demo.sql.', recipe.request_id;
      end if;
    else
      prospect := jsonb_build_object('name', recipe.prospect_name, 'phone', recipe.prospect_phone);
    end if;

    garment := jsonb_set(garments->recipe.garment_key, '{quantity}', to_jsonb(recipe.quantity));
    breakdown := jsonb_build_array(
      jsonb_build_object('concepto', 'Base de la prenda', 'centavos', recipe.base_cents),
      jsonb_build_object('concepto', 'Tela', 'centavos', recipe.fabric_cents),
      jsonb_build_object('concepto', 'Bordado', 'centavos', recipe.embroidery_cents),
      jsonb_build_object('concepto', 'Acabados y margen', 'centavos',
        recipe.unit_cents - recipe.base_cents - recipe.fabric_cents - recipe.embroidery_cents)
    );
    quote_folio := public.save_workshop_quote(shop, recipe.request_id, client_id, prospect, garment,
      recipe.quantity, recipe.unit_cents, breakdown, recipe.valid_days);

    if recipe.status = 'accepted' then
      perform public.accept_workshop_quote(shop, quote_folio, accepted_order_folio);
    elsif recipe.status = 'cancelled' then
      perform public.cancel_workshop_quote(shop, quote_folio);
    end if;
  end loop;
end;
$$;

do $$
declare
  shop uuid := current_setting('demo_fase3.shop')::uuid;
  recipe record;
  item_id uuid;
  fabric_id uuid;
  design_id uuid;
  initial_stock integer;
  stock integer;
begin
  for recipe in
    select * from (values
      -- Código, prenda, talla, tela, cuello, manga, bordado, precio, stock final, venta, devolución, ajuste.
      ('F3-PT-01','Guayabera tradicional','38','lino-blanco','Camisero','Corta',null,69000,8,0,0,0),
      ('F3-PT-02','Guayabera tradicional','40','lino-blanco','Camisero','Larga','meridana',99000,6,0,0,0),
      ('F3-PT-03','Guayabera tradicional','42','lino-azul','Francés','Larga','tira-301',94000,4,0,0,0),
      ('F3-PT-04','Guayabera tradicional','44','popelina-crema','Camisero','Corta','estrella',83000,2,2,0,0),
      ('F3-PT-05','Guayamisa','36','lino-blanco','Camisero','Corta',null,54000,0,0,0,0),
      ('F3-PT-06','Guayamisa','38','lino-azul','Mao','Corta','tira-301',74000,7,0,0,-1),
      ('F3-PT-07','Guayamisa','42','lino-azul','Francés','Larga','meridana',88000,5,2,1,0),
      ('F3-PT-08','Guayamisa','46','popelina-crema','Camisero','Tres cuartos',null,58000,3,0,0,0),
      ('F3-PT-09','Filipina','36','popelina-crema','Mao','Corta','estrella',69000,1,0,0,0),
      ('F3-PT-10','Filipina','40','lino-blanco','Mao','Larga',null,65000,5,0,0,0),
      ('F3-PT-11','Filipina','44','lino-azul','Mao','Tres cuartos','tira-301',76000,2,0,0,0),
      ('F3-PT-12','Filipina','48','popelina-crema','Mao','Corta',null,59000,0,1,0,0)
    ) r(code, garment, size, fabric_code, collar, sleeve, design_code, unit_cents, final_stock, sold, returned, adjustment)
  loop
    if exists (select 1 from public.finished_garments g where g.workshop_id = shop and g.code = recipe.code) then
      continue;
    end if;

    select f.id into fabric_id from public.fabrics f where f.workshop_id = shop and f.code = recipe.fabric_code;
    if fabric_id is null then
      raise exception 'Falta la tela de demostración % para %.', recipe.fabric_code, recipe.code;
    end if;
    select d.id into design_id from public.embroidery_designs d
      where d.workshop_id = shop and d.code = recipe.design_code;
    if recipe.design_code is not null and design_id is null then
      raise exception 'Falta el bordado de demostración % para %.', recipe.design_code, recipe.code;
    end if;

    item_id := public.create_workshop_finished_garment(shop, recipe.code, recipe.garment, recipe.size, fabric_id,
      recipe.collar, recipe.sleeve, design_id, null, recipe.unit_cents, null);
    initial_stock := recipe.final_stock + recipe.sold - recipe.returned - recipe.adjustment;
    stock := 0;
    if initial_stock > 0 then
      stock := public.move_workshop_finished_stock(shop, item_id, stock, 'Producción terminada',
        initial_stock, null, null, 'Datos de demostración: lote de prendas confeccionadas.');
    end if;
    if recipe.sold > 0 then
      stock := public.move_workshop_finished_stock(shop, item_id, stock, 'Venta',
        recipe.sold, recipe.unit_cents, null, 'Datos de demostración: venta de mostrador.');
    end if;
    if recipe.returned > 0 then
      stock := public.move_workshop_finished_stock(shop, item_id, stock, 'Devolución',
        recipe.returned, null, null, 'Datos de demostración: devolución de una pieza sin uso.');
    end if;
    if recipe.adjustment <> 0 then
      stock := public.move_workshop_finished_stock(shop, item_id, stock, 'Ajuste',
        recipe.adjustment, null, null, 'Datos de demostración: una prenda retirada por una mancha detectada en el conteo.');
    end if;
    if stock <> recipe.final_stock then
      raise exception 'La existencia final de % no coincide con la carga.', recipe.code;
    end if;
  end loop;
end;
$$;

-- Ajustes como postgres: no hay función del taller para el costo de tela ni para mover fechas.
reset role;

-- Costo por metro para que el precio sugerido incluya la tela. Solo donde sigue en cero.
update public.fabrics f set cost_per_meter_cents = c.cents
  from (values ('cotton', 9000), ('linen-flame', 24000), ('linen-natural', 21000),
               ('lino-azul', 23000), ('lino-blanco', 22000), ('popelina-crema', 7500)) c(code, cents)
  where f.workshop_id = current_setting('demo_fase3.shop')::uuid and f.code = c.code and f.cost_per_meter_cents = 0;

-- La cotización de prospecto de Daniel se emitió hace 20 días con 15 de vigencia, así que ya aparece Vencida.
update public.quotes q
  set created_at = now() - interval '20 days',
      valid_until = ((now() - interval '20 days') at time zone 'America/Merida')::date + 15
  where q.workshop_id = current_setting('demo_fase3.shop')::uuid
    and q.id = 'd5300000-0abc-4d25-8000-000000000013' and q.status = 'open'
    and q.valid_until >= (clock_timestamp() at time zone 'America/Merida')::date;

commit;

-- Informe de cotizaciones. "Vencida" se deriva de la fecha, y la vigencia incluye el último día.
-- Con la fecha real ya muestra 2 Abiertas, 1 Vencida, 1 Aceptada y 1 Cancelada.
-- El informe no modifica las fechas guardadas ni la validación de la aplicación.
with demo as (
  select q.* from public.quotes q
  join public.workshops w on w.id = q.workshop_id
  where w.slug = 'xokbil-studio'
    and q.id in (
      'd5300000-0abc-4d25-8000-000000000011', 'd5300000-0abc-4d25-8000-000000000012',
      'd5300000-0abc-4d25-8000-000000000013', 'd5300000-0abc-4d25-8000-000000000014',
      'd5300000-0abc-4d25-8000-000000000015'
    )
), fecha as (
  select (clock_timestamp() at time zone 'America/Merida')::date as real,
    corta.valid_until + 1 as simulada
  from demo corta where corta.id = 'd5300000-0abc-4d25-8000-000000000013'
)
select informe.tipo, informe.dia as fecha_del_informe, q.folio, q.valid_until,
  case
    when q.status = 'accepted' then 'Aceptada'
    when q.status = 'cancelled' then 'Cancelada'
    when q.valid_until < informe.dia then 'Vencida'
    else 'Abierta'
  end as estado,
  q.order_folio
from demo q cross join fecha
cross join lateral (values ('Real', fecha.real), ('Simulada', fecha.simulada)) informe(tipo,dia)
order by informe.tipo, q.folio;
