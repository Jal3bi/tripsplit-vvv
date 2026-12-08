import { describe, expect, it } from 'vitest';
import {
  checkMemberEligibility,
  computeEqualSplitCents,
  computePercentageSplitCents,
  computeSharesSplitCents,
  simplifyDebts,
} from '../tripsplit-engine';
import type { Member } from '../types';

/** Deterministic PRNG (Mulberry32) so property tests are fast and 100% reproducible. */
function makePrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Engine invariants & edge cases', () => {
  it('treats same-day midnight expenses as eligible for same-day joiners and leavers', () => {
    const neha: Member = {
      id: 'neha',
      trip_id: 't1',
      name: 'Neha',
      role: 'member',
      status: 'active',
      joined_at: '2026-12-04T16:30:00.000Z',
      left_at: null,
      avatar_color: '#000',
      upi_id: null,
      created_at: '2026-12-04T16:30:00.000Z',
    };

    // Expense logged at midnight on Dec 4 must still include Neha who joined Dec 4 afternoon
    expect(checkMemberEligibility(neha, '2026-12-04T00:00:00.000Z')).toEqual({
      eligible: true,
      reason: 'active',
    });

    // Previous calendar day remains excluded
    expect(checkMemberEligibility(neha, '2026-12-03T23:59:59.000Z')).toEqual({
      eligible: false,
      reason: 'late_joiner',
    });

    // Early leaver remains included on departure day, excluded starting next calendar day
    const departing: Member = {
      ...neha,
      id: 'vikram',
      joined_at: '2026-12-01T08:00:00.000Z',
      status: 'left',
      left_at: '2026-12-05T09:00:00.000Z',
    };
    expect(checkMemberEligibility(departing, '2026-12-05T22:00:00.000Z').eligible).toBe(
      true
    );
    expect(checkMemberEligibility(departing, '2026-12-06T00:00:00.000Z')).toEqual({
      eligible: false,
      reason: 'left_early',
    });
  });

  it('detects 3-way zero-sum subgroups in simplifyDebts to save extra transactions', () => {
    // Subgroup 1: +100, -40, -60 = 0 (2 transfers)
    // Subgroup 2: +50, -50 = 0 (1 transfer)
    // Greedy alone could cross-match +100 with -50 and split across both groups (4 transfers).
    // 3-way subgroup detection settles in the true optimum: 3 transfers.
    const transfers = simplifyDebts({
      A: 10000,
      B: -4000,
      C: -6000,
      D: 5000,
      E: -5000,
    });

    expect(transfers.length).toBe(3);

    const netAfter: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };
    for (const t of transfers) {
      netAfter[t.fromMemberId] -= t.amountCents;
      netAfter[t.toMemberId] += t.amountCents;
    }
    expect(netAfter).toEqual({
      A: 10000,
      B: -4000,
      C: -6000,
      D: 5000,
      E: -5000,
    });
  });

  it('property-based: equal, percentage, and shares splits conserve exact total cents over 200 random trials', () => {
    const rand = makePrng(20261208);

    for (let trial = 0; trial < 200; trial++) {
      const n = 2 + Math.floor(rand() * 7); // 2..8 participants
      const ids = Array.from({ length: n }, (_, i) => `m_${i}`);
      const totalCents = 1 + Math.floor(rand() * 500000); // 1 cent .. 5000.00
      const payer = ids[Math.floor(rand() * n)];

      // 1. Equal split
      const eq = computeEqualSplitCents(totalCents, ids, payer);
      const eqValues = Object.values(eq);
      expect(eqValues.reduce((a, b) => a + b, 0)).toBe(totalCents);
      expect(Math.max(...eqValues) - Math.min(...eqValues)).toBeLessThanOrEqual(1);

      // 2. Percentage split (integer percentages summing to 100)
      const pctWeights: Record<string, number> = {};
      let remainingPct = 100;
      for (let i = 0; i < n - 1; i++) {
        const share = Math.floor(rand() * (remainingPct + 1));
        pctWeights[ids[i]] = share;
        remainingPct -= share;
      }
      pctWeights[ids[n - 1]] = remainingPct;
      const pctRes = computePercentageSplitCents(totalCents, pctWeights, payer);
      expect(pctRes.valid).toBe(true);
      const pctSum = Object.values(pctRes.splits).reduce((a, b) => a + b, 0);
      expect(pctSum).toBe(totalCents);

      // 3. Shares split
      const shareWeights: Record<string, number> = {};
      for (const id of ids) {
        shareWeights[id] = 1 + Math.floor(rand() * 5);
      }
      const shareRes = computeSharesSplitCents(totalCents, shareWeights, payer);
      expect(shareRes.valid).toBe(true);
      const shareSum = Object.values(shareRes.splits).reduce((a, b) => a + b, 0);
      expect(shareSum).toBe(totalCents);
    }
  });

  it('property-based: simplifyDebts conserves balances, uses positive amounts, and outputs <= N - 1 transfers over 200 random groups', () => {
    const rand = makePrng(99173);

    for (let trial = 0; trial < 200; trial++) {
      const n = 2 + Math.floor(rand() * 10); // 2..11 members
      const balances: Record<string, number> = {};
      let sum = 0;

      for (let i = 0; i < n - 1; i++) {
        const val = Math.floor(rand() * 40001) - 20000;
        balances[`u_${i}`] = val;
        sum += val;
      }
      balances[`u_${n - 1}`] = -sum;

      const transfers = simplifyDebts(balances);
      const nonZeroCount = Object.values(balances).filter((v) => v !== 0).length;

      // Upper bound guarantee
      if (nonZeroCount === 0) {
        expect(transfers.length).toBe(0);
      } else {
        expect(transfers.length).toBeLessThanOrEqual(nonZeroCount - 1);
      }

      // Every transfer is positive between distinct members and settles balances identically
      const reconstructed: Record<string, number> = {};
      for (const k of Object.keys(balances)) reconstructed[k] = 0;

      for (const t of transfers) {
        expect(t.amountCents).toBeGreaterThan(0);
        expect(t.fromMemberId).not.toBe(t.toMemberId);
        reconstructed[t.fromMemberId] -= t.amountCents;
        reconstructed[t.toMemberId] += t.amountCents;
      }

      expect(reconstructed).toEqual(balances);
    }
  });
});
