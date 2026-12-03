-- Fase 4. Punto de venta, compras, gastos, preferencias y reportes.
create table public.counter_sales (
  workshop_id uuid not null references public.workshops(id),
  id uuid not null,
  folio text not null check (folio ~ '^V-[0-9]{4}-[0-9]{3,18}$'),
  customer_id uuid,
  subtotal_cents bigint not null check (subtotal_cents between 0 and 9007199254740991),
  discount_cents bigint not null check (discount_cents between 0 and subtotal_cents),
  total_cents bigint generated always as (subtotal_cents - discount_cents) stored,
  status text not null default 'completed' check (status in ('completed','cancelled')),
  cancel_reason text,
  cancelled_by uuid references auth.users(id),
  cancelled_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (workshop_id,id),
  unique (workshop_id,folio),
  foreign key (workshop_id,customer_id) references public.customers(workshop_id,id),
  check (
    (status='completed' and cancel_reason is null and cancelled_at is null and cancelled_by is null)
    or (status='cancelled' and cancel_reason is not null and btrim(cancel_reason)<>'' and cancelled_at is not null and cancelled_by is not null)
  )
);

create table public.counter_sale_lines (
  workshop_id uuid not null,
  sale_id uuid not null,
  position smallint not null check (position between 1 and 50),
  item_id uuid not null,
  item_code text not null,
  garment text not null,
  size text not null,
  quantity integer not null check (quantity > 0),
  unit_price_cents integer not null check (unit_price_cents >= 0),
  line_total_cents bigint generated always as (quantity::bigint * unit_price_cents) stored,
  primary key (workshop_id,sale_id,position),
  unique (workshop_id,sale_id,item_id),
  foreign key (workshop_id,sale_id) references public.counter_sales(workshop_id,id),
  foreign key (workshop_id,item_id) references public.finished_garments(workshop_id,id)
);

create table public.counter_sale_payments (
  workshop_id uuid not null,
  sale_id uuid not null,
  position smallint not null check (position between 1 and 2),
  method text not null check (method in ('Efectivo','Tarjeta','Transferencia')),
  amount_cents bigint not null check (amount_cents between 1 and 9007199254740991),
  cash_received_cents bigint check (cash_received_cents between 1 and 9007199254740991),
  primary key (workshop_id,sale_id,position),
  foreign key (workshop_id,sale_id) references public.counter_sales(workshop_id,id),
  check ((method='Efectivo' and cash_received_cents is not null and cash_received_cents>=amount_cents)
    or (method<>'Efectivo' and cash_received_cents is null))
);

create table public.suppliers (
  workshop_id uuid not null references public.workshops(id),
  id uuid not null,
  name text not null check (btrim(name)<>'' and char_length(name)<=100),
  phone text check (phone ~ '^[0-9]{10}$'),
  email text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (workshop_id,id)
);

create table public.purchases (
  workshop_id uuid not null references public.workshops(id),
  id uuid not null,
  folio text not null check (folio ~ '^C-[0-9]{4}-[0-9]{3,18}$'),
  supplier_id uuid not null,
  note text,
  total_cents bigint not null check (total_cents between 0 and 9007199254740991),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (workshop_id,id),
  unique (workshop_id,folio),
  foreign key (workshop_id,supplier_id) references public.suppliers(workshop_id,id)
);

create table public.purchase_lines (
  workshop_id uuid not null,
  purchase_id uuid not null,
  position smallint not null check (position between 1 and 50),
  kind text not null check (kind in ('fabrics','threads')),
  item_id uuid not null,
  fabric_id uuid generated always as (case when kind='fabrics' then item_id end) stored,
  thread_id uuid generated always as (case when kind='threads' then item_id end) stored,
  item_code text not null,
  item_name text not null,
  quantity numeric(12,3) not null check (quantity > 0),
  unit_cost_cents integer not null check (unit_cost_cents >= 0),
  line_total_cents bigint generated always as (round(quantity * unit_cost_cents)::bigint) stored,
  primary key (workshop_id,purchase_id,position),
  unique (workshop_id,purchase_id,kind,item_id),
  foreign key (workshop_id,purchase_id) references public.purchases(workshop_id,id),
  foreign key (workshop_id,fabric_id) references public.fabrics(workshop_id,id),
  foreign key (workshop_id,thread_id) references public.threads(workshop_id,id),
  check (kind='fabrics' or (quantity=trunc(quantity) and quantity<=999999))
);

create table public.expenses (
  workshop_id uuid not null references public.workshops(id),
  id uuid not null,
  category text not null check (category in ('Renta','Luz y agua','Sueldos','Transporte','Mantenimiento','Insumos','Otro')),
  amount_cents bigint not null check (amount_cents between 1 and 9007199254740991),
  spent_on date not null check (isfinite(spent_on)),
  method text not null check (method in ('Efectivo','Tarjeta','Transferencia')),
  note text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (workshop_id,id),
  check (category<>'Otro' or (note is not null and btrim(note)<>''))
);

