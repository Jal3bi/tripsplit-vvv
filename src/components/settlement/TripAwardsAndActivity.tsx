'use client';

import { Activity, Award, Clock, Flame, Landmark, Leaf } from 'lucide-react';
import { formatTime } from '@/lib/format';
import type { ActivityLogEntry, CarbonFootprintSummary, TripAward } from '@/lib/types';

interface TripAwardsAndActivityProps {
  awards: TripAward[];
  carbon: CarbonFootprintSummary;
  activityLog: ActivityLogEntry[];
}

export function TripAwardsAndActivity({
  awards,
  carbon,
  activityLog,
}: TripAwardsAndActivityProps) {
  return (
    <>
      {(awards.length > 0 || carbon.totalDistanceKm > 0) && (
        <div className="print-break-inside-avoid space-y-4">
          {awards.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Award aria-hidden="true" className="h-4 w-4 text-brand-orange" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Trip Awards
                  </h3>
                </div>
                <span className="text-[11px] text-slate-400">
                  Auto-calculated superlatives
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {awards.map((a) => {
                  const Icon =
                    a.icon === 'bank'
                      ? Landmark
                      : a.icon === 'peak'
                        ? Flame
                        : a.icon === 'late'
                          ? Clock
                          : Award;
                  return (
                    <div
                      key={a.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/60"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <Icon
                          aria-hidden="true"
                          className="h-3.5 w-3.5 text-brand-coral"
                        />
                        {a.title}
                      </div>
                      <div className="mt-1 text-sm font-extrabold text-brand-navy dark:text-white">
                        {a.winner}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {a.detail}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {carbon.totalDistanceKm > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-5 py-3.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/40">
              <div className="flex items-center gap-2.5 text-emerald-900 dark:text-emerald-200">
                <Leaf
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                />
                <span>
                  <strong>Route Carbon Footprint:</strong>{' '}
                  {carbon.totalDistanceKm.toLocaleString()} km across {carbon.legCount}{' '}
                  legs ·{' '}
                  <strong className="font-mono">{carbon.co2PerPersonKg} kg CO₂</strong>{' '}
                  per person (<span className="font-mono">{carbon.totalCo2Kg} kg</span>{' '}
                  group total)
                </span>
              </div>
              {carbon.savedVsCarKg > 0 && (
                <span className="rounded-full bg-emerald-600 px-3 py-1 font-mono text-[11px] font-bold text-white">
                  Saved ~{carbon.savedVsCarKg} kg CO₂ vs. driving cars
                </span>
              )}
            </div>
          )}
        </div>
      )}

      <div className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity
              aria-hidden="true"
              className="h-4 w-4 text-brand-navy-deep dark:text-brand-coral"
            />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Live Activity &amp; Audit Log
            </h3>
          </div>
          <span className="text-[11px] font-medium text-slate-400">
            Tracks adds, edits, deletions &amp; joins
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {activityLog.map((entry) => (
            <div
              key={entry.id}
              className="flex items-center justify-between gap-4 py-2.5 text-xs"
            >
              <span className="text-slate-700 dark:text-slate-300">{entry.message}</span>
              <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                {formatTime(entry.timestamp)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
