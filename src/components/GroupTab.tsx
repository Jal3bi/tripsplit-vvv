'use client';

import { memo, useState } from 'react';
import { Crown, UserCheck, UserMinus } from 'lucide-react';
import { formatDateTime, toDatetimeLocalInput } from '@/lib/format';
import type { Member, MemberRole, Trip } from '@/lib/types';
import { InviteAndAddMemberPanel } from './trip/InviteAndAddMemberPanel';
import { Modal } from './ui/Modal';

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

export const GroupTab = memo(function GroupTab({
  trip,
  members,
  actingMember,
  onJoinTrip,
  onUpdateMember,
}: GroupTabProps) {
  const isAdmin = actingMember?.role === 'admin';
  const isClosed = trip.status === 'closed';

  const [leavingMember, setLeavingMember] = useState<Member | null>(null);
  const [leaveLocal, setLeaveLocal] = useState(
    toDatetimeLocalInput(new Date().toISOString())
  );

  async function confirmMarkLeft(e: React.FormEvent) {
    e.preventDefault();
    if (!leavingMember) return;
    await onUpdateMember({
      memberId: leavingMember.id,
      status: 'left',
      leftAtIso: leaveLocal
        ? new Date(leaveLocal).toISOString()
        : new Date().toISOString(),
    });
    setLeavingMember(null);
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-7">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Trip Members ({members.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Join &amp; exit timestamps govern default expense splitting. Only the Trip
              Admin can manage roles or mark members as left.
            </p>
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
                      aria-hidden="true"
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
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-brand-navy dark:bg-indigo-950/70 dark:text-indigo-300">
                            <Crown
                              aria-hidden="true"
                              className="h-3 w-3 text-brand-orange"
                            />{' '}
                            Trip Admin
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
                          <span className="rounded-full bg-brand-navy px-2 py-0.5 text-[10px] font-semibold text-white dark:bg-brand-coral">
                            You
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>
                          Joined:{' '}
                          <strong className="font-medium text-slate-700 dark:text-slate-300">
                            {formatDateTime(m.joined_at)}
                          </strong>
                        </span>
                        {m.left_at && (
                          <span>
                            Left:{' '}
                            <strong className="font-medium text-rose-600 dark:text-rose-400">
                              {formatDateTime(m.left_at)}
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
                            setLeaveLocal(toDatetimeLocalInput(new Date().toISOString()));
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
                        >
                          <UserMinus aria-hidden="true" className="h-3 w-3" /> Mark Left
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
                          <UserCheck aria-hidden="true" className="h-3 w-3" /> Reactivate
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

      <InviteAndAddMemberPanel
        trip={trip}
        isAdmin={isAdmin}
        isClosed={isClosed}
        onJoinTrip={onJoinTrip}
      />

      <Modal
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
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
      </Modal>
    </div>
  );
});
