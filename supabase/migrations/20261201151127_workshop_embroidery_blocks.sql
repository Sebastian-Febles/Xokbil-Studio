-- Bloques de color del bordado. Un .DST no guarda colores: separa el diseño en bloques entre cambios de hilo.
-- Al cargar el DST, la web lo decodifica y guarda cuántas puntadas y bloques tiene y su tamaño.
-- Al confirmar un pedido, Mostrador elige un hilo para cada bloque; la ficha técnica conserva esa lista en orden.
-- Esta función parte de la versión aplicada de confirm_order (workshop_orders) y solo agrega los hilos por bloque.

alter table public.embroidery_designs
  add column stitch_count integer check (stitch_count > 0 and stitch_count <= 500000),
  add column color_blocks smallint check (color_blocks between 1 and 99),
  add column width_mm numeric(6, 1) check (width_mm >= 0),
  add column height_mm numeric(7, 1) check (height_mm >= 0),
  add constraint embroidery_designs_blocks_need_dst check (
    (stitch_count is null and color_blocks is null and width_mm is null and height_mm is null) or dst_path is not null
  );

-- La política embroidery_update_admin limita estos cambios a Administración.
grant update (stitch_count, color_blocks, width_mm, height_mm) on public.embroidery_designs to authenticated;

alter table public.order_garments
  add column embroidery_thread_ids uuid[] check (
    embroidery_thread_ids is null or cardinality(embroidery_thread_ids) between 1 and 99
  );

