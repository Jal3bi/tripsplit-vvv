'use client';

import {
  ArrowDown,
  ArrowUp,
  Clock,
  Edit3,
  Plus,
  Trash2,
  UserMinus,
} from 'lucide-react';
import { formatDateTime, formatDurationHours } from '@/lib/format';
import {
  MAX_WALKING_LEG_KM,
  TRAVEL_MODE_META,
  estimateLegTravel,
} from '@/lib/tripsplit-engine';
import type { Member, Stop, TravelMode } from '@/lib/types';
import { TravelModeIcon } from '../TravelModeIcon';

const TRAVEL_MODES: TravelMode[] = ['car', 'train', 'bus', 'flight', 'bike', 'walking'];

interface StopTimelineCardProps {
  stop: Stop;
  index: number;
  totalStops: number;
  nextStop: Stop | null;
  isSelected: boolean;
  isClosed: boolean;
  actingMember: Member | null;
  memberMap: Map<string, Member>;
  onSelect: () => void;
  onMove: (dir: -1 | 1) => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggleSkip: () => void;
  onChangeLegMode: (mode: TravelMode) => void;
  onInsertAfter: () => void;
}

export function StopTimelineCard({
  stop,
  index,
  totalStops,
  nextStop,
  isSelected,
  isClosed,
  actingMember,
  memberMap,
  onSelect,
  onMove,
  onEdit,
  onDelete,
  onToggleSkip,
  onChangeLegMode,
  onInsertAfter,
}: StopTimelineCardProps) {
  const isFirst = index === 0;
  const isLast = index === totalStops - 1;
  const legEst = nextStop
    ? estimateLegTravel(stop, nextStop, stop.travel_mode_to_next)
    : null;
  const currentMode: TravelMode =
    stop.travel_mode_to_next === 'none' ? 'car' : stop.travel_mode_to_next;
  const tooFarToWalk =
    legEst?.distanceKm != null && legEst.distanceKm > MAX_WALKING_LEG_KM;

  return (
    <div className="space-y-2">
      <div
        onClick={onSelect}
        className={`group cursor-pointer rounded-2xl border bg-white p-4 transition dark:bg-slate-900 ${
          isSelected
            ? 'border-brand-coral ring-2 ring-brand-coral/15 dark:border-brand-coral'
            : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-sm ${
                isFirst
                  ? 'bg-emerald-600'
                  : isLast
                    ? 'bg-brand-coral'
                    : 'bg-brand-navy dark:bg-indigo-600'
              }`}
            >
              {index + 1}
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
                        ? 'bg-rose-50 text-brand-coral dark:bg-rose-950/60 dark:text-rose-300'
                        : 'bg-indigo-50 text-brand-navy dark:bg-indigo-950/60 dark:text-indigo-300'
                  }`}
                >
                  {isFirst ? 'Origin' : isLast ? 'Destination' : `Stop ${index}`}
                </span>
                {stop.duration_hours ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <Clock aria-hidden="true" className="h-3 w-3" />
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
                        {formatDateTime(stop.arrival_at)}
                      </strong>
                    </span>
                  )}
                  {stop.departure_at && (
                    <span>
                      Dep:{' '}
                      <strong className="font-medium text-slate-700 dark:text-slate-300">
                        {formatDateTime(stop.departure_at)}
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

              <div
                className="mt-2 flex flex-wrap items-center gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                {(stop.skipped_member_ids ?? []).length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-orange-800 dark:bg-orange-950/50 dark:text-orange-300">
                    <UserMinus aria-hidden="true" className="h-3 w-3" />
                    Skipping:{' '}
                    {(stop.skipped_member_ids ?? [])
                      .map((id) => memberMap.get(id)?.name ?? 'Member')
                      .join(', ')}
                  </span>
                )}
                {!isClosed && actingMember && (
                  <button
                    type="button"
                    onClick={onToggleSkip}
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
                onClick={() => onMove(-1)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <ArrowUp aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Move down"
                aria-label={`Move ${stop.name} later in route`}
                disabled={isLast}
                onClick={() => onMove(1)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <ArrowDown aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Edit stop"
                aria-label={`Edit stop ${stop.name}`}
                onClick={onEdit}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-brand-coral dark:hover:bg-rose-950/60"
              >
                <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
              {totalStops > 2 && (
                <button
                  type="button"
                  title="Remove stop"
                  aria-label={`Remove stop ${stop.name}`}
                  onClick={onDelete}
                  className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                >
                  <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {nextStop && (
        <div className="relative ml-7 flex flex-wrap items-center justify-between gap-2 border-l-2 border-dashed border-slate-300 py-1.5 pl-5 dark:border-slate-700">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <TravelModeIcon
                mode={currentMode}
                className="h-3.5 w-3.5 text-brand-coral"
              />
              <select
                aria-label={`Travel mode from ${stop.name} to ${nextStop.name}`}
                disabled={isClosed}
                value={currentMode}
                onChange={(e) => {
                  const nextMode = e.target.value as TravelMode;
                  if (nextMode === 'walking' && tooFarToWalk) return;
                  onChangeLegMode(nextMode);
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
              onClick={onInsertAfter}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-rose-300 bg-rose-50/70 px-2.5 py-1 text-[11px] font-semibold text-brand-coral transition hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
            >
              <Plus aria-hidden="true" className="h-3 w-3" /> Insert stop between {stop.name}{' '}
              &amp; {nextStop.name}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
