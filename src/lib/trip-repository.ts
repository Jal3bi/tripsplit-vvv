import { hashMemberPin } from './crypto';
import { buildRajasthanDemoBundle } from './demo-seed';
import { resolvePlaceWithFallback } from './place-knowledge';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import {
  AVATAR_COLORS,
  computeFractionalOrderIndex,
  formatMoney,
  generateJoinCode,
} from './tripsplit-engine';
import type {
  AuditLogRecord,
  ExpenseCategory,
  ExpenseSplit,
  ExpenseWithSplits,
  Member,
  MemberRole,
  SettlementPayment,
  SplitType,
  Stop,
  TravelMode,
  Trip,
  TripBundle,
} from './types';

const LOCAL_STORAGE_KEY = 'tripsplit_local_bundles_v1';
const OFFLINE_CACHE_KEY = 'tripsplit_offline_cache_v1';
const LOCAL_AUDIT_KEY = 'tripsplit_local_audit_v1';
const BROADCAST_CHANNEL_NAME = 'tripsplit_realtime_sync';

function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function readJsonStore<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStore(key: string, value: unknown) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

function readLocalBundles(): Record<string, TripBundle> {
  return readJsonStore<Record<string, TripBundle>>(LOCAL_STORAGE_KEY, {});
}

function writeLocalBundles(bundles: Record<string, TripBundle>, notifyTripId?: string) {
  writeJsonStore(LOCAL_STORAGE_KEY, bundles);
  if (notifyTripId && typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      ch.postMessage({ tripId: notifyTripId, ts: Date.now() });
      ch.close();
    } catch {
      // ignore
    }
  }
}

function cacheTripBundleOffline(bundle: TripBundle) {
  const cache = readJsonStore<Record<string, TripBundle>>(OFFLINE_CACHE_KEY, {});
  cache[bundle.trip.id] = bundle;
  writeJsonStore(OFFLINE_CACHE_KEY, cache);
}

function getCachedTripBundleOffline(tripId: string): TripBundle | null {
  const cache = readJsonStore<Record<string, TripBundle>>(OFFLINE_CACHE_KEY, {});
  return cache[tripId] ?? null;
}

function getCachedTripsOffline(): Trip[] {
  const cache = readJsonStore<Record<string, TripBundle>>(OFFLINE_CACHE_KEY, {});
  return Object.values(cache)
    .map((b) => b.trip)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

function ensureLocalDemoSeeded(): Record<string, TripBundle> {
  const bundles = readLocalBundles();
  const hasDemo = Object.values(bundles).some((b) => b.trip.join_code === 'RAJ101');
  if (!hasDemo) {
    const demo = buildRajasthanDemoBundle();
    demo.auditLogs = [];
    bundles[demo.trip.id] = demo;
    writeLocalBundles(bundles);
  }
  return bundles;
}

function readLocalAuditLogs(tripId: string): AuditLogRecord[] {
  const all = readJsonStore<Record<string, AuditLogRecord[]>>(LOCAL_AUDIT_KEY, {});
  return all[tripId] ?? [];
}

function appendLocalAuditLog(record: AuditLogRecord) {
  const all = readJsonStore<Record<string, AuditLogRecord[]>>(LOCAL_AUDIT_KEY, {});
  const list = all[record.trip_id] ?? [];
  all[record.trip_id] = [record, ...list].slice(0, 150);
  writeJsonStore(LOCAL_AUDIT_KEY, all);
}

export async function logAuditEvent(input: {
  tripId: string;
  actorName: string;
  action: AuditLogRecord['action'];
  entityType: AuditLogRecord['entity_type'];
  summary: string;
}): Promise<void> {
  const record: AuditLogRecord = {
    id: uuid(),
    trip_id: input.tripId,
    actor_name: input.actorName || 'Member',
    action: input.action,
    entity_type: input.entityType,
    summary: input.summary,
    created_at: new Date().toISOString(),
  };

  appendLocalAuditLog(record);

  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[input.tripId];
    if (bundle) {
      bundle.auditLogs = [record, ...(bundle.auditLogs ?? [])].slice(0, 150);
      writeLocalBundles(bundles, input.tripId);
    }
    return;
  }

  try {
    await supabase.from('audit_logs').insert(record);
  } catch {
    // Gracefully ignore if remote audit_logs table hasn't been migrated yet
  }
}

export interface CreateTripInput {
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  baseCurrency: string;
  creatorName: string;
  creatorUpiId?: string;
  creatorPasscode?: string;
  budgetCents?: number | null;
  travelMode?: TravelMode;
}

export async function listRecentTrips(): Promise<Trip[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    return Object.values(bundles)
      .map((b) => b.trip)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }

  try {
    const { data, error } = await supabase
      .from('trips')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(20);

    if (error) throw new Error(error.message);
    return (data ?? []) as Trip[];
  } catch {
    // Offline fallback
    return getCachedTripsOffline();
  }
}

function toMemberDbRow(member: Member) {
  const { has_pin: _hasPin, ...dbRow } = member;
  return dbRow;
}

