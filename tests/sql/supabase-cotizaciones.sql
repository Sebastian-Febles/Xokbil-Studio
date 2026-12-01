-- Pruebas SQL de cotizaciones, lista de precios y prendas terminadas. Todo queda dentro de begin…rollback.
begin;

insert into auth.users (id, email) values
  ('f3000000-0000-4000-8000-000000000001', 'fase3-admin@example.invalid'),
  ('f3000000-0000-4000-8000-000000000002', 'fase3-mostrador@example.invalid'),
  ('f3000000-0000-4000-8000-000000000003', 'fase3-produccion@example.invalid');
insert into public.workshops (id, slug, name) values
  ('f3100000-0000-4000-8000-000000000001', 'fase3-taller', 'Taller de prueba'),
  ('f3100000-0000-4000-8000-000000000002', 'fase3-ajeno', 'Otro taller');
insert into public.workshop_members (workshop_id,user_id,role) values
  ('f3100000-0000-4000-8000-000000000001','f3000000-0000-4000-8000-000000000001','admin'),
  ('f3100000-0000-4000-8000-000000000001','f3000000-0000-4000-8000-000000000002','counter'),
  ('f3100000-0000-4000-8000-000000000001','f3000000-0000-4000-8000-000000000003','production');
insert into public.customers (workshop_id,id,name) values
  ('f3100000-0000-4000-8000-000000000001','f3200000-0000-4000-8000-000000000001','Cliente de prueba'),
  ('f3100000-0000-4000-8000-000000000002','f3200000-0000-4000-8000-000000000002','Cliente de otro taller');
insert into public.fabrics (workshop_id,id,code,name,cost_per_meter_cents) values
  ('f3100000-0000-4000-8000-000000000001','f3300000-0000-4000-8000-000000000001','LIN','Lino',10000),
  ('f3100000-0000-4000-8000-000000000002','f3300000-0000-4000-8000-000000000002','LIN','Lino ajeno',12000);
insert into public.threads (workshop_id,id,code,name) values
  ('f3100000-0000-4000-8000-000000000001','f3400000-0000-4000-8000-000000000001','VER','Verde');
insert into public.embroidery_designs (workshop_id,id,code,name) values
  ('f3100000-0000-4000-8000-000000000001','f3500000-0000-4000-8000-000000000001','TIR','Tira de prueba');
insert into public.orders (workshop_id,id,customer_id,folio,status,confirmed_at) values
  ('f3100000-0000-4000-8000-000000000001',gen_random_uuid(),'f3200000-0000-4000-8000-000000000001','TK-PRUEBA-001','confirmed',now()),
  ('f3100000-0000-4000-8000-000000000002',gen_random_uuid(),'f3200000-0000-4000-8000-000000000002','TK-AJENO-001','confirmed',now());

select set_config('fase3.taller','f3100000-0000-4000-8000-000000000001',true);
select set_config('fase3.cliente','f3200000-0000-4000-8000-000000000001',true);
select set_config('fase3.tela','f3300000-0000-4000-8000-000000000001',true);
select set_config('fase3.prenda',
  '{
    "garment":"Guayabera tradicional","size":"40","quantity":1,"fabricId":"f3300000-0000-4000-8000-000000000001",
    "collar":"Camisero","sleeve":"Larga","pockets":2,"frontPleats":0,"backPleats":0,
    "embroideries":[{"zone":"collar","designId":"f3500000-0000-4000-8000-000000000001",
      "threadIds":["f3400000-0000-4000-8000-000000000001"],"repeat":2,"mirror":false}]
  }',true);
select set_config('fase3.desglose','[{"concepto":"Prenda","centavos":80000},{"concepto":"Ajuste","centavos":-1000}]',true);

set local role authenticated;
select set_config('request.jwt.claim.sub','f3000000-0000-4000-8000-000000000001',true);
select public.set_workshop_price_list(current_setting('fase3.taller')::uuid,40000,35000,37000,5000,500,1000,1000,20);
select set_config('fase3.item',public.create_workshop_finished_garment(
  current_setting('fase3.taller')::uuid,'FASE3-A','Guayabera tradicional','40',current_setting('fase3.tela')::uuid,
  'Camisero','Larga',null,null,79000,null)::text,true);
