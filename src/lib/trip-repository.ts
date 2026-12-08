import { hashMemberPin } from './crypto';
import { RepoError } from './errors';
import { formatMoney } from './format';
import { resolvePlaceWithFallback } from './place-knowledge';
import {
  buildExpenseWithSplitsRecord,
  buildInsertedStopRecord,
  buildNewMemberRecord,
  buildPreparedTripBundle,
  buildUpdatedStopRecord,
  uuid,
} from './repo/builders';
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

function activeRepo(): TripRepositoryAdapter {
  const supabase = getSupabaseClient();
  return supabase && isSupabaseConfigured()
    ? createSupabaseRepository(supabase)
    : localRepository;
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
export const fetchTripBundle = (tripId: string): Promise<TripBundle | null> =>
  activeRepo().fetchTripBundle(tripId);
export const resetDemoTrip = (): Promise<TripBundle> => activeRepo().resetDemoTrip();

export async function createTrip(input: CreateTripInput): Promise<TripBundle> {
  const parsed = createTripSchema.safeParse(input);
  if (!parsed.success) {
    throw new RepoError('VALIDATION', parsed.error.issues[0]?.message ?? 'Invalid trip');
  }
  const [originGeo, destGeo] = await Promise.all([
    resolvePlaceWithFallback(input.origin),
    resolvePlaceWithFallback(input.destination),
  ]);
  const preliminary = buildPreparedTripBundle(input, originGeo, destGeo, null);
  const hashedPasscode = input.creatorPasscode?.trim()
    ? await hashMemberPin(preliminary.bundle.trip.id, input.creatorPasscode.trim())
    : null;
  if (hashedPasscode) {
    preliminary.creator.passcode = hashedPasscode;
    preliminary.creator.has_pin = true;
  }
  return activeRepo().createPreparedTrip(
    preliminary.bundle,
    preliminary.stops,
    preliminary.creator
  );
}

export async function findTripByJoinCode(code: string): Promise<Trip | null> {
  const parsed = joinCodeSchema.safeParse(code);
  return parsed.success ? activeRepo().findTripByJoinCode(parsed.data) : null;
}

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
  const member = buildNewMemberRecord(input, hashedPasscode);
  return activeRepo().addMemberToTrip(member, input);
}

export async function updateMemberStatus(input: UpdateMemberInput): Promise<void> {
  await activeRepo().updateMemberStatus(input);
  if (!input.memberName) return;
  const summary = input.role
    ? `updated ${input.memberName}'s role to ${input.role}`
    : input.status === 'left'
      ? `marked ${input.memberName} as left`
      : `reactivated ${input.memberName}`;
  await logAuditEvent({
    tripId: input.tripId,
    actorName: input.actorName ?? 'Admin',
    action: input.status === 'left' ? 'left' : 'edited',
    entityType: 'member',
    summary,
  });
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
    if (!existing)
      throw new RepoError('NOT_FOUND', 'Stop no longer exists — list refreshed.');
    const saved = await repo.updateStop(
      buildUpdatedStopRecord(existing, input, geo, now),
      input.expectedVersion
    );
    await logAuditEvent({
      tripId: input.tripId,
      actorName: input.actorName ?? 'Member',
      action: 'edited',
      entityType: 'stop',
      summary: `updated stop "${saved.name}"`,
    });
    return saved;
  }

  const { newStop, prevStopToPromote } = buildInsertedStopRecord(sorted, input, geo, now);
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

export async function toggleMemberSkipStop(
  input: ToggleSkipStopInput
): Promise<string[]> {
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
  const { record, isEdit } = buildExpenseWithSplitsRecord(input);
  const saved = await activeRepo().saveExpense(record, input);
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
    amountCents !== undefined
      ? ` (${formatMoney(amountCents, currencyCode ?? 'INR')})`
      : '';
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

export const subscribeToTripUpdates = (
  tripId: string,
  onRemoteChange: (source: string) => void
): (() => void) => activeRepo().subscribeToTripUpdates(tripId, onRemoteChange);
