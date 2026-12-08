'use client';

import { useEffect, useReducer } from 'react';
import { KeyRound } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { toErrorMessage } from '@/lib/errors';
import { addMemberToTrip, verifyMemberSeatPin } from '@/lib/trip-repository';
import type { Member, Trip } from '@/lib/types';

export type AuthTab = 'join' | 'signin';

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 15_000;

interface AuthState {
  tab: AuthTab;
  guestName: string;
  guestUpi: string;
  guestPin: string;
  claimMemberId: string;
  claimPin: string;
  authErr: string | null;
  submitting: boolean;
  failedPinCount: number;
  pinLockedUntil: number;
}

const INITIAL: AuthState = {
  tab: 'join',
  guestName: '',
  guestUpi: '',
  guestPin: '',
  claimMemberId: '',
  claimPin: '',
  authErr: null,
  submitting: false,
  failedPinCount: 0,
  pinLockedUntil: 0,
};

function reducer(
  state: AuthState,
  action: { type: 'PATCH'; patch: Partial<AuthState> }
): AuthState {
  return action.type === 'PATCH' ? { ...state, ...action.patch } : state;
}

interface AuthSeatModalProps {
  open: boolean;
  initialTab: AuthTab;
  initialMemberId: string;
  trip: Trip;
  members: Member[];
  onClose: () => void;
  onSignedIn: (
    memberId: string,
    memberName: string,
    welcomeText: string
  ) => Promise<void> | void;
}

