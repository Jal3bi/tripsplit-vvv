import type {
  CategoryBreakdownItem,
  DaySpendingItem,
  ExpenseCategory,
  ExpenseWithSplits,
  Member,
  MemberFinancialSummary,
  SimplifiedTransfer,
  Stop,
  TravelMode,
  Trip,
  TripAnalysis,
} from '../types';
import { CATEGORY_META, TRAVEL_MODE_META } from './parsing';
import { simplifyDebts } from './settlement';

export { buildActivityLog, computeTripAwards } from './awards';
export {
  MAX_WALKING_LEG_KM,
  computeBudgetBurnRate,
  computeCarbonFootprint,
  computeCostPerStop,
} from './route-metrics';

export function analyzeTrip(
  trip: Trip,
  members: Member[],
  expenses: ExpenseWithSplits[]
): TripAnalysis {
  const paidMap: Record<string, number> = {};
  const consumedMap: Record<string, number> = {};
  const paidCountMap: Record<string, number> = {};
  const partCountMap: Record<string, number> = {};

  for (const m of members) {
    paidMap[m.id] = 0;
    consumedMap[m.id] = 0;
    paidCountMap[m.id] = 0;
    partCountMap[m.id] = 0;
  }

  let totalCostCents = 0;
  let fixedAdvanceTotalCents = 0;

  const categoryTotals: Record<ExpenseCategory, { cents: number; count: number }> = {
    stay: { cents: 0, count: 0 },
    food: { cents: 0, count: 0 },
    transport: { cents: 0, count: 0 },
    activities: { cents: 0, count: 0 },
    shopping: { cents: 0, count: 0 },
    other: { cents: 0, count: 0 },
  };

  const dayTotals: Record<string, { cents: number; count: number }> = {};
  const rawPairDebts = new Set<string>();
  const rawPairTotals = new Map<string, number>();
  let rawIouCount = 0;

  for (const exp of expenses) {
    totalCostCents += exp.amount_cents;
    if (exp.is_fixed_advance) fixedAdvanceTotalCents += exp.amount_cents;

    if (paidMap[exp.paid_by_member_id] !== undefined) {
      paidMap[exp.paid_by_member_id] += exp.amount_cents;
      paidCountMap[exp.paid_by_member_id] += 1;
    }

    if (categoryTotals[exp.category]) {
      categoryTotals[exp.category].cents += exp.amount_cents;
      categoryTotals[exp.category].count += 1;
    }

    const dayKey = exp.expense_date.slice(0, 10);
    if (!dayTotals[dayKey]) dayTotals[dayKey] = { cents: 0, count: 0 };
    dayTotals[dayKey].cents += exp.amount_cents;
    dayTotals[dayKey].count += 1;

    for (const sp of exp.splits) {
      if (consumedMap[sp.member_id] !== undefined) {
        consumedMap[sp.member_id] += sp.amount_cents;
        if (sp.amount_cents > 0) {
          partCountMap[sp.member_id] += 1;
          if (sp.member_id !== exp.paid_by_member_id) {
            rawIouCount += 1;
            const pairKey = `${sp.member_id}|${exp.paid_by_member_id}`;
            rawPairDebts.add(pairKey);
            rawPairTotals.set(
              pairKey,
              (rawPairTotals.get(pairKey) ?? 0) + sp.amount_cents
            );
          }
        }
      }
    }
  }

  const netBalanceMap: Record<string, number> = {};
  const memberSummaries: MemberFinancialSummary[] = members.map((member) => {
    const paidCents = paidMap[member.id] ?? 0;
    const consumedCents = consumedMap[member.id] ?? 0;
    const netBalanceCents = paidCents - consumedCents;
    netBalanceMap[member.id] = netBalanceCents;
    return {
      member,
      paidCents,
      consumedCents,
      netBalanceCents,
      paidExpenseCount: paidCountMap[member.id] ?? 0,
      participatedExpenseCount: partCountMap[member.id] ?? 0,
    };
  });

  const activeMemberCount = members.filter((m) => m.status === 'active').length;
  const totalMemberCount = members.length;
  const perPersonAverageCents =
    totalMemberCount > 0 ? Math.round(totalCostCents / totalMemberCount) : 0;

  const categoryBreakdown: CategoryBreakdownItem[] = (
    Object.keys(CATEGORY_META) as ExpenseCategory[]
  )
    .map((cat) => {
      const { cents, count } = categoryTotals[cat];
      return {
        category: cat,
        label: CATEGORY_META[cat].label,
        amountCents: cents,
        percentage: totalCostCents > 0 ? (cents / totalCostCents) * 100 : 0,
        count,
        color: CATEGORY_META[cat].color,
      };
    })
    .sort((a, b) => b.amountCents - a.amountCents);

  const tripStartTs = new Date(`${trip.start_date}T00:00:00Z`).getTime();
  const tripEndTs = new Date(`${trip.end_date}T00:00:00Z`).getTime();
  const allDateKeys = new Set<string>(Object.keys(dayTotals));
  if (
    Number.isFinite(tripStartTs) &&
    Number.isFinite(tripEndTs) &&
    tripEndTs >= tripStartTs
  ) {
    const spanDays = Math.min(
      60,
      Math.floor((tripEndTs - tripStartTs) / (1000 * 60 * 60 * 24)) + 1
    );
    for (let i = 0; i < spanDays; i++) {
      allDateKeys.add(
        new Date(tripStartTs + i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      );
    }
  }

  let cumulativeCents = 0;
  const dayWiseTrend: DaySpendingItem[] = Array.from(allDateKeys)
    .sort()
    .map((dateStr) => {
      const { cents, count } = dayTotals[dateStr] ?? { cents: 0, count: 0 };
      cumulativeCents += cents;
      const dateTs = new Date(`${dateStr}T00:00:00Z`).getTime();
      const diffDays = Math.floor((dateTs - tripStartTs) / (1000 * 60 * 60 * 24)) + 1;
      const formattedDate = new Date(`${dateStr}T00:00:00Z`).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      });
      return {
        date: dateStr,
        shortDate: formattedDate,
        dayLabel: `${diffDays >= 1 ? `Day ${diffDays}` : 'Pre-trip'} · ${formattedDate}`,
        amountCents: cents,
        cumulativeCents,
        count,
      };
    });

  const simplifiedTransfers = simplifyDebts(netBalanceMap);
  const rawIouTransfers: SimplifiedTransfer[] = Array.from(rawPairTotals.entries()).map(
    ([pairKey, amountCents]) => {
      const [fromMemberId, toMemberId] = pairKey.split('|');
      return { fromMemberId, toMemberId, amountCents };
    }
  );

  return {
    totalCostCents,
    perPersonAverageCents,
    activeMemberCount,
    totalMemberCount,
    expenseCount: expenses.length,
    fixedAdvanceTotalCents,
    memberSummaries,
    categoryBreakdown,
    dayWiseTrend,
    simplifiedTransfers,
    rawIouTransfers,
    rawIouCount,
    unoptimizedTransactionCount: rawPairDebts.size,
  };
}

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateLegTravel(
  from: Stop,
  to: Stop,
  mode: TravelMode
): { distanceKm: number | null; durationLabel: string } {
  if (
    from.lat == null ||
    from.lng == null ||
    to.lat == null ||
    to.lng == null ||
    mode === 'none'
  ) {
    return { distanceKm: null, durationLabel: 'Est. unavailable' };
  }
  const straightKm = haversineKm(from.lat, from.lng, to.lat, to.lng);
  const distanceKm = Math.round(straightKm * (mode === 'flight' ? 1.05 : 1.24));
  const speed = TRAVEL_MODE_META[mode]?.speedKmh || 50;
  const hours = distanceKm / speed + (mode === 'flight' ? 1.2 : 0);
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return { distanceKm, durationLabel: h > 0 ? `${h}h ${m}m` : `${m}m` };
}

export function formatDurationHours(hours: number | null): string {
  if (hours == null || !Number.isFinite(hours) || hours <= 0) return '—';
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remH = Math.round(hours % 24);
    return remH > 0 ? `${days}d ${remH}h` : `${days}d`;
  }
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  if (h === 0) return `${m}m`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}