export async function getOrSeedDemoTrip(): Promise<TripBundle> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const demo = Object.values(bundles).find((b) => b.trip.join_code === 'RAJ101');
    return demo ?? buildRajasthanDemoBundle();
  }

  const { data: existing } = await supabase
    .from('trips')
    .select('*')
    .eq('join_code', 'RAJ101')
    .maybeSingle();

  if (existing) {
    const bundle = await fetchTripBundle(existing.id);
    if (bundle) return bundle;
  }

  const demo = buildRajasthanDemoBundle();
  let { error: tripErr } = await supabase.from('trips').insert(demo.trip);
  if (tripErr) {
    const { budget_cents: _b, ...fallbackTrip } = demo.trip;
    const retryInsert = await supabase.from('trips').insert(fallbackTrip);
    tripErr = retryInsert.error;
  }
  if (tripErr) {
    const { data: retry } = await supabase
      .from('trips')
      .select('*')
      .eq('join_code', 'RAJ101')
      .maybeSingle();
    if (retry) {
      const b = await fetchTripBundle(retry.id);
      if (b) return b;
    }
    throw new Error(tripErr.message);
  }

  await supabase.from('members').insert(demo.members.map(toMemberDbRow));
  await supabase.from('stops').insert(demo.stops);

  const expenseRows = demo.expenses.map(({ splits: _s, ...rest }) => rest);
  await supabase.from('expenses').insert(expenseRows);

  const splitRows = demo.expenses.flatMap((e) => e.splits);
  if (splitRows.length > 0) {
    await supabase.from('expense_splits').insert(splitRows);
  }

  cacheTripBundleOffline(demo);
  return demo;
}

export async function createTrip(input: CreateTripInput): Promise<TripBundle> {
  const now = new Date().toISOString();
  const tripId = uuid();
  const creatorId = uuid();
  const originId = uuid();
  const destId = uuid();
  const joinCode = generateJoinCode();

  const [originGeo, destGeo] = await Promise.all([
    resolvePlaceWithFallback(input.origin),
    resolvePlaceWithFallback(input.destination),
  ]);

  const trip: Trip = {
    id: tripId,
    name: input.name.trim(),
    origin: input.origin.trim(),
    destination: input.destination.trim(),
    start_date: input.startDate,
    end_date: input.endDate,
    base_currency: input.baseCurrency,
    join_code: joinCode,
    budget_cents: input.budgetCents ?? null,
    status: 'active',
    closed_at: null,
    version: 1,
    is_demo: false,
    created_at: now,
    updated_at: now,
  };

  const hashedPasscode = input.creatorPasscode?.trim()
    ? await hashMemberPin(tripId, input.creatorPasscode.trim())
    : null;

  const creator: Member = {
    id: creatorId,
    trip_id: tripId,
    name: input.creatorName.trim(),
    role: 'admin',
    status: 'active',
    joined_at: `${input.startDate}T08:00:00.000Z`,
    left_at: null,
    avatar_color: AVATAR_COLORS[0],
    upi_id: input.creatorUpiId?.trim() || null,
    passcode: hashedPasscode,
    has_pin: Boolean(hashedPasscode),
    created_at: now,
  };

  const stops: Stop[] = [
    {
      id: originId,
      trip_id: tripId,
      name: input.origin.trim(),
      order_index: 1000,
      travel_mode_to_next: input.travelMode ?? 'train',
      arrival_at: `${input.startDate}T08:00:00.000Z`,
      departure_at: `${input.startDate}T09:00:00.000Z`,
      duration_hours: 1,
      notes: 'Trip origin',
      lat: originGeo.lat,
      lng: originGeo.lng,
      version: 1,
      created_at: now,
      updated_at: now,
    },
    {
      id: destId,
      trip_id: tripId,
      name: input.destination.trim(),
      order_index: 2000,
      travel_mode_to_next: 'none',
      arrival_at: `${input.endDate}T12:00:00.000Z`,
      departure_at: `${input.endDate}T18:00:00.000Z`,
      duration_hours: 6,
      notes: 'Final destination',
      lat: destGeo.lat,
      lng: destGeo.lng,
      version: 1,
      created_at: now,
      updated_at: now,
    },
  ];

  const bundle: TripBundle = {
    trip,
    members: [creator],
    stops,
    expenses: [],
    settlements: [],
    auditLogs: [],
  };

  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    bundles[tripId] = bundle;
    writeLocalBundles(bundles, tripId);
    cacheTripBundleOffline(bundle);
    return bundle;
  }

  let { error: tripErr } = await supabase.from('trips').insert(trip);
  if (tripErr) {
    const { budget_cents: _b, ...fallbackTrip } = trip;
    const retry = await supabase.from('trips').insert(fallbackTrip);
    tripErr = retry.error;
  }
  if (tripErr) throw new Error(tripErr.message);

  const creatorRow = toMemberDbRow(creator);
  let { error: memErr } = await supabase.from('members').insert(creatorRow);
  if (memErr) {
    const { passcode: _p, ...fallbackCreator } = creatorRow;
    const retry = await supabase.from('members').insert(fallbackCreator);
    memErr = retry.error;
  }
  if (memErr) throw new Error(memErr.message);

  const { error: stopErr } = await supabase.from('stops').insert(stops);
  if (stopErr) throw new Error(stopErr.message);

  cacheTripBundleOffline(bundle);
  return bundle;
}

