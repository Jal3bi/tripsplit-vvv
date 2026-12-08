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

alter publication supabase_realtime add table public.audit_logs;
