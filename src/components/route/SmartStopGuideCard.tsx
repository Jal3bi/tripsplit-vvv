'use client';

import { MapPin, Sparkles, Utensils } from 'lucide-react';
import { formatDurationHours } from '@/lib/format';
import type { PlaceSuggestion } from '@/lib/place-knowledge';
import type { Stop } from '@/lib/types';

interface SmartStopGuideCardProps {
  stop: Stop;
  place: PlaceSuggestion | null;
}

export function SmartStopGuideCard({ stop, place }: SmartStopGuideCardProps) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-orange dark:bg-orange-950/50 dark:text-orange-300">
            <Sparkles aria-hidden="true" className="h-3 w-3" /> Smart Stop Guide
          </span>
          <h3 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
            {stop.name}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {place
              ? place.tagline
              : `Explore local highlights and plan stay durations for ${stop.name}.`}
          </p>
        </div>
        <MapPin aria-hidden="true" className="h-5 w-5 shrink-0 text-brand-coral" />
      </div>

      {place ? (
        <div className="mt-4 space-y-3">
          <div>
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Places to Visit
            </h4>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {place.placesToVisit.map((p) => (
                <span
                  key={p}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {p}
                </span>
              ))}
            </div>
          </div>

          <div>
            <h4 className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <Utensils aria-hidden="true" className="h-3 w-3" /> Local Food Picks
            </h4>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {place.localFood.map((food) => (
                <span
                  key={food}
                  className="rounded-lg border border-orange-200/80 bg-orange-50/70 px-2.5 py-1 text-xs font-medium text-orange-900 dark:border-orange-900/70 dark:bg-orange-950/40 dark:text-orange-200"
                >
                  {food}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            Suggested stay:{' '}
            <strong className="font-semibold text-slate-900 dark:text-white">
              {formatDurationHours(place.recommendedStayHours)}
            </strong>
          </div>
        </div>
      ) : (
        <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
          Curated local recommendations are bundled for major destinations (e.g., Delhi,
          Jaipur, Ajmer, Pushkar, Udaipur, Goa, Manali, Varanasi, Kochi, Mumbai, Paris,
          Tokyo). Your custom stop notes and coordinates are preserved cleanly.
        </p>
      )}
    </div>
  );
}