export async function findTripByJoinCode(code: string): Promise<Trip | null> {
  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode) return null;

  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const match = Object.values(bundles).find(
      (b) => b.trip.join_code.toUpperCase() === cleanCode
    );
    return match?.trip ?? null;
  }

  const { data, error } = await supabase
    .from('trips')
    .select('*')
    .eq('join_code', cleanCode)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as Trip | null) ?? null;
}

export async function fetchTripBundle(tripId: string): Promise<TripBundle | null> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const local = bundles[tripId] ?? null;
    if (local) {
      local.members = local.members.map((m) => ({
        ...m,
        passcode: null,
        has_pin: m.has_pin ?? Boolean(m.passcode),
      }));
      local.auditLogs =
        local.auditLogs && local.auditLogs.length > 0
          ? local.auditLogs
          : readLocalAuditLogs(tripId);
    }
    return local;
  }

  try {
    const [
      tripRes,
      safeMembersRes,
      stopsRes,
      expensesRes,
      splitsRes,
      settlementsRes,
      auditRes,
    ] = await Promise.all([
      supabase.from('trips').select('*').eq('id', tripId).maybeSingle(),
      supabase.rpc('get_trip_members_safe', { p_trip_id: tripId }),
      supabase
        .from('stops')
        .select('*')
        .eq('trip_id', tripId)
        .order('order_index', { ascending: true }),
      supabase
        .from('expenses')
        .select('*')
        .eq('trip_id', tripId)
        .order('expense_date', { ascending: false }),
      supabase
        .from('expense_splits')
        .select('*, expenses!inner(trip_id)')
        .eq('expenses.trip_id', tripId),
      supabase
        .from('settlement_payments')
        .select('*')
        .eq('trip_id', tripId)
        .order('paid_at', { ascending: false }),
      supabase
        .from('audit_logs')
        .select('*')
        .eq('trip_id', tripId)
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    if (tripRes.error) throw new Error(tripRes.error.message);
    if (!tripRes.data) return null;

    // Fallback to safe explicit column projection (never selecting passcode) if RPC not yet migrated
    let resolvedMembers: Member[] = [];
    if (safeMembersRes.error) {
      const { data: fallbackMembers } = await supabase
        .from('members')
        .select('id, trip_id, name, role, status, joined_at, left_at, avatar_color, upi_id, created_at')
        .eq('trip_id', tripId)
        .order('joined_at', { ascending: true });
      resolvedMembers = ((fallbackMembers ?? []) as Member[]).map((m) => ({
        ...m,
        has_pin: false,
      }));
    } else {
      resolvedMembers = ((safeMembersRes.data ?? []) as Member[]).map((m) => ({
        ...m,
        has_pin: Boolean(m.has_pin),
      }));
    }

    const splitsByExpense = new Map<string, ExpenseSplit[]>();
    for (const row of (splitsRes.data ?? []) as Array<
      ExpenseSplit & { expenses?: unknown }
    >) {
      if (!row.expense_id) continue;
      const list = splitsByExpense.get(row.expense_id) ?? [];
      list.push({
        id: row.id,
        expense_id: row.expense_id,
        member_id: row.member_id,
        amount_cents: Number(row.amount_cents),
        is_explicit_override: Boolean(row.is_explicit_override),
      });
      splitsByExpense.set(row.expense_id, list);
    }

    const expenses: ExpenseWithSplits[] = (
      (expensesRes.data ?? []) as ExpenseWithSplits[]
    ).map((e) => ({
      ...e,
      amount_cents: Number(e.amount_cents),
      splits: splitsByExpense.get(e.id) ?? [],
    }));

    const remoteAudits = auditRes.error
      ? readLocalAuditLogs(tripId)
      : ((auditRes.data ?? []) as AuditLogRecord[]);

    const bundle: TripBundle = {
      trip: tripRes.data as Trip,
      members: resolvedMembers,
      stops: ((stopsRes.data ?? []) as Stop[]).sort(
        (a, b) => a.order_index - b.order_index
      ),
      expenses,
      settlements: ((settlementsRes.data ?? []) as SettlementPayment[]).map((s) => ({
        ...s,
        amount_cents: Number(s.amount_cents),
      })),
      auditLogs: remoteAudits,
    };

    cacheTripBundleOffline(bundle);
    return bundle;
  } catch (err) {
    // If offline or transient network error, serve cached trip cleanly
    const cached = getCachedTripBundleOffline(tripId);
    if (cached) return cached;
    throw err;
  }
}

export async function verifyMemberSeatPin(
  tripId: string,
  memberId: string,
  rawPin: string
): Promise<boolean> {
  const hashed = await hashMemberPin(tripId, rawPin.trim());
  const supabase = getSupabaseClient();

  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[tripId];
    const member = bundle?.members.find((m) => m.id === memberId);
    if (!member) return false;
    if (!member.passcode) return true;
    return member.passcode === hashed || member.passcode === rawPin.trim();
  }

  const { data, error } = await supabase.rpc('verify_member_pin', {
    p_member_id: memberId,
    p_pin_hash: hashed,
  });

  if (!error) {
    return Boolean(data);
  }

  // Fallback only if RPC function hasn't been created in Supabase yet
  const { data: row } = await supabase
    .from('members')
    .select('passcode')
    .eq('id', memberId)
    .maybeSingle();
  const stored = (row as { passcode?: string | null } | null)?.passcode;
  if (!stored) return true;
  return stored === hashed || stored === rawPin.trim();
}

