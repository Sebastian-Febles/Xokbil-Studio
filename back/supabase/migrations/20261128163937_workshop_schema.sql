-- A2. Base relacional de Xokbil Studio.
-- Las referencias compuestas impiden asociar registros de talleres distintos.

create table public.workshops (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now()
);

create table public.workshop_members (
  workshop_id uuid not null references public.workshops (id),
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'counter', 'production')),
  primary key (workshop_id, user_id)
);

create table public.customers (
  workshop_id uuid not null references public.workshops (id),
  id uuid not null default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  phone text check (phone ~ '^[0-9]{10}$'),
  usual_size text check (btrim(usual_size) <> ''),
  created_at timestamptz not null default now(),
  primary key (workshop_id, id)
);

create table public.fabrics (
  workshop_id uuid not null references public.workshops (id),
  id uuid not null default gen_random_uuid(),
  code text not null check (btrim(code) <> ''),
  name text not null check (btrim(name) <> ''),
  stock_meters numeric(12, 3) not null default 0
    check (stock_meters between 0 and 999999999.999),
  cost_per_meter_cents integer not null default 0 check (cost_per_meter_cents >= 0),
  primary key (workshop_id, id),
  unique (workshop_id, code)
);

create table public.threads (
  workshop_id uuid not null references public.workshops (id),
  id uuid not null default gen_random_uuid(),
  code text not null check (btrim(code) <> ''),
  name text not null check (btrim(name) <> ''),
  stock_spools integer not null default 0 check (stock_spools >= 0),
  primary key (workshop_id, id),
  unique (workshop_id, code)
);

create table public.embroidery_designs (
  workshop_id uuid not null references public.workshops (id),
  id uuid not null default gen_random_uuid(),
  code text not null check (btrim(code) <> ''),
  name text not null check (btrim(name) <> ''),
  reference_path text check (btrim(reference_path) <> ''),
  dst_path text check (btrim(dst_path) <> ''),
  primary key (workshop_id, id),
  unique (workshop_id, code)
);

create table public.garment_templates (
  workshop_id uuid not null references public.workshops (id),
  id uuid not null default gen_random_uuid(),
  code text not null check (btrim(code) <> ''),
  name text not null check (btrim(name) <> ''),
  fabric_id uuid,
  embroidery_design_id uuid,
  thread_id uuid,
  configuration jsonb not null check (jsonb_typeof(configuration) = 'object'),
  primary key (workshop_id, id),
  unique (workshop_id, code),
  foreign key (workshop_id, fabric_id) references public.fabrics (workshop_id, id),
  foreign key (workshop_id, embroidery_design_id) references public.embroidery_designs (workshop_id, id),
  foreign key (workshop_id, thread_id) references public.threads (workshop_id, id)
);

create table public.orders (
  workshop_id uuid not null references public.workshops (id),
  id uuid not null default gen_random_uuid(),
  customer_id uuid not null,
  folio text not null check (btrim(folio) <> ''),
  status text not null default 'draft' check (status in ('draft', 'confirmed', 'cancelled')),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  due_on date,
  primary key (workshop_id, id),
  unique (workshop_id, folio),
  foreign key (workshop_id, customer_id) references public.customers (workshop_id, id),
  check (status = 'cancelled' or (status = 'confirmed') = (confirmed_at is not null))
);

create table public.order_garments (
  workshop_id uuid not null,
  id uuid not null default gen_random_uuid(),
  order_id uuid not null,
  fabric_id uuid not null,
  garment text not null check (btrim(garment) <> ''),
  size text not null check (btrim(size) <> ''),
  quantity integer not null check (quantity > 0),
  unit_price_cents integer not null check (unit_price_cents > 0),
  collar text not null check (btrim(collar) <> ''),
  sleeve text not null check (btrim(sleeve) <> ''),
  pockets smallint not null check (pockets >= 0),
  front_pleats smallint not null default 0 check (front_pleats >= 0),
  back_pleats smallint not null default 0 check (back_pleats >= 0),
  pleat_width_cm numeric(6, 3) check (pleat_width_cm > 0 and pleat_width_cm <= 999.999),
  pleat_gap_cm numeric(6, 3) check (pleat_gap_cm between 0 and 999.999),
  embroidery_design_id uuid,
  thread_id uuid,
  embroidery_placement text check (embroidery_placement in ('front-left', 'front-right', 'back')),
  primary key (workshop_id, id),
  foreign key (workshop_id, order_id) references public.orders (workshop_id, id),
  foreign key (workshop_id, fabric_id) references public.fabrics (workshop_id, id),
  foreign key (workshop_id, embroidery_design_id) references public.embroidery_designs (workshop_id, id),
  foreign key (workshop_id, thread_id) references public.threads (workshop_id, id),
  check ((front_pleats = 0 and back_pleats = 0) or (pleat_width_cm is not null and pleat_gap_cm is not null)),
  check (
    (embroidery_design_id is null and thread_id is null and embroidery_placement is null)
    or (embroidery_design_id is not null and thread_id is not null and embroidery_placement is not null)
  )
);

