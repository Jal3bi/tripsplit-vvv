import { AVATAR_COLORS, computeEqualSplitCents } from './tripsplit-engine';
import type { TripBundle } from './types';

function makeDeterministicId(prefix: string, n: number): string {
  // Valid UUID v4-formatted deterministic IDs so both local store and Supabase UUID columns accept them cleanly
  const hex = n.toString(16).padStart(12, '0');
  const p = prefix.padStart(8, '0').slice(0, 8);
  return `${p}-0000-4000-8000-${hex}`;
}

/**
 * Builds the Sample Scenario from Section 9 of the TripSplit Problem Statement:
 * - "Rajasthan Trip" (Day 1–6)
 * - Route: Delhi -> Jaipur -> Ajmer -> Pushkar -> Udaipur (Ajmer added between Jaipur & Pushkar on Day 3)
 * - Members: Aman (Admin), Riya, Karan, and Neha (late joiner on Day 4)
 * - Expenses:
 *   1. Jaipur Hotel Booking (₹9,000 fixed advance, Day 1, paid by Aman, split among Aman/Riya/Karan)
 *   2. Jaipur Dinner (₹2,400, Day 2, paid by Riya, split among Aman/Riya/Karan)
 *   3. Pushkar Scooter Rental (₹1,200, Day 4, paid by Karan, split among all 4 including Neha)
 */