export async function addMemberToTrip(input: {
  tripId: string;
  name: string;
  role?: MemberRole;
  joinedAtIso?: string;
  upiId?: string;
  passcode?: string;
  existingCount?: number;
  actorName?: string;
}): Promise<Member> {
  const hashedPasscode = input.passcode?.trim()
    ? await hashMemberPin(input.tripId, input.passcode.trim())
    : null;

  const member: Member = {
    id: uuid(),
    trip_id: input.tripId,
    name: input.name.trim(),
    role: input.role ?? 'member',
    status: 'active',
    joined_at: input.joinedAtIso ?? new Date().toISOString(),
    left_at: null,
    avatar_color:
      AVATAR_COLORS[
        (input.existingCount ?? Math.floor(Math.random() * 8)) % AVATAR_COLORS.length
      ],
    upi_id: input.upiId?.trim() || null,
    passcode: hashedPasscode,
    has_pin: Boolean(hashedPasscode),
    created_at: new Date().toISOString(),
  };

  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[input.tripId];
    if (!bundle) throw new Error('Trip not found');
    bundle.members = [...bundle.members, member];
    bundle.trip.updated_at = new Date().toISOString();
    writeLocalBundles(bundles, input.tripId);
    return member;
  }

  const memberRow = toMemberDbRow(member);
  let { error } = await supabase.from('members').insert(memberRow);
  if (error) {
    const { passcode: _p, ...fallbackMember } = memberRow;
    const retry = await supabase.from('members').insert(fallbackMember);
    error = retry.error;
  }
  if (error) throw new Error(error.message);
  await supabase
    .from('trips')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', input.tripId);
  return member;
}

export async function updateMemberStatus(input: {
  tripId: string;
  memberId: string;
  memberName?: string;
  actorName?: string;
  status: 'active' | 'left';
  leftAtIso?: string | null;
  joinedAtIso?: string;
  role?: MemberRole;
}): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[input.tripId];
    if (!bundle) throw new Error('Trip not found');
    bundle.members = bundle.members.map((m) =>
      m.id === input.memberId
        ? {
            ...m,
            status: input.status,
            left_at:
              input.status === 'left'
                ? input.leftAtIso ?? new Date().toISOString()
                : null,
            joined_at: input.joinedAtIso ?? m.joined_at,
            role: input.role ?? m.role,
          }
        : m
    );
    bundle.trip.updated_at = new Date().toISOString();
    writeLocalBundles(bundles, input.tripId);
  } else {
    const patch: Partial<Member> = {
      status: input.status,
      left_at:
        input.status === 'left'
          ? input.leftAtIso ?? new Date().toISOString()
          : null,
    };
    if (input.joinedAtIso) patch.joined_at = input.joinedAtIso;
    if (input.role) patch.role = input.role;

    const { error } = await supabase
      .from('members')
      .update(patch)
      .eq('id', input.memberId);
    if (error) throw new Error(error.message);
  }

  if (input.memberName) {
    await logAuditEvent({
      tripId: input.tripId,
      actorName: input.actorName ?? 'Admin',
      action: input.status === 'left' ? 'left' : 'edited',
      entityType: 'member',
      summary: input.role
        ? `updated ${input.memberName}'s role to ${input.role}`
        : input.status === 'left'
          ? `marked ${input.memberName} as left`
          : `reactivated ${input.memberName}`,
    });
  }
}

