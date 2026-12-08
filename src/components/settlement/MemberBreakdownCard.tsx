'use client';

import { useMemo } from 'react';
import { MapPin } from 'lucide-react';
import { formatMoney } from '@/lib/format';
import type { StopCostItem, Trip, TripAnalysis } from '@/lib/types';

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

export function CostPerStopCard({
  trip,
  costPerStop,
}: {
  trip: Trip;
  costPerStop: StopCostItem[];
}) {
  if (costPerStop.length === 0) return null;
  const maxStopCents = Math.max(1, ...costPerStop.map((s) => s.amountCents));

  return (
    <div className="print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Cost per Stop
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Which cities &amp; stops drove your trip spending
        </p>
      </div>

      <div className="space-y-3">
        {costPerStop.map((item) => {
          const barPct = Math.max(4, Math.round((item.amountCents / maxStopCents) * 100));
          return (
            <div key={item.stopId} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                  <MapPin aria-hidden="true" className="h-3.5 w-3.5 text-brand-coral" />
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
                  className="h-full rounded-full bg-brand-coral"
                  style={{ width: `${barPct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MemberBreakdownCard({
  trip,
  analysis,
}: {
  trip: Trip;
  analysis: TripAnalysis;
}) {
  const w = 780;
  const h = 220;
  const pad = { top: 18, right: 20, bottom: 34, left: 60 };
  const innerW = w - pad.left - pad.right;
  const innerH = h - pad.top - pad.bottom;
  const niceMax = computeNiceMaxCents(
    Math.max(
      0,
      ...analysis.memberSummaries.flatMap((m) => [m.paidCents, m.consumedCents])
    )
  );
  const slotW = innerW / Math.max(1, analysis.memberSummaries.length);
  const barW = Math.min(54, Math.max(16, slotW * 0.3));
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  const ariaSummary = useMemo(
    () =>
      `Paid versus consumed by member: ${analysis.memberSummaries
        .map(
          (s) =>
            `${s.member.name} paid ${formatMoney(
              s.paidCents,
              trip.base_currency
            )}, consumed ${formatMoney(s.consumedCents, trip.base_currency)}`
        )
        .join('; ')}.`,
    [analysis.memberSummaries, trip.base_currency]
  );

  return (
    <div className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h3 className="text-base font-bold text-slate-900 dark:text-white">
        Paid vs Consumed by Member
      </h3>

      {analysis.memberSummaries.length > 0 && (
        <div className="mt-4">
          <div className="overflow-x-auto">
            <svg
              viewBox={`0 0 ${w} ${h}`}
              role="img"
              aria-label={ariaSummary}
              className="h-56 w-full min-w-[460px]"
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
                      x={pad.left - 10}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-slate-400 font-mono text-[10px]"
                    >
                      {formatMoney(Math.round(niceMax * t), trip.base_currency)}
                    </text>
                  </g>
                );
              })}

              {analysis.memberSummaries.map((s, idx) => {
                const cx = pad.left + slotW * idx + slotW / 2;
                const paidH = Math.max(0, (s.paidCents / niceMax) * innerH);
                const consH = Math.max(0, (s.consumedCents / niceMax) * innerH);
                return (
                  <g key={s.member.id}>
                    <line
                      x1={cx}
                      y1={pad.top}
                      x2={cx}
                      y2={pad.top + innerH}
                      className="stroke-slate-100 dark:stroke-slate-800/80"
                      strokeDasharray="3 3"
                    />
                    {paidH > 0 && (
                      <rect
                        x={cx - barW - 2}
                        y={pad.top + innerH - paidH}
                        width={barW}
                        height={paidH}
                        rx={5}
                        fill="var(--chart-navy)"
                      />
                    )}
                    {consH > 0 && (
                      <rect
                        x={cx + 2}
                        y={pad.top + innerH - consH}
                        width={barW}
                        height={consH}
                        rx={5}
                        fill="#FF821C"
                      />
                    )}
                    <text
                      x={cx}
                      y={pad.top + innerH + 18}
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
            <span className="inline-flex items-center gap-1.5 text-brand-orange">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-sm bg-brand-orange"
              />
              Consumed
            </span>
            <span className="inline-flex items-center gap-1.5 text-brand-navy-deep dark:text-zinc-300">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-sm bg-brand-navy-deep dark:bg-zinc-300"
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
  );
}
