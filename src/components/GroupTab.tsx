'use client';

import { memo, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Link2,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import { ModalDialog } from './ModalDialog';
import type { Member, MemberRole, Trip } from '@/lib/types';

interface GroupTabProps {
  trip: Trip;
  members: Member[];
  actingMember: Member | null;
  onJoinTrip: (payload: {
    name: string;
    joinedAtIso: string;
    upiId?: string;
    passcode?: string;
  }) => Promise<void>;
  onUpdateMember: (payload: {
    memberId: string;
    status: 'active' | 'left';
    leftAtIso?: string | null;
    joinedAtIso?: string;
    role?: MemberRole;
  }) => Promise<void>;
}

function toDatetimeLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export const GroupTab = memo(function GroupTab({
  trip,
  members,
  actingMember,
  onJoinTrip,
  onUpdateMember,
}: GroupTabProps) {
  const isAdmin = actingMember?.role === 'admin';
  const isClosed = trip.status === 'closed';

  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [newName, setNewName] = useState('');
  const [newUpi, setNewUpi] = useState('');
  const [newPin, setNewPin] = useState('');
  const [joinLocal, setJoinLocal] = useState(toDatetimeLocal(new Date().toISOString()));
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [leavingMember, setLeavingMember] = useState<Member | null>(null);
  const [leaveLocal, setLeaveLocal] = useState(toDatetimeLocal(new Date().toISOString()));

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
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to add member');
    } finally {
      setAdding(false);
    }
  }

  async function confirmMarkLeft(e: React.FormEvent) {
    e.preventDefault();
    if (!leavingMember) return;
    await onUpdateMember({
      memberId: leavingMember.id,
      status: 'left',
      leftAtIso: leaveLocal ? new Date(leaveLocal).toISOString() : new Date().toISOString(),
    });
    setLeavingMember(null);
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Member Roster & Admin Lifecycle Controls */}
      <div className="space-y-4 lg:col-span-7">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Trip Members ({members.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Join &amp; exit timestamps govern default expense splitting. Only the Trip
                Admin can manage roles or mark members as left.
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {members.map((m) => {
              const isYou = actingMember?.id === m.id;
              return (
                <div
                  key={m.id}
                  className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                >
                  <div className="flex items-start gap-3">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                      style={{ backgroundColor: m.avatar_color }}
                    >
                      {m.name.slice(0, 1).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {m.name}
                        </span>
                        {m.role === 'admin' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-[#1A2340] dark:bg-indigo-950/70 dark:text-indigo-300">
                            <Crown className="h-3 w-3 text-[#FF821C]" /> Trip Admin
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            Member
                          </span>
                        )}
                        {m.status === 'left' ? (
                          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                            Left Trip
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                            Active
                          </span>
                        )}
                        {isYou && (
                          <span className="rounded-full bg-[#1A2340] px-2 py-0.5 text-[10px] font-semibold text-white dark:bg-[#FF5A5F]">
                            You
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>
                          Joined:{' '}
                          <strong className="font-medium text-slate-700 dark:text-slate-300">
                            {new Date(m.joined_at).toLocaleString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </strong>
                        </span>
                        {m.left_at && (
                          <span>
                            Left:{' '}
                            <strong className="font-medium text-rose-600 dark:text-rose-400">
                              {new Date(m.left_at).toLocaleString(undefined, {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </strong>
                          </span>
                        )}
                        {m.upi_id && (
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            UPI: {m.upi_id}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {isAdmin && !isClosed && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {m.id !== actingMember?.id && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateMember({
                              memberId: m.id,
                              status: m.status,
                              role: m.role === 'admin' ? 'member' : 'admin',
                            })
                          }
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          {m.role === 'admin' ? 'Make Member' : 'Make Admin'}
                        </button>
                      )}

                      {m.status === 'active' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setLeavingMember(m);
                            setLeaveLocal(toDatetimeLocal(new Date().toISOString()));
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
                        >
                          <UserMinus className="h-3 w-3" /> Mark Left
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateMember({
                              memberId: m.id,
                              status: 'active',
                              leftAtIso: null,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                        >
                          <UserCheck className="h-3 w-3" /> Reactivate
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right: Share Invite & Admin Add Member */}
      <div className="space-y-4 lg:col-span-5">
        <div className="rounded-xl border border-[#1A2340] bg-[#1A2340] p-5 text-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-[#FF5A5F]" />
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
                className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-[#1A2340] hover:bg-slate-100"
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
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#FF5A5F] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#e14b50]"
            >
              {copiedLink ? (
                <Check aria-hidden="true" className="h-4 w-4" />
              ) : (
                <Copy aria-hidden="true" className="h-4 w-4" />
              )}
              {copiedLink ? 'Invite Link Copied!' : 'Copy Shareable Invite Link'}
            </button>
            <span className="sr-only" role="status" aria-live="polite">
              {copiedLink ? 'Invite link copied to clipboard.' : copiedCode ? 'Join code copied.' : ''}
            </span>
          </div>
        </div>

        {!isClosed && isAdmin ? (
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white">
              <UserPlus className="h-4 w-4 text-[#FF5A5F]" />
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
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="e.g. 5678"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs tracking-widest text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <button
                type="submit"
                disabled={adding}
                className="w-full rounded-lg bg-[#1A2340] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#26335c] disabled:opacity-50 dark:bg-[#FF5A5F] dark:hover:bg-[#e14b50]"
              >
                {adding ? 'Adding Member...' : 'Add Member to Trip'}
              </button>
            </form>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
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

      {/* Mark Member Left Modal */}
      <ModalDialog
        open={Boolean(leavingMember)}
        onClose={() => setLeavingMember(null)}
        titleId="leave-member-modal-title"
        maxWidthClassName="max-w-md"
      >
        {leavingMember && (
          <>
            <h3
              id="leave-member-modal-title"
              className="text-base font-bold text-slate-900 dark:text-white"
            >
              Mark {leavingMember.name} as Left
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {leavingMember.name} will remain in historical splits before this timestamp,
              but will automatically be excluded from expenses dated after leaving.
            </p>
            <form onSubmit={confirmMarkLeft} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="leave-datetime-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Departure Date &amp; Time
                </label>
                <input
                  id="leave-datetime-input"
                  type="datetime-local"
                  required
                  value={leaveLocal}
                  onChange={(e) => setLeaveLocal(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLeavingMember(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  Confirm Left
                </button>
              </div>
            </form>
          </>
        )}
      </ModalDialog>
    </div>
  );
});
