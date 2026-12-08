import type { SupabaseClient } from '@supabase/supabase-js';
import { buildRajasthanDemoBundle } from '../demo-seed';
import { RepoError, logNonFatalError } from '../errors';
import type {
  AuditLogRecord,
  ExpenseSplit,
  ExpenseWithSplits,
  Member,
  SettlementPayment,
  Stop,
  Trip,
  TripBundle,
} from '../types';
import { cacheTripBundleOffline, readLocalAuditLogs } from './local-adapter';
import {
  groupSplitsByExpense,
  mapExpenseRows,
  mapSafeMemberRow,
  mapSettlementRows,
  mapStopRows,
  toMemberDbRow,
} from './mappers';

const REALTIME_DEBOUNCE_MS = 300;

export async function fetchTripRow(
  supabase: SupabaseClient,
  tripId: string
): Promise<Trip | null> {
  const { data, error } = await supabase
    .from('trips')
    .select('*')
    .eq('id', tripId)
    .maybeSingle();
  if (error) throw new RepoError('NETWORK', error.message, error);
  return (data as Trip | null) ?? null;
}

export async function fetchSafeMembers(
  supabase: SupabaseClient,
  tripId: string
): Promise<Member[]> {
  const safeRes = await supabase.rpc('get_trip_members_safe', { p_trip_id: tripId });
  if (!safeRes.error) {
    return ((safeRes.data ?? []) as Member[]).map((m) => mapSafeMemberRow(m, true));
  }
  logNonFatalError('fetchSafeMembers.rpc', safeRes.error);
  const { data, error } = await supabase
    .from('members')
    .select(
      'id, trip_id, name, role, status, joined_at, left_at, avatar_color, upi_id, created_at'
    )
    .eq('trip_id', tripId)
    .order('joined_at', { ascending: true });
  if (error) throw new RepoError('NETWORK', error.message, error);
  return ((data ?? []) as Member[]).map((m) => mapSafeMemberRow(m, false));
}

export async function fetchStopsList(
  supabase: SupabaseClient,
  tripId: string
): Promise<Stop[]> {
  const { data, error } = await supabase
    .from('stops')
    .select('*')
    .eq('trip_id', tripId)
    .order('order_index', { ascending: true });
  if (error) throw new RepoError('NETWORK', error.message, error);
  return mapStopRows((data ?? []) as Stop[]);
}

export async function fetchExpensesWithSplits(
  supabase: SupabaseClient,
  tripId: string
): Promise<ExpenseWithSplits[]> {
  const [expensesRes, splitsRes] = await Promise.all([
    supabase
      .from('expenses')
      .select('*')
      .eq('trip_id', tripId)
      .order('expense_date', { ascending: false }),
    supabase
      .from('expense_splits')
      .select('*, expenses!inner(trip_id)')
      .eq('expenses.trip_id', tripId),
  ]);
  if (expensesRes.error) throw new RepoError('NETWORK', expensesRes.error.message);
  if (splitsRes.error) throw new RepoError('NETWORK', splitsRes.error.message);
  const splitMap = groupSplitsByExpense(
    (splitsRes.data ?? []) as Array<ExpenseSplit & { expenses?: unknown }>
  );
  return mapExpenseRows((expensesRes.data ?? []) as ExpenseWithSplits[], splitMap);
}

export async function fetchSettlementsList(
  supabase: SupabaseClient,
  tripId: string
): Promise<SettlementPayment[]> {
  const { data, error } = await supabase
    .from('settlement_payments')
    .select('*')
    .eq('trip_id', tripId)
    .order('paid_at', { ascending: false });
  if (error) throw new RepoError('NETWORK', error.message, error);
  return mapSettlementRows((data ?? []) as SettlementPayment[]);
}

export async function fetchAuditLogsList(
  supabase: SupabaseClient,
  tripId: string
): Promise<AuditLogRecord[]> {
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .eq('trip_id', tripId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) {
    logNonFatalError('fetchAuditLogs', error);
    return readLocalAuditLogs(tripId);
  }
  return (data ?? []) as AuditLogRecord[];
}

