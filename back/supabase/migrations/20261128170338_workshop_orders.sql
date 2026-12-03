-- A7. Confirmación atómica y consulta de la ficha por folio.
create table workshop_private.order_requests (
  workshop_id uuid not null,
  order_id uuid not null,
  user_id uuid not null,
  payload jsonb not null,
  primary key (workshop_id, order_id),
  foreign key (workshop_id, order_id) references public.orders (workshop_id, id)
);

alter table workshop_private.order_requests enable row level security;
revoke all on workshop_private.order_requests from public, anon, authenticated;

create function workshop_private.confirm_order(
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
        'frontPleats','backPleats','pleatWidthCm','pleatGapCm','designId','threadId','placement'] <> '{}'::jsonb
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
    select e.name into pattern_name from public.embroidery_designs e where e.workshop_id = p_workshop and e.id = pattern;
    select t.name into thread_name from public.threads t where t.workshop_id = p_workshop and t.id = thread;
    if pattern_name is null or thread_name is null or coalesce(placement, '') not in ('front-left','front-right','back') then
      raise exception using errcode = '22023', message = 'Selecciona un diseño, un hilo y una ubicación válidos.';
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
    front_pleats, back_pleats, pleat_width_cm, pleat_gap_cm, embroidery_design_id, thread_id, embroidery_placement
  ) values (
    p_workshop, p_request, material, p_garment->>'garment', p_garment->>'size', quantity, p_unit_cents,
    p_garment->>'collar', p_garment->>'sleeve', pockets, front_count, back_count, pleat_width, pleat_gap, pattern, thread, placement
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
    ), approved_at);
  insert into workshop_private.order_requests (workshop_id, order_id, user_id, payload)
    values (p_workshop, p_request, actor, submitted);
  return new_folio;
exception
  when invalid_text_representation or numeric_value_out_of_range then
    raise exception using errcode = '22023', message = 'Revisa los identificadores, cantidades e importes del pedido.';
end;
$$;

create function public.confirm_workshop_order(
  p_workshop uuid, p_request uuid, p_customer uuid, p_garment jsonb,
  p_unit_cents integer, p_deposit_cents integer
)
returns text
language sql
security invoker
set search_path = ''
as $$
  select workshop_private.confirm_order(p_workshop, p_request, p_customer, p_garment, p_unit_cents, p_deposit_cents);
$$;

create function public.workshop_production(p_workshop uuid)
returns table (folio text, stage text, updated_at timestamptz, revision integer, snapshot jsonb, issued_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.snapshot->>'folio', p.stage, p.updated_at, s.revision, s.snapshot, s.issued_at
  from public.production_orders p
  join lateral (
    select t.revision, t.snapshot, t.issued_at
    from public.technical_sheets t
    where t.workshop_id = p.workshop_id and t.order_id = p.order_id
    order by t.revision desc
    limit 1
  ) s on true
  where p.workshop_id = p_workshop and s.snapshot->>'folio' is not null;
$$;

revoke all on function workshop_private.confirm_order(uuid, uuid, uuid, jsonb, integer, integer) from public, anon, authenticated;
revoke all on function public.confirm_workshop_order(uuid, uuid, uuid, jsonb, integer, integer) from public, anon, authenticated;
revoke all on function public.workshop_production(uuid) from public, anon, authenticated;
grant execute on function workshop_private.confirm_order(uuid, uuid, uuid, jsonb, integer, integer) to authenticated;
grant execute on function public.confirm_workshop_order(uuid, uuid, uuid, jsonb, integer, integer) to authenticated;
grant execute on function public.workshop_production(uuid) to authenticated;

-- Catálogo inicial de Xokbil. Los valores de existencias permanecen en cero hasta hacer el conteo del taller.
insert into public.fabrics (workshop_id, code, name)
select w.id, c.code, c.name from public.workshops w cross join (values
  ('linen-flame', 'Lino flamé'), ('cotton', 'Algodón blanco'), ('linen-natural', 'Lino natural')
) c(code, name) where w.slug = 'xokbil-studio'
on conflict (workshop_id, code) do nothing;

insert into public.threads (workshop_id, code, name)
select w.id, c.code, c.name from public.workshops w cross join (values
  ('blue', 'Azul'), ('ivory', 'Marfil'), ('green', 'Verde')
) c(code, name) where w.slug = 'xokbil-studio'
on conflict (workshop_id, code) do nothing;

insert into public.embroidery_designs (workshop_id, code, name)
select w.id, c.code, c.name from public.workshops w cross join (values
  ('hummingbird', 'Colibrí'), ('geometric', 'Greca geométrica')
) c(code, name) where w.slug = 'xokbil-studio'
on conflict (workshop_id, code) do nothing;

insert into public.garment_templates (workshop_id, code, name, fabric_id, embroidery_design_id, thread_id, configuration)
select w.id, 'classic-tekit', 'Clásica Tekit', f.id, e.id, t.id,
  '{"garment":"Guayabera tradicional","size":"40","quantity":2,"collar":"Camisero",
    "sleeve":"Larga","pockets":4,"frontPleats":10,"backPleats":10,"pleatWidthCm":0.3,
    "pleatGapCm":0.3,"embroideryPlacement":"front-left"}'::jsonb
from public.workshops w
join public.fabrics f on f.workshop_id = w.id and f.code = 'linen-flame'
join public.embroidery_designs e on e.workshop_id = w.id and e.code = 'hummingbird'
join public.threads t on t.workshop_id = w.id and t.code = 'blue'
where w.slug = 'xokbil-studio'
on conflict (workshop_id, code) do nothing;
