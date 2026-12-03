-- Datos FICTICIOS para la presentación de Xokbil Studio.
-- Requiere seed_demo.sql, seed_demo_fase3.sql y workshop_counter_sales_purchases_reports.
-- Ejecutar como postgres tras la revisión y aprobación de la carga.
-- Todas las operaciones de negocio actúan como admin. Solo las fechas de los
-- documentos recién creados se simulan al final, como postgres, para el reporte.
-- La bitácora de movimientos conserva la fecha real en que se cargó el inventario,
-- ya que cambiarla podría invertir el orden de movimientos de fases previas.
begin;

select set_config('demo_fase4.shop', coalesce((
  select id::text from public.workshops where slug = 'xokbil-studio'
), ''), true);

select set_config('demo_fase4.admin', coalesce((
  select user_id::text from public.workshop_members
  where workshop_id = nullif(current_setting('demo_fase4.shop'), '')::uuid and role = 'admin'
  order by user_id limit 1
), ''), true);

do $$
begin
  if current_setting('demo_fase4.shop') = '' or current_setting('demo_fase4.admin') = '' then
    raise exception 'La carga requiere el taller xokbil-studio y una cuenta de Administración.';
  end if;
end;
$$;

-- Serializa las semillas de la entrega. Los UUID de las operaciones son fijos.
select pg_advisory_xact_lock(hashtextextended('xokbil:entrega:' || current_setting('demo_fase4.shop'), 0));
select set_config('demo_fase4.day', (now() at time zone 'America/Merida')::date::text, true);

do $$
declare
  shop uuid := current_setting('demo_fase4.shop')::uuid;
  prior integer;
begin
  -- El registro privado de solicitudes permite reconocer la carga aunque se
  -- hayan cancelado ventas adicionales o eliminado gastos durante un ensayo.
  select count(*) into prior
  from workshop_private.fase4_requests r
  join (
    select 'supplier' as operation, v.n from generate_series(1,3) v(n)
    union all select 'purchase', v.n from generate_series(11,14) v(n)
    union all select 'expense', v.n from generate_series(21,30) v(n)
    union all select 'sale', v.n from generate_series(41,52) v(n)
  ) wanted on r.operation = wanted.operation
    and r.request_id = ('d5400000-0abc-4d25-8000-' || lpad(wanted.n::text,12,'0'))::uuid
  where r.workshop_id = shop;
  if prior not in (0,29) then
    raise exception 'Se detectó una carga de fase 4 incompleta (% de 29 solicitudes). Revisa los registros antes de continuar.', prior;
  end if;
  perform set_config('demo_fase4.loaded', (prior = 29)::text, true);
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('demo_fase4.admin'), true);
set local role authenticated;

do $$
declare
  shop uuid := current_setting('demo_fase4.shop')::uuid;
  today date := current_setting('demo_fase4.day')::date;
  year_start date := make_date(extract(year from today)::integer, 1, 1);
  month_start date := date_trunc('month', today)::date;
  settings public.workshop_settings%rowtype;
  recipe record;
  request_id uuid;
  supplier_id uuid;
  client_id uuid;
  item public.finished_garments%rowtype;
  material_id uuid;
  wanted jsonb;
  lines jsonb;
  payments jsonb;
  subtotal bigint;
  discount bigint;
  total bigint;
  cash_part bigint;
  folio text;
  dates jsonb := '{}'::jsonb;
  spent date;
