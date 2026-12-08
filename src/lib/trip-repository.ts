import { hashMemberPin } from './crypto';
import { RepoError } from './errors';
import { formatMoney } from './format';
import { resolvePlaceWithFallback } from './place-knowledge';
import { appendLocalAuditLog, localRepository } from './repo/local-adapter';
import { createSupabaseRepository } from './repo/supabase-adapter';
import type {
  AddMemberInput,
  CreateTripInput,
  RecordSettlementInput,
  SaveExpenseInput,
  ToggleSkipStopInput,
  TripRepositoryAdapter,
  UpdateLegModeInput,
  UpdateMemberInput,
  UpsertStopInput,
} from './repo/types';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import {
  AVATAR_COLORS,
  computeFractionalOrderIndex,
  generateJoinCode,
} from './tripsplit-engine';
import type {
  AuditLogRecord,
  ExpenseWithSplits,
  Member,
  SettlementPayment,
  Stop,
  Trip,
  TripBundle,
} from './types';
import {
  addMemberSchema,
  createTripSchema,
  expenseInputSchema,
  joinCodeSchema,
  stopInputSchema,
} from './validation';

export type { CreateTripInput };

function uuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function activeRepo(): TripRepositoryAdapter {
  const supabase = getSupabaseClient();
  return supabase && isSupabaseConfigured()
    ? createSupabaseRepository(supabase)
    : localRepository;
}

function buildStopEndpoint(
  id: string,
  tripId: string,
  name: string,
  orderIndex: number,
  travelMode: Stop['travel_mode_to_next'],
  arrivalAt: string,
  departureAt: string,
  durationHours: number,
  notes: string,
  geo: { lat: number | null; lng: number | null },
  now: string
): Stop {
  return {
    id,
    trip_id: tripId,
    name: name.trim(),
    order_index: orderIndex,
    travel_mode_to_next: travelMode,
    arrival_at: arrivalAt,
    departure_at: departureAt,
    duration_hours: durationHours,
    notes,
    lat: geo.lat,
    lng: geo.lng,
    version: 1,
    created_at: now,
    updated_at: now,
  };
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
  await activeRepo().logAuditEvent(record);
}

export const listRecentTrips = (): Promise<Trip[]> => activeRepo().listRecentTrips();
export const getOrSeedDemoTrip = (): Promise<TripBundle> =>
  activeRepo().getOrSeedDemoTrip();

export async function createTrip(input: CreateTripInput): Promise<TripBundle> {
  const parsed = createTripSchema.safeParse(input);
  if (!parsed.success) {
    throw new RepoError('VALIDATION', parsed.error.issues[0]?.message ?? 'Invalid trip');
  }
  const now = new Date().toISOString();
  const tripId = uuid();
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
    join_code: generateJoinCode(),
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
    id: uuid(),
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
    buildStopEndpoint(
      uuid(),
      tripId,
      input.origin,
      1000,
      input.travelMode ?? 'train',
      `${input.startDate}T08:00:00.000Z`,
      `${input.startDate}T09:00:00.000Z`,
      1,
      'Trip origin',
      originGeo,
      now
    ),
    buildStopEndpoint(
      uuid(),
      tripId,
      input.destination,
      2000,
      'none',
      `${input.endDate}T12:00:00.000Z`,
      `${input.endDate}T18:00:00.000Z`,
      6,
      'Final destination',
      destGeo,
      now
    ),
  ];
  return activeRepo().createPreparedTrip(
    { trip, members: [creator], stops, expenses: [], settlements: [], auditLogs: [] },
    stops,
    creator
  );
}

export async function findTripByJoinCode(code: string): Promise<Trip | null> {
  const parsed = joinCodeSchema.safeParse(code);
  if (!parsed.success) return null;
  return activeRepo().findTripByJoinCode(parsed.data);
}

