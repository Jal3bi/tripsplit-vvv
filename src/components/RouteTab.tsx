'use client';

import { memo, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Compass, Plus } from 'lucide-react';
import { findKnownPlace } from '@/lib/place-knowledge';
import { computeCarbonFootprint, estimateLegTravel } from '@/lib/tripsplit-engine';
import type { Member, Stop, TravelMode } from '@/lib/types';
import { CarbonTrackerCard } from './route/CarbonTrackerCard';
import { SmartStopGuideCard } from './route/SmartStopGuideCard';
import { StopFormModal } from './route/StopFormModal';
import { StopTimelineCard } from './route/StopTimelineCard';

const RouteMap = dynamic(() => import('./RouteMap').then((mod) => mod.RouteMap), {
  ssr: false,
  loading: () => (
    <div className="flex h-72 items-center justify-center rounded-2xl border border-slate-200 bg-white text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
      Loading interactive route map...
    </div>
  ),
});

interface RouteTabProps {
  stops: Stop[];
  members: Member[];
  actingMember: Member | null;
  isClosed: boolean;
  onSaveStop: (payload: {
    stopId?: string;
    name: string;
    insertAfterStopId?: string | null;
    insertAtStart?: boolean;
    travelModeToNext: TravelMode;
    arrivalAt: string | null;
    departureAt: string | null;
    durationHours: number | null;
    notes: string | null;
    expectedVersion?: number;
  }) => Promise<void>;
  onChangeLegMode: (stopId: string, mode: TravelMode) => Promise<void>;
  onToggleSkipStop: (stop: Stop) => Promise<void>;
  onReorderStops: (orderedIds: string[]) => Promise<void>;
  onDeleteStop: (stopId: string) => Promise<void>;
}

export const RouteTab = memo(function RouteTab({
  stops,
  members,
  actingMember,
  isClosed,
  onSaveStop,
  onChangeLegMode,
  onToggleSkipStop,
  onReorderStops,
  onDeleteStop,
}: RouteTabProps) {
  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const carbon = useMemo(
    () => computeCarbonFootprint(stops, members.length),
    [stops, members.length]
  );
  const sortedStops = useMemo(
    () => [...stops].sort((a, b) => a.order_index - b.order_index),
    [stops]
  );

  const [selectedStopId, setSelectedStopId] = useState<string | null>(
    sortedStops[0]?.id ?? null
  );
  const [modalTarget, setModalTarget] = useState<{
    open: boolean;
    editingStop: Stop | null;
    insertAfterId: string | null;
    insertAtStart: boolean;
  }>({ open: false, editingStop: null, insertAfterId: null, insertAtStart: false });

  const totalDistanceKm = useMemo(() => {
    let total = 0;
    for (let i = 0; i < sortedStops.length - 1; i++) {
      const est = estimateLegTravel(
        sortedStops[i],
        sortedStops[i + 1],
        sortedStops[i].travel_mode_to_next
      );
      if (est.distanceKm) total += est.distanceKm;
    }
    return total;
  }, [sortedStops]);

  async function moveStop(index: number, direction: -1 | 1) {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= sortedStops.length) return;
    const next = [...sortedStops];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    await onReorderStops(next.map((s) => s.id));
  }

  const activeGuideStop =
    sortedStops.find((s) => s.id === selectedStopId) ?? sortedStops[0] ?? null;
  const activeGuidePlace = activeGuideStop ? findKnownPlace(activeGuideStop.name) : null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Multi-Stop Route &amp; Travel Modes
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {sortedStops.length} stops
              {totalDistanceKm > 0
                ? ` · ~${totalDistanceKm.toLocaleString()} km total`
                : ''}{' '}
              · Click between stops to insert mid-route
            </p>
          </div>
          {!isClosed && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setModalTarget({
                    open: true,
                    editingStop: null,
                    insertAfterId: null,
                    insertAtStart: true,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Plus aria-hidden="true" className="h-3.5 w-3.5" /> Start
              </button>
              <button
                type="button"
                onClick={() =>
                  setModalTarget({
                    open: true,
                    editingStop: null,
                    insertAfterId: sortedStops[sortedStops.length - 1]?.id ?? null,
                    insertAtStart: false,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand-coral px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-brand-coral-hover"
              >
                <Plus aria-hidden="true" className="h-3.5 w-3.5" /> Add Stop
              </button>
            </div>
          )}
        </div>

        {sortedStops.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
            <Compass aria-hidden="true" className="mx-auto mb-3 h-9 w-9 text-slate-400" />
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              No stops planned yet
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Add your origin, intermediate stops, and final destination.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {sortedStops.map((stop, idx) => (
              <StopTimelineCard
                key={stop.id}
                stop={stop}
                index={idx}
                totalStops={sortedStops.length}
                nextStop={idx < sortedStops.length - 1 ? sortedStops[idx + 1] : null}
                isSelected={stop.id === activeGuideStop?.id}
                isClosed={isClosed}
                actingMember={actingMember}
                memberMap={memberMap}
                onSelect={() => setSelectedStopId(stop.id)}
                onMove={(dir) => moveStop(idx, dir)}
                onEdit={() =>
                  setModalTarget({
                    open: true,
                    editingStop: stop,
                    insertAfterId: null,
                    insertAtStart: false,
                  })
                }
                onDelete={() => onDeleteStop(stop.id)}
                onToggleSkip={() => onToggleSkipStop(stop)}
                onChangeLegMode={(mode) => onChangeLegMode(stop.id, mode)}
                onInsertAfter={() =>
                  setModalTarget({
                    open: true,
                    editingStop: null,
                    insertAfterId: stop.id,
                    insertAtStart: false,
                  })
                }
              />
            ))}
          </div>
        )}
      </div>

      <div className="space-y-4 lg:col-span-5">
        <RouteMap
          stops={sortedStops}
          selectedStopId={activeGuideStop?.id ?? null}
          onSelectStop={setSelectedStopId}
        />
        <CarbonTrackerCard carbon={carbon} memberCount={members.length} />
        {activeGuideStop && (
          <SmartStopGuideCard stop={activeGuideStop} place={activeGuidePlace} />
        )}
      </div>

      <StopFormModal
        open={modalTarget.open}
        editingStop={modalTarget.editingStop}
        insertAfterId={modalTarget.insertAfterId}
        insertAtStart={modalTarget.insertAtStart}
        sortedStops={sortedStops}
        onClose={() => setModalTarget((prev) => ({ ...prev, open: false }))}
        onSaveStop={onSaveStop}
      />
    </div>
  );
});
