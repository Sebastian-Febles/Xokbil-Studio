-- Pruebas de archivos de bordado A6. Las cuentas, los registros y los objetos son ficticios y quedan en esta transacción.
-- Las filas de storage.objects se insertan directamente: así se prueban las políticas sin subir archivos reales.
begin;

insert into auth.users (id, email) values
  ('a6000000-0000-4000-8000-000000000001', 'admin-a6@example.invalid'),
  ('a6000000-0000-4000-8000-000000000002', 'counter-a6@example.invalid'),
  ('a6000000-0000-4000-8000-000000000003', 'production-a6@example.invalid'),
  ('a6000000-0000-4000-8000-000000000004', 'admin-otro-a6@example.invalid');

insert into public.workshops (id, slug, name) values
  ('a6100000-0000-4000-8000-000000000001', 'a6-taller-uno', 'Taller de prueba 1'),
  ('a6100000-0000-4000-8000-000000000002', 'a6-taller-dos', 'Taller de prueba 2');

insert into public.workshop_members (workshop_id, user_id, role) values
  ('a6100000-0000-4000-8000-000000000001', 'a6000000-0000-4000-8000-000000000001', 'admin'),
  ('a6100000-0000-4000-8000-000000000001', 'a6000000-0000-4000-8000-000000000002', 'counter'),
  ('a6100000-0000-4000-8000-000000000001', 'a6000000-0000-4000-8000-000000000003', 'production'),
  ('a6100000-0000-4000-8000-000000000002', 'a6000000-0000-4000-8000-000000000004', 'admin');

insert into public.embroidery_designs (workshop_id, id, code, name) values
  ('a6100000-0000-4000-8000-000000000001', 'a6200000-0000-4000-8000-000000000001', 'colibri', 'Colibrí'),
  ('a6100000-0000-4000-8000-000000000002', 'a6200000-0000-4000-8000-000000000002', 'greca', 'Greca ajena');

-- La ficha guarda el bordado y el hilo de la prenda al emitirse.
do $$
declare
  shop uuid := 'a6100000-0000-4000-8000-000000000001';
  client uuid := gen_random_uuid();
  fabric uuid := gen_random_uuid();
  thread uuid := gen_random_uuid();
  pedido uuid := gen_random_uuid();
  saved jsonb;
begin
  insert into public.customers (workshop_id, id, name) values (shop, client, 'Cliente A6');
  insert into public.fabrics (workshop_id, id, code, name) values (shop, fabric, 'lino-a6', 'Lino');
  insert into public.threads (workshop_id, id, code, name) values (shop, thread, 'azul-a6', 'Azul');
  insert into public.orders (workshop_id, id, customer_id, folio, status, confirmed_at)
    values (shop, pedido, client, 'A6-TEST', 'confirmed', now());
  insert into public.order_garments (workshop_id, order_id, fabric_id, garment, size, quantity, unit_price_cents,
    collar, sleeve, pockets, embroidery_design_id, thread_id, embroidery_placement)
    values (shop, pedido, fabric, 'Guayabera tradicional', '40', 1, 90000, 'Camisero', 'Larga', 4,
      'a6200000-0000-4000-8000-000000000001', thread, 'front-left');
  insert into public.technical_sheets (workshop_id, order_id, revision, snapshot)
    values (shop, pedido, 1, '{"folio":"A6-TEST"}') returning snapshot into saved;
  if saved->>'designId' <> 'a6200000-0000-4000-8000-000000000001' or saved->>'threadId' <> thread::text
     or saved->>'folio' <> 'A6-TEST' then
    raise exception 'La ficha no guardó el bordado y el hilo: %', saved;
  end if;
end;
$$;

set local role authenticated;