create table public.workshop_settings (
  workshop_id uuid primary key references public.workshops(id),
  address text,
  phone text check (phone ~ '^[0-9]{10}$'),
  email text,
  rfc text check (rfc ~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$'),
  ticket_footer text,
  default_quote_days smallint not null default 15 check (default_quote_days between 1 and 90),
  low_stock_fabric_m numeric(12,3) not null default 5 check (low_stock_fabric_m between 0 and 999999999.999),
  low_stock_thread_spools integer not null default 2 check (low_stock_thread_spools between 0 and 999999),
  low_stock_garments integer not null default 2 check (low_stock_garments >= 0),
  updated_by uuid not null references auth.users(id),
  updated_at timestamptz not null default now()
);

-- No existe una fecha de incorporación en las membresías previas.
alter table public.workshop_members add column joined_at timestamptz;
alter table public.workshop_members alter column joined_at set default now();

create table workshop_private.fase4_requests (
  workshop_id uuid not null references public.workshops(id),
  operation text not null,
  request_id uuid not null,
  actor uuid not null references auth.users(id),
  payload jsonb not null,
  result text not null,
  primary key (workshop_id,operation,request_id)
);
alter table workshop_private.fase4_requests enable row level security;
revoke all on workshop_private.fase4_requests from public, anon, authenticated;

create index counter_sales_date_idx on public.counter_sales(workshop_id,created_at);
create index counter_line_item_idx on public.counter_sale_lines(workshop_id,item_id);
create index counter_sales_customer_idx on public.counter_sales(workshop_id,customer_id);
create index purchases_date_idx on public.purchases(workshop_id,created_at);
create index purchases_supplier_idx on public.purchases(workshop_id,supplier_id);
create index purchase_lines_fabric_idx on public.purchase_lines(workshop_id,fabric_id);
create index purchase_lines_thread_idx on public.purchase_lines(workshop_id,thread_id);
create index expenses_date_idx on public.expenses(workshop_id,spent_on);

alter table public.counter_sales enable row level security;
revoke all on public.counter_sales from public, anon, authenticated;
grant select on public.counter_sales to authenticated;
grant select, insert, update, delete on public.counter_sales to service_role;
create policy counter_sales_read on public.counter_sales for select to authenticated
  using (workshop_id in (select workshop_private.workshop_ids(array['admin','counter'] )));

alter table public.counter_sale_lines enable row level security;
revoke all on public.counter_sale_lines from public, anon, authenticated;
grant select on public.counter_sale_lines to authenticated;
grant select, insert, update, delete on public.counter_sale_lines to service_role;
create policy counter_sale_lines_read on public.counter_sale_lines for select to authenticated
  using (workshop_id in (select workshop_private.workshop_ids(array['admin','counter'] )));

alter table public.counter_sale_payments enable row level security;
revoke all on public.counter_sale_payments from public, anon, authenticated;
grant select on public.counter_sale_payments to authenticated;
grant select, insert, update, delete on public.counter_sale_payments to service_role;
create policy counter_sale_payments_read on public.counter_sale_payments for select to authenticated
  using (workshop_id in (select workshop_private.workshop_ids(array['admin','counter'] )));

alter table public.suppliers enable row level security;
revoke all on public.suppliers from public, anon, authenticated;
grant select on public.suppliers to authenticated;
grant select, insert, update, delete on public.suppliers to service_role;
create policy suppliers_read on public.suppliers for select to authenticated
  using (workshop_id in (select workshop_private.workshop_ids(array['admin'] )));

alter table public.purchases enable row level security;
revoke all on public.purchases from public, anon, authenticated;
grant select on public.purchases to authenticated;
grant select, insert, update, delete on public.purchases to service_role;
create policy purchases_read on public.purchases for select to authenticated
  using (workshop_id in (select workshop_private.workshop_ids(array['admin'] )));

alter table public.purchase_lines enable row level security;
revoke all on public.purchase_lines from public, anon, authenticated;
grant select on public.purchase_lines to authenticated;
grant select, insert, update, delete on public.purchase_lines to service_role;
create policy purchase_lines_read on public.purchase_lines for select to authenticated
  using (workshop_id in (select workshop_private.workshop_ids(array['admin'] )));

alter table public.expenses enable row level security;
revoke all on public.expenses from public, anon, authenticated;
grant select on public.expenses to authenticated;
grant select, insert, update, delete on public.expenses to service_role;
create policy expenses_read on public.expenses for select to authenticated
  using (workshop_id in (select workshop_private.workshop_ids(array['admin'] )));

alter table public.workshop_settings enable row level security;
revoke all on public.workshop_settings from public, anon, authenticated;
grant select on public.workshop_settings to authenticated;
grant select, insert, update, delete on public.workshop_settings to service_role;
create policy workshop_settings_read on public.workshop_settings for select to authenticated
  using (workshop_id in (select workshop_private.workshop_ids(array['admin','counter','production'] )));

-- Auxiliares internos. Sus llamadas ocurren dentro de una función que comprueba el rol.
create function workshop_private.f4_start_request(
  p_shop uuid,p_operation text,p_request uuid,p_actor uuid,p_payload jsonb
)
returns text language plpgsql security invoker set search_path = ''
as $$
declare
  previous workshop_private.fase4_requests%rowtype;
begin
  if p_request is null then
    raise exception using errcode='22023', message='Falta el identificador de la solicitud.';
  end if;
  -- También serializa la asignación de folios de un taller.
  perform 1 from public.workshops w where w.id=p_shop for update;
  select r.* into previous from workshop_private.fase4_requests r
    where r.workshop_id=p_shop and r.operation=p_operation and r.request_id=p_request;
  if not found then return null; end if;
  if previous.actor is distinct from p_actor or previous.payload is distinct from p_payload then
    raise exception using errcode='22023', message='La solicitud ya se utilizó con otros datos.';
  end if;
  return previous.result;
end;
$$;

create function workshop_private.f4_finish_request(
  p_shop uuid,p_operation text,p_request uuid,p_actor uuid,p_payload jsonb,p_result text
)
returns void language sql security invoker set search_path = ''
as $$
  insert into workshop_private.fase4_requests(workshop_id,operation,request_id,actor,payload,result)
  values(p_shop,p_operation,p_request,p_actor,p_payload,p_result);
$$;

create function workshop_private.f4_folio(p_shop uuid,p_kind text)
returns text language plpgsql security invoker set search_path = ''
as $$
declare
  prefix text := p_kind || '-' || extract(year from now() at time zone 'America/Merida')::text || '-';
  next_number bigint;
begin
  if p_kind='V' then
    select coalesce(max(substring(s.folio from length(prefix)+1)::bigint),0)+1 into next_number
      from public.counter_sales s where s.workshop_id=p_shop and s.folio like prefix||'%';
  elsif p_kind='C' then
    select coalesce(max(substring(p.folio from length(prefix)+1)::bigint),0)+1 into next_number
      from public.purchases p where p.workshop_id=p_shop and p.folio like prefix||'%';
  else
    raise exception using errcode='22023', message='Tipo de folio desconocido.';
  end if;
  return prefix||lpad(next_number::text,greatest(3,length(next_number::text)),'0');
end;
$$;

create function workshop_private.register_sale(
  p_workshop uuid,p_request uuid,p_customer uuid,p_lines jsonb,p_discount_cents bigint,p_payments jsonb
)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := workshop_private.fase3_autor(p_workshop,array['admin','counter']);
  payload jsonb := jsonb_build_object('customer',p_customer,'lines',p_lines,'discount',p_discount_cents,'payments',p_payments);
  replay text;
  new_folio text;
  line jsonb;
  pay jsonb;
  material public.finished_garments%rowtype;
  item uuid;
  seen uuid[] := array[]::uuid[];
  qty integer;
  unit_cents integer;
  expected integer;
  subtotal numeric := 0;
  total bigint;
  paid numeric := 0;
  received bigint;
  amount bigint;
  method_name text;
  entry record;
begin
  replay := workshop_private.f4_start_request(p_workshop,'sale',p_request,actor,payload);
  if replay is not null then return replay; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_typeof(p_payments) is distinct from 'array'
     or p_discount_cents is null or p_discount_cents<0 then
    raise exception using errcode='22023', message='Completa las líneas, el descuento y los pagos de la venta.';
  end if;
  if jsonb_array_length(p_lines) not between 1 and 50 or jsonb_array_length(p_payments)>2 then
    raise exception using errcode='22023', message='La venta admite 1 a 50 prendas distintas y hasta 2 pagos.';
  end if;
  if p_customer is not null and not exists (select 1 from public.customers c where c.workshop_id=p_workshop and c.id=p_customer) then
    raise exception using errcode='22023', message='Selecciona un cliente del taller.';
  end if;
  for line in select e.value from jsonb_array_elements(p_lines) e loop
    if jsonb_typeof(line) is distinct from 'object' then
      raise exception using errcode='22023', message='Revisa la línea de venta.';
    end if;
    if line-array['itemId','quantity','unitCents','expectedStock']<>'{}'::jsonb
       or jsonb_typeof(line->'itemId') is distinct from 'string'
       or jsonb_typeof(line->'quantity') is distinct from 'number'
       or jsonb_typeof(line->'unitCents') is distinct from 'number'
       or jsonb_typeof(line->'expectedStock') is distinct from 'number'
       or coalesce(line->>'quantity','') !~ '^[1-9][0-9]*$'
       or coalesce(line->>'unitCents','') !~ '^[0-9]+$'
       or coalesce(line->>'expectedStock','') !~ '^[0-9]+$' then
      raise exception using errcode='22023', message='Revisa la prenda, la cantidad, el precio y la existencia esperada.';
    end if;
    item := (line->>'itemId')::uuid;
    if item=any(seen) then
      raise exception using errcode='22023', message='Agrupa cada prenda en una única línea.';
    end if;
    seen := array_append(seen,item);
  end loop;

  -- Todos los bloqueos del carrito se toman en el mismo orden de UUID antes de escribir.
  for line in select e.value from jsonb_array_elements(p_lines) e order by (e.value->>'itemId')::uuid loop
    item := (line->>'itemId')::uuid;
    qty := (line->>'quantity')::integer;
    unit_cents := (line->>'unitCents')::integer;
    expected := (line->>'expectedStock')::integer;
    select g.* into material from public.finished_garments g
      where g.workshop_id=p_workshop and g.id=item for update;
    if not found then raise exception using errcode='22023', message='Hay una prenda que no pertenece al taller.'; end if;
    if material.stock<>expected then
      raise exception using errcode='22023', message='La existencia cambió. Actualiza el carrito y confirma la cantidad.';
    end if;
    if qty>material.stock then raise exception using errcode='22023', message='La venta supera la existencia disponible.'; end if;
    subtotal := subtotal + qty::numeric*unit_cents;
  end loop;
  if subtotal>9007199254740991 or p_discount_cents>subtotal then
    raise exception using errcode='22023', message='El subtotal o el descuento supera el importe permitido.';
  end if;
  total := subtotal::bigint-p_discount_cents;

  for pay in select e.value from jsonb_array_elements(p_payments) e loop
    if jsonb_typeof(pay) is distinct from 'object' then
      raise exception using errcode='22023', message='Revisa el pago.';
    end if;
    if pay-array['method','amountCents','cashReceivedCents']<>'{}'::jsonb
       or coalesce(pay->>'method','') not in ('Efectivo','Tarjeta','Transferencia')
       or jsonb_typeof(pay->'amountCents') is distinct from 'number'
       or coalesce(pay->>'amountCents','') !~ '^[1-9][0-9]*$' then
      raise exception using errcode='22023', message='Elige un método y un importe de pago positivo.';
    end if;
    amount := (pay->>'amountCents')::bigint;
    if amount>9007199254740991 then raise exception using errcode='22023', message='El importe de pago es demasiado grande.'; end if;
    method_name := pay->>'method';
    if method_name='Efectivo' then
      if jsonb_typeof(pay->'cashReceivedCents') is distinct from 'number'
         or coalesce(pay->>'cashReceivedCents','') !~ '^[0-9]+$' then
        raise exception using errcode='22023', message='Captura el efectivo recibido.';
      end if;
      received := (pay->>'cashReceivedCents')::bigint;
      if received<amount or received>9007199254740991 then
        raise exception using errcode='22023', message='El efectivo recibido debe cubrir su parte del pago.';
      end if;
    elsif pay ? 'cashReceivedCents' and pay->'cashReceivedCents'<>'null'::jsonb then
      raise exception using errcode='22023', message='El efectivo recibido corresponde solo al método Efectivo.';
    end if;
    paid := paid+amount;
  end loop;
  if paid<>total then raise exception using errcode='22023', message='La suma de los pagos debe coincidir con el total.'; end if;

  new_folio := workshop_private.f4_folio(p_workshop,'V');
  insert into public.counter_sales(workshop_id,id,folio,customer_id,subtotal_cents,discount_cents,created_by)
    values(p_workshop,p_request,new_folio,p_customer,subtotal::bigint,p_discount_cents,actor);
  for entry in
    select e.value as data,e.pos from jsonb_array_elements(p_lines) with ordinality e(value,pos)
      order by (e.value->>'itemId')::uuid
  loop
    line := entry.data;
    item := (line->>'itemId')::uuid;
    qty := (line->>'quantity')::integer;
    unit_cents := (line->>'unitCents')::integer;
    expected := (line->>'expectedStock')::integer;
    select g.* into strict material from public.finished_garments g where g.workshop_id=p_workshop and g.id=item;
    insert into public.counter_sale_lines(workshop_id,sale_id,position,item_id,item_code,garment,size,quantity,unit_price_cents)
      values(p_workshop,p_request,entry.pos,item,material.code,material.garment,material.size,qty,unit_cents);
    perform workshop_private.move_finished_stock(p_workshop,item,expected,'Venta',qty,unit_cents,p_customer,'Venta '||new_folio);
  end loop;
  insert into public.counter_sale_payments(workshop_id,sale_id,position,method,amount_cents,cash_received_cents)
    select p_workshop,p_request,e.pos,e.value->>'method',(e.value->>'amountCents')::bigint,
      (e.value->>'cashReceivedCents')::bigint
    from jsonb_array_elements(p_payments) with ordinality e(value,pos);
  perform workshop_private.f4_finish_request(p_workshop,'sale',p_request,actor,payload,new_folio);
  return new_folio;
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception using errcode='22023', message='Revisa los identificadores, las cantidades y los importes de la venta.';
end;
$$;

create function workshop_private.cancel_sale(p_workshop uuid,p_folio text,p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := workshop_private.fase3_autor(p_workshop,array['admin']);
  sale public.counter_sales%rowtype;
  line record;
  stock_now integer;
  reason text := nullif(btrim(p_reason),'');
begin
  if reason is null or char_length(reason)>200 then raise exception using errcode='22023', message='Escribe un motivo de cancelación de hasta 200 caracteres.'; end if;
  select s.* into sale from public.counter_sales s where s.workshop_id=p_workshop and s.folio=p_folio for update;
  if not found then raise exception using errcode='22023', message='No se encontró la venta del taller.'; end if;
  if sale.status<>'completed' then raise exception using errcode='22023', message='La venta ya está cancelada.'; end if;
  for line in select l.* from public.counter_sale_lines l
    where l.workshop_id=p_workshop and l.sale_id=sale.id order by l.item_id
  loop
    select g.stock into strict stock_now from public.finished_garments g
      where g.workshop_id=p_workshop and g.id=line.item_id for update;
    perform workshop_private.move_finished_stock(p_workshop,line.item_id,stock_now,'Devolución',line.quantity,
      null,sale.customer_id,'Cancelación '||sale.folio);
  end loop;
  update public.counter_sales s set status='cancelled',cancel_reason=reason,cancelled_by=actor,cancelled_at=clock_timestamp()
    where s.workshop_id=p_workshop and s.id=sale.id;
end;
$$;

create function workshop_private.save_supplier(
  p_workshop uuid,p_request uuid,p_supplier uuid,p_name text,p_phone text,p_email text,p_notes text,p_active boolean
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := workshop_private.fase3_autor(p_workshop,array['admin']);
  clean_name text := nullif(btrim(p_name),'');
  phone_clean text := nullif(btrim(p_phone),'');
  email_clean text := nullif(btrim(p_email),'');
  notes_clean text := nullif(btrim(p_notes),'');
  payload jsonb := jsonb_build_array(p_supplier,clean_name,phone_clean,email_clean,notes_clean,p_active);
  replay text;
  result uuid := coalesce(p_supplier,p_request);
begin
  replay := workshop_private.f4_start_request(p_workshop,'supplier',p_request,actor,payload);
  if replay is not null then return replay::uuid; end if;
  if clean_name is null or char_length(clean_name)>100 or p_active is null
     or (phone_clean is not null and phone_clean !~ '^[0-9]{10}$')
     or (email_clean is not null and email_clean !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
    raise exception using errcode='22023', message='Revisa el nombre, teléfono y correo del proveedor.';
  end if;
  if p_supplier is null then
    insert into public.suppliers(workshop_id,id,name,phone,email,notes,active)
      values(p_workshop,result,clean_name,phone_clean,email_clean,notes_clean,p_active);
  else
    update public.suppliers s set name=clean_name,phone=phone_clean,email=email_clean,notes=notes_clean,active=p_active
      where s.workshop_id=p_workshop and s.id=p_supplier;
    if not found then raise exception using errcode='22023', message='No se encontró el proveedor del taller.'; end if;
  end if;
  perform workshop_private.f4_finish_request(p_workshop,'supplier',p_request,actor,payload,result::text);
  return result;
end;
$$;

create function workshop_private.register_purchase(
  p_workshop uuid,p_request uuid,p_supplier uuid,p_lines jsonb,p_note text
)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := workshop_private.fase3_autor(p_workshop,array['admin']);
  notes text := nullif(btrim(p_note),'');
  payload jsonb := jsonb_build_object('supplier',p_supplier,'lines',p_lines,'note',notes);
  replay text;
  new_folio text;
  line jsonb;
  kind_name text;
  item uuid;
  seen text[] := array[]::text[];
  qty numeric;
  unit_cents integer;
  stock_now numeric;
  material_name text;
  material_code text;
  total numeric := 0;
  entry record;
begin
  replay := workshop_private.f4_start_request(p_workshop,'purchase',p_request,actor,payload);
  if replay is not null then return replay; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception using errcode='22023', message='Agrega las líneas de compra.';
  end if;
  if jsonb_array_length(p_lines) not between 1 and 50 or (notes is not null and char_length(notes)>200) then
    raise exception using errcode='22023', message='Captura de 1 a 50 materiales y una nota de hasta 200 caracteres.';
  end if;
  if not exists (select 1 from public.suppliers s where s.workshop_id=p_workshop and s.id=p_supplier and s.active) then
    raise exception using errcode='22023', message='Selecciona un proveedor activo del taller.';
  end if;
  for line in select e.value from jsonb_array_elements(p_lines) e loop
    if jsonb_typeof(line) is distinct from 'object' then raise exception using errcode='22023', message='Revisa la línea de compra.'; end if;
    if line-array['kind','itemId','quantity','unitCents']<>'{}'::jsonb
      or coalesce(line->>'kind','') not in ('fabrics','threads')
      or jsonb_typeof(line->'itemId') is distinct from 'string'
      or jsonb_typeof(line->'quantity') is distinct from 'number'
      or jsonb_typeof(line->'unitCents') is distinct from 'number'
      or coalesce(line->>'unitCents','') !~ '^[0-9]+$' then
      raise exception using errcode='22023', message='Revisa el material, la cantidad y el costo unitario.';
    end if;
    item := (line->>'itemId')::uuid;
    kind_name := line->>'kind';
    qty := (line->>'quantity')::numeric;
    if qty<=0 or qty>999999999.999 or qty<>round(qty,3)
       or (kind_name='threads' and (qty<>trunc(qty) or qty>999999)) then
      raise exception using errcode='22023', message='Usa hasta tres decimales en metros o una cantidad entera de carretes.';
    end if;
    if (kind_name||':'||item::text)=any(seen) then
      raise exception using errcode='22023', message='Agrupa cada material en una única línea de compra.';
    end if;
    seen := array_append(seen,kind_name||':'||item::text);
  end loop;
  -- Bloqueo ordenado antes de aplicar los cambios.
  for line in select e.value from jsonb_array_elements(p_lines) e order by e.value->>'kind',(e.value->>'itemId')::uuid loop
    item := (line->>'itemId')::uuid;
    kind_name := line->>'kind';
    qty := (line->>'quantity')::numeric;
    unit_cents := (line->>'unitCents')::integer;
    if kind_name='fabrics' then
      select f.stock_meters into stock_now from public.fabrics f where f.workshop_id=p_workshop and f.id=item for update;
    else
      select t.stock_spools into stock_now from public.threads t where t.workshop_id=p_workshop and t.id=item for update;
    end if;
    if not found then raise exception using errcode='22023', message='Hay un material que no pertenece al taller.'; end if;
    if (kind_name='fabrics' and stock_now+qty>999999999.999)
       or (kind_name='threads' and stock_now+qty>999999) then
      raise exception using errcode='22023', message='La compra supera la existencia máxima del material.';
    end if;
    total := total+round(qty*unit_cents);
  end loop;
  if total>9007199254740991 then raise exception using errcode='22023', message='El total de compra supera el importe permitido.'; end if;
  new_folio := workshop_private.f4_folio(p_workshop,'C');
  insert into public.purchases(workshop_id,id,folio,supplier_id,note,total_cents,created_by)
    values(p_workshop,p_request,new_folio,p_supplier,notes,total::bigint,actor);
  for entry in
    select e.value as data,e.pos from jsonb_array_elements(p_lines) with ordinality e(value,pos)
      order by e.value->>'kind',(e.value->>'itemId')::uuid
  loop
    line := entry.data;
    kind_name := line->>'kind';
    item := (line->>'itemId')::uuid;
    qty := (line->>'quantity')::numeric;
    unit_cents := (line->>'unitCents')::integer;
    if kind_name='fabrics' then
      select f.stock_meters,f.name,f.code into strict stock_now,material_name,material_code from public.fabrics f
        where f.workshop_id=p_workshop and f.id=item;
    else
      select t.stock_spools,t.name,t.code into strict stock_now,material_name,material_code from public.threads t
        where t.workshop_id=p_workshop and t.id=item;
    end if;
    -- Reutiliza el mismo ajuste de inventario del proyecto, incluido actor, correo y fecha.
    perform workshop_private.correct_stock(p_workshop,kind_name,item,material_name,stock_now,
      material_name,stock_now+qty,'Compra recibida','Compra '||new_folio);
    if kind_name='fabrics' then
      update public.fabrics f set cost_per_meter_cents=unit_cents where f.workshop_id=p_workshop and f.id=item;
    end if;
    insert into public.purchase_lines(workshop_id,purchase_id,position,kind,item_id,item_code,item_name,quantity,unit_cost_cents)
      values(p_workshop,p_request,entry.pos,kind_name,item,material_code,material_name,qty,unit_cents);
  end loop;
  perform workshop_private.f4_finish_request(p_workshop,'purchase',p_request,actor,payload,new_folio);
  return new_folio;
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception using errcode='22023', message='Revisa las cantidades, los identificadores y los costos de compra.';
end;
$$;

create function workshop_private.record_expense(
  p_workshop uuid,p_request uuid,p_category text,p_amount_cents bigint,p_spent_on date,p_method text,p_note text
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := workshop_private.fase3_autor(p_workshop,array['admin']);
  notes text := nullif(btrim(p_note),'');
  payload jsonb := jsonb_build_array(p_category,p_amount_cents,p_spent_on,p_method,notes);
  replay text;
begin
  replay := workshop_private.f4_start_request(p_workshop,'expense',p_request,actor,payload);
  if replay is not null then return replay::uuid; end if;
  if coalesce(p_category,'') not in ('Renta','Luz y agua','Sueldos','Transporte','Mantenimiento','Insumos','Otro')
     or p_amount_cents is null or p_amount_cents not between 1 and 9007199254740991
     or p_spent_on is null or not isfinite(p_spent_on)
     or coalesce(p_method,'') not in ('Efectivo','Tarjeta','Transferencia')
     or (p_category='Otro' and notes is null) then
    raise exception using errcode='22023', message='Revisa categoría, importe, fecha y método. Otro requiere una nota.';
  end if;
  insert into public.expenses(workshop_id,id,category,amount_cents,spent_on,method,note,created_by)
    values(p_workshop,p_request,p_category,p_amount_cents,p_spent_on,p_method,notes,actor);
  perform workshop_private.f4_finish_request(p_workshop,'expense',p_request,actor,payload,p_request::text);
  return p_request;
end;
$$;

create function workshop_private.delete_expense(p_workshop uuid,p_request uuid,p_expense uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := workshop_private.fase3_autor(p_workshop,array['admin']);
  payload jsonb := jsonb_build_object('expense',p_expense);
  replay text;
begin
  replay := workshop_private.f4_start_request(p_workshop,'delete-expense',p_request,actor,payload);
  if replay is not null then return; end if;
  delete from public.expenses e where e.workshop_id=p_workshop and e.id=p_expense;
  if not found then raise exception using errcode='22023', message='No se encontró el gasto del taller.'; end if;
  perform workshop_private.f4_finish_request(p_workshop,'delete-expense',p_request,actor,payload,'deleted');
end;
$$;

create function workshop_private.set_settings(
  p_workshop uuid,p_request uuid,p_address text,p_phone text,p_email text,p_rfc text,p_ticket_footer text,
  p_default_quote_days integer,p_low_stock_fabric_m numeric,p_low_stock_thread_spools integer,p_low_stock_garments integer
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := workshop_private.fase3_autor(p_workshop,array['admin']);
  address_clean text := nullif(btrim(p_address),'');
  phone_clean text := nullif(btrim(p_phone),'');
  email_clean text := nullif(btrim(p_email),'');
  rfc_clean text := nullif(upper(btrim(p_rfc)),'');
  footer_clean text := nullif(btrim(p_ticket_footer),'');
  payload jsonb := jsonb_build_array(address_clean,phone_clean,email_clean,rfc_clean,footer_clean,
    p_default_quote_days,p_low_stock_fabric_m,p_low_stock_thread_spools,p_low_stock_garments);
  replay text;
begin
  replay := workshop_private.f4_start_request(p_workshop,'settings',p_request,actor,payload);
  if replay is not null then return; end if;
  if (phone_clean is not null and phone_clean !~ '^[0-9]{10}$')
     or (email_clean is not null and email_clean !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
     or (rfc_clean is not null and rfc_clean !~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$')
     or p_default_quote_days is null or p_default_quote_days not between 1 and 90
     or p_low_stock_fabric_m is null or p_low_stock_fabric_m not between 0 and 999999999.999
     or p_low_stock_fabric_m<>round(p_low_stock_fabric_m,3)
     or p_low_stock_thread_spools is null or p_low_stock_thread_spools not between 0 and 999999
     or p_low_stock_garments is null or p_low_stock_garments<0 then
    raise exception using errcode='22023', message='Revisa los datos del taller, los días de vigencia y los mínimos de existencia.';
  end if;
  insert into public.workshop_settings(workshop_id,address,phone,email,rfc,ticket_footer,default_quote_days,
    low_stock_fabric_m,low_stock_thread_spools,low_stock_garments,updated_by,updated_at)
  values(p_workshop,address_clean,phone_clean,email_clean,rfc_clean,footer_clean,p_default_quote_days,
    p_low_stock_fabric_m,p_low_stock_thread_spools,p_low_stock_garments,actor,clock_timestamp())
  on conflict(workshop_id) do update set
    address=excluded.address,phone=excluded.phone,email=excluded.email,rfc=excluded.rfc,ticket_footer=excluded.ticket_footer,
    default_quote_days=excluded.default_quote_days,low_stock_fabric_m=excluded.low_stock_fabric_m,
    low_stock_thread_spools=excluded.low_stock_thread_spools,low_stock_garments=excluded.low_stock_garments,
    updated_by=excluded.updated_by,updated_at=excluded.updated_at;
  perform workshop_private.f4_finish_request(p_workshop,'settings',p_request,actor,payload,'saved');
end;
$$;

create function workshop_private.get_team(p_workshop uuid)
returns table(user_id uuid,email text,role text,joined_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform workshop_private.fase3_autor(p_workshop,array['admin']);
  return query select m.user_id,u.email::text,m.role,m.joined_at
    from public.workshop_members m join auth.users u on u.id=m.user_id
    where m.workshop_id=p_workshop order by u.email,m.user_id;
end;
$$;

create function workshop_private.get_report(p_workshop uuid,p_from date,p_to date)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  result jsonb;
  from_ts timestamptz;
  until_ts timestamptz;
begin
  perform workshop_private.fase3_autor(p_workshop,array['admin']);
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
     or p_to<p_from or p_to-p_from>365 then
    raise exception using errcode='22023',message='Elige un periodo de hasta 366 días.';
  end if;
  from_ts := p_from::timestamp at time zone 'America/Merida';
  until_ts := (p_to+1)::timestamp at time zone 'America/Merida';

  with days as (
    select p_from+d.n as day from generate_series(0,p_to-p_from) d(n)
  ), sales as (
    select s.id,s.total_cents,s.created_at from public.counter_sales s
    where s.workshop_id=p_workshop and s.status='completed' and s.created_at>=from_ts and s.created_at<until_ts
  ), order_receipts as (
    select (p.paid_at at time zone 'America/Merida')::date as day,p.amount_cents
    from public.payments p join public.orders o on o.workshop_id=p.workshop_id and o.id=p.order_id
    where p.workshop_id=p_workshop and o.status='confirmed' and p.paid_at>=from_ts and p.paid_at<until_ts
  ), sale_receipts as (
    select (s.created_at at time zone 'America/Merida')::date as day,p.method,p.amount_cents
    from sales s join public.counter_sale_payments p on p.workshop_id=p_workshop and p.sale_id=s.id
  ), receipts as (
    select r.day,'Abonos y anticipos'::text as method,r.amount_cents::numeric as cents from order_receipts r
    union all
    select r.day,r.method,r.amount_cents::numeric from sale_receipts r
  ), daily as (
    select d.day,coalesce(sum(r.cents),0) as total,
      coalesce(sum(r.cents) filter(where r.method='Abonos y anticipos'),0) as order_payments,
      coalesce(sum(r.cents) filter(where r.method='Efectivo'),0) as cash,
      coalesce(sum(r.cents) filter(where r.method='Tarjeta'),0) as card,
      coalesce(sum(r.cents) filter(where r.method='Transferencia'),0) as transfer
    from days d left join receipts r on r.day=d.day group by d.day
  ), garment_sales as (
    select l.garment,sum(l.quantity::bigint) as pieces from public.counter_sale_lines l
    join sales s on s.id=l.sale_id where l.workshop_id=p_workshop group by l.garment
  ), eligible_orders as (
    select o.id,o.customer_id,o.confirmed_at from public.orders o
    where o.workshop_id=p_workshop and o.status='confirmed' and o.confirmed_at<until_ts
  ), period_orders as (
    select o.* from eligible_orders o where o.confirmed_at>=from_ts
  ), order_values as (
    select g.order_id,sum(g.quantity::numeric*g.unit_price_cents) as cents
    from public.order_garments g join eligible_orders o on o.id=g.order_id
    where g.workshop_id=p_workshop group by g.order_id
  ), payment_values as (
    select p.order_id,sum(p.amount_cents::numeric) as cents from public.payments p join eligible_orders o on o.id=p.order_id
    where p.workshop_id=p_workshop and p.paid_at<until_ts group by p.order_id
  ), balances as (
    select greatest(0,coalesce(v.cents,0)-coalesce(p.cents,0)) as due,
      p_to-(o.confirmed_at at time zone 'America/Merida')::date as age
    from eligible_orders o left join order_values v on v.order_id=o.id left join payment_values p on p.order_id=o.id
  ), stage_names as (
    select * from (values (1,'pending'),(2,'cutting'),(3,'embroidery'),(4,'assembly'),(5,'ready'),(6,'delivered')) v(pos,stage)
  ), stages as (
    select s.pos,s.stage,count(p.id) as count from stage_names s
    left join (
      select po.id,po.stage from public.production_orders po join public.orders o
        on o.workshop_id=po.workshop_id and o.id=po.order_id
      where po.workshop_id=p_workshop and o.status='confirmed'
    ) p on p.stage=s.stage group by s.pos,s.stage
  ), design_orders as (
    select g.order_id,g.embroidery_design_id as design_id from public.order_garments g
      join period_orders o on o.id=g.order_id
      where g.workshop_id=p_workshop and g.embroidery_design_id is not null
    union
    select g.order_id,e.design_id from public.order_garment_embroideries e
      join public.order_garments g on g.workshop_id=e.workshop_id and g.id=e.order_garment_id
      join period_orders o on o.id=g.order_id
      where e.workshop_id=p_workshop
  ), top_designs as (
    select d.id,d.name,count(*) as orders from design_orders l
      join public.embroidery_designs d on d.workshop_id=p_workshop and d.id=l.design_id
      group by d.id,d.name order by count(*) desc,d.name,d.id limit 5
  ), purchase_categories as (
    select l.kind,sum(l.line_total_cents::numeric) as cents
      from public.purchase_lines l join public.purchases p on p.workshop_id=l.workshop_id and p.id=l.purchase_id
      where l.workshop_id=p_workshop and p.created_at>=from_ts and p.created_at<until_ts group by l.kind
  ), expense_categories as (
    select e.category,sum(e.amount_cents::numeric) as cents from public.expenses e
      where e.workshop_id=p_workshop and e.spent_on between p_from and p_to group by e.category
  ), totals as (
    select (select coalesce(sum(d.total),0) from daily d) as income,
      (select coalesce(sum(s.total_cents::numeric),0) from sales s) as sales,
      (select coalesce(sum(p.cents),0) from purchase_categories p) as purchases,
      (select coalesce(sum(e.cents),0) from expense_categories e) as expenses
  )
  select jsonb_build_object(
    'from',p_from,'to',p_to,
    'incomeCents',t.income,'counterSalesCents',t.sales,'purchasesCents',t.purchases,'expensesCents',t.expenses,
    'profitApproxCents',t.income-t.purchases-t.expenses,
    'counterSaleCount',(select count(*) from sales),
    'averageTicketCents',(select coalesce(round(avg(s.total_cents::numeric)),0) from sales s),
    'dailyIncome',coalesce((select jsonb_agg(jsonb_build_object('date',d.day,'totalCents',d.total,
      'orderPaymentsCents',d.order_payments,'cashCents',d.cash,'cardCents',d.card,'transferCents',d.transfer) order by d.day) from daily d),'[]'::jsonb),
    'piecesByGarment',coalesce((select jsonb_agg(jsonb_build_object('garment',g.garment,'pieces',g.pieces) order by g.garment) from garment_sales g),'[]'::jsonb),
    'confirmedOrders',jsonb_build_object('count',(select count(*) from period_orders),
      'amountCents',(select coalesce(sum(v.cents),0) from order_values v join period_orders o on o.id=v.order_id)),
    'ordersByStage',coalesce((select jsonb_agg(jsonb_build_object('stage',s.stage,'count',s.count) order by s.pos) from stages s),'[]'::jsonb),
    'topDesigns',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'name',d.name,'orders',d.orders) order by d.orders desc,d.name,d.id) from top_designs d),'[]'::jsonb),
    'purchasesByCategory',coalesce((select jsonb_agg(jsonb_build_object('category',p.kind,'amountCents',p.cents) order by p.kind) from purchase_categories p),'[]'::jsonb),
    'expensesByCategory',coalesce((select jsonb_agg(jsonb_build_object('category',e.category,'amountCents',e.cents) order by e.category) from expense_categories e),'[]'::jsonb),
    'receivables',jsonb_build_object(
      'days0to15',coalesce((select sum(b.due) from balances b where b.age between 0 and 15),0),
      'days16to30',coalesce((select sum(b.due) from balances b where b.age between 16 and 30),0),
      'daysOver30',coalesce((select sum(b.due) from balances b where b.age>30),0),
      'totalCents',coalesce((select sum(b.due) from balances b),0))
  ) into result from totals t;
  return result;
end;
$$;

create function public.register_workshop_sale(
  p_workshop uuid, p_request uuid, p_customer uuid, p_lines jsonb,
  p_discount_cents bigint, p_payments jsonb
)
returns text language sql security invoker set search_path = ''
as $$
  select workshop_private.register_sale(p_workshop,p_request,p_customer,p_lines,p_discount_cents,p_payments);
$$;

create function public.cancel_workshop_sale(
  p_workshop uuid, p_folio text, p_reason text
)
returns void language sql security invoker set search_path = ''
as $$
  select workshop_private.cancel_sale(p_workshop,p_folio,p_reason);
$$;

create function public.save_workshop_supplier(
  p_workshop uuid, p_request uuid, p_supplier uuid, p_name text,
  p_phone text, p_email text, p_notes text, p_active boolean
)
returns uuid language sql security invoker set search_path = ''
as $$
  select workshop_private.save_supplier(p_workshop,p_request,p_supplier,p_name,p_phone,p_email,p_notes,p_active);
$$;

create function public.register_workshop_purchase(
  p_workshop uuid, p_request uuid, p_supplier uuid, p_lines jsonb,
  p_note text
)
returns text language sql security invoker set search_path = ''
as $$
  select workshop_private.register_purchase(p_workshop,p_request,p_supplier,p_lines,p_note);
$$;

create function public.record_workshop_expense(
  p_workshop uuid, p_request uuid, p_category text, p_amount_cents bigint,
  p_spent_on date, p_method text, p_note text
)
returns uuid language sql security invoker set search_path = ''
as $$
  select workshop_private.record_expense(p_workshop,p_request,p_category,p_amount_cents,p_spent_on,p_method,p_note);
$$;

create function public.delete_workshop_expense(
  p_workshop uuid, p_request uuid, p_expense uuid
)
returns void language sql security invoker set search_path = ''
as $$
  select workshop_private.delete_expense(p_workshop,p_request,p_expense);
$$;

create function public.set_workshop_settings(
  p_workshop uuid, p_request uuid, p_address text, p_phone text,
  p_email text, p_rfc text, p_ticket_footer text, p_default_quote_days integer,
  p_low_stock_fabric_m numeric, p_low_stock_thread_spools integer, p_low_stock_garments integer
)
returns void language sql security invoker set search_path = ''
as $$
  select workshop_private.set_settings(p_workshop,p_request,p_address,p_phone,p_email,p_rfc,p_ticket_footer,p_default_quote_days,p_low_stock_fabric_m,p_low_stock_thread_spools,p_low_stock_garments);
$$;

create function public.workshop_team(
  p_workshop uuid
)
returns table(user_id uuid,email text,role text,joined_at timestamptz) language sql stable security invoker set search_path = ''
as $$
  select * from workshop_private.get_team(p_workshop);
$$;

create function public.workshop_report(
  p_workshop uuid, p_from date, p_to date
)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select workshop_private.get_report(p_workshop,p_from,p_to);
$$;

revoke all on function workshop_private.f4_start_request(uuid,text,uuid,uuid,jsonb),
  workshop_private.f4_finish_request(uuid,text,uuid,uuid,jsonb,text),workshop_private.f4_folio(uuid,text)
  from public, anon, authenticated;

revoke all on function workshop_private.register_sale(uuid,uuid,uuid,jsonb,bigint,jsonb), public.register_workshop_sale(uuid,uuid,uuid,jsonb,bigint,jsonb)
  from public, anon, authenticated;
grant execute on function workshop_private.register_sale(uuid,uuid,uuid,jsonb,bigint,jsonb), public.register_workshop_sale(uuid,uuid,uuid,jsonb,bigint,jsonb)
  to authenticated;

revoke all on function workshop_private.cancel_sale(uuid,text,text), public.cancel_workshop_sale(uuid,text,text)
  from public, anon, authenticated;
grant execute on function workshop_private.cancel_sale(uuid,text,text), public.cancel_workshop_sale(uuid,text,text)
  to authenticated;

revoke all on function workshop_private.save_supplier(uuid,uuid,uuid,text,text,text,text,boolean), public.save_workshop_supplier(uuid,uuid,uuid,text,text,text,text,boolean)
  from public, anon, authenticated;
grant execute on function workshop_private.save_supplier(uuid,uuid,uuid,text,text,text,text,boolean), public.save_workshop_supplier(uuid,uuid,uuid,text,text,text,text,boolean)
  to authenticated;

revoke all on function workshop_private.register_purchase(uuid,uuid,uuid,jsonb,text), public.register_workshop_purchase(uuid,uuid,uuid,jsonb,text)
  from public, anon, authenticated;
grant execute on function workshop_private.register_purchase(uuid,uuid,uuid,jsonb,text), public.register_workshop_purchase(uuid,uuid,uuid,jsonb,text)
  to authenticated;

revoke all on function workshop_private.record_expense(uuid,uuid,text,bigint,date,text,text), public.record_workshop_expense(uuid,uuid,text,bigint,date,text,text)
  from public, anon, authenticated;
grant execute on function workshop_private.record_expense(uuid,uuid,text,bigint,date,text,text), public.record_workshop_expense(uuid,uuid,text,bigint,date,text,text)
  to authenticated;

revoke all on function workshop_private.delete_expense(uuid,uuid,uuid), public.delete_workshop_expense(uuid,uuid,uuid)
  from public, anon, authenticated;
grant execute on function workshop_private.delete_expense(uuid,uuid,uuid), public.delete_workshop_expense(uuid,uuid,uuid)
  to authenticated;

revoke all on function workshop_private.set_settings(uuid,uuid,text,text,text,text,text,integer,numeric,integer,integer), public.set_workshop_settings(uuid,uuid,text,text,text,text,text,integer,numeric,integer,integer)
  from public, anon, authenticated;
grant execute on function workshop_private.set_settings(uuid,uuid,text,text,text,text,text,integer,numeric,integer,integer), public.set_workshop_settings(uuid,uuid,text,text,text,text,text,integer,numeric,integer,integer)
  to authenticated;

revoke all on function workshop_private.get_team(uuid), public.workshop_team(uuid)
  from public, anon, authenticated;
grant execute on function workshop_private.get_team(uuid), public.workshop_team(uuid)
  to authenticated;

revoke all on function workshop_private.get_report(uuid,date,date), public.workshop_report(uuid,date,date)
  from public, anon, authenticated;
grant execute on function workshop_private.get_report(uuid,date,date), public.workshop_report(uuid,date,date)
  to authenticated;