export async function assembleTripBundle(
  supabase: SupabaseClient,
  tripId: string
): Promise<TripBundle | null> {
  const trip = await fetchTripRow(supabase, tripId);
  if (!trip) return null;

  const [members, stops, expenses, settlements, auditLogs] = await Promise.all([
    fetchSafeMembers(supabase, tripId),
    fetchStopsList(supabase, tripId),
    fetchExpensesWithSplits(supabase, tripId),
    fetchSettlementsList(supabase, tripId),
    fetchAuditLogsList(supabase, tripId),
  ]);

  const bundle: TripBundle = { trip, members, stops, expenses, settlements, auditLogs };
  cacheTripBundleOffline(bundle);
  return bundle;
}

export async function seedDemoRecords(supabase: SupabaseClient): Promise<TripBundle> {
  const { data: existing } = await supabase
    .from('trips')
    .select('*')
    .eq('join_code', 'RAJ101')
    .maybeSingle();

  if (existing) {
    const bundle = await assembleTripBundle(supabase, existing.id);
    if (bundle) return bundle;
  }

  const demo = buildRajasthanDemoBundle();
  const { error: tripErr } = await supabase.from('trips').insert(demo.trip);
  if (tripErr) {
    const { data: retry } = await supabase
      .from('trips')
      .select('*')
      .eq('join_code', 'RAJ101')
      .maybeSingle();
    if (retry) {
      const bundle = await assembleTripBundle(supabase, retry.id);
      if (bundle) return bundle;
    }
    throw new RepoError('NETWORK', tripErr.message, tripErr);
  }

  const { error: memErr } = await supabase
    .from('members')
    .insert(demo.members.map(toMemberDbRow));
  if (memErr) throw new RepoError('NETWORK', memErr.message, memErr);

  const { error: stopErr } = await supabase.from('stops').insert(demo.stops);
  if (stopErr) throw new RepoError('NETWORK', stopErr.message, stopErr);

  const expenseRows = demo.expenses.map(({ splits: _s, ...rest }) => rest);
  const { error: expErr } = await supabase.from('expenses').insert(expenseRows);
  if (expErr) throw new RepoError('NETWORK', expErr.message, expErr);

  const splitRows = demo.expenses.flatMap((e) => e.splits);
  if (splitRows.length > 0) {
    const { error: splitErr } = await supabase.from('expense_splits').insert(splitRows);
    if (splitErr) throw new RepoError('NETWORK', splitErr.message, splitErr);
  }

  cacheTripBundleOffline(demo);
  return demo;
}

export function subscribeToRealtimeTables(
  supabase: SupabaseClient,
  tripId: string,
  onRemoteChange: (source: string) => void
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latestSource = 'realtime';

  const scheduleNotify = (source: string) => {
    latestSource = source;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      onRemoteChange(latestSource);
    }, REALTIME_DEBOUNCE_MS);
  };

  const tables = [
    { table: 'trips', filter: `id=eq.${tripId}` },
    { table: 'members', filter: `trip_id=eq.${tripId}` },
    { table: 'stops', filter: `trip_id=eq.${tripId}` },
    { table: 'expenses', filter: `trip_id=eq.${tripId}` },
    { table: 'expense_splits', filter: undefined },
    { table: 'settlement_payments', filter: `trip_id=eq.${tripId}` },
    { table: 'audit_logs', filter: `trip_id=eq.${tripId}` },
  ];

  let channel = supabase.channel(`trip-sync-${tripId}`);
  for (const cfg of tables) {
    const subCfg = cfg.filter
      ? { event: '*' as const, schema: 'public', table: cfg.table, filter: cfg.filter }
      : { event: '*' as const, schema: 'public', table: cfg.table };
    channel = channel.on('postgres_changes', subCfg, () => scheduleNotify(cfg.table));
  }
  channel.subscribe();

  return () => {
    if (timer) clearTimeout(timer);
    supabase.removeChannel(channel);
  };
}
