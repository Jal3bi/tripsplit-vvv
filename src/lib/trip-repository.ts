import { buildRajasthanDemoBundle } from './demo-seed';
import { resolvePlaceWithFallback } from './place-knowledge';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import {
  AVATAR_COLORS,
  computeFractionalOrderIndex,
  generateJoinCode,
} from './tripsplit-engine';
import type {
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

function readLocalBundles(): Record<string, TripBundle> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, TripBundle>;
  } catch {
    return {};
  }
}

function writeLocalBundles(bundles: Record<string, TripBundle>, notifyTripId?: string) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(bundles));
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

function ensureLocalDemoSeeded(): Record<string, TripBundle> {
  const bundles = readLocalBundles();
  const hasDemo = Object.values(bundles).some((b) => b.trip.join_code === 'RAJ101');
  if (!hasDemo) {
    const demo = buildRajasthanDemoBundle();
    bundles[demo.trip.id] = demo;
    writeLocalBundles(bundles);
  }
  return bundles;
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

  const { data, error } = await supabase
    .from('trips')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(20);

  if (error) throw new Error(error.message);
  return (data ?? []) as Trip[];
}

export async function getOrSeedDemoTrip(): Promise<TripBundle> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const demo = Object.values(bundles).find((b) => b.trip.join_code === 'RAJ101');
    return demo ?? buildRajasthanDemoBundle();
  }

  // Check if RAJ101 already exists in Supabase
  const { data: existing } = await supabase
    .from('trips')
    .select('*')
    .eq('join_code', 'RAJ101')
    .maybeSingle();

  if (existing) {
    const bundle = await fetchTripBundle(existing.id);
    if (bundle) return bundle;
  }

  // Seed demo trip into Supabase
  const demo = buildRajasthanDemoBundle();
  const { error: tripErr } = await supabase.from('trips').insert(demo.trip);
  if (tripErr) {
    // Race condition check: maybe another tab inserted RAJ101 at the same moment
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

  await supabase.from('members').insert(demo.members);
  await supabase.from('stops').insert(demo.stops);

  const expenseRows = demo.expenses.map(({ splits: _s, ...rest }) => rest);
  await supabase.from('expenses').insert(expenseRows);

  const splitRows = demo.expenses.flatMap((e) => e.splits);
  if (splitRows.length > 0) {
    await supabase.from('expense_splits').insert(splitRows);
  }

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
    status: 'active',
    closed_at: null,
    version: 1,
    is_demo: false,
    created_at: now,
    updated_at: now,
  };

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
  };

  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    bundles[tripId] = bundle;
    writeLocalBundles(bundles, tripId);
    return bundle;
  }

  const { error: tripErr } = await supabase.from('trips').insert(trip);
  if (tripErr) throw new Error(tripErr.message);

  const { error: memErr } = await supabase.from('members').insert(creator);
  if (memErr) throw new Error(memErr.message);

  const { error: stopErr } = await supabase.from('stops').insert(stops);
  if (stopErr) throw new Error(stopErr.message);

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
    return bundles[tripId] ?? null;
  }

  const [tripRes, membersRes, stopsRes, expensesRes, splitsRes, settlementsRes] =
    await Promise.all([
      supabase.from('trips').select('*').eq('id', tripId).maybeSingle(),
      supabase
        .from('members')
        .select('*')
        .eq('trip_id', tripId)
        .order('joined_at', { ascending: true }),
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
    ]);

  if (tripRes.error) throw new Error(tripRes.error.message);
  if (!tripRes.data) return null;

  const splitsByExpense = new Map<string, ExpenseSplit[]>();
  for (const row of (splitsRes.data ?? []) as Array<ExpenseSplit & { expenses?: unknown }>) {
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

  const expenses: ExpenseWithSplits[] = ((expensesRes.data ?? []) as ExpenseWithSplits[]).map(
    (e) => ({
      ...e,
      amount_cents: Number(e.amount_cents),
      splits: splitsByExpense.get(e.id) ?? [],
    })
  );

  return {
    trip: tripRes.data as Trip,
    members: (membersRes.data ?? []) as Member[],
    stops: ((stopsRes.data ?? []) as Stop[]).sort((a, b) => a.order_index - b.order_index),
    expenses,
    settlements: ((settlementsRes.data ?? []) as SettlementPayment[]).map((s) => ({
      ...s,
      amount_cents: Number(s.amount_cents),
    })),
  };
}