create table public.payments (
  workshop_id uuid not null,
  id uuid not null default gen_random_uuid(),
  order_id uuid not null,
  request_id uuid not null,
  kind text not null check (kind in ('deposit', 'payment')),
  amount_cents integer not null check (amount_cents > 0),
  paid_at timestamptz not null default now(),
  primary key (workshop_id, id),
  unique (workshop_id, request_id),
  foreign key (workshop_id, order_id) references public.orders (workshop_id, id)
);

create table public.production_orders (
  workshop_id uuid not null,
  id uuid not null default gen_random_uuid(),
  order_id uuid not null,
  stage text not null default 'pending'
    check (stage in ('pending', 'cutting', 'embroidery', 'assembly', 'ready', 'delivered')),
  updated_at timestamptz not null default now(),
  primary key (workshop_id, id),
  unique (workshop_id, order_id),
  foreign key (workshop_id, order_id) references public.orders (workshop_id, id)
);

create table public.technical_sheets (
  workshop_id uuid not null,
  id uuid not null default gen_random_uuid(),
  order_id uuid not null,
  revision integer not null check (revision > 0),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  issued_at timestamptz not null default now(),
  primary key (workshop_id, id),
  unique (workshop_id, order_id, revision),
  foreign key (workshop_id, order_id) references public.orders (workshop_id, id)
);

create index workshop_members_user_idx on public.workshop_members (user_id);
create unique index customers_phone_idx on public.customers (workshop_id, phone) where phone is not null;
create index garment_templates_fabric_idx on public.garment_templates (workshop_id, fabric_id);
create index garment_templates_design_idx on public.garment_templates (workshop_id, embroidery_design_id);
create index garment_templates_thread_idx on public.garment_templates (workshop_id, thread_id);
create index orders_customer_history_idx on public.orders (workshop_id, customer_id, created_at desc);
create index order_garments_order_idx on public.order_garments (workshop_id, order_id);
create index order_garments_fabric_idx on public.order_garments (workshop_id, fabric_id);
create index order_garments_design_idx on public.order_garments (workshop_id, embroidery_design_id);
create index order_garments_thread_idx on public.order_garments (workshop_id, thread_id);
create index payments_order_history_idx on public.payments (workshop_id, order_id, paid_at);
create unique index payments_one_deposit_idx on public.payments (workshop_id, order_id) where kind = 'deposit';
create index production_orders_stage_idx on public.production_orders (workshop_id, stage, updated_at);

-- A3 agregará las políticas por membresía y rol. A2 solo habilita acceso de servidor.
alter table public.workshops enable row level security;
alter table public.workshop_members enable row level security;
alter table public.customers enable row level security;
alter table public.fabrics enable row level security;
alter table public.threads enable row level security;
alter table public.embroidery_designs enable row level security;
alter table public.garment_templates enable row level security;
alter table public.orders enable row level security;
alter table public.order_garments enable row level security;
alter table public.payments enable row level security;
alter table public.production_orders enable row level security;
alter table public.technical_sheets enable row level security;

revoke all privileges on
  public.workshops, public.workshop_members, public.customers,
  public.fabrics, public.threads, public.embroidery_designs, public.garment_templates,
  public.orders, public.order_garments, public.payments, public.production_orders,
  public.technical_sheets
from public, anon, authenticated;

grant select, insert, update, delete on
  public.workshops, public.workshop_members, public.customers,
  public.fabrics, public.threads, public.embroidery_designs, public.garment_templates,
  public.orders, public.order_garments, public.payments, public.production_orders,
  public.technical_sheets
to service_role;

