-- A12. Administración da de alta insumos y corrige sus existencias con el conteo del taller.
-- La clave queda fija al crear el registro. El costo de la tela sigue fuera del alcance de la aplicación.
-- El descuento automático de material por etapa queda pendiente de acordar con el taller.

grant insert (workshop_id, id, code, name, stock_meters) on public.fabrics to authenticated;
grant update (name, stock_meters) on public.fabrics to authenticated;
grant insert (workshop_id, id, code, name, stock_spools) on public.threads to authenticated;
grant update (name, stock_spools) on public.threads to authenticated;
grant insert (workshop_id, id, code, name) on public.embroidery_designs to authenticated;
grant update (name) on public.embroidery_designs to authenticated;

create policy fabrics_insert_admin on public.fabrics
for insert to authenticated
with check (workshop_id in (select workshop_private.workshop_ids(array['admin'])));

create policy fabrics_update_admin on public.fabrics
for update to authenticated
using (workshop_id in (select workshop_private.workshop_ids(array['admin'])))
with check (workshop_id in (select workshop_private.workshop_ids(array['admin'])));

create policy threads_insert_admin on public.threads
for insert to authenticated
with check (workshop_id in (select workshop_private.workshop_ids(array['admin'])));

create policy threads_update_admin on public.threads
for update to authenticated
using (workshop_id in (select workshop_private.workshop_ids(array['admin'])))
with check (workshop_id in (select workshop_private.workshop_ids(array['admin'])));

create policy embroidery_insert_admin on public.embroidery_designs
for insert to authenticated
with check (workshop_id in (select workshop_private.workshop_ids(array['admin'])));

create policy embroidery_update_admin on public.embroidery_designs
for update to authenticated
using (workshop_id in (select workshop_private.workshop_ids(array['admin'])))
with check (workshop_id in (select workshop_private.workshop_ids(array['admin'])));
