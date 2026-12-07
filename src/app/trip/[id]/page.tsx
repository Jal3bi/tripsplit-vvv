'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  BarChart3,
  Check,
  Compass,
  Copy,
  Receipt,
  RefreshCw,
  RotateCcw,
  Route,
  Scale,
  Users,
  Wifi,
} from 'lucide-react';
import { BalancesTab } from '@/components/BalancesTab';
import { ExpensesTab } from '@/components/ExpensesTab';
import { GroupTab } from '@/components/GroupTab';
import { RouteTab } from '@/components/RouteTab';
import { SettlementTab } from '@/components/SettlementTab';
import { isSupabaseConfigured } from '@/lib/supabase';
import {
  addMemberToTrip,
  addOrUpdateExpense,
  deleteExpense,
  deleteStop,
  fetchTripBundle,
  recordSettlementPayment,
  reorderStops,
  resetDemoTrip,
  setTripClosedStatus,
  subscribeToTripUpdates,
  updateLegTravelMode,
  updateMemberStatus,
  upsertStop,
} from '@/lib/trip-repository';
import { analyzeTrip, formatMoney } from '@/lib/tripsplit-engine';
import type { Member, TripBundle } from '@/lib/types';

type TabKey = 'route' | 'expenses' | 'balances' | 'group' | 'settlement';

