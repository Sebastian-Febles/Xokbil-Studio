-- Abonos y cambios de etapa comparten el bloqueo de la fila del pedido.
create function workshop_private.order_balance(p_workshop uuid, p_order uuid)
returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  select (select sum(g.quantity::bigint * g.unit_price_cents)
    from public.order_garments g where g.workshop_id = p_workshop and g.order_id = p_order)
    - (select coalesce(sum(p.amount_cents), 0)
    from public.payments p where p.workshop_id = p_workshop and p.order_id = p_order);
$$;

create function workshop_private.lock_confirmed_order(p_workshop uuid, p_folio text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  order_id uuid;
begin
  select o.id into order_id
  from public.orders o
  where o.workshop_id = p_workshop and o.folio = p_folio and o.status = 'confirmed'
  for update;
  if not found then
    raise exception using errcode = '22023', message = 'El pedido confirmado no está disponible en este taller.';
  end if;
  return order_id;
end;
$$;

create function workshop_private.record_order_payment(p_workshop uuid, p_folio text, p_request uuid, p_amount_cents integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  target_order uuid;
  existing public.payments%rowtype;
  balance numeric;
  saved_id uuid;
begin
  if actor is null or not exists (select 1 from public.workshop_members m
    where m.workshop_id = p_workshop and m.user_id = actor and m.role in ('admin','counter')) then
    raise exception using errcode = '42501', message = 'Tu cuenta no tiene permiso para registrar abonos en este taller.';
  end if;
  if p_request is null or p_amount_cents is null or p_amount_cents <= 0 then
    raise exception using errcode = '22023', message = 'Ingresa un abono mayor que cero.';
  end if;

  target_order := workshop_private.lock_confirmed_order(p_workshop, p_folio);
  select p.* into existing from public.payments p where p.workshop_id = p_workshop and p.request_id = p_request;
  if found then
    if existing.order_id = target_order and existing.kind = 'payment' and existing.amount_cents = p_amount_cents then
      return existing.id;
    end if;
    raise exception using errcode = '22023', message = 'La solicitud de abono ya se usó con otros datos.';
  end if;

  if exists (select 1 from public.production_orders p where p.workshop_id = p_workshop
    and p.order_id = target_order and p.stage = 'delivered') then
    raise exception using errcode = '22023', message = 'El pedido ya está entregado.';
  end if;
  balance := workshop_private.order_balance(p_workshop, target_order);
  if balance is null or p_amount_cents > balance then
    raise exception using errcode = '22023', message = 'El abono supera el saldo actual o el pedido ya está liquidado.';
  end if;

  insert into public.payments (workshop_id, order_id, request_id, kind, amount_cents, paid_at)
    values (p_workshop, target_order, p_request, 'payment', p_amount_cents, clock_timestamp())
    returning id into saved_id;
  return saved_id;
exception
  when unique_violation then
    raise exception using errcode = '22023', message = 'La solicitud de abono ya se usó con otros datos.';
end;
$$;

create function workshop_private.advance_order_stage(p_workshop uuid, p_folio text, p_expected_stage text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  target_order uuid;
  current_stage text;
  changed_at timestamptz;
  next_stage text;
begin
  if actor is null or not exists (select 1 from public.workshop_members m
    where m.workshop_id = p_workshop and m.user_id = actor and m.role in ('admin','production')) then
    raise exception using errcode = '42501', message = 'Tu cuenta no tiene permiso para avanzar la producción en este taller.';
  end if;

  next_stage := case p_expected_stage
    when 'pending' then 'cutting'
    when 'cutting' then 'embroidery'
    when 'embroidery' then 'assembly'
    when 'assembly' then 'ready'
    when 'ready' then 'delivered'
  end;
  if next_stage is null then
    raise exception using errcode = '22023', message = 'El pedido ya llegó a su última etapa o la etapa es inválida.';
  end if;

  target_order := workshop_private.lock_confirmed_order(p_workshop, p_folio);
  select p.stage, p.updated_at into current_stage, changed_at
  from public.production_orders p where p.workshop_id = p_workshop and p.order_id = target_order;
  if not found then
    raise exception using errcode = '22023', message = 'No se encontró la orden de producción.';
  end if;
  -- Si otra petición ya hizo este avance, devuelve el resultado sin moverlo dos veces.
  if current_stage <> next_stage then
    if current_stage <> p_expected_stage then
      raise exception using errcode = '22023', message = 'Otra cuenta cambió la etapa. Actualiza el tablero y revisa el pedido.';
    end if;
    if next_stage = 'delivered' and workshop_private.order_balance(p_workshop, target_order) is distinct from 0 then
      raise exception using errcode = '22023', message = 'Liquida el saldo antes de entregar.';
    end if;

    update public.production_orders p set stage = next_stage, updated_at = clock_timestamp()
    where p.workshop_id = p_workshop and p.order_id = target_order
    returning p.updated_at into changed_at;
  end if;

  return jsonb_build_object('stage', next_stage, 'updated_at', changed_at, 'delivery_ready',
    case when next_stage = 'ready' then coalesce(workshop_private.order_balance(p_workshop, target_order) = 0, false) end);
end;
$$;

-- Producción solo recibe si se puede entregar. Los importes siguen en la cuenta del pedido.
create function workshop_private.delivery_available(p_workshop uuid, p_folio text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when (select auth.uid()) is not null and exists (
    select 1 from public.workshop_members m
    where m.workshop_id = p_workshop and m.user_id = (select auth.uid()) and m.role in ('admin','production','counter')
  ) then (
    select coalesce(workshop_private.order_balance(o.workshop_id, o.id) = 0, false)
    from public.orders o
    join public.production_orders p on p.workshop_id = o.workshop_id and p.order_id = o.id
    where o.workshop_id = p_workshop and o.folio = p_folio and o.status = 'confirmed' and p.stage = 'ready'
  ) end;
$$;

create function public.record_workshop_payment(p_workshop uuid, p_folio text, p_request uuid, p_amount_cents integer)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select workshop_private.record_order_payment(p_workshop, p_folio, p_request, p_amount_cents);
$$;

create function public.advance_workshop_production(p_workshop uuid, p_folio text, p_expected_stage text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select workshop_private.advance_order_stage(p_workshop, p_folio, p_expected_stage);
$$;

create function public.workshop_production_board(p_workshop uuid)
returns table (folio text, stage text, updated_at timestamptz, revision integer, snapshot jsonb, issued_at timestamptz, delivery_ready boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select board.*, case when board.stage = 'ready' then workshop_private.delivery_available(p_workshop, board.folio) end
  from public.workshop_production(p_workshop) board;
$$;

revoke all on function
  workshop_private.order_balance(uuid, uuid), workshop_private.lock_confirmed_order(uuid, text),
  workshop_private.record_order_payment(uuid, text, uuid, integer), workshop_private.advance_order_stage(uuid, text, text),
  workshop_private.delivery_available(uuid, text), public.record_workshop_payment(uuid, text, uuid, integer),
  public.advance_workshop_production(uuid, text, text), public.workshop_production_board(uuid)
from public, anon, authenticated;

grant execute on function
  workshop_private.record_order_payment(uuid, text, uuid, integer), workshop_private.advance_order_stage(uuid, text, text),
  workshop_private.delivery_available(uuid, text), public.record_workshop_payment(uuid, text, uuid, integer),
  public.advance_workshop_production(uuid, text, text), public.workshop_production_board(uuid)
to authenticated;
