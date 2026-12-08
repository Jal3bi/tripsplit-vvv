'use client';

import { memo, useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import { formatMoney } from '@/lib/tripsplit-engine';
import type { StopCostItem, Trip, TripAnalysis } from '@/lib/types';

interface SettlementChartsProps {
  trip: Trip;
  analysis: TripAnalysis;
  costPerStop: StopCostItem[];
}

function computeNiceMaxCents(rawMaxCents: number): number {
  if (rawMaxCents <= 0) return 100000;
  const major = rawMaxCents / 100;
  const magnitude = Math.pow(10, Math.floor(Math.log10(major)));
  const norm = major / magnitude;
  let niceNorm = 10;
  if (norm <= 1) niceNorm = 1;
  else if (norm <= 2) niceNorm = 2;
  else if (norm <= 2.5) niceNorm = 2.5;
  else if (norm <= 5) niceNorm = 5;
  else if (norm <= 7.5) niceNorm = 7.5;
  return Math.ceil(niceNorm * magnitude) * 100;
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX.toFixed(1)} ${p0.y.toFixed(1)}, ${midX.toFixed(1)} ${p1.y.toFixed(
      1
    )}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export const SettlementCharts = memo(function SettlementCharts({
  trip,
  analysis,
  costPerStop,
}: SettlementChartsProps) {
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  const nonZeroCategories = useMemo(
    () => analysis.categoryBreakdown.filter((c) => c.amountCents > 0),
    [analysis.categoryBreakdown]
  );
  const maxStopCents = Math.max(1, ...costPerStop.map((s) => s.amountCents));

  // Donut geometry
  const donutRadius = 56;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const gapPx = nonZeroCategories.length > 1 ? 3 : 0;
  let runningOffset = 0;

  // Day-wise Spending Trend geometry
  const dayChartW = 480;
  const dayChartH = 220;
  const dayPad = { top: 18, right: 16, bottom: 34, left: 54 };
  const dayInnerW = dayChartW - dayPad.left - dayPad.right;
  const dayInnerH = dayChartH - dayPad.top - dayPad.bottom;
  const dayNiceMax = computeNiceMaxCents(
    Math.max(0, ...analysis.dayWiseTrend.map((d) => d.amountCents))
  );
  const dayYGridTicks = [0, 0.25, 0.5, 0.75, 1];
  const dayCount = Math.max(1, analysis.dayWiseTrend.length);
  const daySlotW = dayInnerW / dayCount;
  const dayBarW = Math.min(44, Math.max(14, daySlotW * 0.62));
  const dayPoints = analysis.dayWiseTrend.map((d, idx) => {
    const cx = dayPad.left + daySlotW * idx + daySlotW / 2;
    const ratio = Math.min(1, d.amountCents / dayNiceMax);
    const cy = dayPad.top + dayInnerH - ratio * dayInnerH;
    return { x: cx, y: cy, item: d };
  });
  const dayTrendPath = buildSmoothPath(dayPoints);

  // Paid vs Consumed geometry
  const memChartW = 780;
  const memChartH = 220;
  const memPad = { top: 18, right: 20, bottom: 34, left: 60 };
  const memInnerW = memChartW - memPad.left - memPad.right;
  const memInnerH = memChartH - memPad.top - memPad.bottom;
  const memNiceMax = computeNiceMaxCents(
    Math.max(0, ...analysis.memberSummaries.flatMap((m) => [m.paidCents, m.consumedCents]))
  );
  const memCount = Math.max(1, analysis.memberSummaries.length);
  const memSlotW = memInnerW / memCount;
  const memBarW = Math.min(54, Math.max(16, memSlotW * 0.3));

  const categoryAriaSummary = useMemo(() => {
    if (nonZeroCategories.length === 0) return 'Category-wise breakdown: no expenses.';
    return `Category breakdown: ${nonZeroCategories
      .map(
        (c) =>
          `${c.label} ${formatMoney(c.amountCents, trip.base_currency)} (${Math.round(
            c.percentage
          )}%)`
      )
      .join(', ')}. Total ${formatMoney(analysis.totalCostCents, trip.base_currency)}.`;
  }, [nonZeroCategories, analysis.totalCostCents, trip.base_currency]);

  const dayTrendAriaSummary = useMemo(() => {
    if (analysis.dayWiseTrend.length === 0) return 'Day-wise spending trend: no days.';
    return `Day-wise spending trend: ${analysis.dayWiseTrend
      .map((d) => `${d.shortDate} ${formatMoney(d.amountCents, trip.base_currency)}`)
      .join(', ')}.`;
  }, [analysis.dayWiseTrend, trip.base_currency]);

  const memberChartAriaSummary = useMemo(() => {
    return `Paid versus consumed by member: ${analysis.memberSummaries
      .map(
        (s) =>
          `${s.member.name} paid ${formatMoney(
            s.paidCents,
            trip.base_currency
          )}, consumed ${formatMoney(s.consumedCents, trip.base_currency)}`
      )
      .join('; ')}.`;
  }, [analysis.memberSummaries, trip.base_currency]);

  return (
    <>
      {/* Top Charts Row: Category-wise Breakdown + Day-wise Spending Trend */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Category-wise Breakdown (Donut Ring + Clean Legend Table) */}
        <div className="print-break-inside-avoid flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Category-wise Breakdown
            </h3>
          </div>

          {nonZeroCategories.length === 0 ? (
            <p className="my-12 text-center text-xs text-slate-400">
              No expense data to chart yet.
            </p>
          ) : (
            <div className="mt-4 flex flex-col items-center gap-6">
              <div className="relative h-44 w-44 shrink-0">
                <svg
                  viewBox="0 0 160 160"
                  role="img"
                  aria-label={categoryAriaSummary}
                  className="h-full w-full -rotate-90"
                >
                  <circle
                    cx="80"
                    cy="80"
                    r={donutRadius}
                    fill="transparent"
                    className="stroke-slate-100 dark:stroke-slate-800"
                    strokeWidth="26"
                  />
                  {nonZeroCategories.map((cat) => {
                    const segLen = Math.max(
                      0,
                      (cat.percentage / 100) * donutCircumference - gapPx
                    );
                    const dashArray = `${segLen} ${donutCircumference - segLen}`;
                    const dashOffset = -runningOffset;
                    runningOffset += (cat.percentage / 100) * donutCircumference;
                    const strokeColor =
                      cat.category === 'stay' ? 'var(--chart-navy)' : cat.color;
                    return (
                      <circle
                        key={cat.category}
                        cx="80"
                        cy="80"
                        r={donutRadius}
                        fill="transparent"
                        stroke={strokeColor}
                        strokeWidth="26"
                        strokeDasharray={dashArray}
                        strokeDashoffset={dashOffset}
                      />
                    );
                  })}
                </svg>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Total
                  </span>
                  <span className="font-mono text-xs font-extrabold text-slate-900 tabular-nums dark:text-white">
                    {formatMoney(analysis.totalCostCents, trip.base_currency)}
                  </span>
                </div>
              </div>

              <div className="w-full space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                {nonZeroCategories.map((cat) => {
                  const dotColor =
                    cat.category === 'stay' ? 'var(--chart-navy)' : cat.color;
                  return (
                    <div
                      key={cat.category}
                      className="flex items-center justify-between text-xs"
                    >
                      <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: dotColor }}
                        />
                        {cat.label}
                      </span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                        {formatMoney(cat.amountCents, trip.base_currency)}{' '}
                        <span className="text-slate-400">
                          ({Math.round(cat.percentage)}%)
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Day-wise Spending Trend */}
        <div className="print-break-inside-avoid flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Day-wise Spending Trend
            </h3>
            <span aria-live="polite">
              {hoveredDayIdx !== null && analysis.dayWiseTrend[hoveredDayIdx] && (
                <span className="rounded-lg bg-orange-50 px-2 py-0.5 font-mono text-[11px] font-bold text-[#FF821C] dark:bg-orange-950/50">
                  {analysis.dayWiseTrend[hoveredDayIdx].shortDate}:{' '}
                  {formatMoney(
                    analysis.dayWiseTrend[hoveredDayIdx].amountCents,
                    trip.base_currency
                  )}
                </span>
              )}
            </span>
          </div>

          {analysis.dayWiseTrend.length === 0 ? (
            <p className="my-12 text-center text-xs text-slate-400">
              No trip dates configured.
            </p>
          ) : (
            <div className="mt-3">
              <svg
                viewBox={`0 0 ${dayChartW} ${dayChartH}`}
                role="img"
                aria-label={dayTrendAriaSummary}
                className="h-56 w-full overflow-visible"
              >
                {dayYGridTicks.map((t) => {
                  const y = dayPad.top + dayInnerH - t * dayInnerH;
                  const valCents = Math.round(dayNiceMax * t);
                  return (
                    <g key={t}>
                      <line
                        x1={dayPad.left}
                        y1={y}
                        x2={dayChartW - dayPad.right}
                        y2={y}
                        className={
                          t === 0
                            ? 'stroke-slate-300 dark:stroke-slate-700'
                            : 'stroke-slate-200 dark:stroke-slate-800'
                        }
                        strokeDasharray={t === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={dayPad.left - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-slate-400 font-mono text-[10px]"
                      >
                        {formatMoney(valCents, trip.base_currency)}
                      </text>
                    </g>
                  );
                })}

                {dayPoints.map((pt, idx) => {
                  const barH = Math.max(0, dayPad.top + dayInnerH - pt.y);
                  const bx = pt.x - dayBarW / 2;
                  return (
                    <g
                      key={pt.item.date}
                      tabIndex={0}
                      onMouseEnter={() => setHoveredDayIdx(idx)}
                      onMouseLeave={() => setHoveredDayIdx(null)}
                      onFocus={() => setHoveredDayIdx(idx)}
                      onBlur={() => setHoveredDayIdx(null)}
                      className="cursor-pointer outline-none"
                    >
                      <line
                        x1={pt.x}
                        y1={dayPad.top}
                        x2={pt.x}
                        y2={dayPad.top + dayInnerH}
                        className="stroke-slate-100 dark:stroke-slate-800/80"
                        strokeDasharray="3 3"
                      />
                      {barH > 0 && (
                        <rect
                          x={bx}
                          y={pt.y}
                          width={dayBarW}
                          height={barH}
                          rx={5}
                          ry={5}
                          fill="#FF821C"
                          opacity={hoveredDayIdx === idx ? 1 : 0.92}
                        />
                      )}
                      <text
                        x={pt.x}
                        y={dayPad.top + dayInnerH + 16}
                        textAnchor="middle"
                        className="fill-slate-500 text-[10px] font-medium dark:fill-slate-400"
                      >
                        {pt.item.shortDate}
                      </text>
                    </g>
                  );
                })}

                {dayPoints.length > 1 && (
                  <path
                    d={dayTrendPath}
                    fill="none"
                    stroke="var(--chart-navy)"
                    strokeWidth="2.25"
                    strokeLinecap="round"
                  />
                )}

                {dayPoints.map((pt, idx) => (
                  <circle
                    key={`dot-${pt.item.date}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={hoveredDayIdx === idx ? 4.5 : 3.2}
                    fill="var(--chart-navy)"
                    className="stroke-white dark:stroke-slate-900"
                    strokeWidth="1.2"
                  />
                ))}
              </svg>

              <div className="mt-2 flex items-center justify-center gap-5 text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-[#FF821C]">
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-[#FF821C]" />
                  Daily Spend
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#181C62] dark:text-zinc-300">
                  <span aria-hidden="true" className="inline-flex items-center">
                    <span className="h-0.5 w-3 bg-[#181C62] dark:bg-zinc-300" />
                    <span className="-ml-1.5 h-2 w-2 rounded-full bg-[#181C62] dark:bg-zinc-300" />
                  </span>
                  Trend
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Cost-Per-Stop Bar Chart */}
      {costPerStop.length > 0 && (
        <div className="print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Cost per Stop
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Which cities &amp; stops drove your trip spending
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {costPerStop.map((item) => {
              const barPct = Math.max(
                4,
                Math.round((item.amountCents / maxStopCents) * 100)
              );
              return (
                <div key={item.stopId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                      <MapPin aria-hidden="true" className="h-3.5 w-3.5 text-[#FF5A5F]" />
                      {item.stopName}
                      <span className="text-[11px] font-normal text-slate-400">
                        ({item.expenseCount} expense{item.expenseCount === 1 ? '' : 's'})
                      </span>
                    </span>
                    <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                      {formatMoney(item.amountCents, trip.base_currency)}{' '}
                      <span className="text-[11px] font-normal text-slate-400">
                        ({Math.round(item.percentage)}%)
                      </span>
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`${item.stopName} spending share`}
                    aria-valuenow={Math.round(item.percentage)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                  >
                    <div
                      className="h-full rounded-full bg-[#FF5A5F]"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Paid vs Consumed by Member */}
      <div className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Paid vs Consumed by Member
        </h3>

        {analysis.memberSummaries.length > 0 && (
          <div className="mt-4">
            <div className="overflow-x-auto">
              <svg
                viewBox={`0 0 ${memChartW} ${memChartH}`}
                role="img"
                aria-label={memberChartAriaSummary}
                className="h-56 w-full min-w-[460px]"
              >
                {dayYGridTicks.map((t) => {
                  const y = memPad.top + memInnerH - t * memInnerH;
                  const valCents = Math.round(memNiceMax * t);
                  return (
                    <g key={t}>
                      <line
                        x1={memPad.left}
                        y1={y}
                        x2={memChartW - memPad.right}
                        y2={y}
                        className={
                          t === 0
                            ? 'stroke-slate-300 dark:stroke-slate-700'
                            : 'stroke-slate-200 dark:stroke-slate-800'
                        }
                        strokeDasharray={t === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={memPad.left - 10}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-slate-400 font-mono text-[10px]"
                      >
                        {formatMoney(valCents, trip.base_currency)}
                      </text>
                    </g>
                  );
                })}

                {analysis.memberSummaries.map((s, idx) => {
                  const cx = memPad.left + memSlotW * idx + memSlotW / 2;
                  const paidH = Math.max(0, (s.paidCents / memNiceMax) * memInnerH);
                  const consH = Math.max(0, (s.consumedCents / memNiceMax) * memInnerH);
                  const gap = 4;
                  const paidX = cx - memBarW - gap / 2;
                  const consX = cx + gap / 2;

                  return (
                    <g key={s.member.id}>
                      <line
                        x1={cx}
                        y1={memPad.top}
                        x2={cx}
                        y2={memPad.top + memInnerH}
                        className="stroke-slate-100 dark:stroke-slate-800/80"
                        strokeDasharray="3 3"
                      />
                      {paidH > 0 && (
                        <rect
                          x={paidX}
                          y={memPad.top + memInnerH - paidH}
                          width={memBarW}
                          height={paidH}
                          rx={5}
                          fill="var(--chart-navy)"
                        >
                          <title>
                            {s.member.name} Paid:{' '}
                            {formatMoney(s.paidCents, trip.base_currency)}
                          </title>
                        </rect>
                      )}
                      {consH > 0 && (
                        <rect
                          x={consX}
                          y={memPad.top + memInnerH - consH}
                          width={memBarW}
                          height={consH}
                          rx={5}
                          fill="#FF821C"
                        >
                          <title>
                            {s.member.name} Consumed:{' '}
                            {formatMoney(s.consumedCents, trip.base_currency)}
                          </title>
                        </rect>
                      )}
                      <text
                        x={cx}
                        y={memPad.top + memInnerH + 18}
                        textAnchor="middle"
                        className="fill-slate-600 text-[11px] font-semibold dark:fill-slate-300"
                      >
                        {s.member.name}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="mt-1 flex items-center justify-center gap-6 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-[#FF821C]">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-[#FF821C]" />
                Consumed
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#181C62] dark:text-zinc-300">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-sm bg-[#181C62] dark:bg-zinc-300"
                />
                Paid
              </span>
            </div>
          </div>
        )}

        <div className="mt-5 overflow-x-auto border-t border-slate-100 pt-3 dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 pr-4">Member</th>
                <th className="py-2.5 pr-4 text-right">Paid</th>
                <th className="py-2.5 pr-4 text-right">Consumed</th>
                <th className="py-2.5 text-right">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {analysis.memberSummaries.map((s) => (
                <tr key={s.member.id}>
                  <td className="py-3 pr-4 font-semibold text-slate-900 dark:text-slate-100">
                    {s.member.name}
                    {s.member.status === 'left' && (
                      <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        Left
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono font-medium text-slate-800 tabular-nums dark:text-slate-200">
                    {formatMoney(s.paidCents, trip.base_currency)}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono font-medium text-slate-800 tabular-nums dark:text-slate-200">
                    {formatMoney(s.consumedCents, trip.base_currency)}
                  </td>
                  <td
                    className={`py-3 text-right font-mono font-bold tabular-nums ${
                      s.netBalanceCents > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : s.netBalanceCents < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500'
                    }`}
                  >
                    {s.netBalanceCents > 0 ? '+' : ''}
                    {formatMoney(s.netBalanceCents, trip.base_currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
});
