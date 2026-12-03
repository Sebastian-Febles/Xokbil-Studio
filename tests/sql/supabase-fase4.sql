begin;

-- Identidades, taller e inventarios ficticios. El ensayo acaba en rollback.
insert into auth.users(id,email) values
  ('f4000000-0000-4000-8000-000000000001','admin-f4@example.invalid'),
  ('f4000000-0000-4000-8000-000000000002','counter-f4@example.invalid'),
  ('f4000000-0000-4000-8000-000000000003','production-f4@example.invalid');
insert into public.workshops(id,slug,name) values
  ('f4100000-0000-4000-8000-000000000001','f4-prueba','Taller F4'),
  ('f4100000-0000-4000-8000-000000000002','f4-ajeno','Otro taller');
insert into public.workshop_members(workshop_id,user_id,role) values
  ('f4100000-0000-4000-8000-000000000001','f4000000-0000-4000-8000-000000000001','admin'),
  ('f4100000-0000-4000-8000-000000000001','f4000000-0000-4000-8000-000000000002','counter'),
  ('f4100000-0000-4000-8000-000000000001','f4000000-0000-4000-8000-000000000003','production');
insert into public.customers(workshop_id,id,name) values
  ('f4100000-0000-4000-8000-000000000001','f4200000-0000-4000-8000-000000000001','Cliente de prueba'),
  ('f4100000-0000-4000-8000-000000000002','f4200000-0000-4000-8000-000000000002','Cliente ajeno');
insert into public.fabrics(workshop_id,id,code,name,stock_meters) values
  ('f4100000-0000-4000-8000-000000000001','f4300000-0000-4000-8000-000000000001','LIN','Lino',5);
insert into public.threads(workshop_id,id,code,name,stock_spools) values
  ('f4100000-0000-4000-8000-000000000001','f4400000-0000-4000-8000-000000000001','AZ','Azul',2);
insert into public.embroidery_designs(workshop_id,id,code,name) values
  ('f4100000-0000-4000-8000-000000000001','f4500000-0000-4000-8000-000000000001','TIR','Tira de prueba');
insert into public.finished_garments(workshop_id,id,code,garment,size,fabric_id,collar,sleeve,unit_price_cents,stock) values
  ('f4100000-0000-4000-8000-000000000001','f4600000-0000-4000-8000-000000000001','FG','Guayabera tradicional','40',
   'f4300000-0000-4000-8000-000000000001','Camisero','Corta',1000,5);

-- Auxiliares exclusivos de la conexión de ensayo.
create function pg_temp.assert_f4(p_ok boolean,p_message text) returns void
language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception '%',p_message; end if;
end;
$$;
create function pg_temp.expect_f4(p_command text,p_state text) returns void
language plpgsql security invoker as $$
begin
  begin
    execute p_command;
  exception when others then
    if sqlstate<>p_state then raise; end if;
    return;
  end;
  raise exception 'Se esperaba el código % en %',p_state,p_command;
end;
$$;
grant execute on function pg_temp.assert_f4(boolean,text),pg_temp.expect_f4(text,text) to authenticated;

select set_config('f4.shop','f4100000-0000-4000-8000-000000000001',true);
select set_config('f4.item','f4600000-0000-4000-8000-000000000001',true);
select set_config('f4.day',(now() at time zone 'America/Merida')::date::text,true);

set local role authenticated;
select set_config('request.jwt.claim.sub','f4000000-0000-4000-8000-000000000002',true);
do $$
declare
  shop uuid := current_setting('f4.shop')::uuid;
  item uuid := current_setting('f4.item')::uuid;
  request uuid := gen_random_uuid();
  lines jsonb := jsonb_build_array(jsonb_build_object('itemId',item,'quantity',2,'unitCents',1000,'expectedStock',5));
  payments jsonb := '[{"method":"Efectivo","amountCents":1000,"cashReceivedCents":1200},{"method":"Tarjeta","amountCents":800}]';
  folio_one text;
  folio_two text;
  next_lines jsonb;