do $$
declare
  taller uuid := current_setting('fase3.taller')::uuid;
  item uuid := current_setting('fase3.item')::uuid;
begin
  if (select stock from public.finished_garments where id = item) is distinct from 0 then
    raise exception 'El alta debe empezar en cero';
  end if;
  begin
    perform public.move_workshop_finished_stock(taller,item,0,'Ajuste',1,null,null,' ');
    raise exception 'Se permitió un ajuste sin nota';
  exception when invalid_parameter_value then
    if sqlerrm not like '%motivo del ajuste%' then raise; end if;
  end;
  begin
    update public.finished_garments set stock = 5 where id = item;
    raise exception 'Se permitió cambiar existencias directamente';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub','f3000000-0000-4000-8000-000000000002',true);
do $$
declare
  taller uuid := current_setting('fase3.taller')::uuid;
  cliente uuid := current_setting('fase3.cliente')::uuid;
  item uuid := current_setting('fase3.item')::uuid;
  pedido jsonb := current_setting('fase3.prenda')::jsonb;
  desglose jsonb := current_setting('fase3.desglose')::jsonb;
  prospecto jsonb := '{"name":"Prospecto de prueba","phone":"9990000000"}';
  solicitud uuid := gen_random_uuid();
  primera text;
  segunda text;
  tercera text;
begin
  if (select base_guayabera_cents from public.price_lists where workshop_id = taller) is distinct from 40000 then
    raise exception 'Mostrador no puede leer el precio base';
  end if;
  if (select cost_per_meter_cents from public.get_workshop_quote_fabric_costs(taller)) is distinct from 10000 then
    raise exception 'Mostrador no puede leer el costo de tela';
  end if;
  begin
    perform public.set_workshop_price_list(taller,0,0,0,0,0,0,0,0);
    raise exception 'Mostrador pudo modificar las tarifas';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.create_workshop_finished_garment(taller,'FASE3-B','Filipina','40',
      current_setting('fase3.tela')::uuid,'Mao','Corta',null,null,79000,null);
    raise exception 'Mostrador pudo dar de alta una prenda';
  exception when insufficient_privilege then null;
  end;
  primera := public.save_workshop_quote(taller,solicitud,cliente,null,pedido,1,79000,desglose,15);
  if primera !~ '^COT-[0-9]{4}-001$'
     or public.save_workshop_quote(taller,solicitud,cliente,null,pedido,1,79000,desglose,15) is distinct from primera then
    raise exception 'El primer folio o su reintento son incorrectos';
  end if;
  begin
    perform public.save_workshop_quote(taller,solicitud,cliente,null,pedido,1,79000,desglose,16);
    raise exception 'Se aceptó reutilizar una solicitud con otra vigencia';
  exception when invalid_parameter_value then
    if sqlerrm not like '%solicitud ya se usó%' then raise; end if;
  end;
  begin
    perform public.save_workshop_quote(taller,gen_random_uuid(),cliente,null,
      jsonb_set(pedido,'{embroideries,0,threadIds}','[]'),1,79000,desglose,15);
    raise exception 'Se aceptó un bordado sin el hilo de su bloque';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.save_workshop_quote(taller,gen_random_uuid(),cliente,null,pedido,1,79001,desglose,15);
    raise exception 'Se aceptó un desglose que no suma el precio';
  exception when invalid_parameter_value then null;
  end;
  segunda := public.save_workshop_quote(taller,gen_random_uuid(),null,prospecto,pedido,1,79000,desglose,1);
  tercera := public.save_workshop_quote(taller,gen_random_uuid(),cliente,null,pedido,1,79000,desglose,15);
  if segunda is distinct from left(primera,9) || '002' or tercera is distinct from left(primera,9) || '003' then
    raise exception 'Los folios no son consecutivos: %, %, %', primera, segunda, tercera;
  end if;
  if (select count(*) from public.quotes where workshop_id = taller) <> 3 then
    raise exception 'El reintento o los rechazos crearon filas extra';
  end if;
  perform set_config('fase3.vencida',segunda,true);

  begin
    perform public.accept_workshop_quote(taller,primera,'TK-AJENO-001');
    raise exception 'Se permitió asociar un pedido de otro taller';
  exception when invalid_parameter_value then null;
  end;
  perform public.accept_workshop_quote(taller,primera,'TK-PRUEBA-001');
  perform public.cancel_workshop_quote(taller,tercera);
  if not exists (select 1 from public.quotes where folio = primera and status = 'accepted' and order_folio = 'TK-PRUEBA-001')
     or not exists (select 1 from public.quotes where folio = tercera and status = 'cancelled' and order_folio is null) then
    raise exception 'Las transiciones de cotización quedaron incorrectas';
  end if;
  begin
    perform public.move_workshop_finished_stock(taller,item,0,'Venta',1,79000,cliente,null);
    raise exception 'Se registró una venta sin existencia';
  exception when invalid_parameter_value then
    if sqlerrm not like '%existencia fuera de rango%' then raise; end if;
  end;
  begin
    perform public.move_workshop_finished_stock(taller,item,0,'Producción terminada',1,null,null,null);
    raise exception 'Mostrador pudo registrar producción';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- El propietario simula el paso del tiempo únicamente dentro de esta transacción de prueba.
