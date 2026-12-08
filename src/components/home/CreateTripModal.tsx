'use client';

import { useReducer } from 'react';
import { Modal } from '@/components/ui/Modal';
import { toErrorMessage } from '@/lib/errors';
import { createTrip } from '@/lib/trip-repository';
import { CURRENCY_META, TRAVEL_MODE_META, toCents } from '@/lib/tripsplit-engine';
import type { TravelMode } from '@/lib/types';

interface CreateTripState {
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  baseCurrency: string;
  creatorName: string;
  creatorPasscode: string;
  creatorUpi: string;
  budgetInput: string;
  travelMode: TravelMode;
  creating: boolean;
  error: string | null;
}

const INITIAL: CreateTripState = {
  name: '',
  origin: '',
  destination: '',
  startDate: '2026-12-10',
  endDate: '2026-12-15',
  baseCurrency: 'INR',
  creatorName: '',
  creatorPasscode: '',
  creatorUpi: '',
  budgetInput: '',
  travelMode: 'train',
  creating: false,
  error: null,
};

function reducer(
  state: CreateTripState,
  action: { type: 'PATCH'; patch: Partial<CreateTripState> }
): CreateTripState {
  return action.type === 'PATCH' ? { ...state, ...action.patch } : state;
}

interface CreateTripModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (tripId: string, creatorId?: string, creatorName?: string) => void;
}