export async function upsertStop(input: {
  tripId: string;
  stopId?: string;
  name: string;
  insertAfterStopId?: string | null;
  insertAtStart?: boolean;
  travelModeToNext: TravelMode;
  arrivalAt: string | null;
  departureAt: string | null;
  durationHours: number | null;
  notes: string | null;
  existingStops: Stop[];
  expectedVersion?: number;
  actorName?: string;
}): Promise<Stop> {
  const now = new Date().toISOString();
  const geo = await resolvePlaceWithFallback(input.name);
  const sorted = [...input.existingStops].sort((a, b) => a.order_index - b.order_index);

  const supabase = getSupabaseClient();

  if (input.stopId) {
    const existing = sorted.find((s) => s.id === input.stopId);
    if (!existing) throw new Error('Stop no longer exists — list refreshed.');

    const updatedStop: Stop = {
      ...existing,
      name: input.name.trim(),
      travel_mode_to_next: input.travelModeToNext,
      arrival_at: input.arrivalAt,
      departure_at: input.departureAt,
      duration_hours: input.durationHours,
      notes: input.notes,
      lat:
        existing.name.toLowerCase() === input.name.trim().toLowerCase()
          ? existing.lat
          : geo.lat,
      lng:
        existing.name.toLowerCase() === input.name.trim().toLowerCase()
          ? existing.lng
          : geo.lng,
      version: existing.version + 1,
      updated_at: now,
    };

    if (!supabase) {
      const bundles = ensureLocalDemoSeeded();
      const bundle = bundles[input.tripId];
      if (!bundle) throw new Error('Trip not found');
      bundle.stops = bundle.stops.map((s) => (s.id === input.stopId ? updatedStop : s));
      bundle.trip.updated_at = now;
      writeLocalBundles(bundles, input.tripId);
    } else {
      let query = supabase
        .from('stops')
        .update({
          name: updatedStop.name,
          travel_mode_to_next: updatedStop.travel_mode_to_next,
          arrival_at: updatedStop.arrival_at,
          departure_at: updatedStop.departure_at,
          duration_hours: updatedStop.duration_hours,
          notes: updatedStop.notes,
          lat: updatedStop.lat,
          lng: updatedStop.lng,
          version: updatedStop.version,
          updated_at: now,
        })
        .eq('id', input.stopId);

      if (input.expectedVersion !== undefined) {
        query = query.eq('version', input.expectedVersion);
      }

      const { data, error } = await query.select('*').maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) {
        throw new Error(
          'Another member edited this stop simultaneously. Latest route has been reloaded.'
        );
      }
    }

    await logAuditEvent({
      tripId: input.tripId,
      actorName: input.actorName ?? 'Member',
      action: 'edited',
      entityType: 'stop',
      summary: `edited stop "${updatedStop.name}"`,
    });
    return updatedStop;
  }

  let prevIdx: number | null = null;
  let nextIdx: number | null = null;

  if (input.insertAtStart && sorted.length > 0) {
    prevIdx = null;
    nextIdx = sorted[0].order_index;
  } else if (input.insertAfterStopId) {
    const afterPos = sorted.findIndex((s) => s.id === input.insertAfterStopId);
    if (afterPos !== -1) {
      prevIdx = sorted[afterPos].order_index;
      nextIdx = afterPos + 1 < sorted.length ? sorted[afterPos + 1].order_index : null;
    } else if (sorted.length > 0) {
      prevIdx = sorted[sorted.length - 1].order_index;
    }
  } else if (sorted.length > 0) {
    prevIdx = sorted[sorted.length - 1].order_index;
  }

  const orderIndex = computeFractionalOrderIndex(prevIdx, nextIdx);

  const prevStopToPromote =
    nextIdx === null &&
    sorted.length > 0 &&
    sorted[sorted.length - 1].travel_mode_to_next === 'none'
      ? sorted[sorted.length - 1]
      : null;

  const newStop: Stop = {
    id: uuid(),
    trip_id: input.tripId,
    name: input.name.trim(),
    order_index: orderIndex,
    travel_mode_to_next: nextIdx === null ? 'none' : input.travelModeToNext,
    arrival_at: input.arrivalAt,
    departure_at: input.departureAt,
    duration_hours: input.durationHours,
    notes: input.notes,
    lat: geo.lat,
    lng: geo.lng,
    version: 1,
    created_at: now,
    updated_at: now,
  };

  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[input.tripId];
    if (!bundle) throw new Error('Trip not found');
    const updatedStops = bundle.stops.map((s) =>
      prevStopToPromote && s.id === prevStopToPromote.id
        ? { ...s, travel_mode_to_next: 'car' as TravelMode, updated_at: now }
        : s
    );
    bundle.stops = [...updatedStops, newStop].sort(
      (a, b) => a.order_index - b.order_index
    );
    bundle.trip.updated_at = now;
    writeLocalBundles(bundles, input.tripId);
  } else {
    if (prevStopToPromote) {
      await supabase
        .from('stops')
        .update({ travel_mode_to_next: 'car', updated_at: now })
        .eq('id', prevStopToPromote.id);
    }

    const { error } = await supabase.from('stops').insert(newStop);
    if (error) throw new Error(error.message);
  }

  await logAuditEvent({
    tripId: input.tripId,
    actorName: input.actorName ?? 'Member',
    action: 'created',
    entityType: 'stop',
    summary: `added stop "${newStop.name}"`,
  });
  return newStop;
}

export async function updateLegTravelMode(input: {
  tripId: string;
  stopId: string;
  travelMode: TravelMode;
}): Promise<void> {
  const now = new Date().toISOString();
  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[input.tripId];
    if (!bundle) throw new Error('Trip not found');
    bundle.stops = bundle.stops.map((s) =>
      s.id === input.stopId
        ? { ...s, travel_mode_to_next: input.travelMode, updated_at: now }
        : s
    );
    writeLocalBundles(bundles, input.tripId);
    return;
  }

  const { error } = await supabase
    .from('stops')
    .update({ travel_mode_to_next: input.travelMode, updated_at: now })
    .eq('id', input.stopId);
  if (error) throw new Error(error.message);
}

