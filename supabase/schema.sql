-- TripSplit Database Schema for Supabase (PostgreSQL + Realtime)
-- Run this script in your Supabase Project -> SQL Editor

-- Enable UUID extension
create extension if not exists "pgcrypto";

-- 1. TRIPS TABLE
create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  origin text not null,
  destination text not null,
  start_date date not null,
  end_date date not null,
  base_currency text not null default 'INR',
  join_code text not null unique,
  budget_cents bigint null,
  status text not null default 'active' check (status in ('active', 'closed')),
  closed_at timestamptz null,
  version integer not null default 1,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. MEMBERS TABLE
create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  name text not null,
  role text not null default 'member' check (role in ('admin', 'member')),
  status text not null default 'active' check (status in ('active', 'left')),
  joined_at timestamptz not null default now(),
  left_at timestamptz null,
  avatar_color text not null default '#2563EB',
  upi_id text null,
  passcode text null,
  created_at timestamptz not null default now()
);

-- 3. ROUTE STOPS TABLE
create table if not exists public.stops (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  name text not null,
  order_index double precision not null,
  travel_mode_to_next text not null default 'car' check (
    travel_mode_to_next in ('car', 'bus', 'train', 'flight', 'bike', 'walking', 'none')
  ),
  arrival_at timestamptz null,
  departure_at timestamptz null,
  duration_hours double precision null,
  notes text null,
  lat double precision null,
  lng double precision null,
  skipped_member_ids text[] not null default '{}',
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. EXPENSES TABLE
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  title text not null,
  amount_cents bigint not null check (amount_cents > 0),
  category text not null check (
    category in ('stay', 'food', 'transport', 'activities', 'shopping', 'other')
  ),
  expense_date timestamptz not null,
  paid_by_member_id uuid not null references public.members(id) on delete cascade,
  split_type text not null default 'equal' check (split_type in ('equal', 'exact', 'percentage', 'shares')),
  is_fixed_advance boolean not null default false,
  notes text null,
  receipt_url text null,
  stop_id uuid null references public.stops(id) on delete set null,
  created_by_member_id uuid null references public.members(id) on delete set null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. EXPENSE SPLITS TABLE
create table if not exists public.expense_splits (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  amount_cents bigint not null check (amount_cents >= 0),
  is_explicit_override boolean not null default false,
  unique (expense_id, member_id)
);

-- 6. SETTLEMENT PAYMENTS TRACKING TABLE
create table if not exists public.settlement_payments (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  from_member_id uuid not null references public.members(id) on delete cascade,
  to_member_id uuid not null references public.members(id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  is_paid boolean not null default true,
  paid_at timestamptz not null default now(),
  note text null
);

-- 7. AUDIT LOGS TABLE (Edit & delete history)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  actor_name text not null,
  action text not null check (action in ('created', 'edited', 'deleted', 'joined', 'left', 'settled', 'reopened')),
  entity_type text not null check (entity_type in ('trip', 'stop', 'expense', 'member', 'settlement')),
  summary text not null,
  created_at timestamptz not null default now()
);

-- Indexes for performance
create index if not exists idx_trips_join_code on public.trips(join_code);
create index if not exists idx_members_trip_id on public.members(trip_id);
create index if not exists idx_stops_trip_order on public.stops(trip_id, order_index);
create index if not exists idx_expenses_trip_date on public.expenses(trip_id, expense_date);
create index if not exists idx_splits_expense_id on public.expense_splits(expense_id);
create index if not exists idx_settlement_trip_id on public.settlement_payments(trip_id);
create index if not exists idx_audit_trip_created on public.audit_logs(trip_id, created_at desc);

-- Row Level Security (Open collaborative link-based access for hackathon multi-user UX)
alter table public.trips enable row level security;
alter table public.members enable row level security;
alter table public.stops enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.settlement_payments enable row level security;
alter table public.audit_logs enable row level security;

create policy "Public trip access" on public.trips for all using (true) with check (true);
create policy "Public member access" on public.members for all using (true) with check (true);
create policy "Public stop access" on public.stops for all using (true) with check (true);
create policy "Public expense access" on public.expenses for all using (true) with check (true);
create policy "Public split access" on public.expense_splits for all using (true) with check (true);
create policy "Public settlement access" on public.settlement_payments for all using (true) with check (true);
create policy "Public audit access" on public.audit_logs for all using (true) with check (true);

-- Enable Supabase Realtime for collaborative live updates (idempotent)
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'trips',
    'members',
    'stops',
    'expenses',
    'expense_splits',
    'settlement_payments',
    'audit_logs'
  ]
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
exception
  when duplicate_object then null;
end $$;

-- Server-side Member PIN verification & safe member listing (never leaks passcode hashes to browsers)
create or replace function public.get_trip_members_safe(p_trip_id uuid)
returns table (
  id uuid,
  trip_id uuid,
  name text,
  role text,
  status text,
  joined_at timestamptz,
  left_at timestamptz,
  avatar_color text,
  upi_id text,
  has_pin boolean,
  created_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    m.id,
    m.trip_id,
    m.name,
    m.role,
    m.status,
    m.joined_at,
    m.left_at,
    m.avatar_color,
    m.upi_id,
    (m.passcode is not null and m.passcode <> '') as has_pin,
    m.created_at
  from public.members m
  where m.trip_id = p_trip_id
  order by m.joined_at asc;
$$;

create or replace function public.verify_member_pin(p_member_id uuid, p_pin_hash text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.members m
    where m.id = p_member_id
      and (m.passcode is null or m.passcode = '' or m.passcode = p_pin_hash)
  );
$$;

grant execute on function public.get_trip_members_safe(uuid) to anon, authenticated;
grant execute on function public.verify_member_pin(uuid, text) to anon, authenticated;

-- Column-level safeguard: prevent direct REST selects from reading members.passcode hashes
revoke select on public.members from anon, authenticated;
grant select (
  id,
  trip_id,
  name,
  role,
  status,
  joined_at,
  left_at,
  avatar_color,
  upi_id,
  created_at
) on public.members to anon, authenticated;
