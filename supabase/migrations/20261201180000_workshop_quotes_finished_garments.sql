-- Fase 3 (Paso 4): cotizaciones, lista de precios y prendas terminadas en existencia.
-- Deja intacta workshop_private.confirm_order y usa workshop_private.workshop_ids para RLS.

create table public.price_lists (
  workshop_id uuid primary key references public.workshops(id),
  base_guayabera_cents integer not null check (base_guayabera_cents >= 0),
  base_guayamisa_cents integer not null check (base_guayamisa_cents >= 0),
  base_filipina_cents integer not null check (base_filipina_cents >= 0),
  long_sleeve_cents integer not null check (long_sleeve_cents >= 0),
  per_pleat_cents integer not null check (per_pleat_cents >= 0),
  per_pocket_cents integer not null check (per_pocket_cents >= 0),
  per_thousand_stitches_cents integer not null check (per_thousand_stitches_cents >= 0),
  margin_percent integer not null check (margin_percent between 0 and 300),
  updated_at timestamptz not null default now(),
  updated_by uuid not null references auth.users(id)
);

create table public.quotes (
  workshop_id uuid not null references public.workshops(id),
  id uuid not null,
  folio text not null check (folio ~ '^COT-[0-9]{4}-[0-9]{3,18}$'),
  customer_id uuid,
  prospect_name text,
  prospect_phone text,
  garment jsonb not null check (jsonb_typeof(garment) = 'object'),
  quantity integer not null check (quantity > 0),
  unit_price_cents integer not null check (unit_price_cents > 0),
  breakdown jsonb not null check (jsonb_typeof(breakdown) = 'array'),
  valid_until date not null,
  status text not null default 'open' check (status in ('open', 'accepted', 'cancelled')),
  order_folio text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (workshop_id, id),
  unique (workshop_id, folio),
  foreign key (workshop_id, customer_id) references public.customers(workshop_id, id),
  foreign key (workshop_id, order_folio) references public.orders(workshop_id, folio),
  check (
    (customer_id is not null and prospect_name is null and prospect_phone is null)
    or (customer_id is null and prospect_name is not null and btrim(prospect_name) <> ''
        and prospect_phone is not null and prospect_phone ~ '^[0-9]{10}$')
  ),
  check ((status = 'accepted') = (order_folio is not null))
);

create table public.finished_garments (
  workshop_id uuid not null references public.workshops(id),
  id uuid not null default gen_random_uuid(),
  code text not null check (btrim(code) <> ''),
  garment text not null check (garment in ('Guayabera tradicional', 'Guayamisa', 'Filipina')),
  size text not null check (size in ('36','38','40','42','44','46','48')),
  fabric_id uuid not null,
  collar text not null check (collar in ('Camisero','Mao','Francés')),
  sleeve text not null check (sleeve in ('Larga','Corta','Tres cuartos')),
  design_id uuid,
  embroidery_note text not null default '',
  unit_price_cents integer not null check (unit_price_cents >= 0),
  stock integer not null default 0 check (stock >= 0),
  photo_path text check (btrim(photo_path) <> ''),
  created_at timestamptz not null default now(),
  primary key (workshop_id, id),
  unique (workshop_id, code),
  foreign key (workshop_id, fabric_id) references public.fabrics(workshop_id, id),
  foreign key (workshop_id, design_id) references public.embroidery_designs(workshop_id, id)
);

create table public.finished_garment_movements (
  workshop_id uuid not null,
  id uuid not null default gen_random_uuid(),
  item_id uuid not null,
  kind text not null check (kind in ('Producción terminada', 'Venta', 'Ajuste', 'Devolución')),
  quantity_delta integer not null check (quantity_delta <> 0),
  stock_before integer not null check (stock_before >= 0),
  stock_after integer not null check (stock_after >= 0),
  unit_price_cents integer check (unit_price_cents >= 0),
  customer_id uuid,
  note text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (workshop_id, id),
  foreign key (workshop_id, item_id) references public.finished_garments(workshop_id, id),
  foreign key (workshop_id, customer_id) references public.customers(workshop_id, id),
  check (stock_after::bigint = stock_before::bigint + quantity_delta::bigint),
  check (kind <> 'Venta' or (quantity_delta < 0 and unit_price_cents is not null)),
  check (kind not in ('Producción terminada', 'Devolución') or quantity_delta > 0),
  check (kind <> 'Ajuste' or (note is not null and btrim(note) <> ''))
);

