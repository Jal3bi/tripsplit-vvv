-- Run this quick migration in Supabase SQL Editor if you already ran the initial schema.sql
-- Adds percentage/shares split support, receipt photo URLs, and persistent audit logs.

alter table public.expenses drop constraint if exists expenses_split_type_check;
alter table public.expenses add constraint expenses_split_type_check
  check (split_type in ('equal', 'exact', 'percentage', 'shares'));

alter table public.trips add column if not exists budget_cents bigint null;
alter table public.expenses add column if not exists receipt_url text null;
alter table public.expenses add column if not exists stop_id uuid null references public.stops(id) on delete set null;
alter table public.stops add column if not exists skipped_member_ids text[] not null default '{}';
alter table public.members add column if not exists passcode text null;

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  actor_name text not null,
  action text not null check (action in ('created', 'edited', 'deleted', 'joined', 'left', 'settled', 'reopened')),
  entity_type text not null check (entity_type in ('trip', 'stop', 'expense', 'member', 'settlement')),
  summary text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_trip_created on public.audit_logs(trip_id, created_at desc);
alter table public.audit_logs enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'audit_logs' and policyname = 'Public audit access'
  ) then
    create policy "Public audit access" on public.audit_logs for all using (true) with check (true);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'audit_logs'
  ) then
    alter publication supabase_realtime add table public.audit_logs;
  end if;
exception
  when duplicate_object then null;
end $$;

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
