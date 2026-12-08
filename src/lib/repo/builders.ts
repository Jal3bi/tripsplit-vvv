import {
  AVATAR_COLORS,
  computeFractionalOrderIndex,
  generateJoinCode,
} from '../tripsplit-engine';
import type { ExpenseWithSplits, Member, Stop, Trip, TripBundle } from '../types';
import type {
  AddMemberInput,
  CreateTripInput,
  SaveExpenseInput,
  UpsertStopInput,
} from './types';

export function uuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function buildStopEndpoint(
  id: string,
  tripId: string,
  name: string,
  orderIndex: number,
  travelMode: Stop['travel_mode_to_next'],
  arrivalAt: string | null,
  departureAt: string | null,
  durationHours: number | null,
  notes: string | null,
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

export function buildPreparedTripBundle(
  input: CreateTripInput,
  originGeo: { lat: number | null; lng: number | null },
  destGeo: { lat: number | null; lng: number | null },
  hashedPasscode: string | null
): { bundle: TripBundle; stops: Stop[]; creator: Member } {
  const now = new Date().toISOString();
  const tripId = uuid();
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
  return {
    bundle: {
      trip,
      members: [creator],
      stops,
      expenses: [],
      settlements: [],
      auditLogs: [],
    },
    stops,
    creator,
  };
}

export function buildNewMemberRecord(
  input: AddMemberInput,
  hashedPasscode: string | null
): Member {
  return {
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
}

export function buildUpdatedStopRecord(
  existing: Stop,
  input: UpsertStopInput,
  geo: { lat: number | null; lng: number | null },
  now: string
): Stop {
  const sameName = existing.name.toLowerCase() === input.name.trim().toLowerCase();
  return {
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
}

export function buildInsertedStopRecord(
  sorted: Stop[],
  input: UpsertStopInput,
  geo: { lat: number | null; lng: number | null },
  now: string
): { newStop: Stop; prevStopToPromote: Stop | null } {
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
  const lastStop = sorted[sorted.length - 1];
  const prevStopToPromote =
    nextIdx === null && lastStop?.travel_mode_to_next === 'none' ? lastStop : null;
  const newStop = buildStopEndpoint(
    uuid(),
    input.tripId,
    input.name,
    computeFractionalOrderIndex(prevIdx, nextIdx),
    nextIdx === null ? 'none' : input.travelModeToNext,
    input.arrivalAt ?? null,
    input.departureAt ?? null,
    input.durationHours ?? 0,
    input.notes ?? '',
    geo,
    now
  );
  newStop.arrival_at = input.arrivalAt;
  newStop.departure_at = input.departureAt;
  newStop.duration_hours = input.durationHours;
  newStop.notes = input.notes;
  return { newStop, prevStopToPromote };
}

export function buildExpenseWithSplitsRecord(input: SaveExpenseInput): {
  record: ExpenseWithSplits;
  isEdit: boolean;
} {
  const now = new Date().toISOString();
  const expenseId = input.expenseId ?? uuid();
  const isEdit = Boolean(input.expenseId);
  return {
    isEdit,
    record: {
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
    },
  };
}
