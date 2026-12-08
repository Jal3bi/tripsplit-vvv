import type {
  ActivityLogEntry,
  AuditLogRecord,
  BudgetBurnRateSummary,
  CarbonFootprintSummary,
  CategoryBreakdownItem,
  DaySpendingItem,
  ExpenseCategory,
  ExpenseWithSplits,
  Member,
  MemberFinancialSummary,
  SettlementPayment,
  SimplifiedTransfer,
  Stop,
  StopCostItem,
  TravelMode,
  Trip,
  TripAnalysis,
  TripAward,
} from './types';

export const CURRENCY_META: Record<
  string,
  { symbol: string; code: string; name: string; locale: string }
> = {
  INR: { symbol: '₹', code: 'INR', name: 'Indian Rupee', locale: 'en-IN' },
  USD: { symbol: '$', code: 'USD', name: 'US Dollar', locale: 'en-US' },
  EUR: { symbol: '€', code: 'EUR', name: 'Euro', locale: 'en-IE' },
  GBP: { symbol: '£', code: 'GBP', name: 'British Pound', locale: 'en-GB' },
  JPY: { symbol: '¥', code: 'JPY', name: 'Japanese Yen', locale: 'ja-JP' },
  AUD: { symbol: 'A$', code: 'AUD', name: 'Australian Dollar', locale: 'en-AU' },
  SGD: { symbol: 'S$', code: 'SGD', name: 'Singapore Dollar', locale: 'en-SG' },
};

export const CATEGORY_META: Record<
  ExpenseCategory,
  { label: string; color: string; bgClass: string; textClass: string }
> = {
  stay: {
    label: 'Stay',
    color: '#181C62',
    bgClass:
      'bg-indigo-50 border-indigo-200 dark:bg-indigo-950/60 dark:border-indigo-800',
    textClass: 'text-[#181C62] dark:text-indigo-200',
  },
  food: {
    label: 'Food',
    color: '#FF821C',
    bgClass:
      'bg-orange-50 border-orange-200 dark:bg-orange-950/50 dark:border-orange-800',
    textClass: 'text-orange-700 dark:text-orange-300',
  },
  transport: {
    label: 'Transport',
    color: '#1EA7FD',
    bgClass: 'bg-sky-50 border-sky-200 dark:bg-sky-950/50 dark:border-sky-800',
    textClass: 'text-sky-700 dark:text-sky-300',
  },
  activities: {
    label: 'Activities',
    color: '#FF5A5F',
    bgClass:
      'bg-rose-50 border-rose-200 dark:bg-rose-950/50 dark:border-rose-800',
    textClass: 'text-rose-700 dark:text-rose-300',
  },
  shopping: {
    label: 'Shopping',
    color: '#8B5CF6',
    bgClass:
      'bg-violet-50 border-violet-200 dark:bg-violet-950/50 dark:border-violet-800',
    textClass: 'text-violet-700 dark:text-violet-300',
  },
  other: {
    label: 'Other',
    color: '#64748B',
    bgClass:
      'bg-slate-100 border-slate-200 dark:bg-slate-800 dark:border-slate-700',
    textClass: 'text-slate-700 dark:text-slate-300',
  },
};

export const TRAVEL_MODE_META: Record<
  TravelMode,
  { label: string; speedKmh: number; color: string; co2KgPerPassengerKm: number }
> = {
  car: { label: 'Car / Cab', speedKmh: 55, color: '#2563EB', co2KgPerPassengerKm: 0.12 },
  bus: { label: 'Bus', speedKmh: 45, color: '#EA580C', co2KgPerPassengerKm: 0.089 },
  train: { label: 'Train', speedKmh: 72, color: '#0D9488', co2KgPerPassengerKm: 0.035 },
  flight: { label: 'Flight', speedKmh: 650, color: '#7C3AED', co2KgPerPassengerKm: 0.255 },
  bike: { label: 'Bike / Two-Wheeler', speedKmh: 42, color: '#DB2777', co2KgPerPassengerKm: 0.065 },
  walking: { label: 'Walking', speedKmh: 4.5, color: '#16A34A', co2KgPerPassengerKm: 0 },
  none: { label: 'Destination', speedKmh: 0, color: '#64748B', co2KgPerPassengerKm: 0 },
};

