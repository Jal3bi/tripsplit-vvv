import { beforeEach, describe, expect, it } from 'vitest';
import {
  addMemberToTrip,
  addOrUpdateExpense,
  createTrip,
  deleteExpense,
  fetchTripBundle,
  findTripByJoinCode,
  setTripClosedStatus,
  toggleMemberSkipStop,
  updateMemberStatus,
  updateTripBudget,
  upsertStop,
  verifyMemberSeatPin,
} from '../trip-repository';

function installLocalWindowShim() {
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };

  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: {
      localStorage: storage,
    },
    configurable: true,
    writable: true,
  });
}

describe('Trip Repository (local collaboration mode)', () => {
  beforeEach(() => {
    installLocalWindowShim();
  });

  it('creates a trip, protects member PINs in client reads, and verifies hashed PINs', async () => {
    const created = await createTrip({
      name: 'Spiti Loop',
      origin: 'Delhi',
      destination: 'Kaza',
      startDate: '2026-12-10',
      endDate: '2026-12-16',
      baseCurrency: 'INR',
      creatorName: 'Aman',
      creatorPasscode: '4321',
      creatorUpiId: 'aman@okaxis',
      budgetCents: 5000000,
    });

    const found = await findTripByJoinCode(created.trip.join_code);
    expect(found?.id).toBe(created.trip.id);

    const neha = await addMemberToTrip({
      tripId: created.trip.id,
      name: 'Neha',
      passcode: '9876',
      upiId: 'neha@okaxis',
      existingCount: 1,
    });

    const bundle = await fetchTripBundle(created.trip.id);
    expect(bundle).not.toBeNull();
    expect(bundle?.members).toHaveLength(2);

    // Client-side bundle read never leaks raw or hashed passcodes
    for (const m of bundle?.members ?? []) {
      expect(m.passcode).toBeNull();
      expect(m.has_pin).toBe(true);
    }

    // Wrong and right PIN verification
    expect(await verifyMemberSeatPin(created.trip.id, neha.id, '0000')).toBe(false);
    expect(await verifyMemberSeatPin(created.trip.id, neha.id, '9876')).toBe(true);

    const admin = bundle!.members.find((m) => m.role === 'admin')!;
    expect(await verifyMemberSeatPin(created.trip.id, admin.id, '4321')).toBe(true);
  });

  it('supports mid-route stop insertion, skip toggles, and member lifecycle updates', async () => {
    const created = await createTrip({
      name: 'Golden Triangle',
      origin: 'Delhi',
      destination: 'Udaipur',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      baseCurrency: 'INR',
      creatorName: 'Aman',
      creatorPasscode: '1234',
    });

    const delhi = created.stops[0];
    const ajmer = await upsertStop({
      tripId: created.trip.id,
      name: 'Jaipur',
      insertAfterStopId: delhi.id,
      travelModeToNext: 'train',
      arrivalAt: null,
      departureAt: null,
      durationHours: 24,
      notes: 'Hawa Mahal stop',
      existingStops: created.stops,
      actorName: 'Aman',
    });

    const bundleAfterStop = await fetchTripBundle(created.trip.id);
    const orderedNames = bundleAfterStop?.stops.map((s) => s.name);
    expect(orderedNames).toEqual(['Delhi', 'Jaipur', 'Udaipur']);

    const neha = await addMemberToTrip({
      tripId: created.trip.id,
      name: 'Neha',
      passcode: '2222',
      existingCount: 1,
    });

    await toggleMemberSkipStop({
      tripId: created.trip.id,
      stopId: ajmer.id,
      stopName: ajmer.name,
      memberId: neha.id,
      memberName: neha.name,
      currentlySkipped: false,
      existingSkippedIds: [],
    });

    await updateMemberStatus({
      tripId: created.trip.id,
      memberId: neha.id,
      memberName: neha.name,
      actorName: 'Aman',
      status: 'left',
      leftAtIso: '2026-12-04T12:00:00.000Z',
    });

    const updated = await fetchTripBundle(created.trip.id);
    const skippedStop = updated?.stops.find((s) => s.id === ajmer.id);
    expect(skippedStop?.skipped_member_ids).toContain(neha.id);

    const updatedNeha = updated?.members.find((m) => m.id === neha.id);
    expect(updatedNeha?.status).toBe('left');
    expect(updatedNeha?.left_at).toBe('2026-12-04T12:00:00.000Z');
  });

  it('tracks expense versions, rejects stale concurrent edits, deletes expenses, and closes/reopens trips', async () => {
    const created = await createTrip({
      name: 'Konkan Coast',
      origin: 'Mumbai',
      destination: 'Goa',
      startDate: '2026-12-20',
      endDate: '2026-12-24',
      baseCurrency: 'INR',
      creatorName: 'Riya',
      creatorPasscode: '1111',
    });

    const riya = created.members[0];
    const saved = await addOrUpdateExpense({
      tripId: created.trip.id,
      title: 'Ferry tickets',
      amountCents: 200000,
      category: 'transport',
      expenseDateIso: '2026-12-20T10:00:00.000Z',
      paidByMemberId: riya.id,
      splitType: 'equal',
      isFixedAdvance: false,
      notes: null,
      receiptUrl: null,
      stopId: null,
      createdByMemberId: riya.id,
      actorName: riya.name,
      currencyCode: 'INR',
      splits: [{ memberId: riya.id, amountCents: 200000, isExplicitOverride: false }],
    });
    expect(saved.version).toBe(1);

    const edited = await addOrUpdateExpense({
      tripId: created.trip.id,
      expenseId: saved.id,
      expectedVersion: 1,
      title: 'Ferry & taxi',
      amountCents: 240000,
      category: 'transport',
      expenseDateIso: '2026-12-20T10:00:00.000Z',
      paidByMemberId: riya.id,
      splitType: 'equal',
      isFixedAdvance: false,
      notes: null,
      receiptUrl: null,
      stopId: null,
      createdByMemberId: riya.id,
      actorName: riya.name,
      currencyCode: 'INR',
      splits: [{ memberId: riya.id, amountCents: 240000, isExplicitOverride: false }],
    });
    expect(edited.version).toBe(2);

    await expect(
      addOrUpdateExpense({
        tripId: created.trip.id,
        expenseId: saved.id,
        expectedVersion: 1,
        title: 'Stale edit',
        amountCents: 100000,
        category: 'transport',
        expenseDateIso: '2026-12-20T10:00:00.000Z',
        paidByMemberId: riya.id,
        splitType: 'equal',
        isFixedAdvance: false,
        notes: null,
        receiptUrl: null,
        stopId: null,
        createdByMemberId: riya.id,
        actorName: riya.name,
        currencyCode: 'INR',
        splits: [{ memberId: riya.id, amountCents: 100000, isExplicitOverride: false }],
      })
    ).rejects.toThrow();

    await updateTripBudget(created.trip.id, 8000000, 'INR', 'Riya');
    await setTripClosedStatus(created.trip.id, 'closed', 'Riya');
    let bundle = await fetchTripBundle(created.trip.id);
    expect(bundle?.trip.budget_cents).toBe(8000000);
    expect(bundle?.trip.status).toBe('closed');
    expect(bundle?.trip.closed_at).not.toBeNull();

    await setTripClosedStatus(created.trip.id, 'active', 'Riya');
    await deleteExpense(created.trip.id, saved.id, 'Ferry & taxi', 240000, 'INR', 'Riya');
    bundle = await fetchTripBundle(created.trip.id);
    expect(bundle?.trip.status).toBe('active');
    expect(bundle?.expenses).toHaveLength(0);
    expect((bundle?.auditLogs ?? []).length).toBeGreaterThanOrEqual(4);
  });
});