export async function toggleMemberSkipStop(input: {
  tripId: string;
  stopId: string;
  stopName: string;
  memberId: string;
  memberName: string;
  currentlySkipped: boolean;
  existingSkippedIds: string[];
}): Promise<string[]> {
  const now = new Date().toISOString();
  const nextSkipped = input.currentlySkipped
    ? input.existingSkippedIds.filter((id) => id !== input.memberId)
    : Array.from(new Set([...input.existingSkippedIds, input.memberId]));

  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[input.tripId];
    if (bundle) {
      bundle.stops = bundle.stops.map((s) =>
        s.id === input.stopId
          ? { ...s, skipped_member_ids: nextSkipped, updated_at: now }
          : s
      );
      writeLocalBundles(bundles, input.tripId);
    }
  } else {
    const { error } = await supabase
      .from('stops')
      .update({ skipped_member_ids: nextSkipped, updated_at: now })
      .eq('id', input.stopId);
    if (error) {
      // Fallback cache locally if remote stops table doesn't have skipped_member_ids yet
      const cached = getCachedTripBundleOffline(input.tripId);
      if (cached) {
        cached.stops = cached.stops.map((s) =>
          s.id === input.stopId ? { ...s, skipped_member_ids: nextSkipped } : s
        );
        cacheTripBundleOffline(cached);
      }
    }
  }

  await logAuditEvent({
    tripId: input.tripId,
    actorName: input.memberName,
    action: 'edited',
    entityType: 'stop',
    summary: input.currentlySkipped
      ? `rejoined stop "${input.stopName}"`
      : `marked skipping stop "${input.stopName}"`,
  });

  return nextSkipped;
}

export async function reorderStops(input: {
  tripId: string;
  orderedStopIds: string[];
}): Promise<void> {
  const now = new Date().toISOString();
  const supabase = getSupabaseClient();

  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[input.tripId];
    if (!bundle) throw new Error('Trip not found');
    const byId = new Map(bundle.stops.map((s) => [s.id, s]));
    bundle.stops = input.orderedStopIds
      .map((id, idx) => {
        const s = byId.get(id);
        if (!s) return null;
        const isLast = idx === input.orderedStopIds.length - 1;
        return {
          ...s,
          order_index: (idx + 1) * 1000,
          travel_mode_to_next: isLast
            ? ('none' as TravelMode)
            : s.travel_mode_to_next === 'none'
              ? ('car' as TravelMode)
              : s.travel_mode_to_next,
          updated_at: now,
        };
      })
      .filter((s): s is Stop => s !== null);
    writeLocalBundles(bundles, input.tripId);
    return;
  }

  await Promise.all(
    input.orderedStopIds.map((id, idx) =>
      supabase
        .from('stops')
        .update({ order_index: (idx + 1) * 1000, updated_at: now })
        .eq('id', id)
    )
  );
}

export async function deleteStop(
  tripId: string,
  stopId: string,
  stopName?: string,
  actorName?: string
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[tripId];
    if (!bundle) return;
    bundle.stops = bundle.stops.filter((s) => s.id !== stopId);
    writeLocalBundles(bundles, tripId);
  } else {
    const { error } = await supabase.from('stops').delete().eq('id', stopId);
    if (error) throw new Error(error.message);
  }

  await logAuditEvent({
    tripId,
    actorName: actorName ?? 'Member',
    action: 'deleted',
    entityType: 'stop',
    summary: `removed stop "${stopName ?? 'Stop'}"`,
  });
}