export function toCents(amountMajor: number): number {
  if (!Number.isFinite(amountMajor)) return 0;
  return Math.round(amountMajor * 100);
}

export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

export function formatMoney(cents: number, currencyCode = 'INR'): string {
  const meta = CURRENCY_META[currencyCode] ?? {
    symbol: currencyCode + ' ',
    code: currencyCode,
    locale: 'en-IN',
  };
  const absMajor = Math.abs(cents) / 100;
  const formatted = new Intl.NumberFormat(meta.locale, {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(absMajor);
  const sign = cents < 0 ? '-' : '';
  return `${sign}${meta.symbol}${formatted}`;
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
  const allNonNegInts = values.every(
    (v) => Number.isInteger(v) && v >= 0
  );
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

  // Distribute leftover cents by largest fractional remainder, tie-breaking non-payer first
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

/**
 * Determines whether a member is eligible by default for an expense dated at `expenseDateIso`.
 * - Late joiner rule: joined_at > expenseDate => excluded by default.
 * - Early leaver rule: left_at != null && expenseDate > left_at => excluded by default.
 */
export function checkMemberEligibility(
  member: Member,
  expenseDateIso: string,
  stop?: Stop | null
): {
  eligible: boolean;
  reason: 'active' | 'late_joiner' | 'left_early' | 'skipped_stop';
} {
  const expenseTs = new Date(expenseDateIso).getTime();
  const joinedTs = new Date(member.joined_at).getTime();

  if (Number.isFinite(expenseTs) && Number.isFinite(joinedTs)) {
    if (expenseTs < joinedTs) {
      return { eligible: false, reason: 'late_joiner' };
    }
  }

  if (member.left_at) {
    const leftTs = new Date(member.left_at).getTime();
    if (Number.isFinite(expenseTs) && Number.isFinite(leftTs) && expenseTs > leftTs) {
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

/**
 * Computes the minimal set of settlement transactions from member net balances.
 * Handles circular debts (A->B->C->A cancels to 0) and exact pair cancellations first,
 * followed by greedy largest-creditor / largest-debtor matching.
 */
export function simplifyDebts(
  netBalanceByMember: Record<string, number>
): SimplifiedTransfer[] {
  const creditors: { id: string; amount: number }[] = [];
  const debtors: { id: string; amount: number }[] = [];

  for (const [id, net] of Object.entries(netBalanceByMember)) {
    const rounded = Math.round(net);
    if (rounded > 0) {
      creditors.push({ id, amount: rounded });
    } else if (rounded < 0) {
      debtors.push({ id, amount: -rounded });
    }
  }

  // Sort deterministically for repeatable output
  creditors.sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));
  debtors.sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));

  const transfers: SimplifiedTransfer[] = [];

  // Pass 1: Match exact opposite pairs first to minimize total edges
  for (let i = 0; i < debtors.length; i++) {
    if (debtors[i].amount === 0) continue;
    const matchIdx = creditors.findIndex(
      (c) => c.amount > 0 && c.amount === debtors[i].amount
    );
    if (matchIdx !== -1) {
      transfers.push({
        fromMemberId: debtors[i].id,
        toMemberId: creditors[matchIdx].id,
        amountCents: debtors[i].amount,
      });
      debtors[i].amount = 0;
      creditors[matchIdx].amount = 0;
    }
  }

  // Pass 2: Greedy largest-creditor & largest-debtor matching
  const remCreditors = creditors
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));
  const remDebtors = debtors
    .filter((d) => d.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));

  let ci = 0;
  let di = 0;
  while (ci < remCreditors.length && di < remDebtors.length) {
    const cred = remCreditors[ci];
    const debt = remDebtors[di];
    const settleAmount = Math.min(cred.amount, debt.amount);

    if (settleAmount > 0) {
      transfers.push({
        fromMemberId: debt.id,
        toMemberId: cred.id,
        amountCents: settleAmount,
      });
      cred.amount -= settleAmount;
      debt.amount -= settleAmount;
    }

    if (cred.amount === 0) ci++;
    if (debt.amount === 0) di++;
  }

  return transfers;
}

