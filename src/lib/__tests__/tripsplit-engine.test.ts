import { describe, expect, it } from 'vitest';
import {
  analyzeTrip,
  buildActivityLog,
  checkMemberEligibility,
  computeBudgetBurnRate,
  computeCarbonFootprint,
  computeCostPerStop,
  computeEqualSplitCents,
  computeFractionalOrderIndex,
  computePercentageSplitCents,
  computeSharesSplitCents,
  computeTripAwards,
  parseQuickExpenseInput,
  simplifyDebts,
  validateExactSplitCents,
} from '../tripsplit-engine';
import { buildRajasthanDemoBundle } from '../demo-seed';
import type { Member } from '../types';

describe('TripSplit Deterministic Engine', () => {
  it('handles indivisible equal splits with exact cent sum (e.g. ₹100 / 3)', () => {
    const splits = computeEqualSplitCents(10000, ['m1', 'm2', 'm3'], 'm1');
    const sum = Object.values(splits).reduce((a, b) => a + b, 0);
    expect(sum).toBe(10000);
    // m2 gets 3334, m3 gets 3333, m1 gets 3333
    expect(Object.values(splits).sort()).toEqual([3333, 3333, 3334]);
  });

  it('handles ₹100.01 / 3 with exact remainder distribution', () => {
    const splits = computeEqualSplitCents(10001, ['a', 'b', 'c']);
    const sum = Object.values(splits).reduce((acc, v) => acc + v, 0);
    expect(sum).toBe(10001);
    expect(Object.values(splits).sort()).toEqual([3333, 3334, 3334]);
  });

  it('validates exact splits must equal total cents', () => {
    expect(validateExactSplitCents(5000, { a: 3000, b: 2000 })).toEqual({
      valid: true,
      sumCents: 5000,
      diffCents: 0,
    });
    expect(validateExactSplitCents(5000, { a: 3000, b: 1999 }).valid).toBe(false);
    expect(validateExactSplitCents(5000, { a: 5500, b: -500 }).valid).toBe(false);
  });

  it('excludes late joiners and early leavers by default based on timestamps', () => {
    const neha: Member = {
      id: 'neha',
      trip_id: 't1',
      name: 'Neha',
      role: 'member',
      status: 'active',
      joined_at: '2026-12-04T09:00:00.000Z',
      left_at: null,
      avatar_color: '#000',
      upi_id: null,
      created_at: '2026-12-04T09:00:00.000Z',
    };
    const earlyLeaver: Member = {
      ...neha,
      id: 'vikram',
      name: 'Vikram',
      status: 'left',
      joined_at: '2026-12-01T08:00:00.000Z',
      left_at: '2026-12-03T12:00:00.000Z',
    };

    expect(checkMemberEligibility(neha, '2026-12-02T20:00:00.000Z')).toEqual({
      eligible: false,
      reason: 'late_joiner',
    });
    expect(checkMemberEligibility(neha, '2026-12-04T11:00:00.000Z')).toEqual({
      eligible: true,
      reason: 'active',
    });
    expect(checkMemberEligibility(earlyLeaver, '2026-12-03T10:00:00.000Z').eligible).toBe(
      true
    );
    expect(checkMemberEligibility(earlyLeaver, '2026-12-04T11:00:00.000Z')).toEqual({
      eligible: false,
      reason: 'left_early',
    });
  });

  it('eliminates circular debts (A -> B -> C -> A) completely when net balances are zero', () => {
    // A owes B 100, B owes C 100, C owes A 100 => net balances all 0
    const transfers = simplifyDebts({ A: 0, B: 0, C: 0 });
    expect(transfers).toEqual([]);

    // A paid 150 for B, B paid 100 for C, C paid 50 for A
    // Nets: A = +100, B = -50, C = -50
    const transfers2 = simplifyDebts({ A: 10000, B: -5000, C: -5000 });
    expect(transfers2).toEqual([
      { fromMemberId: 'B', toMemberId: 'A', amountCents: 5000 },
      { fromMemberId: 'C', toMemberId: 'A', amountCents: 5000 },
    ]);
  });

  it('matches exact opposite net balances first to minimize transactions', () => {
    // Creditors: A (+50), B (+30); Debtors: C (-30), D (-50) -> 2 transfers instead of 3
    const transfers = simplifyDebts({ A: 5000, B: 3000, C: -3000, D: -5000 });
    expect(transfers.length).toBe(2);
    expect(transfers).toContainEqual({
      fromMemberId: 'D',
      toMemberId: 'A',
      amountCents: 5000,
    });
    expect(transfers).toContainEqual({
      fromMemberId: 'C',
      toMemberId: 'B',
      amountCents: 3000,
    });
  });

  it('computes fractional order index accurately for mid-route insertion', () => {
    expect(computeFractionalOrderIndex(null, null)).toBe(1000);
    expect(computeFractionalOrderIndex(2000, 3000)).toBe(2500);
    expect(computeFractionalOrderIndex(2000, 2500)).toBe(2250);
    expect(computeFractionalOrderIndex(null, 1000)).toBe(0);
    expect(computeFractionalOrderIndex(4000, null)).toBe(5000);
  });

  it('accurately calculates the Section 9 Rajasthan Trip sample scenario', () => {
    const bundle = buildRajasthanDemoBundle();
    const analysis = analyzeTrip(bundle.trip, bundle.members, bundle.expenses);

    // 9000 + 2400 + 1200 = 12,600 INR => 1,260,000 paise
    expect(analysis.totalCostCents).toBe(1260000);

    const byName = Object.fromEntries(
      analysis.memberSummaries.map((s) => [s.member.name, s])
    );

    // Aman paid 9000, consumed 3000 + 800 + 300 = 4100 => net +4900
    expect(byName.Aman.paidCents).toBe(900000);
    expect(byName.Aman.consumedCents).toBe(410000);
    expect(byName.Aman.netBalanceCents).toBe(490000);

    // Riya paid 2400, consumed 3000 + 800 + 300 = 4100 => net -1700
    expect(byName.Riya.paidCents).toBe(240000);
    expect(byName.Riya.consumedCents).toBe(410000);
    expect(byName.Riya.netBalanceCents).toBe(-170000);

    // Karan paid 1200, consumed 3000 + 800 + 300 = 4100 => net -2900
    expect(byName.Karan.paidCents).toBe(120000);
    expect(byName.Karan.consumedCents).toBe(410000);
    expect(byName.Karan.netBalanceCents).toBe(-290000);

    // Neha joined Day 4 => NOT charged for hotel or dinner, ONLY Day 4 scooter (300)
    expect(byName.Neha.paidCents).toBe(0);
    expect(byName.Neha.consumedCents).toBe(30000);
    expect(byName.Neha.netBalanceCents).toBe(-30000);

    // Sum of all nets === 0
    const netSum = analysis.memberSummaries.reduce((a, s) => a + s.netBalanceCents, 0);
    expect(netSum).toBe(0);

    // Minimal settlement: Karan -> Aman 2900, Riya -> Aman 1700, Neha -> Aman 300
    expect(analysis.simplifiedTransfers.length).toBe(3);

    // Day-wise trend spans all 6 trip days (Dec 01 - Dec 06) including zero-spend days
    expect(analysis.dayWiseTrend.length).toBe(6);

    // Activity log includes trip creation, Neha joining on Day 4, and all 3 expenses
    const log = buildActivityLog(
      bundle.trip,
      bundle.members,
      bundle.stops,
      bundle.expenses,
      bundle.settlements
    );
    expect(
      log.some((entry) => entry.message.includes('Neha joined the trip on Day 4'))
    ).toBe(true);
    expect(log.some((entry) => entry.message.includes('Jaipur Hotel Booking'))).toBe(
      true
    );
  });

  it('computes percentage and shares splits with exact cent conservation', () => {
    const pct = computePercentageSplitCents(10001, { a: 50, b: 30, c: 20 }, 'a');
    expect(pct.valid).toBe(true);
    expect(pct.splits).toEqual({ a: 5001, b: 3000, c: 2000 });
    expect(pct.splits.a + pct.splits.b + pct.splits.c).toBe(10001);

    const invalidPct = computePercentageSplitCents(10000, { a: 50, b: 40 });
    expect(invalidPct.valid).toBe(false);

    const shr = computeSharesSplitCents(10000, { a: 2, b: 1, c: 1 }, 'a');
    expect(shr.valid).toBe(true);
    expect(shr.splits).toEqual({ a: 5000, b: 2500, c: 2500 });
  });

  it('parses quick-type regex expense strings deterministically without AI', () => {
    const bundle = buildRajasthanDemoBundle();
    const riya = bundle.members.find((m) => m.name === 'Riya')!;
    const karan = bundle.members.find((m) => m.name === 'Karan')!;
    const pushkar = bundle.stops.find((s) => s.name === 'Pushkar')!;

    const parsed1 = parseQuickExpenseInput(
      'Dinner 2400 Riya',
      bundle.members,
      bundle.stops,
      bundle.members[0].id
    );
    expect(parsed1).toEqual({
      title: 'Dinner',
      amountCents: 240000,
      paidByMemberId: riya.id,
      category: 'food',
      stopId: null,
    });

    const parsed2 = parseQuickExpenseInput(
      'Scooter 1200 Karan Pushkar',
      bundle.members,
      bundle.stops,
      bundle.members[0].id
    );
    expect(parsed2).toEqual({
      title: 'Scooter',
      amountCents: 120000,
      paidByMemberId: karan.id,
      category: 'transport',
      stopId: pushkar.id,
    });
  });

  it('excludes stop skippers, computes trip awards, carbon footprint, and raw vs simplified IOUs', () => {
    const bundle = buildRajasthanDemoBundle();
    const neha = bundle.members.find((m) => m.name === 'Neha')!;
    const pushkar = bundle.stops.find((s) => s.name === 'Pushkar')!;
    pushkar.skipped_member_ids = [neha.id];

    expect(checkMemberEligibility(neha, '2026-12-04T11:00:00.000Z', pushkar)).toEqual({
      eligible: false,
      reason: 'skipped_stop',
    });

    const analysis = analyzeTrip(bundle.trip, bundle.members, bundle.expenses);
    // Hotel (2 IOUs) + Dinner (2 IOUs) + Scooter (3 IOUs) = 7 raw IOUs -> 3 simplified transfers
    expect(analysis.rawIouCount).toBe(7);
    expect(analysis.simplifiedTransfers.length).toBe(3);

    const awards = computeTripAwards(bundle.trip, bundle.members, analysis);
    expect(awards.find((a) => a.id === 'bank')?.winner).toBe('Aman');
    expect(awards.find((a) => a.id === 'late')?.winner).toBe('Neha');

    const carbon = computeCarbonFootprint(bundle.stops, bundle.members.length);
    expect(carbon.totalDistanceKm).toBeGreaterThan(500);
    expect(carbon.walkingDistanceKm).toBeGreaterThan(0);
    expect(carbon.walkingDistanceKm).toBeLessThanOrEqual(25);
    expect(carbon.unrealisticWalkLegs).toEqual([]);
    expect(carbon.carBaselineCo2Kg).toBeGreaterThan(carbon.totalCo2Kg);
    expect(carbon.savedVsCarKg).toBeGreaterThan(0);
    expect(carbon.savedVsFlightKg).toBeGreaterThan(0);

    const burn = computeBudgetBurnRate(
      bundle.trip,
      analysis.totalCostCents,
      bundle.expenses
    );
    expect(burn).not.toBeNull();
    expect(burn?.budgetCents).toBe(1500000);
    expect(burn?.dailyBurnCents).toBe(315000); // ₹12,600 / 4 elapsed days
    expect(burn?.projectedDepletionDay).toBe(5);
    expect(burn?.statusLine).toContain('Day 5');

    const perStop = computeCostPerStop(
      bundle.stops,
      bundle.expenses,
      analysis.totalCostCents
    );
    expect(perStop[0].stopName).toBe('Jaipur');
    expect(perStop[0].amountCents).toBe(1140000); // 9000 + 2400
    expect(perStop[1].stopName).toBe('Pushkar');
    expect(perStop[1].amountCents).toBe(120000);
  });
});