export async function addOrUpdateExpense(input: {
  tripId: string;
  expenseId?: string;
  title: string;
  amountCents: number;
  category: ExpenseCategory;
  expenseDateIso: string;
  paidByMemberId: string;
  splitType: SplitType;
  isFixedAdvance: boolean;
  notes: string | null;
  receiptUrl?: string | null;
  stopId?: string | null;
  createdByMemberId: string | null;
  expectedVersion?: number;
  actorName?: string;
  currencyCode?: string;
  previousTitle?: string;
  previousAmountCents?: number;
  splits: Array<{
    memberId: string;
    amountCents: number;
    isExplicitOverride: boolean;
  }>;
}): Promise<ExpenseWithSplits> {
  const now = new Date().toISOString();
  const expenseId = input.expenseId ?? uuid();
  const isEdit = Boolean(input.expenseId);
  const nextVersion = isEdit ? (input.expectedVersion ?? 1) + 1 : 1;

  const expenseRecord: ExpenseWithSplits = {
    id: expenseId,
    trip_id: input.tripId,
    title: input.title.trim(),
    amount_cents: input.amountCents,
    category: input.category,
    expense_date: input.expenseDateIso,
    paid_by_member_id: input.paidByMemberId,
    split_type: input.splitType,
    is_fixed_advance: input.isFixedAdvance,
    notes: input.notes,
    receipt_url: input.receiptUrl ?? null,
    stop_id: input.stopId ?? null,
    created_by_member_id: input.createdByMemberId,
    version: nextVersion,
    created_at: now,
    updated_at: now,
    splits: input.splits.map((s) => ({
      id: uuid(),
      expense_id: expenseId,
      member_id: s.memberId,
      amount_cents: s.amountCents,
      is_explicit_override: s.isExplicitOverride,
    })),
  };

  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[input.tripId];
    if (!bundle) throw new Error('Trip not found');
    const existingExp = bundle.expenses.find((e) => e.id === expenseId);
    if (isEdit) {
      if (!existingExp) {
        throw new Error('This expense was deleted by another collaborator.');
      }
      if (
        input.expectedVersion !== undefined &&
        existingExp.version !== input.expectedVersion
      ) {
        throw new Error(
          'Another collaborator modified this expense while you were editing. Reloaded latest version.'
        );
      }
    }
    bundle.expenses = existingExp
      ? bundle.expenses.map((e) => (e.id === expenseId ? expenseRecord : e))
      : [expenseRecord, ...bundle.expenses];
    bundle.trip.updated_at = now;
    writeLocalBundles(bundles, input.tripId);
  } else {
    const { splits, ...expenseRow } = expenseRecord;

    const persistExpenseRow = async (
      rowToSave: Omit<ExpenseWithSplits, 'splits'>,
      fallbackSafe = false
    ) => {
      const payload = fallbackSafe
        ? {
            id: rowToSave.id,
            trip_id: rowToSave.trip_id,
            title: rowToSave.title,
            amount_cents: rowToSave.amount_cents,
            category: rowToSave.category,
            expense_date: rowToSave.expense_date,
            paid_by_member_id: rowToSave.paid_by_member_id,
            split_type:
              rowToSave.split_type === 'equal' || rowToSave.split_type === 'exact'
                ? rowToSave.split_type
                : 'exact',
            is_fixed_advance: rowToSave.is_fixed_advance,
            notes: rowToSave.notes,
            created_by_member_id: rowToSave.created_by_member_id,
            version: rowToSave.version,
            created_at: rowToSave.created_at,
            updated_at: rowToSave.updated_at,
          }
        : rowToSave;

      if (isEdit) {
        let q = supabase
          .from('expenses')
          .update({
            title: payload.title,
            amount_cents: payload.amount_cents,
            category: payload.category,
            expense_date: payload.expense_date,
            paid_by_member_id: payload.paid_by_member_id,
            split_type: payload.split_type,
            is_fixed_advance: payload.is_fixed_advance,
            notes: payload.notes,
            version: nextVersion,
            ...('receipt_url' in payload ? { receipt_url: payload.receipt_url } : {}),
            ...('stop_id' in payload ? { stop_id: payload.stop_id } : {}),
            updated_at: now,
          })
          .eq('id', expenseId);
        if (input.expectedVersion !== undefined) {
          q = q.eq('version', input.expectedVersion);
        }
        const { data, error } = await q.select('id').maybeSingle();
        if (error) return error;
        if (!data) {
          return {
            message:
              'Another collaborator modified or deleted this expense simultaneously. Reloaded latest version.',
            isConflict: true,
          };
        }
        return null;
      } else {
        const { error } = await supabase.from('expenses').insert(payload);
        return error;
      }
    };

    let expErr = await persistExpenseRow(expenseRow, false);
    if (expErr && !('isConflict' in expErr && expErr.isConflict)) {
      // Fallback if remote Supabase hasn't run migration_v2.sql yet
      expErr = await persistExpenseRow(expenseRow, true);
    }
    if (expErr) throw new Error(expErr.message);

    if (isEdit) {
      await supabase.from('expense_splits').delete().eq('expense_id', expenseId);
    }

    if (splits.length > 0) {
      const { error: splitErr } = await supabase.from('expense_splits').insert(splits);
      if (splitErr) throw new Error(splitErr.message);
    }
  }

  const amtFmt = formatMoney(input.amountCents, input.currencyCode ?? 'INR');
  if (isEdit) {
    const prevAmtFmt =
      input.previousAmountCents !== undefined
        ? formatMoney(input.previousAmountCents, input.currencyCode ?? 'INR')
        : null;
    const changeDesc =
      prevAmtFmt && input.previousAmountCents !== input.amountCents
        ? ` (${prevAmtFmt} → ${amtFmt})`
        : ` (${amtFmt})`;
    await logAuditEvent({
      tripId: input.tripId,
      actorName: input.actorName ?? 'Member',
      action: 'edited',
      entityType: 'expense',
      summary: `edited expense "${input.title.trim()}"${changeDesc}`,
    });
  } else {
    await logAuditEvent({
      tripId: input.tripId,
      actorName: input.actorName ?? 'Member',
      action: 'created',
      entityType: 'expense',
      summary: `added ${input.title.trim()} ${amtFmt}`,
    });
  }

  return expenseRecord;
}

export async function deleteExpense(
  tripId: string,
  expenseId: string,
  title?: string,
  amountCents?: number,
  currencyCode?: string,
  actorName?: string
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[tripId];
    if (!bundle) return;
    bundle.expenses = bundle.expenses.filter((e) => e.id !== expenseId);
    writeLocalBundles(bundles, tripId);
  } else {
    const { error } = await supabase.from('expenses').delete().eq('id', expenseId);
    if (error) throw new Error(error.message);
  }

  const amtText =
    amountCents !== undefined ? ` (${formatMoney(amountCents, currencyCode ?? 'INR')})` : '';
  await logAuditEvent({
    tripId,
    actorName: actorName ?? 'Member',
    action: 'deleted',
    entityType: 'expense',
    summary: `deleted expense "${title ?? 'Expense'}"${amtText}`,
  });
}