export default function TripWorkspacePage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const tripId = params.id;
  const joinCodeParam = searchParams.get('join');

  const [bundle, setBundle] = useState<TripBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('route');
  const [actingMemberId, setActingMemberId] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Invite onboarding prompt when arriving via ?join=CODE without saved identity
  const [joinPromptOpen, setJoinPromptOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestUpi, setGuestUpi] = useState('');
  const [joiningGuest, setJoiningGuest] = useState(false);

  const loadBundle = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const data = await fetchTripBundle(tripId);
        if (!data) {
          setError('Trip not found. Check the link or join code.');
          return;
        }
        setBundle(data);
        setError(null);

        if (typeof window !== 'undefined') {
          const savedActor = window.localStorage.getItem(`tripsplit_actor_${tripId}`);
          if (savedActor && data.members.some((m) => m.id === savedActor)) {
            setActingMemberId(savedActor);
          } else {
            setActingMemberId(data.members[0]?.id ?? null);
            if (joinCodeParam && !savedActor) {
              setJoinPromptOpen(true);
            }
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load trip');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [tripId, joinCodeParam]
  );

  useEffect(() => {
    loadBundle(false);
  }, [loadBundle]);

  useEffect(() => {
    const unsubscribe = subscribeToTripUpdates(tripId, () => {
      loadBundle(true);
      setSyncNotice('Synced live update from collaborator');
      setTimeout(() => setSyncNotice(null), 3000);
    });
    return unsubscribe;
  }, [tripId, loadBundle]);

  const actingMember: Member | null = useMemo(() => {
    if (!bundle) return null;
    return (
      bundle.members.find((m) => m.id === actingMemberId) ?? bundle.members[0] ?? null
    );
  }, [bundle, actingMemberId]);

  const analysis = useMemo(() => {
    if (!bundle) return null;
    return analyzeTrip(bundle.trip, bundle.members, bundle.expenses);
  }, [bundle]);

  function selectActor(memberId: string) {
    setActingMemberId(memberId);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(`tripsplit_actor_${tripId}`, memberId);
    }
  }

  async function handleGuestJoin(e: React.FormEvent) {
    e.preventDefault();
    if (!guestName.trim() || !bundle) return;
    setJoiningGuest(true);
    try {
      const created = await addMemberToTrip({
        tripId: bundle.trip.id,
        name: guestName.trim(),
        joinedAtIso: new Date().toISOString(),
        upiId: guestUpi.trim() || undefined,
        existingCount: bundle.members.length,
      });
      selectActor(created.id);
      setJoinPromptOpen(false);
      await loadBundle(true);
    } finally {
      setJoiningGuest(false);
    }
  }

  function copyShareLink() {
    if (!bundle || typeof window === 'undefined') return;
    const url = `${window.location.origin}/trip/${bundle.trip.id}?join=${bundle.trip.join_code}`;
    navigator.clipboard.writeText(url);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  }

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6">
        <Compass className="h-10 w-10 animate-spin text-blue-600" />
        <p className="mt-3 text-sm font-semibold text-slate-700">
          Loading collaborative trip workspace...
        </p>
      </div>
    );
  }

  if (error || !bundle || !analysis) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">Unable to Open Trip</h1>
          <p className="mt-2 text-xs text-slate-500">{error ?? 'Trip missing'}</p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Home
          </Link>
        </div>
      </div>
    );
  }

  const { trip, members, stops, expenses, settlements } = bundle;
  const mySummary = analysis.memberSummaries.find(
    (s) => s.member.id === actingMember?.id
  );

  const tabs: Array<{ key: TabKey; label: string; icon: typeof Route; badge?: string }> =
    [
      {
        key: 'route',
        label: 'Route & Map',
        icon: Route,
        badge: String(stops.length),
      },
      {
        key: 'expenses',
        label: 'Expenses',
        icon: Receipt,
        badge: String(expenses.length),
      },
      {
        key: 'balances',
        label: 'Balances',
        icon: Scale,
      },
      {
        key: 'group',
        label: 'Group',
        icon: Users,
        badge: String(members.length),
      },
      {
        key: 'settlement',
        label: 'Settlement',
        icon: BarChart3,
      },
    ];

  return (
    <div className="min-h-screen bg-slate-50 pb-20 sm:pb-10">
      {/* Persistent Top Workspace Header */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link
                href="/"
                className="rounded-xl border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                title="Back to all trips"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base font-extrabold text-slate-900 sm:text-lg">
                    {trip.name}
                  </h1>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      trip.status === 'closed'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-blue-100 text-blue-800'
                    }`}
                  >
                    {trip.status === 'closed' ? 'Closed & Settled' : 'Active Trip'}
                  </span>
                  <span className="hidden rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600 sm:inline-block">
                    #{trip.join_code}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  {trip.origin} → {trip.destination} · {trip.start_date} to {trip.end_date}{' '}
                  ({trip.base_currency})
                </p>
              </div>
            </div>

            {/* Collaboration Bar */}
            <div className="flex flex-wrap items-center gap-2">
              {syncNotice && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                  <Wifi className="h-3 w-3" /> {syncNotice}
                </span>
              )}

              <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
                <span className="text-slate-500">Acting as:</span>
                <select
                  aria-label="Acting member identity"
                  value={actingMember?.id ?? ''}
                  onChange={(e) => selectActor(e.target.value)}
                  className="bg-transparent font-bold text-slate-900 outline-none"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role === 'admin' ? 'Admin' : 'Member'})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={copyShareLink}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {copiedInvite ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">
                  {copiedInvite ? 'Copied Link!' : 'Invite Link'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => loadBundle(true)}
                title={
                  isSupabaseConfigured()
                    ? 'Synced via Supabase Realtime (click to force refresh)'
                    : 'Refresh trip data'
                }
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-blue-600' : ''}`}
                />
              </button>

              {trip.is_demo && (
                <button
                  type="button"
                  onClick={async () => {
                    const fresh = await resetDemoTrip();
                    setBundle(fresh);
                    if (fresh.members[0]) selectActor(fresh.members[0].id);
                  }}
                  title="Reset Rajasthan Demo Trip to initial state"
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3 w-3" /> Reset Demo
                </button>
              )}
            </div>
          </div>

          {/* KPI Strip + Desktop Tab Navigation */}
          <div className="mt-3 flex flex-col justify-between gap-3 border-t border-slate-100 pt-3 sm:flex-row sm:items-center">
            <nav className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      active
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                    {tab.badge && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-200/70 text-slate-700'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-4 text-xs">
              <div>
                <span className="text-slate-400">Total: </span>
                <strong className="font-mono font-extrabold text-slate-900 tabular-nums">
                  {formatMoney(analysis.totalCostCents, trip.base_currency)}
                </strong>
              </div>
              {mySummary && (
                <div>
                  <span className="text-slate-400">{mySummary.member.name}&apos;s Net: </span>
                  <strong
                    className={`font-mono font-extrabold tabular-nums ${
                      mySummary.netBalanceCents > 0
                        ? 'text-emerald-600'
                        : mySummary.netBalanceCents < 0
                          ? 'text-rose-600'
                          : 'text-slate-700'
                    }`}
                  >
                    {mySummary.netBalanceCents > 0 ? '+' : ''}
                    {formatMoney(mySummary.netBalanceCents, trip.base_currency)}
                  </strong>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Tab Content */}
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {activeTab === 'route' && (
          <RouteTab
            stops={stops}
            isClosed={trip.status === 'closed'}
            onSaveStop={async (payload) => {
              await upsertStop({
                tripId: trip.id,
                ...payload,
                existingStops: stops,
              });
              await loadBundle(true);
            }}
            onChangeLegMode={async (stopId, travelMode) => {
              await updateLegTravelMode({ tripId: trip.id, stopId, travelMode });
              await loadBundle(true);
            }}
            onReorderStops={async (orderedStopIds) => {
              await reorderStops({ tripId: trip.id, orderedStopIds });
              await loadBundle(true);
            }}
            onDeleteStop={async (stopId) => {
              await deleteStop(trip.id, stopId);
              await loadBundle(true);
            }}
          />
        )}

        {activeTab === 'expenses' && (
          <ExpensesTab
            trip={trip}
            members={members}
            expenses={expenses}
            actingMember={actingMember}
            onSaveExpense={async (payload) => {
              await addOrUpdateExpense({
                tripId: trip.id,
                ...payload,
                createdByMemberId: actingMember?.id ?? null,
              });
              await loadBundle(true);
            }}
            onDeleteExpense={async (expenseId) => {
              await deleteExpense(trip.id, expenseId);
              await loadBundle(true);
            }}
          />
        )}

        {activeTab === 'balances' && (
          <BalancesTab trip={trip} members={members} analysis={analysis} />
        )}

        {activeTab === 'group' && (
          <GroupTab
            trip={trip}
            members={members}
            actingMember={actingMember}
            onSelectActingMember={selectActor}
            onJoinTrip={async (payload) => {
              const created = await addMemberToTrip({
                tripId: trip.id,
                name: payload.name,
                joinedAtIso: payload.joinedAtIso,
                upiId: payload.upiId,
                existingCount: members.length,
              });
              selectActor(created.id);
              await loadBundle(true);
            }}
            onUpdateMember={async (payload) => {
              await updateMemberStatus({ tripId: trip.id, ...payload });
              await loadBundle(true);
            }}
          />
        )}

        {activeTab === 'settlement' && (
          <SettlementTab
            trip={trip}
            members={members}
            expenses={expenses}
            settlements={settlements}
            analysis={analysis}
            actingMember={actingMember}
            onToggleTripStatus={async (nextStatus) => {
              await setTripClosedStatus(trip.id, nextStatus);
              await loadBundle(true);
            }}
            onRecordPayment={async (payload) => {
              await recordSettlementPayment({ tripId: trip.id, ...payload });
              await loadBundle(true);
            }}
          />
        )}
      </main>

      {/* Invite Onboarding Modal (?join=CODE) */}
      {joinPromptOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              Join &ldquo;{trip.name}&rdquo;
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              You opened a shared invite link. Enter your name to join now (your join time
              will be recorded so earlier expenses aren&apos;t split on you), or continue
              viewing as an existing member.
            </p>

            <form onSubmit={handleGuestJoin} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Your Name *
                </label>
                <input
                  type="text"
                  required
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="e.g. Neha"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  UPI ID (Optional)
                </label>
                <input
                  type="text"
                  value={guestUpi}
                  onChange={(e) => setGuestUpi(e.target.value)}
                  placeholder="e.g. neha@okhdfcbank"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-blue-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setJoinPromptOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Just View / Pick Existing
                </button>
                <button
                  type="submit"
                  disabled={joiningGuest}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {joiningGuest ? 'Joining...' : 'Join Trip Now'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
