'use client';

import { memo, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  Compass,
  Edit3,
  Leaf,
  MapPin,
  Plus,
  Sparkles,
  Trash2,
  UserMinus,
  Utensils,
} from 'lucide-react';
import { findKnownPlace } from '@/lib/place-knowledge';
import {
  MAX_WALKING_LEG_KM,
  TRAVEL_MODE_META,
  computeCarbonFootprint,
  estimateLegTravel,
  formatDurationHours,
} from '@/lib/tripsplit-engine';
import type { Member, Stop, TravelMode } from '@/lib/types';
import { ModalDialog } from './ModalDialog';
import { TravelModeIcon } from './TravelModeIcon';

const RouteMap = dynamic(
  () => import('./RouteMap').then((mod) => mod.RouteMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-72 items-center justify-center rounded-2xl border border-slate-200 bg-white text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        Loading interactive route map...
      </div>
    ),
  }
);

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

const TRAVEL_MODES: TravelMode[] = [
  'car',
  'train',
  'bus',
  'flight',
  'bike',
  'walking',
];

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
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
  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );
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
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStop, setEditingStop] = useState<Stop | null>(null);
  const [insertAfterId, setInsertAfterId] = useState<string | null>(null);
  const [insertAtStart, setInsertAtStart] = useState(false);

  const [name, setName] = useState('');
  const [arrivalLocal, setArrivalLocal] = useState('');
  const [departureLocal, setDepartureLocal] = useState('');
  const [durationHours, setDurationHours] = useState('');
  const [travelMode, setTravelMode] = useState<TravelMode>('car');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  function openAddModal(opts: { afterStopId?: string | null; atStart?: boolean }) {
    setEditingStop(null);
    setInsertAfterId(opts.afterStopId ?? null);
    setInsertAtStart(Boolean(opts.atStart));
    setName('');
    setArrivalLocal('');
    setDepartureLocal('');
    setDurationHours('');
    setTravelMode('car');
    setNotes('');
    setErrorMsg(null);
    setModalOpen(true);
  }

  function openEditModal(stop: Stop) {
    setEditingStop(stop);
    setInsertAfterId(null);
    setInsertAtStart(false);
    setName(stop.name);
    setArrivalLocal(toDatetimeLocalValue(stop.arrival_at));
    setDepartureLocal(toDatetimeLocalValue(stop.departure_at));
    setDurationHours(stop.duration_hours != null ? String(stop.duration_hours) : '');
    setTravelMode(stop.travel_mode_to_next);
    setNotes(stop.notes ?? '');
    setErrorMsg(null);
    setModalOpen(true);
  }

  function autoComputeDuration(arrVal: string, depVal: string) {
    if (!arrVal || !depVal) return;
    const arrMs = new Date(arrVal).getTime();
    const depMs = new Date(depVal).getTime();
    if (Number.isFinite(arrMs) && Number.isFinite(depMs) && depMs > arrMs) {
      const hrs = Math.round(((depMs - arrMs) / (1000 * 60 * 60)) * 10) / 10;
      setDurationHours(String(hrs));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Please enter a city or stop name.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const parsedHours = durationHours.trim() ? Number(durationHours) : null;
      await onSaveStop({
        stopId: editingStop?.id,
        name: name.trim(),
        insertAfterStopId: insertAfterId,
        insertAtStart,
        travelModeToNext: travelMode,
        arrivalAt: arrivalLocal ? new Date(arrivalLocal).toISOString() : null,
        departureAt: departureLocal ? new Date(departureLocal).toISOString() : null,
        durationHours:
          parsedHours !== null && Number.isFinite(parsedHours) ? parsedHours : null,
        notes: notes.trim() || null,
        expectedVersion: editingStop?.version,
      });
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save stop');
    } finally {
      setSaving(false);
    }
  }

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
      {/* Left Column: Multi-Stop Timeline */}
      <div className="space-y-4 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Multi-Stop Route &amp; Travel Modes
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {sortedStops.length} stops
              {totalDistanceKm > 0 ? ` · ~${totalDistanceKm.toLocaleString()} km total` : ''} ·
              Click between stops to insert mid-route
            </p>
          </div>
          {!isClosed && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openAddModal({ atStart: true })}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Plus className="h-3.5 w-3.5" /> Start
              </button>
              <button
                type="button"
                onClick={() =>
                  openAddModal({
                    afterStopId: sortedStops[sortedStops.length - 1]?.id ?? null,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF5A5F] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#e14b50]"
              >
                <Plus className="h-3.5 w-3.5" /> Add Stop
              </button>
            </div>
          )}
        </div>

        {sortedStops.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
            <Compass className="mx-auto mb-3 h-9 w-9 text-slate-400" />
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              No stops planned yet
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Add your origin, intermediate stops, and final destination.
            </p>
            {!isClosed && (
              <button
                type="button"
                onClick={() => openAddModal({})}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#FF5A5F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e14b50]"
              >
                <Plus className="h-4 w-4" /> Add First Stop
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {sortedStops.map((stop, idx) => {
              const isFirst = idx === 0;
              const isLast = idx === sortedStops.length - 1;
              const nextStop = !isLast ? sortedStops[idx + 1] : null;
              const legEst = nextStop
                ? estimateLegTravel(stop, nextStop, stop.travel_mode_to_next)
                : null;
              const isSelected = stop.id === activeGuideStop?.id;

              return (
                <div key={stop.id} className="space-y-2">
                  {/* Stop Card */}
                  <div
                    onClick={() => setSelectedStopId(stop.id)}
                    className={`group cursor-pointer rounded-2xl border bg-white p-4 transition dark:bg-slate-900 ${
                      isSelected
                        ? 'border-[#FF5A5F] ring-2 ring-rose-100 dark:ring-rose-950/60'
                        : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${
                            isFirst
                              ? 'bg-emerald-600'
                              : isLast
                                ? 'bg-[#FF5A5F]'
                                : 'bg-[#1A2340] dark:bg-indigo-600'
                          }`}
                        >
                          {idx + 1}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                              {stop.name}
                            </h3>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                                isFirst
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : isLast
                                    ? 'bg-rose-50 text-[#FF5A5F] dark:bg-rose-950/60 dark:text-rose-300'
                                    : 'bg-indigo-50 text-[#1A2340] dark:bg-indigo-950/60 dark:text-indigo-300'
                              }`}
                            >
                              {isFirst ? 'Origin' : isLast ? 'Destination' : `Stop ${idx}`}
                            </span>
                            {stop.duration_hours ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                <Clock className="h-3 w-3" />
                                Stay {formatDurationHours(stop.duration_hours)}
                              </span>
                            ) : null}
                          </div>

                          {(stop.arrival_at || stop.departure_at) && (
                            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                              {stop.arrival_at && (
                                <span>
                                  Arr:{' '}
                                  <strong className="font-medium text-slate-700 dark:text-slate-300">
                                    {new Date(stop.arrival_at).toLocaleString(undefined, {
                                      month: 'short',
                                      day: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </strong>
                                </span>
                              )}
                              {stop.departure_at && (
                                <span>
                                  Dep:{' '}
                                  <strong className="font-medium text-slate-700 dark:text-slate-300">
                                    {new Date(stop.departure_at).toLocaleString(undefined, {
                                      month: 'short',
                                      day: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </strong>
                                </span>
                              )}
                            </div>
                          )}

                          {stop.notes && (
                            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                              {stop.notes}
                            </p>
                          )}

                          {/* Stop-level Skip / Join Badges & Toggle */}
                          <div
                            className="mt-2 flex flex-wrap items-center gap-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {(stop.skipped_member_ids ?? []).length > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-orange-800 dark:bg-orange-950/50 dark:text-orange-300">
                                <UserMinus className="h-3 w-3" />
                                Skipping:{' '}
                                {(stop.skipped_member_ids ?? [])
                                  .map((id) => memberMap.get(id)?.name ?? 'Member')
                                  .join(', ')}
                              </span>
                            )}
                            {!isClosed && actingMember && (
                              <button
                                type="button"
                                onClick={() => onToggleSkipStop(stop)}
                                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition ${
                                  stop.skipped_member_ids?.includes(actingMember.id)
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                                }`}
                              >
                                {stop.skipped_member_ids?.includes(actingMember.id)
                                  ? `Rejoin ${stop.name}`
                                  : `Skip ${stop.name}`}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {!isClosed && (
                        <div
                          className="flex shrink-0 items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            title="Move up"
                            aria-label={`Move ${stop.name} earlier in route`}
                            disabled={isFirst}
                            onClick={() => moveStop(idx, -1)}
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <ArrowUp aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Move down"
                            aria-label={`Move ${stop.name} later in route`}
                            disabled={isLast}
                            onClick={() => moveStop(idx, 1)}
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <ArrowDown aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Edit stop"
                            aria-label={`Edit stop ${stop.name}`}
                            onClick={() => openEditModal(stop)}
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-[#FF5A5F] dark:hover:bg-rose-950/60"
                          >
                            <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                          {sortedStops.length > 2 && (
                            <button
                              type="button"
                              title="Remove stop"
                              aria-label={`Remove stop ${stop.name}`}
                              onClick={() => onDeleteStop(stop.id)}
                              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                            >
                              <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Connector & Travel Mode Selector between consecutive stops */}
                  {nextStop && (() => {
                    const currentMode: TravelMode =
                      stop.travel_mode_to_next === 'none'
                        ? 'car'
                        : stop.travel_mode_to_next;
                    const tooFarToWalk =
                      legEst?.distanceKm != null && legEst.distanceKm > MAX_WALKING_LEG_KM;
                    return (
                      <div className="relative ml-7 flex flex-wrap items-center justify-between gap-2 border-l-2 border-dashed border-slate-300 py-1.5 pl-5 dark:border-slate-700">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            <TravelModeIcon
                              mode={currentMode}
                              className="h-3.5 w-3.5 text-[#FF5A5F]"
                            />
                            <select
                              aria-label={`Travel mode from ${stop.name} to ${nextStop.name}`}
                              disabled={isClosed}
                              value={currentMode}
                              onChange={(e) => {
                                const nextMode = e.target.value as TravelMode;
                                if (nextMode === 'walking' && tooFarToWalk) return;
                                onChangeLegMode(stop.id, nextMode);
                              }}
                              className="bg-transparent text-xs font-semibold text-slate-800 outline-none disabled:cursor-not-allowed dark:text-slate-100"
                            >
                              {TRAVEL_MODES.map((m) => (
                                <option
                                  key={m}
                                  value={m}
                                  disabled={m === 'walking' && tooFarToWalk}
                                  className="dark:bg-slate-800"
                                >
                                  {m === 'walking' && tooFarToWalk
                                    ? `Walking (≤${MAX_WALKING_LEG_KM} km legs only)`
                                    : TRAVEL_MODE_META[m].label}
                                </option>
                              ))}
                            </select>
                          </span>

                          {legEst && legEst.distanceKm !== null && (
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              ~{legEst.distanceKm} km · {legEst.durationLabel}
                            </span>
                          )}

                          {currentMode === 'walking' && tooFarToWalk && (
                            <span className="rounded-md bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-800 dark:bg-orange-950/60 dark:text-orange-300">
                              Over {MAX_WALKING_LEG_KM} km — consider Car, Bus, or Train
                            </span>
                          )}
                        </div>

                        {!isClosed && (
                          <button
                            type="button"
                            onClick={() => openAddModal({ afterStopId: stop.id })}
                            className="inline-flex items-center gap-1 rounded-full border border-dashed border-rose-300 bg-rose-50/70 px-2.5 py-1 text-[11px] font-semibold text-[#FF5A5F] transition hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
                          >
                            <Plus className="h-3 w-3" /> Insert stop between {stop.name} &amp;{' '}
                            {nextStop.name}
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Column: Interactive Map + Smart Stop Guide */}
      <div className="space-y-4 lg:col-span-5">
        <RouteMap
          stops={sortedStops}
          selectedStopId={activeGuideStop?.id ?? null}
          onSelectStop={setSelectedStopId}
        />

        {/* Trip Carbon Footprint & Distance Tracker */}
        {carbon.totalDistanceKm > 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Leaf className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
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
                  Group total ({members.length})
                </div>
                <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
                  {carbon.totalCo2Kg} kg CO₂
                </div>
              </div>
            </div>

            {carbon.savedVsCarKg > 0 ? (
              <div className="mt-2.5 flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                <Leaf className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Saved ~{carbon.savedVsCarKg} kg CO₂ vs. driving cars for all legs (Car baseline:{' '}
                  {carbon.carBaselineCo2Kg} kg CO₂)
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
        )}

        {activeGuideStop && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#FF821C] dark:bg-orange-950/50 dark:text-orange-300">
                  <Sparkles className="h-3 w-3" /> Smart Stop Guide
                </span>
                <h3 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
                  {activeGuideStop.name}
                </h3>
                {activeGuidePlace ? (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {activeGuidePlace.tagline}
                  </p>
                ) : (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Explore local highlights and plan stay durations for {activeGuideStop.name}.
                  </p>
                )}
              </div>
              <MapPin className="h-5 w-5 shrink-0 text-[#FF5A5F]" />
            </div>

            {activeGuidePlace ? (
              <div className="mt-4 space-y-3">
                <div>
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Places to Visit
                  </h4>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {activeGuidePlace.placesToVisit.map((place) => (
                      <span
                        key={place}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {place}
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <Utensils className="h-3 w-3" /> Local Food Picks
                  </h4>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {activeGuidePlace.localFood.map((food) => (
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
                    {formatDurationHours(activeGuidePlace.recommendedStayHours)}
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
        )}
      </div>

      {/* Add / Edit Stop Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        titleId="stop-modal-title"
        maxWidthClassName="max-w-lg"
        backdropClassName="bg-slate-900/60 backdrop-blur-sm"
      >
        <h3
          id="stop-modal-title"
          className="text-lg font-bold text-slate-900 dark:text-white"
        >
          {editingStop
            ? `Edit Stop: ${editingStop.name}`
            : insertAtStart
              ? 'Add Starting Stop'
              : insertAfterId
                ? `Insert Stop After ${
                    sortedStops.find((s) => s.id === insertAfterId)?.name ?? 'Stop'
                  }`
                : 'Add New Stop'}
        </h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Updates sync automatically for all trip members.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
            >
              {errorMsg}
            </div>
          )}

          <div>
            <label
              htmlFor="stop-name-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Stop / City Name *
            </label>
            <input
              id="stop-name-input"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ajmer, Pushkar, Manali..."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="stop-arrival-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Planned Arrival
              </label>
              <input
                id="stop-arrival-input"
                type="datetime-local"
                value={arrivalLocal}
                onChange={(e) => {
                  setArrivalLocal(e.target.value);
                  autoComputeDuration(e.target.value, departureLocal);
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="stop-departure-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Planned Departure
              </label>
              <input
                id="stop-departure-input"
                type="datetime-local"
                value={departureLocal}
                onChange={(e) => {
                  setDepartureLocal(e.target.value);
                  autoComputeDuration(arrivalLocal, e.target.value);
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="stop-duration-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Duration of Stay (hours)
              </label>
              <input
                id="stop-duration-input"
                type="number"
                step="0.5"
                min="0"
                value={durationHours}
                onChange={(e) => setDurationHours(e.target.value)}
                placeholder="Auto-calculated or enter hours"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="stop-mode-select"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Travel Mode to Next Stop
              </label>
              <select
                id="stop-mode-select"
                value={travelMode === 'none' ? 'car' : travelMode}
                onChange={(e) => setTravelMode(e.target.value as TravelMode)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {TRAVEL_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m === 'walking'
                      ? `${TRAVEL_MODE_META[m].label} (≤${MAX_WALKING_LEG_KM} km legs)`
                      : TRAVEL_MODE_META[m].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="stop-notes-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Notes
            </label>
            <textarea
              id="stop-notes-input"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Hotel check-in info, train number, sightseeing ideas..."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[#FF5A5F] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#e14b50] disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingStop ? 'Save Changes' : 'Add Stop'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
});