export async function setTripClosedStatus(
  tripId: string,
  status: 'active' | 'closed',
  actorName?: string
): Promise<void> {
  const now = new Date().toISOString();
  const closedAt = status === 'closed' ? now : null;
  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[tripId];
    if (!bundle) return;
    bundle.trip = { ...bundle.trip, status, closed_at: closedAt, updated_at: now };
    writeLocalBundles(bundles, tripId);
  } else {
    const { error } = await supabase
      .from('trips')
      .update({ status, closed_at: closedAt, updated_at: now })
      .eq('id', tripId);
    if (error) throw new Error(error.message);
  }

  await logAuditEvent({
    tripId,
    actorName: actorName ?? 'Admin',
    action: status === 'closed' ? 'settled' : 'reopened',
    entityType: 'trip',
    summary:
      status === 'closed'
        ? 'closed the trip & locked settlement'
        : 'reopened the trip for edits',
  });
}

export async function updateTripBudget(
  tripId: string,
  budgetCents: number | null,
  currencyCode: string,
  actorName?: string
): Promise<void> {
  const now = new Date().toISOString();
  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[tripId];
    if (!bundle) return;
    bundle.trip = { ...bundle.trip, budget_cents: budgetCents, updated_at: now };
    writeLocalBundles(bundles, tripId);
  } else {
    const { error } = await supabase
      .from('trips')
      .update({ budget_cents: budgetCents, updated_at: now })
      .eq('id', tripId);
    if (error) {
      const cached = getCachedTripBundleOffline(tripId);
      if (cached) {
        cached.trip = { ...cached.trip, budget_cents: budgetCents, updated_at: now };
        cacheTripBundleOffline(cached);
      }
    }
  }

  await logAuditEvent({
    tripId,
    actorName: actorName ?? 'Admin',
    action: 'edited',
    entityType: 'trip',
    summary:
      budgetCents && budgetCents > 0
        ? `set group budget to ${formatMoney(budgetCents, currencyCode)}`
        : 'cleared group budget target',
  });
}

export async function recordSettlementPayment(input: {
  tripId: string;
  fromMemberId: string;
  toMemberId: string;
  amountCents: number;
  note?: string;
}): Promise<SettlementPayment> {
  const payment: SettlementPayment = {
    id: uuid(),
    trip_id: input.tripId,
    from_member_id: input.fromMemberId,
    to_member_id: input.toMemberId,
    amount_cents: input.amountCents,
    is_paid: true,
    paid_at: new Date().toISOString(),
    note: input.note ?? null,
  };

  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[input.tripId];
    if (!bundle) throw new Error('Trip not found');
    bundle.settlements = [payment, ...bundle.settlements];
    writeLocalBundles(bundles, input.tripId);
    return payment;
  }

  const { error } = await supabase.from('settlement_payments').insert(payment);
  if (error) throw new Error(error.message);
  return payment;
}

export async function resetDemoTrip(): Promise<TripBundle> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = readLocalBundles();
    const demo = buildRajasthanDemoBundle();
    for (const [k, b] of Object.entries(bundles)) {
      if (b.trip.join_code === 'RAJ101') delete bundles[k];
    }
    bundles[demo.trip.id] = demo;
    writeLocalBundles(bundles, demo.trip.id);
    return demo;
  }

  const { data: existing } = await supabase
    .from('trips')
    .select('id')
    .eq('join_code', 'RAJ101')
    .maybeSingle();

  if (existing) {
    await supabase.from('trips').delete().eq('id', existing.id);
  }
  return getOrSeedDemoTrip();
}

export function subscribeToTripUpdates(
  tripId: string,
  onRemoteChange: (source: string) => void
): () => void {
  const supabase = getSupabaseClient();

  if (!supabase || !isSupabaseConfigured()) {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
      return () => {};
    }
    const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    ch.onmessage = (ev) => {
      if (ev.data?.tripId === tripId) {
        onRemoteChange('local-tab');
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === LOCAL_STORAGE_KEY) {
        onRemoteChange('local-storage');
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      ch.close();
      window.removeEventListener('storage', onStorage);
    };
  }

  const channel = supabase
    .channel(`trip-sync-${tripId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'trips', filter: `id=eq.${tripId}` },
      () => onRemoteChange('trips')
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'members', filter: `trip_id=eq.${tripId}` },
      () => onRemoteChange('members')
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'stops', filter: `trip_id=eq.${tripId}` },
      () => onRemoteChange('stops')
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'expenses', filter: `trip_id=eq.${tripId}` },
      () => onRemoteChange('expenses')
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'expense_splits' },
      () => onRemoteChange('expense_splits')
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'settlement_payments',
        filter: `trip_id=eq.${tripId}`,
      },
      () => onRemoteChange('settlement_payments')
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'audit_logs',
        filter: `trip_id=eq.${tripId}`,
      },
      () => onRemoteChange('audit_logs')
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
