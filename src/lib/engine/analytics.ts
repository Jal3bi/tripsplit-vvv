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
  ModeDistanceBreakdown,
  SettlementPayment,
  SimplifiedTransfer,
  Stop,
  StopCostItem,
  TravelMode,
  Trip,
  TripAnalysis,
  TripAward,
} from '../types';
import { CATEGORY_META, TRAVEL_MODE_META, formatMoney } from './parsing';
import { simplifyDebts } from './settlement';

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
    const hasAudit = auditLogs.some(
      (a) =>
        a.entity_type === 'expense' &&
        a.action === 'created' &&
        a.summary.includes(e.title)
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

export function computeTripAwards(
  trip: Trip,
  members: Member[],
  analysis: TripAnalysis
): TripAward[] {
  const awards: TripAward[] = [];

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

/** Maximum realistic single-leg walking distance between consecutive trip stops (km). */
export const MAX_WALKING_LEG_KM = 25;

export function computeCarbonFootprint(
  stops: Stop[],
  memberCount: number
): CarbonFootprintSummary {
  const sorted = [...stops].sort((a, b) => a.order_index - b.order_index);
  const groupSize = Math.max(1, memberCount);
  let totalDistanceKm = 0;
  let walkingDistanceKm = 0;
  let co2PerPersonKg = 0;
  let carBaselinePerPersonKg = 0;
  let flightBaselinePerPersonKg = 0;
  let legCount = 0;
  const unrealisticWalkLegs: Array<{
    fromName: string;
    toName: string;
    distanceKm: number;
  }> = [];
  const modeMap = new Map<TravelMode, { distanceKm: number; co2PerPersonKg: number }>();

  for (let i = 0; i < sorted.length - 1; i++) {
    const from = sorted[i];
    const to = sorted[i + 1];
    const mode: TravelMode =
      from.travel_mode_to_next === 'none' ? 'car' : from.travel_mode_to_next;
    const est = estimateLegTravel(from, to, mode);
    if (est.distanceKm && est.distanceKm > 0) {
      legCount += 1;
      totalDistanceKm += est.distanceKm;
      const factor = TRAVEL_MODE_META[mode]?.co2KgPerPassengerKm ?? 0.1;
      const legPerPersonKg = est.distanceKm * factor;
      co2PerPersonKg += legPerPersonKg;
      carBaselinePerPersonKg +=
        est.distanceKm * TRAVEL_MODE_META.car.co2KgPerPassengerKm;
      flightBaselinePerPersonKg +=
        est.distanceKm * TRAVEL_MODE_META.flight.co2KgPerPassengerKm;

      if (mode === 'walking') {
        walkingDistanceKm += est.distanceKm;
        if (est.distanceKm > MAX_WALKING_LEG_KM) {
          unrealisticWalkLegs.push({
            fromName: from.name,
            toName: to.name,
            distanceKm: est.distanceKm,
          });
        }
      }

      const prev = modeMap.get(mode) ?? { distanceKm: 0, co2PerPersonKg: 0 };
      modeMap.set(mode, {
        distanceKm: prev.distanceKm + est.distanceKm,
        co2PerPersonKg: prev.co2PerPersonKg + legPerPersonKg,
      });
    }
  }

  const modeBreakdown: ModeDistanceBreakdown[] = Array.from(modeMap.entries()).map(
    ([mode, agg]) => ({
      mode,
      label: TRAVEL_MODE_META[mode]?.label ?? mode,
      distanceKm: agg.distanceKm,
      co2Kg: Math.round(agg.co2PerPersonKg * groupSize * 10) / 10,
      color: TRAVEL_MODE_META[mode]?.color ?? '#64748B',
    })
  );

  const roundedPerPerson = Math.round(co2PerPersonKg * 10) / 10;
  const roundedTotal = Math.round(co2PerPersonKg * groupSize * 10) / 10;
  const roundedCar = Math.round(carBaselinePerPersonKg * groupSize * 10) / 10;
  const roundedFlight = Math.round(flightBaselinePerPersonKg * groupSize * 10) / 10;
  const savedVsCarKg = Math.max(
    0,
    Math.round((roundedCar - roundedTotal) * 10) / 10
  );
  const savedVsFlightKg = Math.max(
    0,
    Math.round((roundedFlight - roundedTotal) * 10) / 10
  );

  return {
    totalDistanceKm,
    walkingDistanceKm,
    unrealisticWalkLegs,
    modeBreakdown,
    totalCo2Kg: roundedTotal,
    co2PerPersonKg: roundedPerPerson,
    carBaselineCo2Kg: roundedCar,
    savedVsCarKg,
    flightBaselineCo2Kg: roundedFlight,
    savedVsFlightKg,
    legCount,
  };
}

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
