-- A3. Membresía por taller y permisos para la aplicación.
create schema workshop_private;
revoke all on schema workshop_private from public, anon, authenticated;
grant usage on schema workshop_private to authenticated;

create function workshop_private.workshop_ids(allowed_roles text[])
returns setof uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select member.workshop_id
  from public.workshop_members as member
  where member.user_id = (select auth.uid())
    and member.role = any(allowed_roles);
$$;

revoke all on function workshop_private.workshop_ids(text[]) from public, anon, authenticated;
grant execute on function workshop_private.workshop_ids(text[]) to authenticated;

grant select on
  public.workshops, public.workshop_members, public.customers,
  public.threads, public.embroidery_designs, public.garment_templates, public.orders,
  public.order_garments, public.payments, public.production_orders, public.technical_sheets
to authenticated;

grant select (workshop_id, id, code, name, stock_meters) on public.fabrics to authenticated;

-- Las altas de cliente se limitan a datos de contacto del taller.
grant insert (workshop_id, id, name, phone, usual_size) on public.customers to authenticated;

create policy members_read_own on public.workshop_members
for select to authenticated using (user_id = (select auth.uid()));

create policy workshops_read_members on public.workshops
for select to authenticated
using (id in (select workshop_private.workshop_ids(array['admin', 'counter', 'production'])));

create policy customers_read_sales on public.customers
for select to authenticated
using (workshop_id in (select workshop_private.workshop_ids(array['admin', 'counter'])));

create policy customers_insert_sales on public.customers
for insert to authenticated
with check (workshop_id in (select workshop_private.workshop_ids(array['admin', 'counter'])));

-- Mostrador necesita leer catálogos para configurar pedidos.
create policy fabrics_read_members on public.fabrics
for select to authenticated
using (workshop_id in (select workshop_private.workshop_ids(array['admin', 'counter', 'production'])));

create policy threads_read_members on public.threads
for select to authenticated
using (workshop_id in (select workshop_private.workshop_ids(array['admin', 'counter', 'production'])));

create policy embroidery_read_members on public.embroidery_designs
for select to authenticated
using (workshop_id in (select workshop_private.workshop_ids(array['admin', 'counter', 'production'])));

create policy templates_read_members on public.garment_templates
for select to authenticated
using (workshop_id in (select workshop_private.workshop_ids(array['admin', 'counter', 'production'])));

create policy orders_read_sales on public.orders
for select to authenticated
using (workshop_id in (select workshop_private.workshop_ids(array['admin', 'counter'])));

create policy garments_read_sales on public.order_garments
for select to authenticated
using (workshop_id in (select workshop_private.workshop_ids(array['admin', 'counter'])));

create policy payments_read_sales on public.payments
for select to authenticated
using (workshop_id in (select workshop_private.workshop_ids(array['admin', 'counter'])));

create policy production_read_members on public.production_orders
for select to authenticated
using (workshop_id in (select workshop_private.workshop_ids(array['admin', 'counter', 'production'])));

create policy sheets_read_members on public.technical_sheets
for select to authenticated
using (workshop_id in (select workshop_private.workshop_ids(array['admin', 'counter', 'production'])));

insert into public.workshops (slug, name)
values ('xokbil-studio', 'Xokbil Studio')
on conflict (slug) do nothing;