reset role;
update public.quotes set valid_until = (clock_timestamp() at time zone 'America/Merida')::date - 1
  where workshop_id = current_setting('fase3.taller')::uuid and folio = current_setting('fase3.vencida');
set local role authenticated;
do $$
begin
  begin
    perform public.accept_workshop_quote(current_setting('fase3.taller')::uuid,current_setting('fase3.vencida'),'TK-PRUEBA-001');
    raise exception 'Se aceptó una cotización vencida';
  exception when invalid_parameter_value then
    if sqlerrm not like '%abierta y vigente%' then raise; end if;
  end;
end;
$$;

select set_config('request.jwt.claim.sub','f3000000-0000-4000-8000-000000000003',true);
do $$
declare
  taller uuid := current_setting('fase3.taller')::uuid;
  item uuid := current_setting('fase3.item')::uuid;
begin
  if exists (select 1 from public.quotes) or exists (select 1 from public.price_lists) then
    raise exception 'Producción pudo leer cotizaciones o tarifas';
  end if;
  begin
    perform public.get_workshop_quote_fabric_costs(taller);
    raise exception 'Producción pudo leer los costos de tela';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cancel_workshop_quote(taller,current_setting('fase3.vencida'));
    raise exception 'Producción pudo cancelar una cotización';
  exception when insufficient_privilege then null;
  end;
  if public.move_workshop_finished_stock(taller,item,0,'Producción terminada',3,null,null,null) <> 3 then
    raise exception 'Producción no pudo agregar tres prendas';
  end if;
  begin
    perform public.move_workshop_finished_stock(taller,item,3,'Venta',1,79000,null,null);
    raise exception 'Producción pudo vender';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub','f3000000-0000-4000-8000-000000000002',true);
do $$
declare
  taller uuid := current_setting('fase3.taller')::uuid;
  item uuid := current_setting('fase3.item')::uuid;
begin
  if public.move_workshop_finished_stock(taller,item,3,'Venta',2,79000,null,null) <> 1 then
    raise exception 'La venta de dos prendas no dejó una';
  end if;
  begin
    perform public.move_workshop_finished_stock(taller,item,3,'Venta',1,79000,null,null);
    raise exception 'Se aceptó una existencia esperada desactualizada';
  exception when serialization_failure then null;
  end;
  if public.move_workshop_finished_stock(taller,item,1,'Devolución',1,null,null,null) <> 2 then
    raise exception 'La devolución no sumó una prenda';
  end if;
  if (select count(*) from public.finished_garment_movements where item_id = item) <> 3
     or not exists (select 1 from public.finished_garment_movements where item_id = item and kind = 'Venta'
       and stock_before = 3 and stock_after = 1 and quantity_delta = -2 and unit_price_cents = 79000) then
    raise exception 'El historial quedó incompleto o registra movimientos rechazados';
  end if;
end;
$$;

reset role;
rollback;