export const fetchTripBundle = (tripId: string): Promise<TripBundle | null> =>
  activeRepo().fetchTripBundle(tripId);

export async function verifyMemberSeatPin(
  tripId: string,
  memberId: string,
  rawPin: string
): Promise<boolean> {
  const hashed = await hashMemberPin(tripId, rawPin.trim());
  return activeRepo().verifyMemberSeatPin(tripId, memberId, hashed);
}

export async function addMemberToTrip(input: AddMemberInput): Promise<Member> {
  const parsed = addMemberSchema.safeParse(input);
  if (!parsed.success) {
    throw new RepoError(
      'VALIDATION',
      parsed.error.issues[0]?.message ?? 'Invalid member input'
    );
  }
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
  return activeRepo().addMemberToTrip(member, input);
}

export async function updateMemberStatus(input: UpdateMemberInput): Promise<void> {
  await activeRepo().updateMemberStatus(input);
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

function resolveInsertionBounds(sorted: Stop[], input: UpsertStopInput) {
  let prevIdx: number | null = null;
  let nextIdx: number | null = null;
  if (input.insertAtStart && sorted.length > 0) {
    nextIdx = sorted[0].order_index;
  } else if (input.insertAfterStopId) {
    const idx = sorted.findIndex((s) => s.id === input.insertAfterStopId);
    if (idx >= 0) {
      prevIdx = sorted[idx].order_index;
      nextIdx = idx + 1 < sorted.length ? sorted[idx + 1].order_index : null;
    }
  } else if (sorted.length > 0) {
    prevIdx = sorted[sorted.length - 1].order_index;
  }
  return { prevIdx, nextIdx };
}

export async function upsertStop(input: UpsertStopInput): Promise<Stop> {
  const parsed = stopInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new RepoError('VALIDATION', parsed.error.issues[0]?.message ?? 'Invalid stop');
  }
  const now = new Date().toISOString();
  const geo = await resolvePlaceWithFallback(input.name);
  const sorted = [...input.existingStops].sort((a, b) => a.order_index - b.order_index);
  const repo = activeRepo();

  if (input.stopId) {
    const existing = sorted.find((s) => s.id === input.stopId);
    if (!existing) throw new RepoError('NOT_FOUND', 'Stop no longer exists — list refreshed.');
    const sameName = existing.name.toLowerCase() === input.name.trim().toLowerCase();
    const updatedStop: Stop = {
      ...existing,
      name: input.name.trim(),
      travel_mode_to_next: input.travelModeToNext,
      arrival_at: input.arrivalAt,
      departure_at: input.departureAt,
      duration_hours: input.durationHours,
      notes: input.notes,
      lat: sameName ? existing.lat : geo.lat,
      lng: sameName ? existing.lng : geo.lng,
      version: existing.version + 1,
      updated_at: now,
    };
    const saved = await repo.updateStop(updatedStop, input.expectedVersion);
    await logAuditEvent({
      tripId: input.tripId,
      actorName: input.actorName ?? 'Member',
      action: 'edited',
      entityType: 'stop',
      summary: `updated stop "${updatedStop.name}"`,
    });
    return saved;
  }

  const { prevIdx, nextIdx } = resolveInsertionBounds(sorted, input);
  const lastStop = sorted[sorted.length - 1];
  const prevStopToPromote =
    nextIdx === null && lastStop?.travel_mode_to_next === 'none' ? lastStop : null;
  const newStop = buildStopEndpoint(
    uuid(),
    input.tripId,
    input.name,
    computeFractionalOrderIndex(prevIdx, nextIdx),
    nextIdx === null ? 'none' : input.travelModeToNext,
    input.arrivalAt ?? '',
    input.departureAt ?? '',
    input.durationHours ?? 0,
    input.notes ?? '',
    geo,
    now
  );
  newStop.arrival_at = input.arrivalAt;
  newStop.departure_at = input.departureAt;
  newStop.duration_hours = input.durationHours;
  newStop.notes = input.notes;

  const inserted = await repo.insertStop(newStop, prevStopToPromote);
  await logAuditEvent({
    tripId: input.tripId,
    actorName: input.actorName ?? 'Member',
    action: 'created',
    entityType: 'stop',
    summary: `added stop "${newStop.name}"`,
  });
  return inserted;
}

