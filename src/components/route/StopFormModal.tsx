'use client';

import { useEffect, useReducer } from 'react';
import { toErrorMessage } from '@/lib/errors';
import { toDatetimeLocalInput } from '@/lib/format';
import { MAX_WALKING_LEG_KM, TRAVEL_MODE_META } from '@/lib/tripsplit-engine';
import type { Stop, TravelMode } from '@/lib/types';
import { Modal } from '../ui/Modal';

const TRAVEL_MODES: TravelMode[] = ['car', 'train', 'bus', 'flight', 'bike', 'walking'];

interface StopFormState {
  name: string;
  arrivalLocal: string;
  departureLocal: string;
  durationHours: string;
  travelMode: TravelMode;
  notes: string;
  saving: boolean;
  errorMsg: string | null;
}

type Action = { type: 'PATCH'; patch: Partial<StopFormState> };

const INITIAL: StopFormState = {
  name: '',
  arrivalLocal: '',
  departureLocal: '',
  durationHours: '',
  travelMode: 'car',
  notes: '',
  saving: false,
  errorMsg: null,
};

function reducer(state: StopFormState, action: Action): StopFormState {
  return action.type === 'PATCH' ? { ...state, ...action.patch } : state;
}

interface StopFormModalProps {
  open: boolean;
  editingStop: Stop | null;
  insertAfterId: string | null;
  insertAtStart: boolean;
  sortedStops: Stop[];
  onClose: () => void;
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
}

export function StopFormModal({
  open,
  editingStop,
  insertAfterId,
  insertAtStart,
  sortedStops,
  onClose,
  onSaveStop,
}: StopFormModalProps) {
  const [state, dispatch] = useReducer(reducer, INITIAL);

  useEffect(() => {
    if (!open) return;
    if (editingStop) {
      dispatch({
        type: 'PATCH',
        patch: {
          name: editingStop.name,
          arrivalLocal: toDatetimeLocalInput(editingStop.arrival_at),
          departureLocal: toDatetimeLocalInput(editingStop.departure_at),
          durationHours:
            editingStop.duration_hours != null ? String(editingStop.duration_hours) : '',
          travelMode: editingStop.travel_mode_to_next,
          notes: editingStop.notes ?? '',
          saving: false,
          errorMsg: null,
        },
      });
    } else {
      dispatch({ type: 'PATCH', patch: INITIAL });
    }
  }, [open, editingStop]);

  function autoComputeDuration(arrVal: string, depVal: string) {
    if (!arrVal || !depVal) return;
    const arrMs = new Date(arrVal).getTime();
    const depMs = new Date(depVal).getTime();
    if (Number.isFinite(arrMs) && Number.isFinite(depMs) && depMs > arrMs) {
      const hrs = Math.round(((depMs - arrMs) / (1000 * 60 * 60)) * 10) / 10;
      dispatch({ type: 'PATCH', patch: { durationHours: String(hrs) } });
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!state.name.trim()) {
      dispatch({
        type: 'PATCH',
        patch: { errorMsg: 'Please enter a city or stop name.' },
      });
      return;
    }
    dispatch({ type: 'PATCH', patch: { saving: true, errorMsg: null } });
    try {
      const parsedHours = state.durationHours.trim() ? Number(state.durationHours) : null;
      await onSaveStop({
        stopId: editingStop?.id,
        name: state.name.trim(),
        insertAfterStopId: insertAfterId,
        insertAtStart,
        travelModeToNext: state.travelMode,
        arrivalAt: state.arrivalLocal ? new Date(state.arrivalLocal).toISOString() : null,
        departureAt: state.departureLocal
          ? new Date(state.departureLocal).toISOString()
          : null,
        durationHours:
          parsedHours !== null && Number.isFinite(parsedHours) ? parsedHours : null,
        notes: state.notes.trim() || null,
        expectedVersion: editingStop?.version,
      });
      onClose();
    } catch (err) {
      dispatch({
        type: 'PATCH',
        patch: { errorMsg: toErrorMessage(err, 'Failed to save stop') },
      });
    } finally {
      dispatch({ type: 'PATCH', patch: { saving: false } });
    }
  }

  const afterName = sortedStops.find((s) => s.id === insertAfterId)?.name ?? 'Stop';

  return (
    <Modal
      open={open}
      onClose={onClose}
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
              ? `Insert Stop After ${afterName}`
              : 'Add New Stop'}
      </h3>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Updates sync automatically for all trip members.
      </p>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        {state.errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
          >
            {state.errorMsg}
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
            value={state.name}
            onChange={(e) => dispatch({ type: 'PATCH', patch: { name: e.target.value } })}
            placeholder="e.g. Ajmer, Pushkar, Manali..."
            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
              value={state.arrivalLocal}
              onChange={(e) => {
                dispatch({ type: 'PATCH', patch: { arrivalLocal: e.target.value } });
                autoComputeDuration(e.target.value, state.departureLocal);
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
              value={state.departureLocal}
              onChange={(e) => {
                dispatch({ type: 'PATCH', patch: { departureLocal: e.target.value } });
                autoComputeDuration(state.arrivalLocal, e.target.value);
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
              value={state.durationHours}
              onChange={(e) =>
                dispatch({ type: 'PATCH', patch: { durationHours: e.target.value } })
              }
              placeholder="Auto-calculated or enter hours"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
              value={state.travelMode === 'none' ? 'car' : state.travelMode}
              onChange={(e) =>
                dispatch({
                  type: 'PATCH',
                  patch: { travelMode: e.target.value as TravelMode },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
            value={state.notes}
            onChange={(e) =>
              dispatch({ type: 'PATCH', patch: { notes: e.target.value } })
            }
            placeholder="Hotel check-in info, train number, sightseeing ideas..."
            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={state.saving}
            className="rounded-xl bg-brand-coral px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-coral-hover disabled:opacity-50"
          >
            {state.saving ? 'Saving...' : editingStop ? 'Save Changes' : 'Add Stop'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
