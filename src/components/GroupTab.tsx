'use client';

import { useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Link2,
  UserCheck,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import type { Member, MemberRole, Trip } from '@/lib/types';

interface GroupTabProps {
  trip: Trip;
  members: Member[];
  actingMember: Member | null;
  onSelectActingMember: (memberId: string) => void;
  onJoinTrip: (payload: {
    name: string;
    joinedAtIso: string;
    upiId?: string;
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

export function GroupTab({
  trip,
  members,
  actingMember,
  onSelectActingMember,
  onJoinTrip,
  onUpdateMember,
}: GroupTabProps) {
  const isAdmin = actingMember?.role === 'admin';
  const isClosed = trip.status === 'closed';

  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Add / Join member form
  const [newName, setNewName] = useState('');
  const [newUpi, setNewUpi] = useState('');
  const [joinLocal, setJoinLocal] = useState(toDatetimeLocal(new Date().toISOString()));
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Mark Left modal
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

  async function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) {
      setErr('Enter member name.');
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
      });
      setNewName('');
      setNewUpi('');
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
      {/* Left: Member Roster & Role / Lifecycle Controls */}
      <div className="space-y-4 lg:col-span-7">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Trip Members ({members.length})
              </h2>
              <p className="text-xs text-slate-500">
                Join &amp; exit timestamps govern default expense splitting. Click &ldquo;Act as&rdquo;
                to test permissions from any member&apos;s perspective.
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {members.map((m) => {
              const isActing = actingMember?.id === m.id;
              return (
                <div
                  key={m.id}
                  className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                >
                  <div className="flex items-start gap-3">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white shadow-sm"
                      style={{ backgroundColor: m.avatar_color }}
                    >
                      {m.name.slice(0, 1).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-900">{m.name}</span>
                        {m.role === 'admin' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                            <Crown className="h-3 w-3" /> Trip Admin
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            Member
                          </span>
                        )}
                        {m.status === 'left' ? (
                          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                            Left Trip
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                            Active
                          </span>
                        )}
                        {isActing && (
                          <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                            You
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                        <span>
                          Joined:{' '}
                          <strong className="font-medium text-slate-700">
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
                            <strong className="font-medium text-rose-700">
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
                          <span className="font-mono text-[11px] text-slate-500">
                            UPI: {m.upi_id}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isActing && (
                      <button
                        type="button"
                        onClick={() => onSelectActingMember(m.id)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Act as {m.name}
                      </button>
                    )}

                    {isAdmin && !isClosed && (
                      <>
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
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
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
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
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
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            <UserCheck className="h-3 w-3" /> Reactivate
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right: Share Invite & Join Trip Mid-Way */}
      <div className="space-y-4 lg:col-span-5">
        <div className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-50/70 p-5 shadow-sm">
          <div className="flex items-center gap-2 text-blue-900">
            <Link2 className="h-4 w-4" />
            <h3 className="text-sm font-bold">Invite Collaborators</h3>
          </div>
          <p className="mt-1 text-xs text-blue-800/80">
            Anyone with this link or join code can open the shared trip and join mid-way.
          </p>

          <div className="mt-3 space-y-2">
            <div className="flex items-center justify-between rounded-xl border border-blue-200 bg-white px-3.5 py-2.5">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Join Code
                </div>
                <div className="font-mono text-base font-extrabold tracking-widest text-slate-900">
                  {trip.join_code}
                </div>
              </div>
              <button
                type="button"
                onClick={copyJoinCode}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCode ? 'Copied' : 'Copy Code'}
              </button>
            </div>

            <button
              type="button"
              onClick={copyInviteLink}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              {copiedLink ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copiedLink ? 'Invite Link Copied!' : 'Copy Shareable Invite Link'}
            </button>
          </div>
        </div>

        {!isClosed && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-slate-900">
              <UserPlus className="h-4 w-4 text-blue-600" />
              <h3 className="text-sm font-bold">Add / Join Member Mid-Trip</h3>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Records the exact join date/time so earlier expenses aren&apos;t charged to
              late joiners by default.
            </p>

            <form onSubmit={handleJoinSubmit} className="mt-3 space-y-3">
              {err && (
                <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {err}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Member Name *
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Priya, Kabir..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Join Date &amp; Time
                </label>
                <input
                  type="datetime-local"
                  value={joinLocal}
                  onChange={(e) => setJoinLocal(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  UPI ID (Optional, for quick settlements)
                </label>
                <input
                  type="text"
                  value={newUpi}
                  onChange={(e) => setNewUpi(e.target.value)}
                  placeholder="e.g. name@okaxis"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={adding}
                className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
              >
                {adding ? 'Adding Member...' : 'Add / Join Trip'}
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Mark Member Left Modal */}
      {leavingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Mark {leavingMember.name} as Left
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {leavingMember.name} will remain in historical splits before this timestamp,
              but will automatically be excluded from expenses dated after leaving.
            </p>
            <form onSubmit={confirmMarkLeft} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Departure Date &amp; Time
                </label>
                <input
                  type="datetime-local"
                  required
                  value={leaveLocal}
                  onChange={(e) => setLeaveLocal(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLeavingMember(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  Confirm Left
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
