import { formatMoney } from '@/lib/format';
import {
  addMemberToTrip,
  addOrUpdateExpense,
  deleteExpense,
  deleteStop,
  recordSettlementPayment,
  reorderStops,
  resetDemoTrip,
  setTripClosedStatus,
  toggleMemberSkipStop,
  updateLegTravelMode,
  updateMemberStatus,
  updateTripBudget,
  upsertStop,
} from '@/lib/trip-repository';
import { CATEGORY_REACTIONS } from '@/lib/tripsplit-engine';
import type {
  ExpenseCategory,
  ExpenseWithSplits,
  Member,
  SplitType,
  Stop,
  TravelMode,
  TripBundle,
} from '@/lib/types';

interface UseTripActionsParams {
  bundle: TripBundle | null;
  actingMember: Member | null;
  loadBundle: (silent?: boolean) => Promise<void>;
  setBundle: (next: TripBundle) => void;
  signIntoSeat: (memberId: string, memberName?: string) => void;
  showToast: (msg: string) => void;
}

export function useTripActions({
  bundle,
  actingMember,
  loadBundle,
  setBundle,
  signIntoSeat,
  showToast,
}: UseTripActionsParams) {
  const trip = bundle?.trip;
  const stops = bundle?.stops ?? [];
  const members = bundle?.members ?? [];

  async function handleResetDemo() {
    const fresh = await resetDemoTrip();
    setBundle(fresh);
    if (fresh.members[0]) signIntoSeat(fresh.members[0].id);
  }

  async function handleSaveStop(payload: {
    stopId?: string;
    expectedVersion?: number;
    name: string;
    travelModeToNext: TravelMode;
    arrivalAt: string | null;
    departureAt: string | null;
    durationHours: number | null;
    notes: string | null;
    insertAfterStopId?: string | null;
    insertAtStart?: boolean;
  }) {
    if (!trip) return;
    await upsertStop({
      tripId: trip.id,
      ...payload,
      existingStops: stops,
      actorName: actingMember?.name,
    });
    showToast(
      payload.stopId
        ? `Updated "${payload.name}" on the route.`
        : `Added "${payload.name}" to your route.`
    );
    await loadBundle(true);
  }

  async function handleChangeLegMode(stopId: string, travelMode: TravelMode) {
    if (!trip) return;
    await updateLegTravelMode({ tripId: trip.id, stopId, travelMode });
    showToast('Travel mode updated.');
    await loadBundle(true);
  }

  async function handleToggleSkipStop(stop: Stop) {
    if (!trip || !actingMember) return;
    const currentlySkipped = Boolean(stop.skipped_member_ids?.includes(actingMember.id));
    await toggleMemberSkipStop({
      tripId: trip.id,
      stopId: stop.id,
      stopName: stop.name,
      memberId: actingMember.id,
      memberName: actingMember.name,
      currentlySkipped,
      existingSkippedIds: stop.skipped_member_ids ?? [],
    });
    showToast(
      currentlySkipped ? `Rejoined ${stop.name}!` : `Marked skipping ${stop.name}.`
    );
    await loadBundle(true);
  }

  async function handleReorderStops(orderedStopIds: string[]) {
    if (!trip) return;
    await reorderStops({ tripId: trip.id, orderedStopIds });
    await loadBundle(true);
  }

  async function handleDeleteStop(stopId: string) {
    if (!trip) return;
    const target = stops.find((s) => s.id === stopId);
    await deleteStop(trip.id, stopId, target?.name, actingMember?.name);
    showToast(`Removed "${target?.name ?? 'stop'}" from route.`);
    await loadBundle(true);
  }

  async function handleSaveExpense(payload: {
    expenseId?: string;
    expectedVersion?: number;
    title: string;
    amountCents: number;
    category: ExpenseCategory;
    expenseDateIso: string;
    paidByMemberId: string;
    splitType: SplitType;
    isFixedAdvance: boolean;
    notes: string | null;
    receiptUrl: string | null;
    stopId: string | null;
    previousTitle?: string;
    previousAmountCents?: number;
    splits: Array<{
      memberId: string;
      amountCents: number;
      isExplicitOverride: boolean;
    }>;
  }) {
    if (!trip) return;
    await addOrUpdateExpense({
      tripId: trip.id,
      ...payload,
      createdByMemberId: actingMember?.id ?? null,
      actorName: actingMember?.name,
      currencyCode: trip.base_currency,
    });
    showToast(
      payload.expenseId
        ? `Updated "${payload.title}".`
        : CATEGORY_REACTIONS[payload.category].savedToast
    );
    await loadBundle(true);
  }

  async function handleDeleteExpense(exp: ExpenseWithSplits) {
    if (!trip) return;
    await deleteExpense(
      trip.id,
      exp.id,
      exp.title,
      exp.amount_cents,
      trip.base_currency,
      actingMember?.name
    );
    showToast(`Deleted "${exp.title}".`);
    await loadBundle(true);
  }

  async function handleJoinTrip(payload: {
    name: string;
    joinedAtIso: string;
    upiId?: string;
    passcode?: string;
  }) {
    if (!trip) return;
    await addMemberToTrip({
      tripId: trip.id,
      name: payload.name,
      joinedAtIso: payload.joinedAtIso,
      upiId: payload.upiId,
      passcode: payload.passcode,
      existingCount: members.length,
      actorName: actingMember?.name,
    });
    showToast(`Added ${payload.name} to the trip!`);
    await loadBundle(true);
  }

  async function handleUpdateMember(payload: {
    memberId: string;
    status: 'active' | 'left';
    leftAtIso?: string | null;
    joinedAtIso?: string;
    role?: 'admin' | 'member';
  }) {
    if (!trip) return;
    const target = members.find((m) => m.id === payload.memberId);
    await updateMemberStatus({
      tripId: trip.id,
      ...payload,
      memberName: target?.name,
      actorName: actingMember?.name,
    });
    showToast(`Updated ${target?.name ?? 'member'} status.`);
    await loadBundle(true);
  }

  async function handleToggleTripStatus(nextStatus: 'active' | 'closed') {
    if (!trip) return;
    await setTripClosedStatus(trip.id, nextStatus, actingMember?.name);
    showToast(
      nextStatus === 'closed'
        ? 'Trip closed & final settlement locked!'
        : 'Trip reopened for edits.'
    );
    await loadBundle(true);
  }

  async function handleUpdateBudget(budgetCents: number | null) {
    if (!trip) return;
    await updateTripBudget(trip.id, budgetCents, trip.base_currency, actingMember?.name);
    showToast(
      budgetCents
        ? `Budget target updated to ${formatMoney(budgetCents, trip.base_currency)}.`
        : 'Group budget cleared.'
    );
    await loadBundle(true);
  }

  async function handleRecordPayment(payload: {
    fromMemberId: string;
    toMemberId: string;
    amountCents: number;
    note?: string;
  }) {
    if (!trip) return;
    await recordSettlementPayment({ tripId: trip.id, ...payload });
    showToast('All square! Settlement payment recorded.');
    await loadBundle(true);
  }

  return {
    handleResetDemo,
    handleSaveStop,
    handleChangeLegMode,
    handleToggleSkipStop,
    handleReorderStops,
    handleDeleteStop,
    handleSaveExpense,
    handleDeleteExpense,
    handleJoinTrip,
    handleUpdateMember,
    handleToggleTripStatus,
    handleUpdateBudget,
    handleRecordPayment,
  };
}