export function AuthSeatModal({
  open,
  initialTab,
  initialMemberId,
  trip,
  members,
  onClose,
  onSignedIn,
}: AuthSeatModalProps) {
  const [state, dispatch] = useReducer(reducer, INITIAL);

  useEffect(() => {
    if (!open) return;
    dispatch({
      type: 'PATCH',
      patch: {
        tab: initialTab,
        claimMemberId: initialMemberId || members[0]?.id || '',
        claimPin: '',
        authErr: null,
      },
    });
  }, [open, initialTab, initialMemberId, members]);

  async function handleGuestJoin(e: React.FormEvent) {
    e.preventDefault();
    if (!state.guestName.trim()) return;
    if (!trip.is_demo && !/^\d{4}$/.test(state.guestPin.trim())) {
      dispatch({
        type: 'PATCH',
        patch: {
          authErr: 'Please choose a 4-digit personal PIN to protect your member seat.',
        },
      });
      return;
    }
    dispatch({ type: 'PATCH', patch: { submitting: true, authErr: null } });
    try {
      const created = await addMemberToTrip({
        tripId: trip.id,
        name: state.guestName.trim(),
        joinedAtIso: new Date().toISOString(),
        upiId: state.guestUpi.trim() || undefined,
        passcode: state.guestPin.trim() || undefined,
        existingCount: members.length,
        actorName: state.guestName.trim(),
      });
      dispatch({
        type: 'PATCH',
        patch: { guestName: '', guestUpi: '', guestPin: '' },
      });
      onClose();
      await onSignedIn(created.id, created.name, `Welcome aboard, ${created.name}!`);
    } catch (err) {
      dispatch({
        type: 'PATCH',
        patch: { authErr: toErrorMessage(err, 'Unable to join trip') },
      });
    } finally {
      dispatch({ type: 'PATCH', patch: { submitting: false } });
    }
  }

  async function handleClaimSeat(e: React.FormEvent) {
    e.preventDefault();
    const target = members.find((m) => m.id === state.claimMemberId);
    if (!target) {
      dispatch({ type: 'PATCH', patch: { authErr: 'Selected member not found.' } });
      return;
    }

    const requiresPin = !trip.is_demo && (target.has_pin || Boolean(target.passcode));
    if (requiresPin) {
      if (Date.now() < state.pinLockedUntil) {
        const secs = Math.ceil((state.pinLockedUntil - Date.now()) / 1000);
        dispatch({
          type: 'PATCH',
          patch: {
            authErr: `Too many failed PIN attempts. Wait ${secs}s before trying again.`,
          },
        });
        return;
      }
      if (!/^\d{4}$/.test(state.claimPin.trim())) {
        dispatch({ type: 'PATCH', patch: { authErr: 'Enter your 4-digit PIN.' } });
        return;
      }
      dispatch({ type: 'PATCH', patch: { submitting: true, authErr: null } });
      try {
        const ok = await verifyMemberSeatPin(trip.id, target.id, state.claimPin.trim());
        if (!ok) {
          const nextFails = state.failedPinCount + 1;
          dispatch({
            type: 'PATCH',
            patch:
              nextFails >= MAX_PIN_ATTEMPTS
                ? {
                    failedPinCount: 0,
                    pinLockedUntil: Date.now() + PIN_LOCKOUT_MS,
                    authErr: `Too many incorrect PIN attempts for ${target.name}. Wait 15s and try again.`,
                  }
                : {
                    failedPinCount: nextFails,
                    authErr: `Incorrect 4-digit PIN for ${target.name}.`,
                  },
          });
          return;
        }
        dispatch({ type: 'PATCH', patch: { failedPinCount: 0, pinLockedUntil: 0 } });
      } catch (err) {
        dispatch({
          type: 'PATCH',
          patch: { authErr: toErrorMessage(err, 'Unable to verify PIN') },
        });
        return;
      } finally {
        dispatch({ type: 'PATCH', patch: { submitting: false } });
      }
    }

    dispatch({ type: 'PATCH', patch: { authErr: null, claimPin: '' } });
    onClose();
    await onSignedIn(target.id, target.name, `Hello, ${target.name}!`);
  }

  const selectedClaimMember = members.find((m) => m.id === state.claimMemberId);
  const claimRequiresPin =
    !trip.is_demo &&
    Boolean(selectedClaimMember?.has_pin || selectedClaimMember?.passcode);

  return (
    <Modal
      open={open}
      onClose={onClose}
      titleId="auth-modal-title"
      maxWidthClassName="max-w-md"
    >
      <h2
        id="auth-modal-title"
        className="font-display text-xl font-bold text-brand-navy dark:text-white"
      >
        Enter &ldquo;{trip.name}&rdquo;
      </h2>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Each collaborator uses their own member profile and 4-digit PIN.
      </p>

      <div className="mt-4 grid grid-cols-2 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
        <button
          type="button"
          onClick={() =>
            dispatch({ type: 'PATCH', patch: { tab: 'join', authErr: null } })
          }
          className={`rounded-md py-1.5 text-xs font-semibold transition ${
            state.tab === 'join'
              ? 'bg-white text-brand-navy shadow-sm dark:bg-slate-700 dark:text-white'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Join as New Member
        </button>
        <button
          type="button"
          onClick={() =>
            dispatch({ type: 'PATCH', patch: { tab: 'signin', authErr: null } })
          }
          className={`rounded-md py-1.5 text-xs font-semibold transition ${
            state.tab === 'signin'
              ? 'bg-white text-brand-navy shadow-sm dark:bg-slate-700 dark:text-white'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Sign In to Seat
        </button>
      </div>

      {state.authErr && (
        <div
          role="alert"
          className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
        >
          {state.authErr}
        </div>
      )}

      {state.tab === 'join' ? (
        <form onSubmit={handleGuestJoin} className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="guest-name-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Your Name *
            </label>
            <input
              id="guest-name-input"
              type="text"
              required
              value={state.guestName}
              onChange={(e) =>
                dispatch({ type: 'PATCH', patch: { guestName: e.target.value } })
              }
              placeholder="e.g. Neha"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="guest-pin-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                4-Digit PIN {trip.is_demo ? '(Optional)' : '*'}
              </label>
              <input
                id="guest-pin-input"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={4}
                required={!trip.is_demo}
                value={state.guestPin}
                onChange={(e) =>
                  dispatch({
                    type: 'PATCH',
                    patch: { guestPin: e.target.value.replace(/\D/g, '').slice(0, 4) },
                  })
                }
                placeholder="e.g. 1234"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tracking-widest text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="guest-upi-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                UPI ID (Optional)
              </label>
              <input
                id="guest-upi-input"
                type="text"
                value={state.guestUpi}
                onChange={(e) =>
                  dispatch({ type: 'PATCH', patch: { guestUpi: e.target.value } })
                }
                placeholder="e.g. neha@okaxis"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Browse Read-Only
            </button>
            <button
              type="submit"
              disabled={state.submitting}
              className="rounded-lg bg-brand-coral px-4 py-2 text-xs font-semibold text-white hover:bg-brand-coral-hover disabled:opacity-50"
            >
              {state.submitting ? 'Joining...' : 'Join Trip Now'}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={handleClaimSeat} className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="claim-member-select"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Select Your Member Profile
            </label>
            <select
              id="claim-member-select"
              value={state.claimMemberId}
              onChange={(e) =>
                dispatch({
                  type: 'PATCH',
                  patch: { claimMemberId: e.target.value, authErr: null },
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.role === 'admin' ? 'Admin' : 'Member'})
                </option>
              ))}
            </select>
          </div>

          {claimRequiresPin && (
            <div>
              <label
                htmlFor="claim-pin-input"
                className="flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                <KeyRound aria-hidden="true" className="h-3.5 w-3.5 text-brand-coral" />
                Enter Your 4-Digit PIN *
              </label>
              <input
                id="claim-pin-input"
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                maxLength={4}
                required
                value={state.claimPin}
                onChange={(e) =>
                  dispatch({
                    type: 'PATCH',
                    patch: { claimPin: e.target.value.replace(/\D/g, '').slice(0, 4) },
                  })
                }
                placeholder="••••"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm tracking-widest text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          )}

          {trip.is_demo && (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              Demo Trip (RAJ101): Switch between Aman, Riya, Karan, and Neha without a PIN
              to preview permissions. Real trips verify each member&apos;s 4-digit PIN.
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Browse Read-Only
            </button>
            <button
              type="submit"
              disabled={state.submitting}
              className="rounded-lg bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-brand-navy-hover disabled:opacity-50 dark:bg-brand-coral dark:hover:bg-brand-coral-hover"
            >
              {state.submitting ? 'Verifying...' : 'Sign In'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