export function CreateTripModal({ open, onClose, onCreated }: CreateTripModalProps) {
  const [state, dispatch] = useReducer(reducer, INITIAL);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (
      !state.name.trim() ||
      !state.origin.trim() ||
      !state.destination.trim() ||
      !state.creatorName.trim()
    ) {
      dispatch({ type: 'PATCH', patch: { error: 'Please fill all required fields.' } });
      return;
    }
    if (!/^\d{4}$/.test(state.creatorPasscode.trim())) {
      dispatch({
        type: 'PATCH',
        patch: { error: 'Please set a 4-digit Admin PIN to protect your account.' },
      });
      return;
    }
    if (state.endDate < state.startDate) {
      dispatch({
        type: 'PATCH',
        patch: { error: 'End date must be on or after start date.' },
      });
      return;
    }

    dispatch({ type: 'PATCH', patch: { creating: true, error: null } });
    try {
      const bundle = await createTrip({
        name: state.name,
        origin: state.origin,
        destination: state.destination,
        startDate: state.startDate,
        endDate: state.endDate,
        baseCurrency: state.baseCurrency,
        creatorName: state.creatorName,
        creatorUpiId: state.creatorUpi,
        creatorPasscode: state.creatorPasscode.trim(),
        budgetCents:
          state.budgetInput.trim() && Number(state.budgetInput) > 0
            ? toCents(Number(state.budgetInput))
            : null,
        travelMode: state.travelMode,
      });
      onCreated(bundle.trip.id, bundle.members[0]?.id, bundle.members[0]?.name);
    } catch (err) {
      dispatch({
        type: 'PATCH',
        patch: { error: toErrorMessage(err, 'Failed to create trip') },
      });
    } finally {
      dispatch({ type: 'PATCH', patch: { creating: false } });
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      titleId="create-trip-modal-title"
      maxWidthClassName="max-w-lg"
      panelClassName="my-8 border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
    >
      <h2
        id="create-trip-modal-title"
        className="font-display text-xl font-bold text-brand-navy dark:text-white"
      >
        Create a New Group Trip
      </h2>
      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
        You will be created as the Trip Admin and receive a shareable join code.
      </p>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        {state.error && (
          <div
            role="alert"
            className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
          >
            {state.error}
          </div>
        )}

        <div>
          <label
            htmlFor="create-trip-name"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Trip Name *
          </label>
          <input
            id="create-trip-name"
            type="text"
            required
            value={state.name}
            onChange={(e) => dispatch({ type: 'PATCH', patch: { name: e.target.value } })}
            placeholder="e.g. Himachal Backpackers, Goa New Year"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="create-trip-origin"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Origin City *
            </label>
            <input
              id="create-trip-origin"
              type="text"
              required
              value={state.origin}
              onChange={(e) =>
                dispatch({ type: 'PATCH', patch: { origin: e.target.value } })
              }
              placeholder="e.g. Delhi"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div>
            <label
              htmlFor="create-trip-dest"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Final Destination *
            </label>
            <input
              id="create-trip-dest"
              type="text"
              required
              value={state.destination}
              onChange={(e) =>
                dispatch({ type: 'PATCH', patch: { destination: e.target.value } })
              }
              placeholder="e.g. Manali"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="create-trip-start"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Start Date *
            </label>
            <input
              id="create-trip-start"
              type="date"
              required
              value={state.startDate}
              onChange={(e) =>
                dispatch({ type: 'PATCH', patch: { startDate: e.target.value } })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div>
            <label
              htmlFor="create-trip-end"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              End Date *
            </label>
            <input
              id="create-trip-end"
              type="date"
              required
              value={state.endDate}
              onChange={(e) =>
                dispatch({ type: 'PATCH', patch: { endDate: e.target.value } })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div>
            <label
              htmlFor="create-trip-currency"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Currency
            </label>
            <select
              id="create-trip-currency"
              value={state.baseCurrency}
              onChange={(e) =>
                dispatch({ type: 'PATCH', patch: { baseCurrency: e.target.value } })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {Object.values(CURRENCY_META).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.symbol} {c.code}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="create-trip-creator"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Your Name (Trip Admin) *
            </label>
            <input
              id="create-trip-creator"
              type="text"
              required
              value={state.creatorName}
              onChange={(e) =>
                dispatch({ type: 'PATCH', patch: { creatorName: e.target.value } })
              }
              placeholder="e.g. Aman"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div>
            <label
              htmlFor="create-trip-mode"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Initial Travel Mode
            </label>
            <select
              id="create-trip-mode"
              value={state.travelMode}
              onChange={(e) =>
                dispatch({
                  type: 'PATCH',
                  patch: { travelMode: e.target.value as TravelMode },
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {(['car', 'train', 'bus', 'flight', 'bike', 'walking'] as TravelMode[]).map(
                (m) => (
                  <option key={m} value={m}>
                    {TRAVEL_MODE_META[m].label}
                  </option>
                )
              )}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="creator-pin-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Your 4-Digit Admin PIN *
            </label>
            <input
              id="creator-pin-input"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={4}
              required
              value={state.creatorPasscode}
              onChange={(e) =>
                dispatch({
                  type: 'PATCH',
                  patch: {
                    creatorPasscode: e.target.value.replace(/\D/g, '').slice(0, 4),
                  },
                })
              }
              placeholder="e.g. 1234"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm tracking-widest text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <p className="mt-1 text-[10px] text-slate-400">
              Prevents other trip members from accessing your Admin controls.
            </p>
          </div>
          <div>
            <label
              htmlFor="create-trip-upi"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Your UPI ID (Optional)
            </label>
            <input
              id="create-trip-upi"
              type="text"
              value={state.creatorUpi}
              onChange={(e) =>
                dispatch({ type: 'PATCH', patch: { creatorUpi: e.target.value } })
              }
              placeholder="e.g. aman@okaxis"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="create-trip-budget"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Optional Group Budget Target (
            {CURRENCY_META[state.baseCurrency]?.symbol ?? state.baseCurrency})
          </label>
          <input
            id="create-trip-budget"
            type="number"
            min="0"
            step="100"
            value={state.budgetInput}
            onChange={(e) =>
              dispatch({ type: 'PATCH', patch: { budgetInput: e.target.value } })
            }
            placeholder="e.g. 40000 (enables live burn-rate meter)"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-xs text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={state.creating}
            className="rounded-lg bg-brand-coral px-5 py-2 text-xs font-semibold text-white hover:bg-brand-coral-hover disabled:opacity-50"
          >
            {state.creating ? 'Creating...' : 'Create Trip'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