create or replace function workshop_private.confirm_order(
  p_workshop uuid, p_request uuid, p_customer uuid, p_garment jsonb,
  p_unit_cents integer, p_deposit_cents integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  approved_at timestamptz := now();
  folio_prefix text := 'TK-' || extract(year from (now() at time zone 'America/Merida'))::text || '-';
  next_number bigint;
  new_folio text;
  submitted jsonb;
  previous workshop_private.order_requests%rowtype;
  material uuid;
  pattern uuid;
  thread uuid;
  thread_ids uuid[];
  thread_blocks jsonb;
  design_blocks smallint;
  design_stitches integer;
  material_name text;
  pattern_name text;
  thread_name text;
  placement text;
  quantity integer;
  pockets smallint;
  front_count smallint;
  back_count smallint;
  pleat_width numeric;
  pleat_gap numeric;
begin
  if actor is null or not exists (
    select 1 from public.workshop_members m
    where m.workshop_id = p_workshop and m.user_id = actor and m.role in ('admin','counter')
  ) then
    raise exception using errcode = '42501', message = 'Tu cuenta no tiene permiso para confirmar pedidos en este taller.';
  end if;

  if p_request is null or p_customer is null or jsonb_typeof(p_garment) is distinct from 'object'
     or p_garment - array['garment','size','quantity','fabricId','collar','sleeve','pockets',
        'frontPleats','backPleats','pleatWidthCm','pleatGapCm','designId','threadId','threadIds','placement'] <> '{}'::jsonb
     or p_unit_cents is null or p_unit_cents <= 0 or p_deposit_cents is null or p_deposit_cents < 0 then
    raise exception using errcode = '22023', message = 'Completa los datos de la prenda y los importes.';
  end if;

  -- Serializa la asignación de folios y los reintentos dentro del mismo taller.
  perform 1 from public.workshops w where w.id = p_workshop for update;
  submitted := jsonb_build_object('customer', p_customer, 'garment', p_garment,
    'unitCents', p_unit_cents, 'depositCents', p_deposit_cents);
  select r.* into previous from workshop_private.order_requests r
    where r.workshop_id = p_workshop and r.order_id = p_request;
  if found then
    if previous.user_id is distinct from actor or previous.payload is distinct from submitted then
      raise exception using errcode = '22023', message = 'La solicitud ya se usó con otros datos.';
    end if;
    return (select o.folio from public.orders o where o.workshop_id = p_workshop and o.id = p_request);
  end if;

  if not exists (select 1 from public.customers c where c.workshop_id = p_workshop and c.id = p_customer) then
    raise exception using errcode = '22023', message = 'Selecciona un cliente del taller.';
  end if;

  if coalesce(p_garment->>'garment', '') not in ('Guayabera tradicional','Guayamisa','Filipina')
     or coalesce(p_garment->>'size', '') not in ('36','38','40','42','44','46','48')
     or coalesce(p_garment->>'collar', '') not in ('Camisero','Mao','Francés')
     or coalesce(p_garment->>'sleeve', '') not in ('Larga','Corta','Tres cuartos')
     or coalesce(p_garment->>'pockets', '') not in ('0','2','4')
     or coalesce(p_garment->>'quantity', '') !~ '^[1-9][0-9]{0,9}$'
     or coalesce(p_garment->>'frontPleats', '') !~ '^[0-9]{1,5}$'
     or coalesce(p_garment->>'backPleats', '') !~ '^[0-9]{1,5}$' then
    raise exception using errcode = '22023', message = 'Revisa la talla, la cantidad y los detalles de la prenda.';
  end if;

  quantity := (p_garment->>'quantity')::integer;
  pockets := (p_garment->>'pockets')::smallint;
  front_count := (p_garment->>'frontPleats')::smallint;
  back_count := (p_garment->>'backPleats')::smallint;
  if p_unit_cents::bigint * quantity > 9007199254740991 or p_deposit_cents > p_unit_cents::bigint * quantity then
    raise exception using errcode = '22023', message = 'Revisa el total del pedido y que el anticipo no lo supere.';
  end if;

  if front_count > 0 or back_count > 0 then
    if coalesce(p_garment->>'pleatWidthCm', '') !~ '^[0-9]{1,3}(\.[0-9]{1,3})?$'
       or coalesce(p_garment->>'pleatGapCm', '') !~ '^[0-9]{1,3}(\.[0-9]{1,3})?$' then
      raise exception using errcode = '22023', message = 'Las medidas de alforzas admiten hasta tres decimales.';
    end if;
    pleat_width := (p_garment->>'pleatWidthCm')::numeric;
    pleat_gap := (p_garment->>'pleatGapCm')::numeric;
    if pleat_width <= 0 or greatest(front_count, back_count) * pleat_width +
       (greatest(front_count, back_count) - 1) * pleat_gap > 16 then
      raise exception using errcode = '22023', message = 'Revisa que cada grupo de alforzas mida como máximo 16 cm.';
    end if;
  end if;

  material := (p_garment->>'fabricId')::uuid;
  select f.name into material_name from public.fabrics f where f.workshop_id = p_workshop and f.id = material;
  if not found then
    raise exception using errcode = '22023', message = 'Selecciona una tela del taller.';
  end if;

  pattern := nullif(p_garment->>'designId', '')::uuid;
  if pattern is not null then
    thread := nullif(p_garment->>'threadId', '')::uuid;
    placement := p_garment->>'placement';
    select e.name, e.color_blocks, e.stitch_count into pattern_name, design_blocks, design_stitches
      from public.embroidery_designs e where e.workshop_id = p_workshop and e.id = pattern;
    select t.name into thread_name from public.threads t where t.workshop_id = p_workshop and t.id = thread;
    if pattern_name is null or thread_name is null or coalesce(placement, '') not in ('front-left','front-right','back') then
      raise exception using errcode = '22023', message = 'Selecciona un diseño, un hilo y una ubicación válidos.';
    end if;

    -- Un hilo por bloque de color, en el orden en que la máquina se detiene. El primero es el hilo del pedido.
    if p_garment ? 'threadIds' then
      if jsonb_typeof(p_garment->'threadIds') is distinct from 'array'
         or jsonb_array_length(p_garment->'threadIds') not between 1 and 99 then
        raise exception using errcode = '22023', message = 'Elige un hilo para cada bloque de color.';
      end if;
      select array_agg((item.value #>> '{}')::uuid order by item.position) into thread_ids
        from jsonb_array_elements(p_garment->'threadIds') with ordinality as item(value, position);
      if thread_ids[1] is distinct from thread or exists (
        select 1 from unnest(thread_ids) as chosen(id)
        where not exists (select 1 from public.threads t where t.workshop_id = p_workshop and t.id = chosen.id)
      ) then
        raise exception using errcode = '22023', message = 'Elige un hilo del taller para cada bloque de color.';
      end if;
    end if;
    if design_blocks is not null and design_blocks > 1 and coalesce(cardinality(thread_ids), 0) <> design_blocks then
      raise exception using errcode = '22023',
        message = format('Elige un hilo para cada uno de los %s bloques de color del diseño.', design_blocks);
    end if;
    if thread_ids is not null then
      select jsonb_agg(jsonb_build_object('block', chosen.position, 'threadId', t.id, 'threadName', t.name, 'threadCode', t.code)
        order by chosen.position) into thread_blocks
        from unnest(thread_ids) with ordinality as chosen(id, position)
        join public.threads t on t.workshop_id = p_workshop and t.id = chosen.id;
    end if;
  end if;

  select coalesce(max(substring(o.folio from char_length(folio_prefix) + 1)::bigint), 0) + 1
    into next_number from public.orders o
    where o.workshop_id = p_workshop and o.folio ~ ('^' || folio_prefix || '[0-9]{1,18}$');
  new_folio := folio_prefix || lpad(next_number::text, greatest(3, length(next_number::text)), '0');

  insert into public.orders (workshop_id, id, customer_id, folio, status, confirmed_at)
    values (p_workshop, p_request, p_customer, new_folio, 'confirmed', approved_at);
  insert into public.order_garments (
    workshop_id, order_id, fabric_id, garment, size, quantity, unit_price_cents, collar, sleeve, pockets,
    front_pleats, back_pleats, pleat_width_cm, pleat_gap_cm, embroidery_design_id, thread_id, embroidery_placement,
    embroidery_thread_ids
  ) values (
    p_workshop, p_request, material, p_garment->>'garment', p_garment->>'size', quantity, p_unit_cents,
    p_garment->>'collar', p_garment->>'sleeve', pockets, front_count, back_count, pleat_width, pleat_gap, pattern, thread, placement,
    thread_ids
  );
  if p_deposit_cents > 0 then
    insert into public.payments (workshop_id, order_id, request_id, kind, amount_cents)
      values (p_workshop, p_request, p_request, 'deposit', p_deposit_cents);
  end if;
  insert into public.production_orders (workshop_id, order_id) values (p_workshop, p_request);
  insert into public.technical_sheets (workshop_id, order_id, revision, snapshot, issued_at)
    values (p_workshop, p_request, 1, jsonb_build_object(
      'folio', new_folio, 'garment', p_garment->>'garment', 'size', p_garment->>'size',
      'quantity', quantity, 'collar', p_garment->>'collar', 'sleeve', p_garment->>'sleeve',
      'pockets', pockets, 'frontPleats', front_count, 'backPleats', back_count, 'pleatWidthCm', pleat_width,
      'pleatGapCm', pleat_gap, 'placement', placement, 'fabricName', material_name,
      'designName', pattern_name, 'threadName', thread_name
    ) || case when thread_blocks is null then '{}'::jsonb else jsonb_build_object('threadBlocks', thread_blocks) end
      || case when design_stitches is null then '{}'::jsonb else jsonb_build_object('designStitches', design_stitches) end,
    approved_at);
  insert into workshop_private.order_requests (workshop_id, order_id, user_id, payload)
    values (p_workshop, p_request, actor, submitted);
  return new_folio;
exception
  when invalid_text_representation or numeric_value_out_of_range then
    raise exception using errcode = '22023', message = 'Revisa los identificadores, cantidades e importes del pedido.';
end;
$$;