/**
 * Computes full deterministic trip analysis: totals, live balances,
 * category breakdown, day-wise trend, and minimal settlement plan.
 */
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
    if (exp.is_fixed_advance) {
      fixedAdvanceTotalCents += exp.amount_cents;
    }

    if (paidMap[exp.paid_by_member_id] !== undefined) {
      paidMap[exp.paid_by_member_id] += exp.amount_cents;
      paidCountMap[exp.paid_by_member_id] += 1;
    }

    if (categoryTotals[exp.category]) {
      categoryTotals[exp.category].cents += exp.amount_cents;
      categoryTotals[exp.category].count += 1;
    }

    const dayKey = exp.expense_date.slice(0, 10);
    if (!dayTotals[dayKey]) {
      dayTotals[dayKey] = { cents: 0, count: 0 };
    }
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

  // Include every calendar day in the trip range (up to 60 days) plus any out-of-range expense dates
  const allDateKeys = new Set<string>(Object.keys(dayTotals));
  if (Number.isFinite(tripStartTs) && Number.isFinite(tripEndTs) && tripEndTs >= tripStartTs) {
    const spanDays = Math.min(
      60,
      Math.floor((tripEndTs - tripStartTs) / (1000 * 60 * 60 * 24)) + 1
    );
    for (let i = 0; i < spanDays; i++) {
      const d = new Date(tripStartTs + i * 24 * 60 * 60 * 1000);
      allDateKeys.add(d.toISOString().slice(0, 10));
    }
  }

  const sortedDates = Array.from(allDateKeys).sort();
  let cumulativeCents = 0;

  const dayWiseTrend: DaySpendingItem[] = sortedDates.map((dateStr) => {
    const { cents, count } = dayTotals[dateStr] ?? { cents: 0, count: 0 };
    cumulativeCents += cents;
    const dateTs = new Date(`${dateStr}T00:00:00Z`).getTime();
    const diffDays = Math.floor((dateTs - tripStartTs) / (1000 * 60 * 60 * 24)) + 1;
    const formattedDate = new Date(`${dateStr}T00:00:00Z`).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    const dayPrefix = diffDays >= 1 ? `Day ${diffDays}` : 'Pre-trip';
    return {
      date: dateStr,
      shortDate: formattedDate,
      dayLabel: `${dayPrefix} · ${formattedDate}`,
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

/**
 * Haversine distance in km between two lat/lng coordinates.
 */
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
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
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
  // Road/rail distance factor ~1.25x straight-line except flight
  const straightKm = haversineKm(from.lat, from.lng, to.lat, to.lng);
  const factor = mode === 'flight' ? 1.05 : 1.24;
  const distanceKm = Math.round(straightKm * factor);
  const speed = TRAVEL_MODE_META[mode]?.speedKmh || 50;
  const hours = distanceKm / speed + (mode === 'flight' ? 1.2 : 0);
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  const durationLabel = h > 0 ? `${h}h ${m}m` : `${m}m`;
  return { distanceKm, durationLabel };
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

export function generateJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export const AVATAR_COLORS = [
  '#181C62', // Deep Navy
  '#FF821C', // Sunset Orange
  '#1EA7FD', // Sky Blue
  '#FF5A5F', // Coral
  '#059669', // Emerald
  '#7C3AED', // Violet
  '#DB2777', // Pink
  '#4F46E5', // Indigo
];

/**
 * Generates a chronological activity & audit feed (newest first).
 * Merges persistent edit/delete audit logs with derived trip lifecycle events.
 */
export function buildActivityLog(
  trip: Trip,
  members: Member[],
  stops: Stop[],
  expenses: ExpenseWithSplits[],
  settlements: SettlementPayment[],
  auditLogs: AuditLogRecord[] = []
): ActivityLogEntry[] {
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const admin = members.find((m) => m.role === 'admin') ?? members[0];
  const entries: ActivityLogEntry[] = [];

  for (const log of auditLogs) {
    entries.push({
      id: `audit-${log.id}`,
      timestamp: log.created_at,
      message: `${log.actor_name} ${log.summary}`,
      kind:
        log.entity_type === 'trip'
          ? 'trip'
          : log.entity_type === 'member'
            ? 'member'
            : log.entity_type === 'stop'
              ? 'stop'
              : log.entity_type === 'settlement'
                ? 'settlement'
                : 'expense',
    });
  }

  entries.push({
    id: `trip-created-${trip.id}`,
    timestamp: trip.created_at,
    message: `${admin?.name ?? 'Admin'} created ${trip.name} (${trip.origin} → ${
      trip.destination
    })`,
    kind: 'trip',
  });

  if (trip.status === 'closed' && trip.closed_at) {
    entries.push({
      id: `trip-closed-${trip.id}`,
      timestamp: trip.closed_at,
      message: `${admin?.name ?? 'Admin'} closed the trip & finalized settlement`,
      kind: 'trip',
    });
  }

  const tripStartTs = new Date(`${trip.start_date}T00:00:00Z`).getTime();
  for (const m of members) {
    if (m.id === admin?.id) continue;
    const joinedTs = new Date(m.joined_at).getTime();
    const dayNum = Math.floor((joinedTs - tripStartTs) / (1000 * 60 * 60 * 24)) + 1;
    const dayText = dayNum > 1 ? ` on Day ${dayNum}` : '';
    entries.push({
      id: `member-join-${m.id}`,
      timestamp: m.joined_at,
      message: `${m.name} joined the trip${dayText}`,
      kind: 'member',
    });
    if (m.status === 'left' && m.left_at) {
      entries.push({
        id: `member-left-${m.id}`,
        timestamp: m.left_at,
        message: `${m.name} left the trip`,
        kind: 'member',
      });
    }
  }

  for (const s of stops) {
    if (s.created_at !== trip.created_at) {
      entries.push({
        id: `stop-${s.id}`,
        timestamp: s.updated_at || s.created_at,
        message: `Route stop "${s.name}" added/updated`,
        kind: 'stop',
      });
    }
  }

  for (const e of expenses) {
    // Avoid duplicating if audit log already captured creation of this expense
    const hasAudit = auditLogs.some(
      (a) => a.entity_type === 'expense' && a.action === 'created' && a.summary.includes(e.title)
    );
    if (!hasAudit) {
      const payer = memberMap.get(e.paid_by_member_id);
      entries.push({
        id: `exp-${e.id}`,
        timestamp: e.created_at || e.expense_date,
        message: `${payer?.name ?? 'Member'} added ${e.title} ${formatMoney(
          e.amount_cents,
          trip.base_currency
        )}`,
        kind: 'expense',
      });
    }
  }

  for (const st of settlements) {
    const from = memberMap.get(st.from_member_id);
    const to = memberMap.get(st.to_member_id);
    entries.push({
      id: `settle-${st.id}`,
      timestamp: st.paid_at,
      message: `${from?.name ?? 'Member'} paid ${
        to?.name ?? 'Member'
      } ${formatMoney(st.amount_cents, trip.base_currency)}`,
      kind: 'settlement',
    });
  }

  return entries.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export const CATEGORY_REACTIONS: Record<
  ExpenseCategory,
  { prompt: string; savedToast: string }
> = {
  food: {
    prompt: 'Splitting a tasty meal with the crew?',
    savedToast: 'Tasty! Food expense added and split.',
  },
  stay: {
    prompt: 'Locking in a cozy stay for the group?',
    savedToast: 'Cozy stay locked in and split.',
  },
  transport: {
    prompt: 'Splitting the ride, fuel, or tickets?',
    savedToast: 'Smooth ride! Travel expense logged.',
  },
  activities: {
    prompt: 'Booking an adventure or sightseeing spot?',
    savedToast: 'Sounds fun! Activity expense split.',
  },
  shopping: {
    prompt: 'Picking up souvenirs or supplies?',
    savedToast: 'Nice haul! Shopping expense split.',
  },
  other: {
    prompt: 'Logging a shared group expense?',
    savedToast: 'Sorted! Expense added and split.',
  },
};

export function getMemberGreeting(
  member: Member,
  netBalanceCents: number,
  currencyCode: string
): { headline: string; subline: string } {
  const firstName = member.name.split(' ')[0];
  if (netBalanceCents > 0) {
    return {
      headline: `Hello, ${firstName}!`,
      subline: `You're ahead by ${formatMoney(netBalanceCents, currencyCode)} right now.`,
    };
  }
  if (netBalanceCents < 0) {
    return {
      headline: `Hello, ${firstName}!`,
      subline: `Your current share to settle is ${formatMoney(
        Math.abs(netBalanceCents),
        currencyCode
      )}.`,
    };
  }
  return {
    headline: `Hello, ${firstName}!`,
    subline: "You're all squared up on balances so far.",
  };
}

/**
 * Computes auto-calculated Trip Awards / Superlatives for the closing & analysis view.
 */
export function computeTripAwards(
  trip: Trip,
  members: Member[],
  analysis: TripAnalysis
): TripAward[] {
  const awards: TripAward[] = [];

  // 1. The Bank (Highest Payer)
  const topPayer = [...analysis.memberSummaries].sort(
    (a, b) => b.paidCents - a.paidCents
  )[0];
  if (topPayer && topPayer.paidCents > 0) {
    awards.push({
      id: 'bank',
      title: 'The Bank',
      winner: topPayer.member.name,
      detail: `Paid ${formatMoney(topPayer.paidCents, trip.base_currency)} upfront`,
      icon: 'bank',
    });
  }

  // 2. Most Expensive Day
  const peakDay = [...analysis.dayWiseTrend].sort(
    (a, b) => b.amountCents - a.amountCents
  )[0];
  if (peakDay && peakDay.amountCents > 0) {
    awards.push({
      id: 'peak',
      title: 'Most Expensive Day',
      winner: peakDay.dayLabel,
      detail: `${formatMoney(peakDay.amountCents, trip.base_currency)} spent`,
      icon: 'peak',
    });
  }

  // 3. Fashionably Late VIP (latest joiner after Day 1, or Most Active Splitter)
  const tripStartTs = new Date(`${trip.start_date}T00:00:00Z`).getTime();
  const sortedByJoin = [...members].sort(
    (a, b) => new Date(b.joined_at).getTime() - new Date(a.joined_at).getTime()
  );
  const latestJoiner = sortedByJoin[0];
  if (latestJoiner) {
    const diffDays =
      Math.floor(
        (new Date(latestJoiner.joined_at).getTime() - tripStartTs) /
          (1000 * 60 * 60 * 24)
      ) + 1;
    if (diffDays > 1) {
      awards.push({
        id: 'late',
        title: 'Fashionably Late VIP',
        winner: latestJoiner.name,
        detail: `Joined on Day ${diffDays}`,
        icon: 'late',
      });
    } else {
      const topConsumed = [...analysis.memberSummaries].sort(
        (a, b) => b.participatedExpenseCount - a.participatedExpenseCount
      )[0];
      if (topConsumed) {
        awards.push({
          id: 'late',
          title: 'Day-One Squad',
          winner: topConsumed.member.name,
          detail: `Joined ${topConsumed.participatedExpenseCount} splits`,
          icon: 'late',
        });
      }
    }
  }

  // 4. Top Category
  const topCat = analysis.categoryBreakdown.find((c) => c.amountCents > 0);
  if (topCat) {
    awards.push({
      id: 'category',
      title: 'Top Category',
      winner: topCat.label,
      detail: `${Math.round(topCat.percentage)}% of trip spend`,
      icon: 'category',
    });
  }

  return awards;
}

/**
 * Estimates total route distance and carbon footprint (kg CO₂ per person & total)
 * using fixed emission constants per travel mode, plus CO₂ saved vs flying.
 */
export function computeCarbonFootprint(
  stops: Stop[],
  memberCount: number
): CarbonFootprintSummary {
  const sorted = [...stops].sort((a, b) => a.order_index - b.order_index);
  let totalDistanceKm = 0;
  let co2PerPersonKg = 0;
  let flightBaselinePerPersonKg = 0;
  let legCount = 0;

  for (let i = 0; i < sorted.length - 1; i++) {
    const from = sorted[i];
    const to = sorted[i + 1];
    const mode =
      from.travel_mode_to_next === 'none' ? 'car' : from.travel_mode_to_next;
    const est = estimateLegTravel(from, to, mode);
    if (est.distanceKm && est.distanceKm > 0) {
      legCount += 1;
      totalDistanceKm += est.distanceKm;
      const factor = TRAVEL_MODE_META[mode]?.co2KgPerPassengerKm ?? 0.1;
      co2PerPersonKg += est.distanceKm * factor;
      flightBaselinePerPersonKg +=
        est.distanceKm * TRAVEL_MODE_META.flight.co2KgPerPassengerKm;
    }
  }

  const groupSize = Math.max(1, memberCount);
  const roundedPerPerson = Math.round(co2PerPersonKg * 10) / 10;
  const roundedTotal = Math.round(co2PerPersonKg * groupSize * 10) / 10;
  const roundedFlight = Math.round(flightBaselinePerPersonKg * groupSize * 10) / 10;
  const savedVsFlightKg = Math.max(
    0,
    Math.round((roundedFlight - roundedTotal) * 10) / 10
  );

  return {
    totalDistanceKm,
    totalCo2Kg: roundedTotal,
    co2PerPersonKg: roundedPerPerson,
    flightBaselineCo2Kg: roundedFlight,
    savedVsFlightKg,
    legCount,
  };
}

export interface ParsedQuickExpense {
  title: string;
  amountCents: number;
  paidByMemberId: string;
  category: ExpenseCategory;
  stopId: string | null;
}

const CATEGORY_KEYWORDS: Array<{ category: ExpenseCategory; words: string[] }> = [
  {
    category: 'food',
    words: [
      'dinner',
      'lunch',
      'breakfast',
      'food',
      'meal',
      'thali',
      'chai',
      'coffee',
      'cafe',
      'snack',
      'snacks',
      'pizza',
      'biryani',
      'drinks',
      'bar',
    ],
  },
  {
    category: 'stay',
    words: ['hotel', 'hostel', 'stay', 'room', 'airbnb', 'resort', 'haveli', 'lodge', 'camp'],
  },
  {
    category: 'transport',
    words: [
      'cab',
      'taxi',
      'uber',
      'ola',
      'auto',
      'scooter',
      'bike',
      'petrol',
      'fuel',
      'bus',
      'train',
      'flight',
      'ticket',
      'metro',
      'toll',
      'rental',
    ],
  },
  {
    category: 'activities',
    words: [
      'boat',
      'safari',
      'entry',
      'fort',
      'museum',
      'palace',
      'rafting',
      'trek',
      'guide',
      'activity',
      'ride',
      'ropeway',
    ],
  },
  {
    category: 'shopping',
    words: ['shop', 'shopping', 'souvenir', 'market', 'clothes', 'gift', 'bazaar'],
  },
];

/**
 * 100% deterministic regex parser for quick expense entry (e.g. "Dinner 2400 Riya").
 * Never uses an LLM for money math.
 */
export function parseQuickExpenseInput(
  rawInput: string,
  members: Member[],
  stops: Stop[],
  defaultPayerId: string
): ParsedQuickExpense | null {
  const cleaned = rawInput.trim();
  if (!cleaned) return null;

  // Match first currency/number token like 2400, 1,200.50, ₹9000, $45
  const amtMatch = cleaned.match(/(?:^|\s)[₹$€£¥]?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?=\s|$)/);
  if (!amtMatch) return null;

  const wholePart = amtMatch[1].replace(/,/g, '');
  const decPart = amtMatch[2] ?? '';
  const numericAmount = Number(decPart ? `${wholePart}.${decPart}` : wholePart);
  const amountCents = toCents(numericAmount);
  if (amountCents <= 0) return null;

  // Strip the matched amount token from text to parse payer, stop, and title
  let remainder = cleaned.replace(amtMatch[0], ' ').replace(/\s+/g, ' ').trim();

  // Detect payer by matching member names (longest first)
  let paidByMemberId = defaultPayerId;
  const membersByLen = [...members].sort((a, b) => b.name.length - a.name.length);
  for (const m of membersByLen) {
    const first = m.name.split(' ')[0];
    const escapedFull = m.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const escapedFirst = first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const nameRegex = new RegExp(
      `(?:^|\\s)(?:by\\s+)?(?:${escapedFull}|${escapedFirst})(?=\\s|$)`,
      'i'
    );
    if (nameRegex.test(remainder)) {
      paidByMemberId = m.id;
      remainder = remainder.replace(nameRegex, ' ').replace(/\s+/g, ' ').trim();
      break;
    }
  }

  // Detect optional stop name
  let stopId: string | null = null;
  for (const s of stops) {
    const escapedStop = s.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const stopRegex = new RegExp(`(?:^|\\s)(?:at|in)\\s+${escapedStop}(?=\\s|$)`, 'i');
    if (stopRegex.test(remainder)) {
      stopId = s.id;
      remainder = remainder.replace(stopRegex, ' ').replace(/\s+/g, ' ').trim();
      break;
    }
    const bareStopRegex = new RegExp(`(?:^|\\s)${escapedStop}(?=\\s|$)`, 'i');
    if (bareStopRegex.test(remainder)) {
      stopId = s.id;
      // Keep stop name in title if removing it would leave title empty
      const withoutStop = remainder.replace(bareStopRegex, ' ').replace(/\s+/g, ' ').trim();
      if (withoutStop.length >= 2) {
        remainder = withoutStop;
      }
      break;
    }
  }

  // Infer category from keywords
  const lower = cleaned.toLowerCase();
  let category: ExpenseCategory = 'other';
  for (const entry of CATEGORY_KEYWORDS) {
    if (entry.words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower))) {
      category = entry.category;
      break;
    }
  }

  const titleRaw = remainder || CATEGORY_META[category].label;
  const title = titleRaw.charAt(0).toUpperCase() + titleRaw.slice(1);

  return {
    title,
    amountCents,
    paidByMemberId,
    category,
    stopId,
  };
}

/**
 * Computes live group budget burn-rate & depletion forecast.
 */
export function computeBudgetBurnRate(
  trip: Trip,
  totalCostCents: number,
  expenses: ExpenseWithSplits[]
): BudgetBurnRateSummary | null {
  const budgetCents = trip.budget_cents ?? 0;
  if (budgetCents <= 0) return null;

  const startTs = new Date(`${trip.start_date}T00:00:00Z`).getTime();
  const endTs = new Date(`${trip.end_date}T00:00:00Z`).getTime();
  const totalTripDays =
    Number.isFinite(startTs) && Number.isFinite(endTs) && endTs >= startTs
      ? Math.max(1, Math.floor((endTs - startTs) / (1000 * 60 * 60 * 24)) + 1)
      : 1;

  // Determine elapsed days from latest trip expense date (or current date clamped to trip range)
  let latestDayIdx = 1;
  for (const exp of expenses) {
    const expDayTs = new Date(`${exp.expense_date.slice(0, 10)}T00:00:00Z`).getTime();
    if (Number.isFinite(expDayTs) && Number.isFinite(startTs)) {
      const idx = Math.floor((expDayTs - startTs) / (1000 * 60 * 60 * 24)) + 1;
      if (idx > latestDayIdx) latestDayIdx = idx;
    }
  }
  const elapsedDays = Math.min(totalTripDays, Math.max(1, latestDayIdx));
  const dailyBurnCents = Math.round(totalCostCents / elapsedDays);
  const remainingCents = budgetCents - totalCostCents;
  const percentUsed = Math.round((totalCostCents / budgetCents) * 100);
  const isOverBudget = remainingCents < 0;

  const projectedDepletionDay =
    dailyBurnCents > 0 ? Math.ceil(budgetCents / dailyBurnCents) : null;

  let statusLine = '';
  if (isOverBudget) {
    statusLine = `Over budget by ${formatMoney(
      Math.abs(remainingCents),
      trip.base_currency
    )} (avg ${formatMoney(dailyBurnCents, trip.base_currency)}/day).`;
  } else if (totalCostCents === 0) {
    statusLine = `Full ${formatMoney(budgetCents, trip.base_currency)} budget available across ${totalTripDays} days.`;
  } else if (projectedDepletionDay !== null && projectedDepletionDay <= totalTripDays) {
    statusLine = `Average ${formatMoney(
      dailyBurnCents,
      trip.base_currency
    )}/day — at this pace you'll hit ${formatMoney(
      0,
      trip.base_currency
    )} on Day ${projectedDepletionDay}.`;
  } else {
    statusLine = `Average ${formatMoney(
      dailyBurnCents,
      trip.base_currency
    )}/day — on track with ${formatMoney(remainingCents, trip.base_currency)} buffer.`;
  }

  return {
    budgetCents,
    spentCents: totalCostCents,
    remainingCents,
    percentUsed,
    elapsedDays,
    totalTripDays,
    dailyBurnCents,
    projectedDepletionDay,
    isOverBudget,
    statusLine,
  };
}

/**
 * Computes spending breakdown per route stop (explicit stop_id first, then title/notes match).
 */
export function computeCostPerStop(
  stops: Stop[],
  expenses: ExpenseWithSplits[],
  totalCostCents: number
): StopCostItem[] {
  const sortedStops = [...stops].sort((a, b) => a.order_index - b.order_index);
  const stopMap = new Map(sortedStops.map((s) => [s.id, s]));
  const totals = new Map<string, { name: string; cents: number; count: number }>();

  for (const s of sortedStops) {
    totals.set(s.id, { name: s.name, cents: 0, count: 0 });
  }

  const GENERAL_ID = '__general__';
  for (const exp of expenses) {
    let matchedId: string | null =
      exp.stop_id && stopMap.has(exp.stop_id) ? exp.stop_id : null;

    if (!matchedId) {
      const hay = `${exp.title} ${exp.notes ?? ''}`.toLowerCase();
      for (const s of sortedStops) {
        const escaped = s.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`\\b${escaped}\\b`, 'i').test(hay)) {
          matchedId = s.id;
          break;
        }
      }
    }

    const bucketId = matchedId ?? GENERAL_ID;
    const prev = totals.get(bucketId) ?? {
      name: 'General / Transit',
      cents: 0,
      count: 0,
    };
    prev.cents += exp.amount_cents;
    prev.count += 1;
    totals.set(bucketId, prev);
  }

  return Array.from(totals.entries())
    .filter(([, val]) => val.cents > 0)
    .map(([stopId, val]) => ({
      stopId,
      stopName: val.name,
      amountCents: val.cents,
      percentage: totalCostCents > 0 ? (val.cents / totalCostCents) * 100 : 0,
      expenseCount: val.count,
    }))
    .sort((a, b) => b.amountCents - a.amountCents);
}
