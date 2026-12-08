'use client';

import { useState } from 'react';
import { Check, Copy, Link2, ShieldCheck, UserPlus } from 'lucide-react';
import { toErrorMessage } from '@/lib/errors';
import { toDatetimeLocalInput } from '@/lib/format';
import type { Trip } from '@/lib/types';

interface InviteAndAddMemberPanelProps {
  trip: Trip;
  isAdmin: boolean;
  isClosed: boolean;
  onJoinTrip: (payload: {
    name: string;
    joinedAtIso: string;
    upiId?: string;
    passcode?: string;
  }) => Promise<void>;
}

export function InviteAndAddMemberPanel({
  trip,
  isAdmin,
  isClosed,
  onJoinTrip,
}: InviteAndAddMemberPanelProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [newName, setNewName] = useState('');
  const [newUpi, setNewUpi] = useState('');
  const [newPin, setNewPin] = useState('');
  const [joinLocal, setJoinLocal] = useState(
    toDatetimeLocalInput(new Date().toISOString())
  );
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/trip/${trip.id}?join=${trip.join_code}`
      : `/trip/${trip.id}?join=${trip.join_code}`;

  function copyInviteLink() {
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  function copyJoinCode() {
    navigator.clipboard.writeText(trip.join_code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  }

  async function handleAddMemberSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) {
      setErr('Enter member name.');
      return;
    }
    if (newPin && !/^\d{4}$/.test(newPin)) {
      setErr('PIN must be 4 digits if provided.');
      return;
    }
    setAdding(true);
    setErr(null);
    try {
      const joinedAtIso = joinLocal
        ? new Date(joinLocal).toISOString()
        : new Date().toISOString();
      await onJoinTrip({
        name: newName.trim(),
        joinedAtIso,
        upiId: newUpi.trim() || undefined,
        passcode: newPin || undefined,
      });
      setNewName('');
      setNewUpi('');
      setNewPin('');
    } catch (error) {
      setErr(toErrorMessage(error, 'Failed to add member'));
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="space-y-4 lg:col-span-5">
      <div className="rounded-xl border border-brand-navy bg-brand-navy p-5 text-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Link2 aria-hidden="true" className="h-4 w-4 text-brand-coral" />
          <h3 className="text-sm font-bold">Invite Collaborators</h3>
        </div>
        <p className="mt-1 text-xs text-slate-300">
          Share this link or join code so friends join with their own browser session and
          4-digit PIN.
        </p>

        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between rounded-lg border border-white/15 bg-white/5 px-3.5 py-2.5">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                Join Code
              </div>
              <div className="font-mono text-base font-extrabold tracking-widest text-white">
                {trip.join_code}
              </div>
            </div>
            <button
              type="button"
              onClick={copyJoinCode}
              aria-label="Copy join code"
              className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-brand-navy hover:bg-slate-100"
            >
              {copiedCode ? (
                <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy aria-hidden="true" className="h-3.5 w-3.5" />
              )}
              {copiedCode ? 'Copied' : 'Copy Code'}
            </button>
          </div>

          <button
            type="button"
            onClick={copyInviteLink}
            aria-label="Copy shareable invite link"
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-coral px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-brand-coral-hover"
          >
            {copiedLink ? (
              <Check aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Copy aria-hidden="true" className="h-4 w-4" />
            )}
            {copiedLink ? 'Invite Link Copied!' : 'Copy Shareable Invite Link'}
          </button>
          <span className="sr-only" role="status" aria-live="polite">
            {copiedLink
              ? 'Invite link copied to clipboard.'
              : copiedCode
                ? 'Join code copied.'
                : ''}
          </span>
        </div>
      </div>

      {!isClosed && isAdmin ? (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white">
            <UserPlus aria-hidden="true" className="h-4 w-4 text-brand-coral" />
            <h3 className="text-sm font-bold">Admin: Add Member Manually</h3>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Add a late joiner on their behalf with an exact join date/time.
          </p>

          <form onSubmit={handleAddMemberSubmit} className="mt-3 space-y-3">
            {err && (
              <div
                role="alert"
                className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
              >
                {err}
              </div>
            )}

            <div>
              <label
                htmlFor="add-member-name"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Member Name *
              </label>
              <input
                id="add-member-name"
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Priya, Kabir..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="add-member-join"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Join Date &amp; Time
                </label>
                <input
                  id="add-member-join"
                  type="datetime-local"
                  value={joinLocal}
                  onChange={(e) => setJoinLocal(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="add-member-pin"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  4-Digit PIN (Optional)
                </label>
                <input
                  id="add-member-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={4}
                  value={newPin}
                  onChange={(e) =>
                    setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                  }
                  placeholder="e.g. 5678"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs tracking-widest text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="add-member-upi"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                UPI ID (Optional)
              </label>
              <input
                id="add-member-upi"
                type="text"
                value={newUpi}
                onChange={(e) => setNewUpi(e.target.value)}
                placeholder="e.g. name@okaxis"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={adding}
              className="w-full rounded-lg bg-brand-navy px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-brand-navy-hover disabled:opacity-50 dark:bg-brand-coral dark:hover:bg-brand-coral-hover"
            >
              {adding ? 'Adding Member...' : 'Add Member to Trip'}
            </button>
          </form>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white">
            <ShieldCheck aria-hidden="true" className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-bold">Member Access Isolation</h3>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Each person signs into their own seat on their device. New friends should use
            the invite link above to create their own member profile, and only Trip Admins
            can add/remove members or override split dates.
          </p>
        </div>
      )}
    </div>
  );
}
