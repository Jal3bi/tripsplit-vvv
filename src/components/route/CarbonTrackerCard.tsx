'use client';

import { Leaf } from 'lucide-react';
import { MAX_WALKING_LEG_KM } from '@/lib/tripsplit-engine';
import type { CarbonFootprintSummary } from '@/lib/types';

interface CarbonTrackerCardProps {
  carbon: CarbonFootprintSummary;
  memberCount: number;
}

export function CarbonTrackerCard({ carbon, memberCount }: CarbonTrackerCardProps) {
  if (carbon.totalDistanceKm <= 0) return null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Leaf
            aria-hidden="true"
            className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
          />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Route Distance &amp; Carbon Tracker
          </h3>
        </div>
        <span className="font-mono text-xs font-bold text-slate-500 dark:text-slate-400">
          {carbon.totalDistanceKm.toLocaleString()} km
        </span>
      </div>

      {carbon.modeBreakdown.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {carbon.modeBreakdown.map((item) => (
            <span
              key={item.mode}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-200"
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: item.color }}
              />
              <span>{item.label}</span>
              <span className="font-mono text-slate-500 dark:text-slate-400">
                {item.distanceKm} km
              </span>
            </span>
          ))}
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/60">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Per-person footprint
          </div>
          <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
            {carbon.co2PerPersonKg} kg CO₂
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/60">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Group total ({memberCount})
          </div>
          <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
            {carbon.totalCo2Kg} kg CO₂
          </div>
        </div>
      </div>

      {carbon.savedVsCarKg > 0 ? (
        <div className="mt-2.5 flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
          <Leaf aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span>
            Saved ~{carbon.savedVsCarKg} kg CO₂ vs. driving cars for all legs (Car
            baseline: {carbon.carBaselineCo2Kg} kg CO₂)
          </span>
        </div>
      ) : carbon.totalCo2Kg > carbon.carBaselineCo2Kg ? (
        <div className="mt-2.5 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-medium text-orange-900 dark:border-orange-900/60 dark:bg-orange-950/40 dark:text-orange-200">
          ~{Math.round((carbon.totalCo2Kg - carbon.carBaselineCo2Kg) * 10) / 10} kg higher
          CO₂ than driving cars for all legs (Car baseline: {carbon.carBaselineCo2Kg} kg)
        </div>
      ) : (
        <div className="mt-2.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
          Matches standard car travel baseline ({carbon.carBaselineCo2Kg} kg CO₂).
        </div>
      )}

      {carbon.unrealisticWalkLegs.length > 0 && (
        <div className="mt-2 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-[11px] font-medium text-orange-900 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-200">
          Unrealistic walking distance (&gt;{MAX_WALKING_LEG_KM} km):{' '}
          {carbon.unrealisticWalkLegs
            .map((l) => `${l.fromName} → ${l.toName} (~${l.distanceKm} km)`)
            .join(', ')}
          . Switch those legs to Car, Bus, or Train.
        </div>
      )}
    </div>
  );
}
