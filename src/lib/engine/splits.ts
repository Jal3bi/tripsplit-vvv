import type { Member, Stop } from '../types';

export function toCents(amountMajor: number): number {
  if (!Number.isFinite(amountMajor)) return 0;
  return Math.round(amountMajor * 100);
}

export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

/**
 * Deterministic equal split in integer cents.
 * Guarantees sum(returned amounts) === totalCents even for indivisible amounts (e.g. 100 / 3).
 * Remainder pennies are distributed one-by-one deterministically (non-payers first, then sorted IDs).
 */
export function computeEqualSplitCents(
  totalCents: number,
  memberIds: string[],
  paidByMemberId?: string
): Record<string, number> {
  const uniqueIds = Array.from(new Set(memberIds));
  if (uniqueIds.length === 0 || totalCents <= 0) {
    return {};
  }

  const ordered = [...uniqueIds].sort((a, b) => {
    if (paidByMemberId) {
      if (a === paidByMemberId && b !== paidByMemberId) return 1;
      if (b === paidByMemberId && a !== paidByMemberId) return -1;
    }
    return a.localeCompare(b);
  });

  const n = ordered.length;
  const base = Math.floor(totalCents / n);
  const remainder = totalCents % n;

  const result: Record<string, number> = {};
  ordered.forEach((id, idx) => {
    result[id] = base + (idx < remainder ? 1 : 0);
  });

  return result;
}

export function validateExactSplitCents(
  totalCents: number,
  splitsByMember: Record<string, number>
): { valid: boolean; sumCents: number; diffCents: number } {
  const values = Object.values(splitsByMember);
  const allNonNegInts = values.every((v) => Number.isInteger(v) && v >= 0);
  const sumCents = values.reduce((acc, v) => acc + v, 0);
  const diffCents = totalCents - sumCents;
  return {
    valid: allNonNegInts && totalCents > 0 && diffCents === 0,
    sumCents,
    diffCents,
  };
}

/**
 * Deterministic weighted split (used by both Percentage and Shares modes).
 * Uses Hamilton / largest-remainder rounding so sum(result) === totalCents always.
 */
export function computeWeightedSplitCents(
  totalCents: number,
  weightsByMember: Record<string, number>,
  paidByMemberId?: string
): Record<string, number> {
  if (totalCents <= 0) return {};
  const entries = Object.entries(weightsByMember).filter(
    ([, w]) => Number.isFinite(w) && w > 0
  );
  const totalWeight = entries.reduce((acc, [, w]) => acc + w, 0);
  if (entries.length === 0 || totalWeight <= 0) return {};

  const allocated = entries.map(([id, weight]) => {
    const exact = (totalCents * weight) / totalWeight;
    const floor = Math.floor(exact);
    return { id, floor, frac: exact - floor };
  });

  let remaining = totalCents - allocated.reduce((acc, a) => acc + a.floor, 0);

  const byRemainder = [...allocated].sort((a, b) => {
    const diff = b.frac - a.frac;
    if (Math.abs(diff) > 1e-9) return diff;
    if (paidByMemberId) {
      if (a.id === paidByMemberId && b.id !== paidByMemberId) return 1;
      if (b.id === paidByMemberId && a.id !== paidByMemberId) return -1;
    }
    return a.id.localeCompare(b.id);
  });

  for (let i = 0; i < byRemainder.length && remaining > 0; i++) {
    byRemainder[i].floor += 1;
    remaining -= 1;
  }

  const result: Record<string, number> = {};
  for (const item of allocated) {
    result[item.id] = item.floor;
  }
  return result;
}

export function computePercentageSplitCents(
  totalCents: number,
  percentagesByMember: Record<string, number>,
  paidByMemberId?: string
): { valid: boolean; totalPercent: number; splits: Record<string, number> } {
  const totalPercent = Object.values(percentagesByMember).reduce(
    (acc, v) => acc + (Number.isFinite(v) && v >= 0 ? v : 0),
    0
  );
  const valid = Math.abs(totalPercent - 100) < 0.01 && totalCents > 0;
  return {
    valid,
    totalPercent: Math.round(totalPercent * 100) / 100,
    splits: valid
      ? computeWeightedSplitCents(totalCents, percentagesByMember, paidByMemberId)
      : {},
  };
}

export function computeSharesSplitCents(
  totalCents: number,
  sharesByMember: Record<string, number>,
  paidByMemberId?: string
): { valid: boolean; totalShares: number; splits: Record<string, number> } {
  const totalShares = Object.values(sharesByMember).reduce(
    (acc, v) => acc + (Number.isFinite(v) && v >= 0 ? v : 0),
    0
  );
  const valid = totalShares > 0 && totalCents > 0;
  return {
    valid,
    totalShares: Math.round(totalShares * 100) / 100,
    splits: valid
      ? computeWeightedSplitCents(totalCents, sharesByMember, paidByMemberId)
      : {},
  };
}

function toUtcDateDay(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * Determines whether a member is eligible by default for an expense dated at `expenseDateIso`.
 * Compares by calendar day (YYYY-MM-DD) so expenses logged as date-only/midnight on the
 * same day a member joins or leaves behave cleanly without false same-day exclusions.
 */
export function checkMemberEligibility(
  member: Member,
  expenseDateIso: string,
  stop?: Stop | null
): {
  eligible: boolean;
  reason: 'active' | 'late_joiner' | 'left_early' | 'skipped_stop';
} {
  const expenseDay = toUtcDateDay(expenseDateIso);
  const joinedDay = toUtcDateDay(member.joined_at);

  if (expenseDay && joinedDay && expenseDay < joinedDay) {
    return { eligible: false, reason: 'late_joiner' };
  }

  if (member.left_at) {
    const leftDay = toUtcDateDay(member.left_at);
    if (expenseDay && leftDay && expenseDay > leftDay) {
      return { eligible: false, reason: 'left_early' };
    }
  }

  if (stop?.skipped_member_ids?.includes(member.id)) {
    return { eligible: false, reason: 'skipped_stop' };
  }

  return { eligible: true, reason: 'active' };
}

/**
 * Computes fractional order index when inserting a stop between two existing stops.
 * Prevents index collisions under concurrent insertions.
 */
export function computeFractionalOrderIndex(
  prevOrderIndex: number | null,
  nextOrderIndex: number | null
): number {
  if (prevOrderIndex === null && nextOrderIndex === null) return 1000;
  if (prevOrderIndex === null && nextOrderIndex !== null) {
    return nextOrderIndex - 1000;
  }
  if (prevOrderIndex !== null && nextOrderIndex === null) {
    return prevOrderIndex + 1000;
  }
  return ((prevOrderIndex as number) + (nextOrderIndex as number)) / 2;
}
