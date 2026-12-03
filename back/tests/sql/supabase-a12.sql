-- Pruebas de inventario A12 y registro de correcciones A5. Las cuentas y los datos son ficticios y quedan en esta transacción.
begin;

insert into auth.users (id, email) values
  ('a1200000-0000-4000-8000-000000000001', 'admin-a12@example.invalid'),
  ('a1200000-0000-4000-8000-000000000002', 'counter-a12@example.invalid'),
  ('a1200000-0000-4000-8000-000000000003', 'production-a12@example.invalid'),
  ('a1200000-0000-4000-8000-000000000004', 'admin-otro-a12@example.invalid');

insert into public.workshops (id, slug, name) values
  ('a1210000-0000-4000-8000-000000000001', 'a12-taller-uno', 'Taller de prueba 1'),
  ('a1210000-0000-4000-8000-000000000002', 'a12-taller-dos', 'Taller de prueba 2');

insert into public.workshop_members (workshop_id, user_id, role) values
  ('a1210000-0000-4000-8000-000000000001', 'a1200000-0000-4000-8000-000000000001', 'admin'),
  ('a1210000-0000-4000-8000-000000000001', 'a1200000-0000-4000-8000-000000000002', 'counter'),
  ('a1210000-0000-4000-8000-000000000001', 'a1200000-0000-4000-8000-000000000003', 'production'),
  ('a1210000-0000-4000-8000-000000000002', 'a1200000-0000-4000-8000-000000000004', 'admin');

insert into public.fabrics (workshop_id, id, code, name, stock_meters, cost_per_meter_cents) values
  ('a1210000-0000-4000-8000-000000000001', 'a1220000-0000-4000-8000-000000000001', 'lino', 'Lino de prueba', 3, 19000);

set local role authenticated;

-- Administración da de alta y corrige existencias con motivo; cada cambio queda en el registro.
select set_config('request.jwt.claim.sub', 'a1200000-0000-4000-8000-000000000001', true);
do $$
declare
  shop uuid := 'a1210000-0000-4000-8000-000000000001';
  lino uuid := 'a1220000-0000-4000-8000-000000000001';
  azul uuid := 'a1230000-0000-4000-8000-000000000001';
  saved jsonb;
begin
  insert into public.fabrics (workshop_id, id, code, name, stock_meters)
  values (shop, 'a1220000-0000-4000-8000-000000000002', 'algodon', 'Algodón', 7.25);
  insert into public.threads (workshop_id, id, code, name, stock_spools) values (shop, azul, '1042', 'Azul', 4);
  insert into public.embroidery_designs (workshop_id, code, name) values (shop, 'colibri', 'Colibrí');
  if (select count(*) from public.inventory_adjustments where reason = 'Alta del registro'
      and adjusted_by = 'a1200000-0000-4000-8000-000000000001') <> 2 then
    raise exception 'El alta no dejó la existencia inicial en el registro';
  end if;

  saved := public.correct_workshop_stock(shop, 'fabrics', lino, 'Lino de prueba', 3, 'Lino de prueba', 2.5, 'Merma o daño', 'Tela manchada');
  if (saved->>'stock')::numeric <> 2.5 then raise exception 'Administración no pudo corregir la existencia'; end if;
  -- Un reintento con los mismos datos no anota la corrección dos veces.
  perform public.correct_workshop_stock(shop, 'fabrics', lino, 'Lino de prueba', 3, 'Lino de prueba', 2.5, 'Merma o daño', 'Tela manchada');
  if (select count(*) from public.inventory_adjustments where item_id = lino and reason <> 'Alta del registro') <> 1
     or not exists (select 1 from public.inventory_adjustments where item_id = lino and previous_stock = 3 and new_stock = 2.5
       and reason = 'Merma o daño' and note = 'Tela manchada' and adjusted_by_email = 'admin-a12@example.invalid') then
    raise exception 'La corrección no quedó registrada una sola vez con motivo y autor';
  end if;

  begin
    perform public.correct_workshop_stock(shop, 'fabrics', lino, 'Lino de prueba', 3, 'Lino de prueba', 9, 'Conteo físico', null);
    raise exception 'Una corrección con existencia anterior sobrescribió el conteo';
  exception when invalid_parameter_value then
    if sqlerrm not like 'Otra cuenta cambió este registro%' then raise; end if;
  end;
  begin
    perform public.correct_workshop_stock(shop, 'threads', azul, 'Azul', 4, 'Azul', 6, null, null);
    raise exception 'Se corrigió la existencia sin motivo';
  exception when invalid_parameter_value then
    if sqlerrm <> 'Elige el motivo de la corrección.' then raise; end if;
  end;
  begin
    perform public.correct_workshop_stock(shop, 'threads', azul, 'Azul', 4, 'Azul', 6, 'Otro', '  ');
    raise exception 'Se aceptó el motivo Otro sin detalle';
  exception when invalid_parameter_value then
    if sqlerrm <> 'Explica el motivo en el detalle.' then raise; end if;
  end;
  begin
    perform public.correct_workshop_stock(shop, 'threads', azul, 'Azul', 4, 'Azul', 1.5, 'Conteo físico', null);
    raise exception 'Se aceptaron carretes con decimales';
  exception when invalid_parameter_value then null;
  end;
  -- Cambiar solo el nombre no exige motivo ni se anota como corrección de existencia.
  perform public.correct_workshop_stock(shop, 'threads', azul, 'Azul', 4, 'Azul rey', 4, null, null);
  if (select count(*) from public.inventory_adjustments where item_id = azul) <> 1 then
    raise exception 'Un cambio de nombre se anotó como corrección de existencia';
  end if;

  begin
    update public.fabrics set stock_meters = 100 where workshop_id = shop and id = lino;
    raise exception 'La API permite cambiar existencias sin registro';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.inventory_adjustments (workshop_id, item_kind, item_id, previous_stock, new_stock, reason)
    values (shop, 'fabrics', lino, 1, 2, 'Conteo físico');
    raise exception 'La API permite escribir el registro directamente';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.fabrics (workshop_id, code, name) values (shop, 'algodon', 'Repetida');
    raise exception 'Se aceptó una clave repetida';
  exception when unique_violation then null;
  end;
  begin
    insert into public.fabrics (workshop_id, code, name) values ('a1210000-0000-4000-8000-000000000002', 'ajena', 'Otro taller');
    raise exception 'Administración dio de alta material en otro taller';
  exception when insufficient_privilege then null;
  end;
  if has_column_privilege(current_user, 'public.fabrics', 'code', 'update')
     or has_column_privilege(current_user, 'public.fabrics', 'cost_per_meter_cents', 'update')
     or has_column_privilege(current_user, 'public.fabrics', 'cost_per_meter_cents', 'insert')
     or has_table_privilege(current_user, 'public.fabrics', 'delete')
     or has_table_privilege(current_user, 'public.inventory_adjustments', 'update, delete') then
    -- Las rutas de archivos de bordado se prueban en supabase-a6.sql.
    raise exception 'La API permite cambiar claves, costos, el registro o borrar materiales';
  end if;
