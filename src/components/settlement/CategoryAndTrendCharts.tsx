'use client';

import { useMemo, useState } from 'react';
import { formatMoney } from '@/lib/format';
import type { Trip, TripAnalysis } from '@/lib/types';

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

function CategoryDonutCard({ trip, analysis }: { trip: Trip; analysis: TripAnalysis }) {
  const nonZeroCategories = useMemo(
    () => analysis.categoryBreakdown.filter((c) => c.amountCents > 0),
    [analysis.categoryBreakdown]
  );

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

  const donutRadius = 56;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const gapPx = nonZeroCategories.length > 1 ? 3 : 0;
  let runningOffset = 0;

  return (
    <div className="print-break-inside-avoid flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h3 className="text-base font-bold text-slate-900 dark:text-white">
        Category-wise Breakdown
      </h3>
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
                return (
                  <circle
                    key={cat.category}
                    cx="80"
                    cy="80"
                    r={donutRadius}
                    fill="transparent"
                    stroke={cat.category === 'stay' ? 'var(--chart-navy)' : cat.color}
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
            {nonZeroCategories.map((cat) => (
              <div
                key={cat.category}
                className="flex items-center justify-between text-xs"
              >
                <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-full"
                    style={{
                      backgroundColor:
                        cat.category === 'stay' ? 'var(--chart-navy)' : cat.color,
                    }}
                  />
                  {cat.label}
                </span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {formatMoney(cat.amountCents, trip.base_currency)}{' '}
                  <span className="text-slate-400">({Math.round(cat.percentage)}%)</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function DayTrendChartCard({ trip, analysis }: { trip: Trip; analysis: TripAnalysis }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const w = 480;
  const h = 220;
  const pad = { top: 18, right: 16, bottom: 34, left: 54 };
  const innerW = w - pad.left - pad.right;
  const innerH = h - pad.top - pad.bottom;
  const niceMax = computeNiceMaxCents(
    Math.max(0, ...analysis.dayWiseTrend.map((d) => d.amountCents))
  );
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const slotW = innerW / Math.max(1, analysis.dayWiseTrend.length);
  const barW = Math.min(44, Math.max(14, slotW * 0.62));
  const points = analysis.dayWiseTrend.map((d, idx) => ({
    x: pad.left + slotW * idx + slotW / 2,
    y: pad.top + innerH - Math.min(1, d.amountCents / niceMax) * innerH,
    item: d,
  }));
  const trendPath = buildSmoothPath(points);

  const ariaSummary = useMemo(() => {
    if (analysis.dayWiseTrend.length === 0) return 'Day-wise spending trend: no days.';
    return `Day-wise spending trend: ${analysis.dayWiseTrend
      .map((d) => `${d.shortDate} ${formatMoney(d.amountCents, trip.base_currency)}`)
      .join(', ')}.`;
  }, [analysis.dayWiseTrend, trip.base_currency]);

  return (
    <div className="print-break-inside-avoid flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Day-wise Spending Trend
        </h3>
        <span aria-live="polite">
          {hoveredIdx !== null && analysis.dayWiseTrend[hoveredIdx] && (
            <span className="rounded-lg bg-orange-50 px-2 py-0.5 font-mono text-[11px] font-bold text-brand-orange dark:bg-orange-950/50">
              {analysis.dayWiseTrend[hoveredIdx].shortDate}:{' '}
              {formatMoney(
                analysis.dayWiseTrend[hoveredIdx].amountCents,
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
            viewBox={`0 0 ${w} ${h}`}
            role="img"
            aria-label={ariaSummary}
            className="h-56 w-full overflow-visible"
          >
            {ticks.map((t) => {
              const y = pad.top + innerH - t * innerH;
              return (
                <g key={t}>
                  <line
                    x1={pad.left}
                    y1={y}
                    x2={w - pad.right}
                    y2={y}
                    className={
                      t === 0
                        ? 'stroke-slate-300 dark:stroke-slate-700'
                        : 'stroke-slate-200 dark:stroke-slate-800'
                    }
                    strokeDasharray={t === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={pad.left - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-slate-400 font-mono text-[10px]"
                  >
                    {formatMoney(Math.round(niceMax * t), trip.base_currency)}
                  </text>
                </g>
              );
            })}
            {points.map((pt, idx) => {
              const barH = Math.max(0, pad.top + innerH - pt.y);
              return (
                <g
                  key={pt.item.date}
                  tabIndex={0}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onFocus={() => setHoveredIdx(idx)}
                  onBlur={() => setHoveredIdx(null)}
                  className="cursor-pointer outline-none"
                >
                  <line
                    x1={pt.x}
                    y1={pad.top}
                    x2={pt.x}
                    y2={pad.top + innerH}
                    className="stroke-slate-100 dark:stroke-slate-800/80"
                    strokeDasharray="3 3"
                  />
                  {barH > 0 && (
                    <rect
                      x={pt.x - barW / 2}
                      y={pt.y}
                      width={barW}
                      height={barH}
                      rx={5}
                      fill="#FF821C"
                      opacity={hoveredIdx === idx ? 1 : 0.92}
                    />
                  )}
                  <text
                    x={pt.x}
                    y={pad.top + innerH + 16}
                    textAnchor="middle"
                    className="fill-slate-500 text-[10px] font-medium dark:fill-slate-400"
                  >
                    {pt.item.shortDate}
                  </text>
                </g>
              );
            })}
            {points.length > 1 && (
              <path
                d={trendPath}
                fill="none"
                stroke="var(--chart-navy)"
                strokeWidth="2.25"
                strokeLinecap="round"
              />
            )}
            {points.map((pt, idx) => (
              <circle
                key={`dot-${pt.item.date}`}
                cx={pt.x}
                cy={pt.y}
                r={hoveredIdx === idx ? 4.5 : 3.2}
                fill="var(--chart-navy)"
                className="stroke-white dark:stroke-slate-900"
                strokeWidth="1.2"
              />
            ))}
          </svg>
          <div className="mt-2 flex items-center justify-center gap-5 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-brand-orange">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-sm bg-brand-orange"
              />
              Daily Spend
            </span>
            <span className="inline-flex items-center gap-1.5 text-brand-navy-deep dark:text-zinc-300">
              <span aria-hidden="true" className="inline-flex items-center">
                <span className="h-0.5 w-3 bg-brand-navy-deep dark:bg-zinc-300" />
                <span className="-ml-1.5 h-2 w-2 rounded-full bg-brand-navy-deep dark:bg-zinc-300" />
              </span>
              Trend
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export function CategoryAndTrendCharts({
  trip,
  analysis,
}: {
  trip: Trip;
  analysis: TripAnalysis;
}) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <CategoryDonutCard trip={trip} analysis={analysis} />
      <DayTrendChartCard trip={trip} analysis={analysis} />
    </div>
  );
}