-- Administración sube los dos archivos permitidos y registra sus rutas.
select set_config('request.jwt.claim.sub', 'a6000000-0000-4000-8000-000000000001', true);
do $$
begin
  insert into storage.objects (bucket_id, name) values
    ('embroidery', 'a6100000-0000-4000-8000-000000000001/a6200000-0000-4000-8000-000000000001/reference.png'),
    ('embroidery', 'a6100000-0000-4000-8000-000000000001/a6200000-0000-4000-8000-000000000001/design.dst');
  update public.embroidery_designs
    set reference_path = 'a6100000-0000-4000-8000-000000000001/a6200000-0000-4000-8000-000000000001/reference.png',
        dst_path = 'a6100000-0000-4000-8000-000000000001/a6200000-0000-4000-8000-000000000001/design.dst'
    where id = 'a6200000-0000-4000-8000-000000000001';
  if not found then raise exception 'Administración no pudo registrar las rutas de los archivos'; end if;

  begin
    insert into storage.objects (bucket_id, name)
      values ('embroidery', 'a6100000-0000-4000-8000-000000000001/a6200000-0000-4000-8000-000000000001/programa.exe');
    raise exception 'Se aceptó un archivo con nombre no permitido';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name)
      values ('embroidery', 'a6100000-0000-4000-8000-000000000001/a6200000-0000-4000-8000-000000000009/design.dst');
    raise exception 'Se aceptó un archivo de un bordado inexistente';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name)
      values ('embroidery', 'a6100000-0000-4000-8000-000000000002/a6200000-0000-4000-8000-000000000002/design.dst');
    raise exception 'Administración subió un archivo a otro taller';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.embroidery_designs
      set dst_path = 'a6100000-0000-4000-8000-000000000002/a6200000-0000-4000-8000-000000000002/design.dst'
      where id = 'a6200000-0000-4000-8000-000000000001';
    raise exception 'Se registró la ruta de un archivo de otro bordado';
  exception when check_violation then null;
  end;
  if has_column_privilege(current_user, 'public.embroidery_designs', 'code', 'update')
     or has_table_privilege(current_user, 'public.embroidery_designs', 'delete') then
    raise exception 'La API permite cambiar la clave o borrar bordados';
  end if;
end;
$$;

-- Mostrador y Producción consultan los archivos sin modificarlos.
select set_config('request.jwt.claim.sub', 'a6000000-0000-4000-8000-000000000002', true);
do $$
declare
  changed integer;
begin
  if (select count(*) from storage.objects where bucket_id = 'embroidery') <> 2 then
    raise exception 'Mostrador no puede consultar los archivos de bordado';
  end if;
  begin
    insert into storage.objects (bucket_id, name)
      values ('embroidery', 'a6100000-0000-4000-8000-000000000001/a6200000-0000-4000-8000-000000000001/reference.jpg');
    raise exception 'Mostrador subió un archivo';
  exception when insufficient_privilege then null;
  end;
  update public.embroidery_designs set dst_path = null where id = 'a6200000-0000-4000-8000-000000000001';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Mostrador cambió las rutas de los archivos'; end if;
end;
$$;

select set_config('request.jwt.claim.sub', 'a6000000-0000-4000-8000-000000000003', true);
-- Storage bloquea los DELETE directos; se habilitan en esta transacción para que la prueba evalúe solo las políticas.
select set_config('storage.allow_delete_query', 'true', true);
do $$
declare
  changed integer;
begin
  if (select count(*) from storage.objects where bucket_id = 'embroidery') <> 2
     or (select dst_path from public.embroidery_designs where id = 'a6200000-0000-4000-8000-000000000001') is null then
    raise exception 'Producción no puede consultar los archivos de bordado';
  end if;
  delete from storage.objects where bucket_id = 'embroidery';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Producción borró archivos de bordado'; end if;
end;
$$;

-- Administración de otro taller no ve ni reemplaza estos archivos.
select set_config('request.jwt.claim.sub', 'a6000000-0000-4000-8000-000000000004', true);
do $$
declare
  changed integer;
begin
  if exists (select 1 from storage.objects where bucket_id = 'embroidery') then
    raise exception 'Administración de otro taller ve archivos ajenos';
  end if;
  update storage.objects set name = name where bucket_id = 'embroidery';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Administración de otro taller modificó archivos ajenos'; end if;
end;
$$;

rollback;