export const updateLegTravelMode = (input: UpdateLegModeInput): Promise<void> =>
  activeRepo().updateLegTravelMode(input);

export async function toggleMemberSkipStop(input: ToggleSkipStopInput): Promise<string[]> {
  const nextSkipped = input.currentlySkipped
    ? input.existingSkippedIds.filter((id) => id !== input.memberId)
    : Array.from(new Set([...input.existingSkippedIds, input.memberId]));
  await activeRepo().toggleMemberSkipStop(input, nextSkipped);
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

export const reorderStops = (input: {
  tripId: string;
  orderedStopIds: string[];
}): Promise<void> => activeRepo().reorderStops(input.tripId, input.orderedStopIds);

export async function deleteStop(
  tripId: string,
  stopId: string,
  stopName?: string,
  actorName?: string
): Promise<void> {
  await activeRepo().deleteStop(tripId, stopId);
  await logAuditEvent({
    tripId,
    actorName: actorName ?? 'Member',
    action: 'deleted',
    entityType: 'stop',
    summary: `removed stop "${stopName ?? 'Stop'}"`,
  });
}

export async function addOrUpdateExpense(
  input: SaveExpenseInput
): Promise<ExpenseWithSplits> {
  const parsed = expenseInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new RepoError(
      'VALIDATION',
      parsed.error.issues[0]?.message ?? 'Invalid expense'
    );
  }
  const now = new Date().toISOString();
  const expenseId = input.expenseId ?? uuid();
  const isEdit = Boolean(input.expenseId);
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
    version: isEdit ? (input.expectedVersion ?? 1) + 1 : 1,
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

  const saved = await activeRepo().saveExpense(expenseRecord, input);
  const amtFmt = formatMoney(input.amountCents, input.currencyCode ?? 'INR');
  const prevAmt =
    input.previousAmountCents !== undefined &&
    input.previousAmountCents !== input.amountCents
      ? `${formatMoney(input.previousAmountCents, input.currencyCode ?? 'INR')} → ${amtFmt}`
      : amtFmt;
  await logAuditEvent({
    tripId: input.tripId,
    actorName: input.actorName ?? 'Member',
    action: isEdit ? 'edited' : 'created',
    entityType: 'expense',
    summary: isEdit
      ? `edited expense "${input.title.trim()}" (${prevAmt})`
      : `added ${input.title.trim()} ${amtFmt}`,
  });
  return saved;
}

export async function deleteExpense(
  tripId: string,
  expenseId: string,
  title?: string,
  amountCents?: number,
  currencyCode?: string,
  actorName?: string
): Promise<void> {
  await activeRepo().deleteExpense(tripId, expenseId);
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
  await activeRepo().setTripClosedStatus(tripId, status);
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
  await activeRepo().updateTripBudget(tripId, budgetCents);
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

export function recordSettlementPayment(
  input: RecordSettlementInput
): Promise<SettlementPayment> {
  return activeRepo().recordSettlementPayment({
    id: uuid(),
    trip_id: input.tripId,
    from_member_id: input.fromMemberId,
    to_member_id: input.toMemberId,
    amount_cents: input.amountCents,
    is_paid: true,
    paid_at: new Date().toISOString(),
    note: input.note ?? null,
  });
}

export const resetDemoTrip = (): Promise<TripBundle> => activeRepo().resetDemoTrip();
export const subscribeToTripUpdates = (
  tripId: string,
  onRemoteChange: (source: string) => void
): (() => void) => activeRepo().subscribeToTripUpdates(tripId, onRemoteChange);