begin
  if current_setting('demo_fase4.loaded')::boolean then
    return;
  end if;

  -- Completa los campos de demostración que falten y respeta preferencias existentes.
  select s.* into settings from public.workshop_settings s where s.workshop_id = shop;
  if not found or nullif(btrim(settings.address),'') is null
    or nullif(btrim(settings.phone),'') is null
    or nullif(btrim(settings.ticket_footer),'') is null then
    perform public.set_workshop_settings(
      shop,'d5400000-0abc-4d25-8000-000000000060',
      coalesce(nullif(btrim(settings.address),''),'Calle de la Greca s/n, Centro, Tekit, Yucatán (domicilio ficticio)'),
      coalesce(nullif(btrim(settings.phone),''),'9990000040'),
      settings.email,settings.rfc,
      coalesce(nullif(btrim(settings.ticket_footer),''),'Gracias por apoyar el trabajo de nuestro taller. Ticket de demostración.'),
      coalesce(settings.default_quote_days,15),coalesce(settings.low_stock_fabric_m,5),
      coalesce(settings.low_stock_thread_spools,2),coalesce(settings.low_stock_garments,2)
    );
  end if;

  -- Proveedores ficticios de tela e hilo de Mérida y Tekit.
  for recipe in
    select * from (values
      (1,'Textiles Ceiba · Demo','9990000041','ceiba@example.invalid','Mérida, Yucatán. Distribución de telas.'),
      (2,'Hilos Flor de Tekit · Demo','9990000042','flor-tekit@example.invalid','Tekit, Yucatán. Carretes de bordado.'),
      (3,'Insumos Monte y Arena · Demo','9990000043','monte-arena@example.invalid','Mérida, Yucatán. Telas e insumos.')
    ) r(n,name,phone,email,note)
    order by n
  loop
    request_id := ('d5400000-0abc-4d25-8000-' || lpad(recipe.n::text,12,'0'))::uuid;
    supplier_id := public.save_workshop_supplier(shop,request_id,null,
      recipe.name,recipe.phone,recipe.email,recipe.note,true);
    if supplier_id is distinct from request_id then
      raise exception 'La solicitud de proveedor % devolvió un identificador inesperado.', recipe.name;
    end if;
  end loop;

  -- Cuatro compras que abastecen materiales existentes. Los costos están en centavos.
  -- Se registran en orden de fecha para conservar el último costo por metro.
  for recipe in
    select * from (values
      (11,1,20,'Demo fase 4: reposición de telas.',
        '[{"kind":"fabrics","code":"lino-blanco","quantity":18.500,"unitCents":10500},
          {"kind":"fabrics","code":"lino-azul","quantity":12,"unitCents":11000}]'::jsonb),
      (12,2,13,'Demo fase 4: carretes para los bordados.',
        '[{"kind":"threads","code":"1042","quantity":12,"unitCents":3600},
          {"kind":"threads","code":"1147","quantity":8,"unitCents":3400}]'::jsonb),
      (13,3,7,'Demo fase 4: telas y marfil.',
        '[{"kind":"fabrics","code":"popelina-crema","quantity":15.250,"unitCents":6800},
          {"kind":"threads","code":"1951","quantity":10,"unitCents":3900}]'::jsonb),
      (14,1,0,'Demo fase 4: última compra de lino y hilo blanco.',
        '[{"kind":"fabrics","code":"lino-blanco","quantity":10,"unitCents":10800},
          {"kind":"threads","code":"1801","quantity":6,"unitCents":3500}]'::jsonb)
    ) r(n,supplier_no,days_ago,note,materials)
    order by n
  loop
    request_id := ('d5400000-0abc-4d25-8000-' || lpad(recipe.n::text,12,'0'))::uuid;
    supplier_id := ('d5400000-0abc-4d25-8000-' || lpad(recipe.supplier_no::text,12,'0'))::uuid;
    lines := '[]'::jsonb;
    for wanted in select e.value from jsonb_array_elements(recipe.materials) e loop
      if wanted->>'kind' = 'fabrics' then
        select f.id into material_id from public.fabrics f where f.workshop_id = shop and f.code = wanted->>'code';
      else
        select t.id into material_id from public.threads t where t.workshop_id = shop and t.code = wanted->>'code';
      end if;
      if material_id is null then
        raise exception 'Falta el material de demostración %. Revisa seed_demo.sql.', wanted->>'code';
      end if;
      lines := lines || jsonb_build_array((wanted - 'code') || jsonb_build_object('itemId',material_id));
    end loop;
    folio := public.register_workshop_purchase(shop,request_id,supplier_id,lines,recipe.note);
    if folio is null then raise exception 'No se devolvió el folio de compra %.', recipe.n; end if;
    -- Cerca de enero se conserva el año del folio sin salir del intervalo de 21 días.
    dates := dates || jsonb_build_object(request_id::text, greatest(year_start,today-recipe.days_ago));
  end loop;

  -- Diez gastos del mes actual. Si la carga ocurre al principio del mes,
  -- varios coinciden con el primer día; ninguno queda en un mes anterior.
  for recipe in
    select * from (values
      (21,28,'Renta',220000,'Transferencia','Renta del espacio de trabajo.'),
      (22,20,'Luz y agua',73000,'Efectivo','Servicios del taller.'),
      (23,16,'Sueldos',160000,'Transferencia','Pago de apoyo en corte y confección.'),
      (24,12,'Insumos',18500,'Tarjeta','Agujas y otros consumibles.'),
      (25,10,'Transporte',8500,'Efectivo','Traslado a Mérida.'),
      (26,8,'Mantenimiento',26000,'Transferencia','Limpieza y ajuste de máquina de costura.'),
      (27,6,'Sueldos',120000,'Transferencia','Apoyo en bordado.'),
      (28,4,'Insumos',9500,'Tarjeta','Bolsas de empaque y etiquetas.'),
      (29,1,'Transporte',6500,'Efectivo','Entrega local de prendas.'),
      (30,0,'Otro',4800,'Efectivo','Material de limpieza del taller.')
    ) r(n,days_ago,category,amount_cents,method,note)
    order by n
  loop
    request_id := ('d5400000-0abc-4d25-8000-' || lpad(recipe.n::text,12,'0'))::uuid;
    spent := greatest(month_start,today-recipe.days_ago);
    if public.record_workshop_expense(shop,request_id,recipe.category,recipe.amount_cents,spent,
      recipe.method,'Demo fase 4: '||recipe.note) is distinct from request_id then
      raise exception 'No se devolvió el identificador del gasto %.', recipe.n;
    end if;
    dates := dates || jsonb_build_object(request_id::text,spent);
  end loop;

  -- Doce ventas de los últimos diez días, incluida una que Administración cancela.
  -- Usa exclusivamente códigos de la fase 3 con disponibilidad REAL. La
  -- preferencia por código puede cambiar si ya se vendieron algunas piezas.
  for recipe in
    select * from (values
      (41,9,'F3-PT-02',1,'Efectivo',       false,false,'9990000001'),
      (42,8,'F3-PT-03',1,'Tarjeta',        false,false,null),
      (43,7,'F3-PT-06',1,'Transferencia',  false,false,'9990000002'),
      (44,6,'F3-PT-07',1,'Efectivo',       false,false,null),
      (45,5,'F3-PT-10',1,'Tarjeta',        false,false,'9990000003'),
      (46,4,'F3-PT-02',1,'Transferencia',  false,false,null),
      (47,4,'F3-PT-08',1,'Efectivo',       true, false,'9990000004'),
      (48,3,'F3-PT-11',1,'Dividido',       false,false,null),
      (49,2,'F3-PT-06',2,'Tarjeta',        false,false,'9990000005'),
      (50,1,'F3-PT-07',1,'Efectivo',       false,false,null),
      (51,0,'F3-PT-03',1,'Transferencia',  false,true, null),
      (52,0,'F3-PT-10',1,'Tarjeta',        false,false,'9990000006')
    ) r(n,days_ago,preferred_code,quantity,method,with_discount,cancelled,phone)
    order by n
  loop
    request_id := ('d5400000-0abc-4d25-8000-' || lpad(recipe.n::text,12,'0'))::uuid;
    select g.* into item from public.finished_garments g
    where g.workshop_id = shop and g.code in (
      'F3-PT-01','F3-PT-02','F3-PT-03','F3-PT-04','F3-PT-05','F3-PT-06',
      'F3-PT-07','F3-PT-08','F3-PT-09','F3-PT-10','F3-PT-11','F3-PT-12'
    )
      and g.unit_price_cents >= 2
      and g.stock >= recipe.quantity + case when g.code in ('F3-PT-01','F3-PT-04') then 1 else 0 end
    order by (g.code = recipe.preferred_code) desc,
      (g.code in ('F3-PT-01','F3-PT-04')), g.stock desc, g.code
    limit 1;
    if not found then
      raise exception 'No hay suficientes prendas disponibles de fase 3 para la venta %. No se cargaron datos.', recipe.n;
    end if;

    select c.id into client_id from public.customers c where c.workshop_id = shop and c.phone = recipe.phone;
    subtotal := recipe.quantity::bigint * item.unit_price_cents;
    discount := case when recipe.with_discount then greatest(1,round(subtotal::numeric*0.10)::bigint) else 0 end;
    total := subtotal - discount;
    if recipe.method = 'Dividido' then
      cash_part := total / 2;
      payments := jsonb_build_array(
        jsonb_build_object('method','Efectivo','amountCents',cash_part,'cashReceivedCents',cash_part+2000),
        jsonb_build_object('method','Tarjeta','amountCents',total-cash_part)
      );
    elsif recipe.method = 'Efectivo' then
      payments := jsonb_build_array(jsonb_build_object(
        'method','Efectivo','amountCents',total,'cashReceivedCents',total+2000
      ));
    else
      payments := jsonb_build_array(jsonb_build_object('method',recipe.method,'amountCents',total));
    end if;
    lines := jsonb_build_array(jsonb_build_object(
      'itemId',item.id,'quantity',recipe.quantity,'unitCents',item.unit_price_cents,'expectedStock',item.stock
    ));
    folio := public.register_workshop_sale(shop,request_id,client_id,lines,discount,payments);
    if folio is null then raise exception 'No se devolvió el folio de venta %.', recipe.n; end if;
    if recipe.cancelled then
      perform public.cancel_workshop_sale(shop,folio,'Demo fase 4: cliente solicitó cancelar la compra antes de retirarse.');
    end if;
    dates := dates || jsonb_build_object(request_id::text,greatest(year_start,today-recipe.days_ago));
  end loop;

  -- Solo las fechas de las filas nuevas se usan en el ajuste final.
  perform set_config('demo_fase4.dates',dates::text,true);