begin
  folio_one := public.register_workshop_sale(shop,request,null,lines,200,payments);
  perform pg_temp.assert_f4(folio_one ~ '^V-[0-9]{4}-001$','El primer folio debe terminar en 001');
  perform pg_temp.assert_f4(public.register_workshop_sale(shop,request,null,lines,200,payments)=folio_one,'Reintento de venta');
  perform pg_temp.assert_f4((select stock from public.finished_garments where id=item)=3,'No se debe descontar dos veces');
  perform pg_temp.expect_f4(format('select public.register_workshop_sale(%L,%L,null,%L::jsonb,201,%L::jsonb)',
    shop,request,lines,payments),'22023');
  -- Cliente ajeno, stock superado, stock cambiado, pago incorrecto y descuento excesivo.
  next_lines := jsonb_set(lines,'{0,expectedStock}','3');
  perform pg_temp.expect_f4(format('select public.register_workshop_sale(%L,gen_random_uuid(),%L,%L,200,%L)',
    shop,'f4200000-0000-4000-8000-000000000002',next_lines,payments),'22023');
  perform pg_temp.expect_f4(format('select public.register_workshop_sale(%L,gen_random_uuid(),null,%L,200,%L)',
    shop,jsonb_set(next_lines,'{0,quantity}','4'),payments),'22023');
  perform pg_temp.expect_f4(format('select public.register_workshop_sale(%L,gen_random_uuid(),null,%L,200,%L)',
    shop,lines,payments),'22023');
  perform pg_temp.expect_f4(format('select public.register_workshop_sale(%L,gen_random_uuid(),null,%L,0,%L)',
    shop,next_lines,payments),'22023');
  perform pg_temp.expect_f4(format('select public.register_workshop_sale(%L,gen_random_uuid(),null,%L,3000,%L)',
    shop,next_lines,payments),'22023');
  -- Suma de pago correcta pero efectivo recibido insuficiente.
  perform pg_temp.expect_f4(format('select public.register_workshop_sale(%L,gen_random_uuid(),null,%L,200,%L)',
    shop,next_lines,jsonb_set(payments,'{0,cashReceivedCents}','900')),'22023');

  folio_two := public.register_workshop_sale(shop,gen_random_uuid(),null,jsonb_set(next_lines,'{0,quantity}','1'),0,
    '[{"method":"Transferencia","amountCents":1000}]');
  perform pg_temp.assert_f4(folio_two=left(folio_one,7)||'002','El segundo folio debe ser consecutivo');
  perform set_config('f4.cancel',folio_two,true);
  perform pg_temp.expect_f4(format('select public.cancel_workshop_sale(%L,%L,%L)',shop,folio_two,'Prueba'),'42501');
  perform pg_temp.expect_f4(format('select public.workshop_report(%L,%L,%L)',shop,current_setting('f4.day'),current_setting('f4.day')),'42501');
  perform pg_temp.expect_f4(format('select * from public.workshop_team(%L)',shop),'42501');
  perform pg_temp.expect_f4(format('select public.record_workshop_expense(%L,gen_random_uuid(),%L,100,%L,%L,null)',
    shop,'Renta',current_setting('f4.day'),'Efectivo'),'42501');
  perform pg_temp.expect_f4(format('select public.register_workshop_purchase(%L,gen_random_uuid(),null,%L,null)',shop,'[]'),'42501');
  perform pg_temp.expect_f4(format('select public.save_workshop_supplier(%L,gen_random_uuid(),null,%L,null,null,null,true)',shop,'Proveedor'),'42501');
  perform pg_temp.expect_f4(format('update public.counter_sales set status=%L where workshop_id=%L','cancelled',shop),'42501');
end;
$$;

select set_config('request.jwt.claim.sub','f4000000-0000-4000-8000-000000000001',true);
do $$
declare
  shop uuid := current_setting('f4.shop')::uuid;
  item uuid := current_setting('f4.item')::uuid;
  fabric uuid := 'f4300000-0000-4000-8000-000000000001';
  thread uuid := 'f4400000-0000-4000-8000-000000000001';
  day date := current_setting('f4.day')::date;
  supplier uuid;
  req uuid := gen_random_uuid();
  purchase_one text;
  purchase_two text;
  purchase_lines jsonb := jsonb_build_array(
    jsonb_build_object('kind','fabrics','itemId',fabric,'quantity',2.5,'unitCents',1000),
    jsonb_build_object('kind','threads','itemId',thread,'quantity',3,'unitCents',500));
  expense_id uuid;
  deletion uuid := gen_random_uuid();
  temporary_expense uuid := gen_random_uuid();
  report jsonb;
  zones jsonb;