create index quotes_workshop_status_date_idx on public.quotes(workshop_id, status, valid_until);
create index quotes_workshop_customer_idx on public.quotes(workshop_id, customer_id);
create index quotes_workshop_order_folio_idx on public.quotes(workshop_id, order_folio) where order_folio is not null;
create index finished_garments_fabric_idx on public.finished_garments(workshop_id, fabric_id);
create index finished_garments_design_idx on public.finished_garments(workshop_id, design_id);
create index finished_movement_item_created_idx on public.finished_garment_movements(workshop_id, item_id, created_at desc);
create index finished_movement_customer_idx on public.finished_garment_movements(workshop_id, customer_id) where customer_id is not null;

alter table public.price_lists enable row level security;
alter table public.quotes enable row level security;
alter table public.finished_garments enable row level security;
alter table public.finished_garment_movements enable row level security;
revoke all on public.price_lists, public.quotes, public.finished_garments, public.finished_garment_movements
  from public, anon, authenticated;
grant select, insert, update, delete on public.price_lists, public.quotes, public.finished_garments, public.finished_garment_movements
  to service_role;
grant select on public.price_lists, public.quotes, public.finished_garments, public.finished_garment_movements
  to authenticated;

create policy price_lists_read_sales on public.price_lists for select to authenticated
  using (workshop_id in (select workshop_private.workshop_ids(array['admin', 'counter'])));
create policy quotes_read_sales on public.quotes for select to authenticated
  using (workshop_id in (select workshop_private.workshop_ids(array['admin', 'counter'])));
create policy finished_garments_read_members on public.finished_garments for select to authenticated
  using (workshop_id in (select workshop_private.workshop_ids(array['admin', 'counter', 'production'])));
create policy finished_movements_read_members on public.finished_garment_movements for select to authenticated
  using (workshop_id in (select workshop_private.workshop_ids(array['admin', 'counter', 'production'])));

create function workshop_private.fase3_autor(p_workshop uuid, p_roles text[])
returns uuid language plpgsql stable security invoker set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or not exists (
    select 1 from public.workshop_members m
    where m.workshop_id = p_workshop and m.user_id = actor and m.role = any(p_roles)
  ) then
    raise exception using errcode = '42501', message = 'Tu cuenta no tiene permiso para esta operación en el taller.';
  end if;
  return actor;
end;
$$;

-- Devuelve la cantidad validada. Las validaciones de catálogo se hacen en el taller de la cotización.
create function workshop_private.validar_prenda_cotizacion(p_workshop uuid, p_prenda jsonb)
returns integer language plpgsql stable security invoker set search_path = ''
as $$
declare
  cantidad integer;
  frente smallint;
  espalda smallint;
  ancho numeric;
  separacion numeric;
  diseno uuid;
  hilo uuid;
  bloques smallint;
  hilos uuid[];
  bordado jsonb;
  zona text;
  zonas text[] := array[]::text[];