end;
$$;

-- Mostrador y Producción consultan el catálogo sin modificarlo ni ver el registro.
select set_config('request.jwt.claim.sub', 'a1200000-0000-4000-8000-000000000002', true);
do $$
begin
  begin
    insert into public.threads (workshop_id, code, name) values ('a1210000-0000-4000-8000-000000000001', 'mostrador', 'Alta de mostrador');
    raise exception 'Mostrador dio de alta un hilo';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.correct_workshop_stock('a1210000-0000-4000-8000-000000000001', 'fabrics', 'a1220000-0000-4000-8000-000000000001',
      'Lino de prueba', 2.5, 'Lino de prueba', 100, 'Conteo físico', null);
    raise exception 'Mostrador corrigió existencias';
  exception when insufficient_privilege then null;
  end;
  if exists (select 1 from public.inventory_adjustments) then raise exception 'Mostrador ve el registro de correcciones'; end if;
end;
$$;

select set_config('request.jwt.claim.sub', 'a1200000-0000-4000-8000-000000000003', true);
do $$
begin
  if (select count(*) from public.fabrics) <> 2 or (select count(*) from public.threads) <> 1 then
    raise exception 'Producción no puede consultar el inventario';
  end if;
  begin
    insert into public.embroidery_designs (workshop_id, code, name) values ('a1210000-0000-4000-8000-000000000001', 'prod', 'Alta de producción');
    raise exception 'Producción dio de alta un bordado';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.correct_workshop_stock('a1210000-0000-4000-8000-000000000001', 'threads', 'a1230000-0000-4000-8000-000000000001',
      'Azul rey', 4, 'Azul rey', 50, 'Conteo físico', null);
    raise exception 'Producción corrigió existencias';
  exception when insufficient_privilege then null;
  end;
  if exists (select 1 from public.inventory_adjustments) then raise exception 'Producción ve el registro de correcciones'; end if;
end;
$$;

-- Administración de otro taller no ve ni corrige este inventario.
select set_config('request.jwt.claim.sub', 'a1200000-0000-4000-8000-000000000004', true);
do $$
begin
  begin
    perform public.correct_workshop_stock('a1210000-0000-4000-8000-000000000001', 'fabrics', 'a1220000-0000-4000-8000-000000000001',
      'Lino de prueba', 2.5, 'Cambio ajeno', 2.5, null, null);
    raise exception 'Administración de otro taller corrigió el inventario';
  exception when insufficient_privilege then null;
  end;
  if exists (select 1 from public.fabrics) or exists (select 1 from public.inventory_adjustments) then
    raise exception 'Administración de otro taller accedió al inventario';
  end if;
end;
$$;

reset role;
do $$
begin
  if (select stock_meters from public.fabrics where id = 'a1220000-0000-4000-8000-000000000001') <> 2.5
     or (select name from public.fabrics where id = 'a1220000-0000-4000-8000-000000000001') <> 'Lino de prueba'
     or (select cost_per_meter_cents from public.fabrics where id = 'a1220000-0000-4000-8000-000000000001') <> 19000
     or (select stock_spools from public.threads where id = 'a1230000-0000-4000-8000-000000000001') <> 4
     or (select name from public.threads where id = 'a1230000-0000-4000-8000-000000000001') <> 'Azul rey' then
    raise exception 'El inventario final no coincide con las correcciones permitidas';
  end if;
end;
$$;

rollback;
