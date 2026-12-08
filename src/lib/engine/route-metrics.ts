import type {
  BudgetBurnRateSummary,
  CarbonFootprintSummary,
  ExpenseWithSplits,
  ModeDistanceBreakdown,
  Stop,
  StopCostItem,
  TravelMode,
  Trip,
} from '../types';
import { estimateLegTravel } from './analytics';
import { TRAVEL_MODE_META, formatMoney } from './parsing';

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
    if (!est.distanceKm || est.distanceKm <= 0) continue;

    legCount += 1;
    totalDistanceKm += est.distanceKm;
    const factor = TRAVEL_MODE_META[mode]?.co2KgPerPassengerKm ?? 0.1;
    const legPerPersonKg = est.distanceKm * factor;
    co2PerPersonKg += legPerPersonKg;
    carBaselinePerPersonKg += est.distanceKm * TRAVEL_MODE_META.car.co2KgPerPassengerKm;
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

  return {
    totalDistanceKm,
    walkingDistanceKm,
    unrealisticWalkLegs,
    modeBreakdown,
    totalCo2Kg: roundedTotal,
    co2PerPersonKg: roundedPerPerson,
    carBaselineCo2Kg: roundedCar,
    savedVsCarKg: Math.max(0, Math.round((roundedCar - roundedTotal) * 10) / 10),
    flightBaselineCo2Kg: roundedFlight,
    savedVsFlightKg: Math.max(0, Math.round((roundedFlight - roundedTotal) * 10) / 10),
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
    statusLine = `Over budget by ${formatMoney(Math.abs(remainingCents), trip.base_currency)} (avg ${formatMoney(dailyBurnCents, trip.base_currency)}/day).`;
  } else if (totalCostCents === 0) {
    statusLine = `Full ${formatMoney(budgetCents, trip.base_currency)} budget available across ${totalTripDays} days.`;
  } else if (projectedDepletionDay !== null && projectedDepletionDay <= totalTripDays) {
    statusLine = `Average ${formatMoney(dailyBurnCents, trip.base_currency)}/day — at this pace you'll hit ${formatMoney(0, trip.base_currency)} on Day ${projectedDepletionDay}.`;
  } else {
    statusLine = `Average ${formatMoney(dailyBurnCents, trip.base_currency)}/day — on track with ${formatMoney(remainingCents, trip.base_currency)} buffer.`;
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