begin
  if jsonb_typeof(p_prenda) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'Completa los datos de la prenda.';
  end if;
  if p_prenda - array['garment','size','quantity','fabricId','collar','sleeve','pockets',
       'frontPleats','backPleats','pleatWidthCm','pleatGapCm','designId','threadId','threadIds','placement','embroideries'] <> '{}'::jsonb then
    raise exception using errcode = '22023', message = 'Revisa los campos de la prenda.';
  end if;
  if coalesce(p_prenda->>'garment', '') not in ('Guayabera tradicional','Guayamisa','Filipina')
     or coalesce(p_prenda->>'size', '') not in ('36','38','40','42','44','46','48')
     or coalesce(p_prenda->>'collar', '') not in ('Camisero','Mao','Francés')
     or coalesce(p_prenda->>'sleeve', '') not in ('Larga','Corta','Tres cuartos')
     or coalesce(p_prenda->>'pockets', '') not in ('0','2','4')
     or coalesce(p_prenda->>'quantity', '') !~ '^[1-9][0-9]{0,9}$'
     or coalesce(p_prenda->>'frontPleats', '') !~ '^[0-9]{1,5}$'
     or coalesce(p_prenda->>'backPleats', '') !~ '^[0-9]{1,5}$' then
    raise exception using errcode = '22023', message = 'Revisa la talla, la cantidad y los detalles de la prenda.';
  end if;
  cantidad := (p_prenda->>'quantity')::integer;
  frente := (p_prenda->>'frontPleats')::smallint;
  espalda := (p_prenda->>'backPleats')::smallint;
  if frente > 0 or espalda > 0 then
    if coalesce(p_prenda->>'pleatWidthCm', '') !~ '^[0-9]{1,3}(\.[0-9]{1,3})?$'
       or coalesce(p_prenda->>'pleatGapCm', '') !~ '^[0-9]{1,3}(\.[0-9]{1,3})?$' then
      raise exception using errcode = '22023', message = 'Las medidas de alforzas admiten hasta tres decimales.';
    end if;
    ancho := (p_prenda->>'pleatWidthCm')::numeric;
    separacion := (p_prenda->>'pleatGapCm')::numeric;
    if ancho <= 0 or greatest(frente, espalda) * ancho + (greatest(frente, espalda) - 1) * separacion > 16 then
      raise exception using errcode = '22023', message = 'Revisa que cada grupo de alforzas mida como máximo 16 cm.';
    end if;
  end if;
  if not exists (
    select 1 from public.fabrics f where f.workshop_id = p_workshop and f.id = (p_prenda->>'fabricId')::uuid
  ) then
    raise exception using errcode = '22023', message = 'Selecciona una tela del taller.';
  end if;

  if p_prenda ? 'embroideries' then
    if p_prenda ?| array['designId', 'threadId', 'threadIds', 'placement'] then
      raise exception using errcode = '22023', message = 'Usa bordados por zonas o el formato anterior en la prenda.';
    end if;
    if jsonb_typeof(p_prenda->'embroideries') is distinct from 'array' then
      raise exception using errcode = '22023', message = 'Envía los bordados en una lista.';
    end if;
    if jsonb_array_length(p_prenda->'embroideries') > 6 then
      raise exception using errcode = '22023', message = 'La prenda admite hasta seis bordados.';
    end if;
    for bordado in select e.value from jsonb_array_elements(p_prenda->'embroideries') e loop
      if jsonb_typeof(bordado) is distinct from 'object'
         or not (bordado ?& array['zone','designId','threadIds','repeat','mirror'])
         or bordado - array['zone','designId','threadIds','repeat','mirror'] <> '{}'::jsonb
         or jsonb_typeof(bordado->'zone') is distinct from 'string'
         or jsonb_typeof(bordado->'designId') is distinct from 'string'
         or jsonb_typeof(bordado->'threadIds') is distinct from 'array'
         or jsonb_typeof(bordado->'repeat') is distinct from 'number'
         or coalesce(bordado->>'repeat', '') !~ '^([1-9]|1[0-9]|20)$'
         or jsonb_typeof(bordado->'mirror') is distinct from 'boolean' then
        raise exception using errcode = '22023', message = 'Completa la zona, el diseño, los hilos y las repeticiones de cada bordado.';
      end if;
      zona := bordado->>'zone';
      if zona not in ('front-left-strip','front-right-strip','chest-left','chest-right','collar','cuffs','pockets','back-yoke','back-center')
         or zona = any(zonas) then
        raise exception using errcode = '22023', message = 'Selecciona zonas válidas sin repetir.';
      end if;
      zonas := array_append(zonas, zona);
      select coalesce(e.color_blocks, 1) into bloques from public.embroidery_designs e
        where e.workshop_id = p_workshop and e.id = (bordado->>'designId')::uuid;
      if not found then
        raise exception using errcode = '22023', message = 'Selecciona un diseño del taller para cada bordado.';
      end if;
      if jsonb_array_length(bordado->'threadIds') <> bloques then
        raise exception using errcode = '22023', message = 'Elige un hilo para cada bloque de color.';
      end if;
      if exists (
        select 1 from jsonb_array_elements(bordado->'threadIds') eleccion(value)
        where jsonb_typeof(eleccion.value) is distinct from 'string' or not exists (
          select 1 from public.threads t where t.workshop_id = p_workshop and t.id = (eleccion.value #>> '{}')::uuid
        )
      ) then
        raise exception using errcode = '22023', message = 'Elige un hilo del taller para cada bloque de color.';
      end if;
    end loop;
  else
    diseno := nullif(p_prenda->>'designId', '')::uuid;
    if diseno is not null then
      hilo := nullif(p_prenda->>'threadId', '')::uuid;
      select e.color_blocks into bloques from public.embroidery_designs e where e.workshop_id = p_workshop and e.id = diseno;
      if not found or coalesce(p_prenda->>'placement', '') not in ('front-left','front-right','back')
         or not exists (select 1 from public.threads t where t.workshop_id = p_workshop and t.id = hilo) then
        raise exception using errcode = '22023', message = 'Selecciona un diseño, un hilo y una ubicación válidos.';
      end if;
      if p_prenda ? 'threadIds' then
        if jsonb_typeof(p_prenda->'threadIds') is distinct from 'array' then
          raise exception using errcode = '22023', message = 'Elige un hilo para cada bloque de color.';
        end if;
        if jsonb_array_length(p_prenda->'threadIds') not between 1 and 99 then
          raise exception using errcode = '22023', message = 'Elige un hilo para cada bloque de color.';
        end if;
        select array_agg((e.value #>> '{}')::uuid order by e.pos) into hilos
          from jsonb_array_elements(p_prenda->'threadIds') with ordinality e(value, pos);
        if hilos[1] is distinct from hilo or exists (
          select 1 from unnest(hilos) h(id) where not exists (
            select 1 from public.threads t where t.workshop_id = p_workshop and t.id = h.id
          )
        ) then
          raise exception using errcode = '22023', message = 'Elige un hilo del taller para cada bloque de color.';
        end if;
      end if;
      if bloques > 1 and coalesce(cardinality(hilos), 0) <> bloques then
        raise exception using errcode = '22023', message = 'Elige un hilo para cada bloque de color.';
      end if;
    end if;
  end if;
  return cantidad;
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception using errcode = '22023', message = 'Revisa los identificadores y cantidades de la prenda.';
end;
$$;

create function workshop_private.set_price_list(
  p_workshop uuid, p_base_guayabera integer, p_base_guayamisa integer, p_base_filipina integer,
  p_long_sleeve integer, p_per_pleat integer, p_per_pocket integer, p_per_thousand_stitches integer, p_margin integer
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := workshop_private.fase3_autor(p_workshop, array['admin']);
begin
  if array_position(array[p_base_guayabera,p_base_guayamisa,p_base_filipina,p_long_sleeve,
                           p_per_pleat,p_per_pocket,p_per_thousand_stitches,p_margin], null) is not null
     or least(p_base_guayabera,p_base_guayamisa,p_base_filipina,p_long_sleeve,
              p_per_pleat,p_per_pocket,p_per_thousand_stitches) < 0
     or p_margin not between 0 and 300 then
    raise exception using errcode = '22023', message = 'Ingresa tarifas en centavos y un margen de 0 a 300 %.';
  end if;
  insert into public.price_lists (
    workshop_id, base_guayabera_cents, base_guayamisa_cents, base_filipina_cents, long_sleeve_cents,
    per_pleat_cents, per_pocket_cents, per_thousand_stitches_cents, margin_percent, updated_at, updated_by
  ) values (
    p_workshop,p_base_guayabera,p_base_guayamisa,p_base_filipina,p_long_sleeve,
    p_per_pleat,p_per_pocket,p_per_thousand_stitches,p_margin,clock_timestamp(),actor
  )
  on conflict (workshop_id) do update set
    base_guayabera_cents = excluded.base_guayabera_cents,
    base_guayamisa_cents = excluded.base_guayamisa_cents,
    base_filipina_cents = excluded.base_filipina_cents,
    long_sleeve_cents = excluded.long_sleeve_cents,
    per_pleat_cents = excluded.per_pleat_cents,
    per_pocket_cents = excluded.per_pocket_cents,
    per_thousand_stitches_cents = excluded.per_thousand_stitches_cents,
    margin_percent = excluded.margin_percent,
    updated_at = excluded.updated_at,
    updated_by = excluded.updated_by;
end;
$$;

create function workshop_private.quote_fabric_costs(p_workshop uuid)
returns table(fabric_id uuid, cost_per_meter_cents integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform workshop_private.fase3_autor(p_workshop, array['admin', 'counter']);
  return query select f.id, f.cost_per_meter_cents from public.fabrics f where f.workshop_id = p_workshop;
end;
$$;

create function workshop_private.save_quote(
  p_workshop uuid, p_request uuid, p_customer uuid, p_prospect jsonb, p_garment jsonb,
  p_quantity integer, p_unit_cents integer, p_breakdown jsonb, p_valid_days integer
)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := workshop_private.fase3_autor(p_workshop, array['admin','counter']);
  anterior public.quotes%rowtype;
  cotizado_en timestamptz;
  fecha date;
  prefijo text;
  consecutivo bigint;
  nuevo_folio text;
  nombre text;
  telefono text;
  suma numeric;
begin
  if p_request is null or p_quantity is null or p_quantity <= 0
     or p_unit_cents is null or p_unit_cents <= 0 or p_valid_days is null or p_valid_days <= 0
     or p_unit_cents::bigint * p_quantity > 9007199254740991
     or jsonb_typeof(p_breakdown) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Revisa la cantidad, el precio, el desglose y la vigencia.';
  end if;
  if p_customer is null then
    if jsonb_typeof(p_prospect) is distinct from 'object' then
      raise exception using errcode = '22023', message = 'Indica el nombre y teléfono del prospecto.';
    end if;
    if p_prospect - array['name','phone'] <> '{}'::jsonb
       or jsonb_typeof(p_prospect->'name') is distinct from 'string'
       or jsonb_typeof(p_prospect->'phone') is distinct from 'string' then
      raise exception using errcode = '22023', message = 'Indica el nombre y teléfono del prospecto.';
    end if;
    nombre := nullif(btrim(p_prospect->>'name'), '');
    telefono := btrim(p_prospect->>'phone');
    if nombre is null or telefono !~ '^[0-9]{10}$' then
      raise exception using errcode = '22023', message = 'Escribe el nombre y los 10 dígitos del teléfono del prospecto.';
    end if;
  elsif p_prospect is not null then
    raise exception using errcode = '22023', message = 'Elige un cliente existente o registra los datos de un prospecto.';
  end if;

  perform 1 from public.workshops w where w.id = p_workshop for update;
  select q.* into anterior from public.quotes q where q.workshop_id = p_workshop and q.id = p_request;
  if found then
    if anterior.created_by is distinct from actor or anterior.customer_id is distinct from p_customer
       or anterior.prospect_name is distinct from nombre or anterior.prospect_phone is distinct from telefono
       or anterior.garment is distinct from p_garment or anterior.quantity is distinct from p_quantity
       or anterior.unit_price_cents is distinct from p_unit_cents or anterior.breakdown is distinct from p_breakdown
       or anterior.valid_until - (anterior.created_at at time zone 'America/Merida')::date is distinct from p_valid_days then
      raise exception using errcode = '22023', message = 'La solicitud ya se usó con otros datos.';
    end if;
    return anterior.folio;
  end if;
  if p_customer is not null and not exists (
    select 1 from public.customers c where c.workshop_id = p_workshop and c.id = p_customer
  ) then
    raise exception using errcode = '22023', message = 'Selecciona un cliente del taller.';
  end if;
  if workshop_private.validar_prenda_cotizacion(p_workshop,p_garment) <> p_quantity then
    raise exception using errcode = '22023', message = 'La cantidad debe coincidir con la de la prenda.';
  end if;
  if jsonb_array_length(p_breakdown) = 0 or exists (
    select 1 from jsonb_array_elements(p_breakdown) e(item)
    where jsonb_typeof(e.item) is distinct from 'object'
      or e.item - array['concepto','centavos'] <> '{}'::jsonb
      or jsonb_typeof(e.item->'concepto') is distinct from 'string'
      or nullif(btrim(e.item->>'concepto'),'') is null
      or jsonb_typeof(e.item->'centavos') is distinct from 'number'
      or coalesce(e.item->>'centavos','') !~ '^-?[0-9]{1,16}$'
  ) then
    raise exception using errcode = '22023', message = 'Cada línea necesita concepto y centavos enteros.';
  end if;
  select sum((e.item->>'centavos')::numeric) into suma from jsonb_array_elements(p_breakdown) e(item);
  if suma is distinct from p_unit_cents::numeric then
    raise exception using errcode = '22023', message = 'El desglose no suma el precio unitario.';
  end if;

  cotizado_en := clock_timestamp();
  fecha := (cotizado_en at time zone 'America/Merida')::date;
  prefijo := 'COT-' || extract(year from fecha)::text || '-';
  select coalesce(max(substring(q.folio from length(prefijo) + 1)::bigint),0) + 1
    into consecutivo from public.quotes q
    where q.workshop_id = p_workshop and q.folio like prefijo || '%';
  nuevo_folio := prefijo || lpad(consecutivo::text, greatest(3,length(consecutivo::text)), '0');

  insert into public.quotes (
    workshop_id,id,folio,customer_id,prospect_name,prospect_phone,garment,quantity,
    unit_price_cents,breakdown,valid_until,created_by,created_at
  ) values (
    p_workshop,p_request,nuevo_folio,p_customer,nombre,telefono,p_garment,p_quantity,
    p_unit_cents,p_breakdown,fecha + p_valid_days,actor,cotizado_en
  );
  return nuevo_folio;
exception when datetime_field_overflow or numeric_value_out_of_range then
  raise exception using errcode = '22023', message = 'Revisa que el importe y la vigencia se puedan guardar.';
end;
$$;

create function workshop_private.accept_quote(p_workshop uuid, p_quote_folio text, p_order_folio text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  cotizacion public.quotes%rowtype;
begin
  perform workshop_private.fase3_autor(p_workshop, array['admin','counter']);
  select q.* into cotizacion from public.quotes q
    where q.workshop_id = p_workshop and q.folio = p_quote_folio for update;
  if not found then
    raise exception using errcode = '22023', message = 'No se encontró la cotización del taller.';
  end if;
  if cotizacion.status <> 'open' or cotizacion.valid_until < (clock_timestamp() at time zone 'America/Merida')::date then
    raise exception using errcode = '22023', message = 'Solo puedes aceptar una cotización abierta y vigente.';
  end if;
  if not exists (select 1 from public.orders o where o.workshop_id = p_workshop and o.folio = p_order_folio) then
    raise exception using errcode = '22023', message = 'Selecciona un pedido de este taller.';
  end if;
  update public.quotes q set status = 'accepted', order_folio = p_order_folio
    where q.workshop_id = p_workshop and q.id = cotizacion.id;
end;
$$;

create function workshop_private.cancel_quote(p_workshop uuid, p_quote_folio text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform workshop_private.fase3_autor(p_workshop, array['admin','counter']);
  update public.quotes q set status = 'cancelled'
    where q.workshop_id = p_workshop and q.folio = p_quote_folio and q.status = 'open';
  if not found then
    raise exception using errcode = '22023', message = 'Solo puedes cancelar una cotización abierta del taller.';
  end if;
end;
$$;

create function workshop_private.create_finished_garment(
  p_workshop uuid, p_code text, p_garment text, p_size text, p_fabric uuid, p_collar text, p_sleeve text,
  p_design uuid, p_embroidery_note text, p_unit_cents integer, p_photo_path text
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  nuevo uuid;
begin
  perform workshop_private.fase3_autor(p_workshop, array['admin']);
  if nullif(btrim(p_code),'') is null or p_garment is null or p_size is null or p_collar is null or p_sleeve is null
     or p_fabric is null or p_unit_cents is null then
    raise exception using errcode = '22023', message = 'Completa el código, la prenda, la tela y el precio.';
  end if;
  insert into public.finished_garments (
    workshop_id,code,garment,size,fabric_id,collar,sleeve,design_id,embroidery_note,unit_price_cents,photo_path
  ) values (
    p_workshop,btrim(p_code),p_garment,p_size,p_fabric,p_collar,p_sleeve,p_design,
    coalesce(btrim(p_embroidery_note),''),p_unit_cents,nullif(btrim(p_photo_path),'')
  ) returning id into nuevo;
  return nuevo;
exception
  when unique_violation then
    raise exception using errcode = '22023', message = 'El código ya existe en el taller.';
  when foreign_key_violation then
    raise exception using errcode = '22023', message = 'Selecciona una tela y un bordado del taller.';
  when check_violation then
    raise exception using errcode = '22023', message = 'Revisa la prenda, talla, cuello, manga y precio.';
end;
$$;

create function workshop_private.move_finished_stock(
  p_workshop uuid, p_item uuid, p_expected_stock integer, p_kind text, p_quantity integer,
  p_unit_cents integer, p_customer uuid, p_note text
)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid;
  permitidos text[];
  anterior integer;
  posterior bigint;
  cambio integer;
  nota text := nullif(btrim(p_note),'');
begin
  permitidos := case p_kind
    when 'Venta' then array['admin','counter']
    when 'Devolución' then array['admin','counter']
    when 'Producción terminada' then array['admin','production']
    when 'Ajuste' then array['admin']
  end;
  if permitidos is null then
    raise exception using errcode = '22023', message = 'Elige un tipo de movimiento válido.';
  end if;
  actor := workshop_private.fase3_autor(p_workshop, permitidos);
  if p_expected_stock is null or p_expected_stock < 0 or p_quantity is null or p_quantity = 0
     or (p_kind <> 'Ajuste' and p_quantity < 0) then
    raise exception using errcode = '22023', message = 'Revisa la cantidad y la existencia esperada.';
  end if;
  if p_kind = 'Ajuste' and nota is null then
    raise exception using errcode = '22023', message = 'Escribe el motivo del ajuste.';
  end if;
  if (p_kind = 'Venta' and p_unit_cents is null) or p_unit_cents < 0 then
    raise exception using errcode = '22023', message = 'Ingresa el precio unitario de la venta en centavos.';
  end if;
  if p_customer is not null and not exists (
    select 1 from public.customers c where c.workshop_id = p_workshop and c.id = p_customer
  ) then
    raise exception using errcode = '22023', message = 'Selecciona un cliente del taller.';
  end if;

  select g.stock into anterior from public.finished_garments g
    where g.workshop_id = p_workshop and g.id = p_item for update;
  if not found then
    raise exception using errcode = '22023', message = 'No se encontró la prenda del taller.';
  end if;
  if anterior <> p_expected_stock then
    raise exception using errcode = '40001', message = 'La existencia cambió. Actualiza la lista y vuelve a revisar el movimiento.';
  end if;
  cambio := case when p_kind = 'Venta' then -p_quantity else p_quantity end;
  posterior := anterior::bigint + cambio;
  if posterior < 0 or posterior > 2147483647 then
    raise exception using errcode = '22023', message = 'La cantidad dejaría la existencia fuera de rango.';
  end if;
  update public.finished_garments g set stock = posterior::integer
    where g.workshop_id = p_workshop and g.id = p_item;
  insert into public.finished_garment_movements (
    workshop_id,item_id,kind,quantity_delta,stock_before,stock_after,unit_price_cents,customer_id,note,created_by
  ) values (
    p_workshop,p_item,p_kind,cambio,anterior,posterior::integer,p_unit_cents,p_customer,nota,actor
  );
  return posterior::integer;
end;
$$;

create function public.set_workshop_price_list(
  p_workshop uuid, p_base_guayabera integer, p_base_guayamisa integer, p_base_filipina integer,
  p_long_sleeve integer, p_per_pleat integer, p_per_pocket integer, p_per_thousand_stitches integer,
  p_margin integer
)
returns void language sql security invoker set search_path = ''
as $$
  select workshop_private.set_price_list(
    p_workshop, p_base_guayabera, p_base_guayamisa, p_base_filipina, p_long_sleeve,
    p_per_pleat, p_per_pocket, p_per_thousand_stitches, p_margin
  );
$$;

create function public.get_workshop_quote_fabric_costs(
  p_workshop uuid
)
returns table(fabric_id uuid, cost_per_meter_cents integer) language sql stable security invoker set search_path = ''
as $$
  select * from workshop_private.quote_fabric_costs(
    p_workshop
  );
$$;

create function public.save_workshop_quote(
  p_workshop uuid, p_request uuid, p_customer uuid, p_prospect jsonb,
  p_garment jsonb, p_quantity integer, p_unit_cents integer, p_breakdown jsonb,
  p_valid_days integer
)
returns text language sql security invoker set search_path = ''
as $$
  select workshop_private.save_quote(
    p_workshop, p_request, p_customer, p_prospect, p_garment,
    p_quantity, p_unit_cents, p_breakdown, p_valid_days
  );
$$;

create function public.accept_workshop_quote(
  p_workshop uuid, p_quote_folio text, p_order_folio text
)
returns void language sql security invoker set search_path = ''
as $$
  select workshop_private.accept_quote(
    p_workshop, p_quote_folio, p_order_folio
  );
$$;

create function public.cancel_workshop_quote(
  p_workshop uuid, p_quote_folio text
)
returns void language sql security invoker set search_path = ''
as $$
  select workshop_private.cancel_quote(
    p_workshop, p_quote_folio
  );
$$;

create function public.create_workshop_finished_garment(
  p_workshop uuid, p_code text, p_garment text, p_size text,
  p_fabric uuid, p_collar text, p_sleeve text, p_design uuid,
  p_embroidery_note text, p_unit_cents integer, p_photo_path text
)
returns uuid language sql security invoker set search_path = ''
as $$
  select workshop_private.create_finished_garment(
    p_workshop, p_code, p_garment, p_size, p_fabric,
    p_collar, p_sleeve, p_design, p_embroidery_note, p_unit_cents,
    p_photo_path
  );
$$;

create function public.move_workshop_finished_stock(
  p_workshop uuid, p_item uuid, p_expected_stock integer, p_kind text,
  p_quantity integer, p_unit_cents integer, p_customer uuid, p_note text
)
returns integer language sql security invoker set search_path = ''
as $$
  select workshop_private.move_finished_stock(
    p_workshop, p_item, p_expected_stock, p_kind, p_quantity,
    p_unit_cents, p_customer, p_note
  );
$$;

revoke all on function workshop_private.fase3_autor(uuid,text[]), workshop_private.validar_prenda_cotizacion(uuid,jsonb)
  from public, anon, authenticated;

revoke all on function workshop_private.set_price_list(uuid,integer,integer,integer,integer,integer,integer,integer,integer),
  public.set_workshop_price_list(uuid,integer,integer,integer,integer,integer,integer,integer,integer)
  from public, anon, authenticated;
grant execute on function workshop_private.set_price_list(uuid,integer,integer,integer,integer,integer,integer,integer,integer),
  public.set_workshop_price_list(uuid,integer,integer,integer,integer,integer,integer,integer,integer)
  to authenticated;

revoke all on function workshop_private.quote_fabric_costs(uuid),
  public.get_workshop_quote_fabric_costs(uuid)
  from public, anon, authenticated;
grant execute on function workshop_private.quote_fabric_costs(uuid),
  public.get_workshop_quote_fabric_costs(uuid)
  to authenticated;

revoke all on function workshop_private.save_quote(uuid,uuid,uuid,jsonb,jsonb,integer,integer,jsonb,integer),
  public.save_workshop_quote(uuid,uuid,uuid,jsonb,jsonb,integer,integer,jsonb,integer)
  from public, anon, authenticated;
grant execute on function workshop_private.save_quote(uuid,uuid,uuid,jsonb,jsonb,integer,integer,jsonb,integer),
  public.save_workshop_quote(uuid,uuid,uuid,jsonb,jsonb,integer,integer,jsonb,integer)
  to authenticated;

revoke all on function workshop_private.accept_quote(uuid,text,text),
  public.accept_workshop_quote(uuid,text,text)
  from public, anon, authenticated;
grant execute on function workshop_private.accept_quote(uuid,text,text),
  public.accept_workshop_quote(uuid,text,text)
  to authenticated;

revoke all on function workshop_private.cancel_quote(uuid,text),
  public.cancel_workshop_quote(uuid,text)
  from public, anon, authenticated;
grant execute on function workshop_private.cancel_quote(uuid,text),
  public.cancel_workshop_quote(uuid,text)
  to authenticated;

revoke all on function workshop_private.create_finished_garment(uuid,text,text,text,uuid,text,text,uuid,text,integer,text),
  public.create_workshop_finished_garment(uuid,text,text,text,uuid,text,text,uuid,text,integer,text)
  from public, anon, authenticated;
grant execute on function workshop_private.create_finished_garment(uuid,text,text,text,uuid,text,text,uuid,text,integer,text),
  public.create_workshop_finished_garment(uuid,text,text,text,uuid,text,text,uuid,text,integer,text)
  to authenticated;

revoke all on function workshop_private.move_finished_stock(uuid,uuid,integer,text,integer,integer,uuid,text),
  public.move_workshop_finished_stock(uuid,uuid,integer,text,integer,integer,uuid,text)
  from public, anon, authenticated;
grant execute on function workshop_private.move_finished_stock(uuid,uuid,integer,text,integer,integer,uuid,text),
  public.move_workshop_finished_stock(uuid,uuid,integer,text,integer,integer,uuid,text)
  to authenticated;
