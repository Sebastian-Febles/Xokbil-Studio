-- A6: imagen de referencia y archivo .DST de cada bordado en Supabase Storage.
-- Los archivos viven en el bucket privado `embroidery` con la ruta <taller>/<bordado>/<archivo>.
-- Todos los roles del taller los consultan con URL firmadas; solo Administración los sube o reemplaza.

-- Las rutas guardadas deben pertenecer al mismo bordado y taller del registro.
alter table public.embroidery_designs
  add constraint embroidery_designs_reference_path_owner check (
    reference_path is null
    or reference_path ~ ('^' || workshop_id::text || '/' || id::text || '/reference\.(png|jpg|webp)$')
  ),
  add constraint embroidery_designs_dst_path_owner check (
    dst_path is null or dst_path = workshop_id::text || '/' || id::text || '/design.dst'
  );

-- La política embroidery_update_admin ya limita la actualización a Administración.
grant update (reference_path, dst_path) on public.embroidery_designs to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('embroidery', 'embroidery', false, 5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'application/octet-stream'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy embroidery_files_read_members on storage.objects for select to authenticated
using (
  bucket_id = 'embroidery'
  and (storage.foldername(objects.name))[1] in (
    select w::text from workshop_private.workshop_ids(array['admin', 'counter', 'production']) w
  )
);

-- Administración escribe solo los dos archivos permitidos de un bordado existente de su taller.
-- `objects.name` va calificado: dentro de la subconsulta, `name` sería la columna del bordado.
create policy embroidery_files_insert_admin on storage.objects for insert to authenticated
with check (
  bucket_id = 'embroidery'
  and objects.name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/(reference\.(png|jpg|webp)|design\.dst)$'
  and exists (
    select 1 from public.embroidery_designs d
    where d.workshop_id::text = (storage.foldername(objects.name))[1] and d.id::text = (storage.foldername(objects.name))[2]
      and d.workshop_id in (select workshop_private.workshop_ids(array['admin']))
  )
);

create policy embroidery_files_update_admin on storage.objects for update to authenticated
using (
  bucket_id = 'embroidery'
  and (storage.foldername(objects.name))[1] in (select w::text from workshop_private.workshop_ids(array['admin']) w)
)
with check (
  bucket_id = 'embroidery'
  and objects.name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/(reference\.(png|jpg|webp)|design\.dst)$'
  and exists (
    select 1 from public.embroidery_designs d
    where d.workshop_id::text = (storage.foldername(objects.name))[1] and d.id::text = (storage.foldername(objects.name))[2]
      and d.workshop_id in (select workshop_private.workshop_ids(array['admin']))
  )
);

create policy embroidery_files_delete_admin on storage.objects for delete to authenticated
using (
  bucket_id = 'embroidery'
  and (storage.foldername(objects.name))[1] in (select w::text from workshop_private.workshop_ids(array['admin']) w)
);

-- La ficha técnica guarda el identificador del bordado y del hilo para que Producción encuentre sus archivos.
-- Producción no consulta order_garments, así que el dato se copia en el snapshot al emitir la ficha.
create function workshop_private.add_sheet_design_ids()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ids jsonb;
begin
  if not (new.snapshot ? 'designId') then
    select jsonb_build_object('designId', g.embroidery_design_id, 'threadId', g.thread_id) into ids
      from public.order_garments g
      where g.workshop_id = new.workshop_id and g.order_id = new.order_id
      order by g.id
      limit 1;
    if ids is not null then
      new.snapshot := new.snapshot || ids;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function workshop_private.add_sheet_design_ids() from public, anon, authenticated;

create trigger technical_sheets_design_ids
before insert on public.technical_sheets
for each row execute function workshop_private.add_sheet_design_ids();

-- Fichas emitidas antes de este cambio. Solo se agregan identificadores; la especificación aprobada no cambia.
update public.technical_sheets t
set snapshot = t.snapshot || jsonb_build_object('designId', g.embroidery_design_id, 'threadId', g.thread_id)
from public.order_garments g
where g.workshop_id = t.workshop_id and g.order_id = t.order_id and not (t.snapshot ? 'designId');