begin
  perform public.cancel_workshop_sale(shop,current_setting('f4.cancel'),'Captura duplicada');
  perform pg_temp.expect_f4(format('select public.cancel_workshop_sale(%L,%L,%L)',shop,current_setting('f4.cancel'),'Dos veces'),'22023');
  perform pg_temp.assert_f4((select stock from public.finished_garments where id=item)=3,'La devolución debe restituir una pieza');
  perform pg_temp.assert_f4((select count(*) from public.finished_garment_movements where workshop_id=shop and kind='Venta')=2
    and (select count(*) from public.finished_garment_movements where workshop_id=shop and kind='Devolución')=1,'Movimientos de venta/cancelación');
  supplier := public.save_workshop_supplier(shop,gen_random_uuid(),null,'Proveedor ficticio','9990000001',null,null,true);
  purchase_one := public.register_workshop_purchase(shop,req,supplier,purchase_lines,'Compra de prueba');
  perform pg_temp.assert_f4(public.register_workshop_purchase(shop,req,supplier,purchase_lines,'Compra de prueba')=purchase_one,'Reintento de compra');
  purchase_two := public.register_workshop_purchase(shop,gen_random_uuid(),supplier,
    jsonb_build_array(jsonb_build_object('kind','threads','itemId',thread,'quantity',1,'unitCents',600)),null);
  perform pg_temp.assert_f4(purchase_one ~ '^C-[0-9]{4}-001$' and purchase_two=left(purchase_one,7)||'002','Folios de compra');
  perform pg_temp.assert_f4((select stock_meters from public.fabrics where id=fabric)=7.5,'Debe sumar 2.5 m una vez');
  perform pg_temp.assert_f4((select stock_spools from public.threads where id=thread)=6,'Debe sumar 4 carretes');
  perform pg_temp.assert_f4((select cost_per_meter_cents from public.get_workshop_quote_fabric_costs(shop) where fabric_id=fabric)=1000,'Último costo de compra');
  perform pg_temp.assert_f4((select count(*) from public.inventory_adjustments a where a.workshop_id=shop and a.reason='Compra recibida'
    and a.note in ('Compra '||purchase_one,'Compra '||purchase_two))=3,'Compra usa el historial de stock');

  perform pg_temp.expect_f4(format('select public.record_workshop_expense(%L,gen_random_uuid(),%L,500,%L,%L,null)',shop,'Otro',day,'Efectivo'),'22023');
  expense_id := public.record_workshop_expense(shop,gen_random_uuid(),'Luz y agua',500,day,'Efectivo',null);
  perform public.record_workshop_expense(shop,temporary_expense,'Otro',100,day,'Tarjeta','Ensayo de eliminación');
  perform public.delete_workshop_expense(shop,deletion,temporary_expense);
  perform public.delete_workshop_expense(shop,deletion,temporary_expense);
  perform public.record_workshop_expense(shop,temporary_expense,'Otro',100,day,'Tarjeta','Ensayo de eliminación');
  perform pg_temp.assert_f4((select count(*) from public.expenses where workshop_id=shop)=1,'El reintento no debe revivir el gasto eliminado');

  perform public.set_workshop_settings(shop,gen_random_uuid(),'Tekit','9990000001',null,null,'Gracias',15,5,2,2);
  perform pg_temp.assert_f4((select count(*) from public.workshop_team(shop))=3,'Equipo del taller');
  zones := jsonb_build_array(
    jsonb_build_object('zone','front-left-strip','designId','f4500000-0000-4000-8000-000000000001',
      'threadIds',jsonb_build_array(thread),'repeat',1,'mirror',false),
    jsonb_build_object('zone','front-right-strip','designId','f4500000-0000-4000-8000-000000000001',
      'threadIds',jsonb_build_array(thread),'repeat',1,'mirror',true)
  );
  perform public.confirm_workshop_order(shop,gen_random_uuid(),'f4200000-0000-4000-8000-000000000001',
    jsonb_build_object('garment','Guayabera tradicional','size','40','quantity',1,'fabricId',fabric,
      'collar','Camisero','sleeve','Corta','pockets',2,'frontPleats',0,'backPleats',0,'embroideries',zones),3000,1000);
  report := public.workshop_report(shop,day,day);
  perform pg_temp.assert_f4((report->>'incomeCents')::bigint=2800 and (report->>'counterSalesCents')::bigint=1800
    and (report->>'purchasesCents')::bigint=4600 and (report->>'expensesCents')::bigint=500
    and (report->>'profitApproxCents')::bigint=-2300 and (report->>'averageTicketCents')::int=1800,'Totales de reporte');
  perform pg_temp.assert_f4((report#>>'{dailyIncome,0,cashCents}')::int=1000
    and (report#>>'{dailyIncome,0,cardCents}')::int=800
    and (report#>>'{dailyIncome,0,transferCents}')::int=0
    and (report#>>'{dailyIncome,0,orderPaymentsCents}')::int=1000,'Métodos e ingresos');
  perform pg_temp.assert_f4((report#>>'{confirmedOrders,count}')::int=1
    and (report#>>'{confirmedOrders,amountCents}')::int=3000
    and (report#>>'{receivables,days0to15}')::int=2000
    and (report#>>'{topDesigns,0,orders}')::int=1
    and (report#>>'{piecesByGarment,0,pieces}')::int=2,'Pedidos, cartera, bordados y prendas');
  perform pg_temp.expect_f4(format('select public.workshop_report(%L,%L,%L)',shop,day,day+366),'22023');
end;
$$;

select set_config('request.jwt.claim.sub','f4000000-0000-4000-8000-000000000003',true);
do $$
declare
  shop uuid := current_setting('f4.shop')::uuid;
begin
  perform pg_temp.assert_f4(not exists(select 1 from public.counter_sales) and not exists(select 1 from public.counter_sale_lines)
    and not exists(select 1 from public.counter_sale_payments) and not exists(select 1 from public.purchases)
    and not exists(select 1 from public.expenses),'Producción no consulta finanzas');
  perform pg_temp.assert_f4(exists(select 1 from public.workshop_settings where workshop_id=shop),'Producción consulta preferencias');
  perform pg_temp.expect_f4(format('select public.register_workshop_sale(%L,gen_random_uuid(),null,%L,0,%L)',shop,'[]','[]'),'42501');
  perform pg_temp.expect_f4(format('select public.workshop_report(%L,%L,%L)',shop,current_setting('f4.day'),current_setting('f4.day')),'42501');
  perform pg_temp.expect_f4(format('select * from public.workshop_team(%L)',shop),'42501');
end;
$$;

reset role;
rollback;
