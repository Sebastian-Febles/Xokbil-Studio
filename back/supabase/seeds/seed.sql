-- Datos ficticios para desarrollo local.
insert into public.workshops (slug, name)
values ('tekit-demo', 'Taller de demostración Tekit')
on conflict (slug) do nothing;

insert into public.customers (workshop_id, id, name, usual_size)
select id, '10000000-0000-4000-8000-000000000001', 'Cliente de muestra', '40'
from public.workshops where slug = 'tekit-demo'
on conflict (workshop_id, id) do nothing;

insert into public.fabrics (workshop_id, code, name, stock_meters, cost_per_meter_cents)
select id, 'linen-flame', 'Lino flamé blanco', 12.000, 19000
from public.workshops where slug = 'tekit-demo'
on conflict (workshop_id, code) do nothing;

insert into public.threads (workshop_id, code, name, stock_spools)
select id, '1042', 'Azul', 4
from public.workshops where slug = 'tekit-demo'
on conflict (workshop_id, code) do nothing;

insert into public.embroidery_designs (workshop_id, code, name)
select id, 'hummingbird', 'Colibrí'
from public.workshops where slug = 'tekit-demo'
on conflict (workshop_id, code) do nothing;

insert into public.garment_templates (
  workshop_id, code, name, fabric_id, embroidery_design_id, thread_id, configuration
)
select w.id, 'classic-tekit', 'Clásica Tekit', f.id, e.id, t.id,
  '{"garment":"Guayabera tradicional","size":"40","quantity":2,"collar":"Camisero",
    "sleeve":"Larga","pockets":4,"frontPleats":10,"backPleats":10,"pleatWidthCm":0.3,
    "pleatGapCm":0.3,"embroideryPlacement":"front-left"}'::jsonb
from public.workshops w
join public.fabrics f on f.workshop_id = w.id and f.code = 'linen-flame'
join public.embroidery_designs e on e.workshop_id = w.id and e.code = 'hummingbird'
join public.threads t on t.workshop_id = w.id and t.code = '1042'
where w.slug = 'tekit-demo'
on conflict (workshop_id, code) do nothing;