end;
$$;

reset role;

do $$
declare
  shop uuid := current_setting('demo_fase4.shop')::uuid;
  today date := current_setting('demo_fase4.day')::date;
  dates jsonb;
  prior integer;
  n integer;
begin
  -- Verifica que todas las solicitudes se guardaron, aun si una carga anterior
  -- ya fue utilizada. Los reintentos dejan intactas las fechas y el inventario.
  select count(*) into prior
  from workshop_private.fase4_requests r
  join (
    select 'supplier' as operation,v.n from generate_series(1,3) v(n)
    union all select 'purchase',v.n from generate_series(11,14) v(n)
    union all select 'expense',v.n from generate_series(21,30) v(n)
    union all select 'sale',v.n from generate_series(41,52) v(n)
  ) wanted on r.operation = wanted.operation
    and r.request_id = ('d5400000-0abc-4d25-8000-' || lpad(wanted.n::text,12,'0'))::uuid
  where r.workshop_id = shop;
  if prior <> 29 then raise exception 'No se registraron las 29 solicitudes de demostración.'; end if;
  if exists (select 1 from public.finished_garments where workshop_id = shop and stock < 0) then
    raise exception 'Se encontró una existencia negativa en prendas terminadas.';
  end if;
  if current_setting('demo_fase4.loaded')::boolean then
    raise notice 'La fase 4 ya se cargó. Se conservaron las operaciones y fechas existentes.';
    return;
  end if;

  dates := current_setting('demo_fase4.dates')::jsonb;
  select count(*) into n from jsonb_object_keys(dates);
  if n <> 26 then raise exception 'Faltan fechas de los documentos de demostración.'; end if;

  -- Estos son documentos de demostración: se asigna una fecha local reciente
  -- para que las gráficas incluyan varios días. Se limitan las actualizaciones a
  -- los UUID recién creados de este taller. No se cambian folios, importes,
  -- estados, fecha de cancelación ni la bitácora original de existencias.
  update public.purchases p
    set created_at = least(now(),(d.day::date + time '12:00') at time zone 'America/Merida')
    from jsonb_each_text(dates) d(id,day)
    where p.workshop_id = shop and p.id = d.id::uuid;
  get diagnostics n = row_count;
  if n <> 4 then raise exception 'Se esperaban cuatro compras nuevas.'; end if;

  update public.expenses e
    set created_at = least(now(),(d.day::date + time '12:00') at time zone 'America/Merida')
    from jsonb_each_text(dates) d(id,day)
    where e.workshop_id = shop and e.id = d.id::uuid;
  get diagnostics n = row_count;
  if n <> 10 then raise exception 'Se esperaban diez gastos nuevos.'; end if;

  update public.counter_sales s
    set created_at = least(now(),(d.day::date + time '12:00') at time zone 'America/Merida')
    from jsonb_each_text(dates) d(id,day)
    where s.workshop_id = shop and s.id = d.id::uuid;
  get diagnostics n = row_count;
  if n <> 12 then raise exception 'Se esperaban doce ventas nuevas.'; end if;

  if not exists (select 1 from public.workshop_settings s where s.workshop_id = shop
      and nullif(btrim(s.address),'') is not null and s.phone is not null
      and nullif(btrim(s.ticket_footer),'') is not null) then
    raise exception 'Faltan los datos para el ticket.';
  end if;
  if (select count(*) from public.suppliers s where s.workshop_id = shop and s.active
      and s.id between 'd5400000-0abc-4d25-8000-000000000001' and 'd5400000-0abc-4d25-8000-000000000003') <> 3 then
    raise exception 'Faltan proveedores de demostración activos.';
  end if;
  if exists (
    select 1 from public.purchases p where p.workshop_id = shop
      and dates ? p.id::text and (p.created_at at time zone 'America/Merida')::date not between today-20 and today
  ) or exists (
    select 1 from public.expenses e where e.workshop_id = shop and dates ? e.id::text
      and e.spent_on not between date_trunc('month',today)::date and today
  ) or exists (
    select 1 from public.counter_sales s where s.workshop_id = shop and dates ? s.id::text
      and (s.created_at at time zone 'America/Merida')::date not between today-9 and today
  ) then
    raise exception 'Algún documento quedó fuera de su periodo de demostración.';
  end if;

  -- Comprueba el historial de compras y los totales por documento.
  if exists (
    select 1 from public.purchases p join public.purchase_lines l
      on l.workshop_id=p.workshop_id and l.purchase_id=p.id
    where p.workshop_id=shop and dates ? p.id::text and not exists (
      select 1 from public.inventory_adjustments a where a.workshop_id=shop and a.item_id=l.item_id
        and a.item_kind=l.kind and a.reason='Compra recibida' and a.note='Compra '||p.folio
        and a.new_stock-a.previous_stock=l.quantity
    )
  ) or exists (
    select 1 from public.purchases p where p.workshop_id=shop and dates ? p.id::text
      and p.total_cents is distinct from (select sum(l.line_total_cents) from public.purchase_lines l
        where l.workshop_id=shop and l.purchase_id=p.id)
  ) then
    raise exception 'Hay una compra sin sus movimientos o con total incorrecto.';
  end if;

  -- Comprueba la venta cancelada, el descuento, el pago dividido y los tres medios.
  if (select count(*) from public.counter_sales s where s.workshop_id=shop and dates ? s.id::text
       and s.status='completed') <> 11
    or (select count(*) from public.counter_sales s where s.workshop_id=shop and dates ? s.id::text
       and s.status='cancelled' and nullif(btrim(s.cancel_reason),'') is not null) <> 1
    or (select count(*) from public.counter_sales s where s.workshop_id=shop and dates ? s.id::text
       and s.discount_cents>0) <> 1
    or (select count(*) from public.counter_sales s where s.workshop_id=shop and dates ? s.id::text
       and (select count(*) from public.counter_sale_payments p where p.workshop_id=shop and p.sale_id=s.id)=2) <> 1
    or (select count(distinct p.method) from public.counter_sale_payments p
       where p.workshop_id=shop and dates ? p.sale_id::text) <> 3 then
    raise exception 'No se cumplen los escenarios de ventas de la demostración.';
  end if;
  if exists (
    select 1 from public.counter_sales s where s.workshop_id=shop and dates ? s.id::text
      and (s.subtotal_cents is distinct from (select sum(l.line_total_cents) from public.counter_sale_lines l
         where l.workshop_id=shop and l.sale_id=s.id)
      or s.total_cents is distinct from (select sum(p.amount_cents) from public.counter_sale_payments p
         where p.workshop_id=shop and p.sale_id=s.id))
  ) or exists (
    select 1 from public.counter_sales s join public.counter_sale_lines l
      on l.workshop_id=s.workshop_id and l.sale_id=s.id
    where s.workshop_id=shop and dates ? s.id::text and (
      not exists (select 1 from public.finished_garment_movements m where m.workshop_id=shop and m.item_id=l.item_id
        and m.kind='Venta' and m.note='Venta '||s.folio and m.quantity_delta=-l.quantity
        and m.unit_price_cents=l.unit_price_cents)
      or (s.status='cancelled' and not exists (select 1 from public.finished_garment_movements m
        where m.workshop_id=shop and m.item_id=l.item_id and m.kind='Devolución'
          and m.note='Cancelación '||s.folio and m.quantity_delta=l.quantity))
    )
  ) then
    raise exception 'Hay una venta sin sus pagos o movimientos de inventario esperados.';
  end if;
  raise notice 'Fase 4 lista: 3 proveedores, 4 compras, 10 gastos y 12 ventas (1 cancelada).';
end;
$$;

commit;