export function buildRajasthanDemoBundle(customTripId?: string): TripBundle {
  const tripId = customTripId ?? makeDeterministicId('11111111', 1);

  const day1 = '2026-12-01';
  const day6 = '2026-12-06';

  const amanId = makeDeterministicId('22222222', 1);
  const riyaId = makeDeterministicId('22222222', 2);
  const karanId = makeDeterministicId('22222222', 3);
  const nehaId = makeDeterministicId('22222222', 4);

  const stopDelhiId = makeDeterministicId('33333333', 1);
  const stopJaipurId = makeDeterministicId('33333333', 2);
  const stopAjmerId = makeDeterministicId('33333333', 3);
  const stopPushkarId = makeDeterministicId('33333333', 4);
  const stopUdaipurId = makeDeterministicId('33333333', 5);

  const expHotelId = makeDeterministicId('44444444', 1);
  const expDinnerId = makeDeterministicId('44444444', 2);
  const expScooterId = makeDeterministicId('44444444', 3);

  const hotelSplits = computeEqualSplitCents(900000, [amanId, riyaId, karanId], amanId);
  const dinnerSplits = computeEqualSplitCents(240000, [amanId, riyaId, karanId], riyaId);
  const scooterSplits = computeEqualSplitCents(
    120000,
    [amanId, riyaId, karanId, nehaId],
    karanId
  );

  return {
    trip: {
      id: tripId,
      name: 'Rajasthan Trip',
      origin: 'Delhi',
      destination: 'Udaipur',
      start_date: day1,
      end_date: day6,
      base_currency: 'INR',
      join_code: 'RAJ101',
      budget_cents: 1500000,
      status: 'active',
      closed_at: null,
      version: 1,
      is_demo: true,
      created_at: '2026-12-01T08:00:00.000Z',
      updated_at: '2026-12-04T11:30:00.000Z',
    },
    members: [
      {
        id: amanId,
        trip_id: tripId,
        name: 'Aman',
        role: 'admin',
        status: 'active',
        joined_at: '2026-12-01T08:00:00.000Z',
        left_at: null,
        avatar_color: AVATAR_COLORS[0],
        upi_id: 'aman@okaxis',
        created_at: '2026-12-01T08:00:00.000Z',
      },
      {
        id: riyaId,
        trip_id: tripId,
        name: 'Riya',
        role: 'member',
        status: 'active',
        joined_at: '2026-12-01T08:30:00.000Z',
        left_at: null,
        avatar_color: AVATAR_COLORS[1],
        upi_id: 'riya@oksbi',
        created_at: '2026-12-01T08:30:00.000Z',
      },
      {
        id: karanId,
        trip_id: tripId,
        name: 'Karan',
        role: 'member',
        status: 'active',
        joined_at: '2026-12-01T09:00:00.000Z',
        left_at: null,
        avatar_color: AVATAR_COLORS[2],
        upi_id: 'karan@okicici',
        created_at: '2026-12-01T09:00:00.000Z',
      },
      {
        id: nehaId,
        trip_id: tripId,
        name: 'Neha',
        role: 'member',
        status: 'active',
        joined_at: '2026-12-04T09:00:00.000Z',
        left_at: null,
        avatar_color: AVATAR_COLORS[3],
        upi_id: 'neha@okhdfcbank',
        created_at: '2026-12-04T09:00:00.000Z',
      },
    ],
    stops: [
      {
        id: stopDelhiId,
        trip_id: tripId,
        name: 'Delhi',
        order_index: 1000,
        travel_mode_to_next: 'train',
        arrival_at: '2026-12-01T06:00:00.000Z',
        departure_at: '2026-12-01T08:30:00.000Z',
        duration_hours: 2.5,
        notes: 'Morning Shatabdi / Vande Bharat departure from New Delhi Station.',
        lat: 28.6139,
        lng: 77.209,
        version: 1,
        created_at: '2026-12-01T08:00:00.000Z',
        updated_at: '2026-12-01T08:00:00.000Z',
      },
      {
        id: stopJaipurId,
        trip_id: tripId,
        name: 'Jaipur',
        order_index: 2000,
        travel_mode_to_next: 'car',
        arrival_at: '2026-12-01T13:00:00.000Z',
        departure_at: '2026-12-03T09:00:00.000Z',
        duration_hours: 44,
        notes: 'Amber Fort, Hawa Mahal & group dinner on Day 2.',
        lat: 26.9124,
        lng: 75.7873,
        version: 1,
        created_at: '2026-12-01T08:05:00.000Z',
        updated_at: '2026-12-01T08:05:00.000Z',
      },
      {
        id: stopAjmerId,
        trip_id: tripId,
        name: 'Ajmer',
        order_index: 2500,
        travel_mode_to_next: 'walking',
        arrival_at: '2026-12-03T11:30:00.000Z',
        departure_at: '2026-12-03T17:00:00.000Z',
        duration_hours: 5.5,
        notes:
          'Added mid-trip on Day 3 between Jaipur and Pushkar. Scenic ~12 km trail walk over Nag Pahar into Pushkar.',
        lat: 26.4499,
        lng: 74.6399,
        version: 1,
        created_at: '2026-12-03T08:00:00.000Z',
        updated_at: '2026-12-03T08:00:00.000Z',
      },
      {
        id: stopPushkarId,
        trip_id: tripId,
        name: 'Pushkar',
        order_index: 3000,
        travel_mode_to_next: 'bus',
        arrival_at: '2026-12-03T18:00:00.000Z',
        departure_at: '2026-12-05T08:00:00.000Z',
        duration_hours: 38,
        notes: 'Neha joins on Day 4 morning! Scooter ride around ghats & Savitri Hill.',
        lat: 26.4897,
        lng: 74.5511,
        version: 1,
        created_at: '2026-12-01T08:10:00.000Z',
        updated_at: '2026-12-01T08:10:00.000Z',
      },
      {
        id: stopUdaipurId,
        trip_id: tripId,
        name: 'Udaipur',
        order_index: 4000,
        travel_mode_to_next: 'none',
        arrival_at: '2026-12-05T14:30:00.000Z',
        departure_at: '2026-12-06T19:00:00.000Z',
        duration_hours: 28.5,
        notes: 'Lake Pichola sunset, City Palace & trip wrap-up.',
        lat: 24.5854,
        lng: 73.7125,
        version: 1,
        created_at: '2026-12-01T08:15:00.000Z',
        updated_at: '2026-12-01T08:15:00.000Z',
      },
    ],
    expenses: [
      {
        id: expHotelId,
        trip_id: tripId,
        title: 'Jaipur Hotel Booking (Advance)',
        amount_cents: 900000,
        category: 'stay',
        expense_date: '2026-12-01T14:00:00.000Z',
        paid_by_member_id: amanId,
        split_type: 'equal',
        is_fixed_advance: true,
        notes: 'Pre-booked heritage haveli stay for 2 nights (Aman, Riya, Karan).',
        created_by_member_id: amanId,
        version: 1,
        created_at: '2026-12-01T14:00:00.000Z',
        updated_at: '2026-12-01T14:00:00.000Z',
        splits: Object.entries(hotelSplits).map(([member_id, amount_cents]) => ({
          expense_id: expHotelId,
          member_id,
          amount_cents,
          is_explicit_override: false,
        })),
      },
      {
        id: expDinnerId,
        trip_id: tripId,
        title: 'Jaipur Rajasthani Thali Dinner',
        amount_cents: 240000,
        category: 'food',
        expense_date: '2026-12-02T20:30:00.000Z',
        paid_by_member_id: riyaId,
        split_type: 'equal',
        is_fixed_advance: false,
        notes: 'Day 2 dinner before Neha joined on Day 4.',
        created_by_member_id: riyaId,
        version: 1,
        created_at: '2026-12-02T20:30:00.000Z',
        updated_at: '2026-12-02T20:30:00.000Z',
        splits: Object.entries(dinnerSplits).map(([member_id, amount_cents]) => ({
          expense_id: expDinnerId,
          member_id,
          amount_cents,
          is_explicit_override: false,
        })),
      },
      {
        id: expScooterId,
        trip_id: tripId,
        title: 'Pushkar Scooter Rental',
        amount_cents: 120000,
        category: 'transport',
        expense_date: '2026-12-04T11:00:00.000Z',
        paid_by_member_id: karanId,
        split_type: 'equal',
        is_fixed_advance: false,
        notes: 'Day 4 local scooters split among all four including late joiner Neha.',
        created_by_member_id: karanId,
        version: 1,
        created_at: '2026-12-04T11:00:00.000Z',
        updated_at: '2026-12-04T11:00:00.000Z',
        splits: Object.entries(scooterSplits).map(([member_id, amount_cents]) => ({
          expense_id: expScooterId,
          member_id,
          amount_cents,
          is_explicit_override: false,
        })),
      },
    ],
    settlements: [],
  };
}