export async function addMemberToTrip(input: {
  tripId: string;
  name: string;
  role?: MemberRole;
  joinedAtIso?: string;
  upiId?: string;
  existingCount?: number;
}): Promise<Member> {
  const member: Member = {
    id: uuid(),
    trip_id: input.tripId,
    name: input.name.trim(),
    role: input.role ?? 'member',
    status: 'active',
    joined_at: input.joinedAtIso ?? new Date().toISOString(),
    left_at: null,
    avatar_color:
      AVATAR_COLORS[(input.existingCount ?? Math.floor(Math.random() * 8)) % AVATAR_COLORS.length],
    upi_id: input.upiId?.trim() || null,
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

  const { error } = await supabase.from('members').insert(member);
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
            left_at: input.status === 'left' ? input.leftAtIso ?? new Date().toISOString() : null,
            joined_at: input.joinedAtIso ?? m.joined_at,
            role: input.role ?? m.role,
          }
        : m
    );
    bundle.trip.updated_at = new Date().toISOString();
    writeLocalBundles(bundles, input.tripId);
    return;
  }

  const patch: Partial<Member> = {
    status: input.status,
    left_at: input.status === 'left' ? input.leftAtIso ?? new Date().toISOString() : null,
  };
  if (input.joinedAtIso) patch.joined_at = input.joinedAtIso;
  if (input.role) patch.role = input.role;

  const { error } = await supabase.from('members').update(patch).eq('id', input.memberId);
  if (error) throw new Error(error.message);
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
}): Promise<Stop> {
  const now = new Date().toISOString();
  const geo = await resolvePlaceWithFallback(input.name);
  const sorted = [...input.existingStops].sort((a, b) => a.order_index - b.order_index);

  const supabase = getSupabaseClient();

  if (input.stopId) {
    // Update existing stop with optimistic concurrency check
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
      lat: existing.name.toLowerCase() === input.name.trim().toLowerCase() ? existing.lat : geo.lat,
      lng: existing.name.toLowerCase() === input.name.trim().toLowerCase() ? existing.lng : geo.lng,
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
      return updatedStop;
    }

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
    return data as Stop;
  }

  // Inserting a new stop (supports inserting at start, between two stops, or at end)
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

  // If inserting at the end and previous last stop had travel_mode_to_next === 'none', promote it to 'car'
  const prevStopToPromote =
    nextIdx === null && sorted.length > 0 && sorted[sorted.length - 1].travel_mode_to_next === 'none'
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
    bundle.stops = [...updatedStops, newStop].sort((a, b) => a.order_index - b.order_index);
    bundle.trip.updated_at = now;
    writeLocalBundles(bundles, input.tripId);
    return newStop;
  }

  if (prevStopToPromote) {
    await supabase
      .from('stops')
      .update({ travel_mode_to_next: 'car', updated_at: now })
      .eq('id', prevStopToPromote.id);
  }

  const { error } = await supabase.from('stops').insert(newStop);
  if (error) throw new Error(error.message);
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
      s.id === input.stopId ? { ...s, travel_mode_to_next: input.travelMode, updated_at: now } : s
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

export async function deleteStop(tripId: string, stopId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[tripId];
    if (!bundle) return;
    bundle.stops = bundle.stops.filter((s) => s.id !== stopId);
    writeLocalBundles(bundles, tripId);
    return;
  }
  const { error } = await supabase.from('stops').delete().eq('id', stopId);
  if (error) throw new Error(error.message);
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
  createdByMemberId: string | null;
  splits: Array<{
    memberId: string;
    amountCents: number;
    isExplicitOverride: boolean;
  }>;
}): Promise<ExpenseWithSplits> {
  const now = new Date().toISOString();
  const expenseId = input.expenseId ?? uuid();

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
    created_by_member_id: input.createdByMemberId,
    version: 1,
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
    const exists = bundle.expenses.some((e) => e.id === expenseId);
    bundle.expenses = exists
      ? bundle.expenses.map((e) => (e.id === expenseId ? expenseRecord : e))
      : [expenseRecord, ...bundle.expenses];
    bundle.trip.updated_at = now;
    writeLocalBundles(bundles, input.tripId);
    return expenseRecord;
  }

  const { splits, ...expenseRow } = expenseRecord;
  if (input.expenseId) {
    const { error: updErr } = await supabase
      .from('expenses')
      .update({
        title: expenseRow.title,
        amount_cents: expenseRow.amount_cents,
        category: expenseRow.category,
        expense_date: expenseRow.expense_date,
        paid_by_member_id: expenseRow.paid_by_member_id,
        split_type: expenseRow.split_type,
        is_fixed_advance: expenseRow.is_fixed_advance,
        notes: expenseRow.notes,
        updated_at: now,
      })
      .eq('id', expenseId);
    if (updErr) throw new Error(updErr.message);
    await supabase.from('expense_splits').delete().eq('expense_id', expenseId);
  } else {
    const { error: insErr } = await supabase.from('expenses').insert(expenseRow);
    if (insErr) throw new Error(insErr.message);
  }

  if (splits.length > 0) {
    const { error: splitErr } = await supabase.from('expense_splits').insert(splits);
    if (splitErr) throw new Error(splitErr.message);
  }

  return expenseRecord;
}

export async function deleteExpense(tripId: string, expenseId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[tripId];
    if (!bundle) return;
    bundle.expenses = bundle.expenses.filter((e) => e.id !== expenseId);
    writeLocalBundles(bundles, tripId);
    return;
  }

  const { error } = await supabase.from('expenses').delete().eq('id', expenseId);
  if (error) throw new Error(error.message);
}

export async function setTripClosedStatus(
  tripId: string,
  status: 'active' | 'closed'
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
    return;
  }

  const { error } = await supabase
    .from('trips')
    .update({ status, closed_at: closedAt, updated_at: now })
    .eq('id', tripId);
  if (error) throw new Error(error.message);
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
    // remove any previous RAJ101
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
    // Local multi-tab BroadcastChannel fallback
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
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
