import type {
  ActivityLogEntry,
  AuditLogRecord,
  CategoryBreakdownItem,
  DaySpendingItem,
  ExpenseCategory,
  ExpenseWithSplits,
  Member,
  MemberFinancialSummary,
  SettlementPayment,
  SimplifiedTransfer,
  Stop,
  TravelMode,
  Trip,
  TripAnalysis,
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
  { label: string; speedKmh: number; color: string }
> = {
  car: { label: 'Car / Cab', speedKmh: 55, color: '#2563EB' },
  bus: { label: 'Bus', speedKmh: 45, color: '#EA580C' },
  train: { label: 'Train', speedKmh: 72, color: '#0D9488' },
  flight: { label: 'Flight', speedKmh: 650, color: '#7C3AED' },
  bike: { label: 'Bike / Two-Wheeler', speedKmh: 42, color: '#DB2777' },
  walking: { label: 'Walking', speedKmh: 4.5, color: '#16A34A' },
  none: { label: 'Destination', speedKmh: 0, color: '#64748B' },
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
  expenseDateIso: string
): { eligible: boolean; reason: 'active' | 'late_joiner' | 'left_early' } {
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
            rawPairDebts.add(`${sp.member_id}->${exp.paid_by_member_id}`);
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
