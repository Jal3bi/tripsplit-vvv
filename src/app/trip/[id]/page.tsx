'use client';

import { useCallback, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  BarChart3,
  Check,
  Compass,
  Copy,
  KeyRound,
  LogOut,
  Receipt,
  RefreshCw,
  RotateCcw,
  Route,
  Scale,
  Sparkles,
  UserCheck,
  Users,
  Wifi,
} from 'lucide-react';
import { ModalDialog } from '@/components/ModalDialog';
import { RouteTab } from '@/components/RouteTab';
import { ThemeToggle } from '@/components/ThemeProvider';
import { TripSplitLogo } from '@/components/TripSplitLogo';
import { useTripBundle } from '@/hooks/useTripBundle';
import { isSupabaseConfigured } from '@/lib/supabase';
import {
  addMemberToTrip,
  addOrUpdateExpense,
  deleteExpense,
  deleteStop,
  recordSettlementPayment,
  reorderStops,
  resetDemoTrip,
  setTripClosedStatus,
  toggleMemberSkipStop,
  updateLegTravelMode,
  updateMemberStatus,
  updateTripBudget,
  upsertStop,
  verifyMemberSeatPin,
} from '@/lib/trip-repository';
import {
  CATEGORY_REACTIONS,
  formatMoney,
  getMemberGreeting,
} from '@/lib/tripsplit-engine';
import type { Member } from '@/lib/types';

function TabLoadingFallback({ label }: { label: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
      Loading {label}...
    </div>
  );
}

const ExpensesTab = dynamic(
  () => import('@/components/ExpensesTab').then((mod) => mod.ExpensesTab),
  { loading: () => <TabLoadingFallback label="expenses" /> }
);
const BalancesTab = dynamic(
  () => import('@/components/BalancesTab').then((mod) => mod.BalancesTab),
  { loading: () => <TabLoadingFallback label="balances" /> }
);
const GroupTab = dynamic(
  () => import('@/components/GroupTab').then((mod) => mod.GroupTab),
  { loading: () => <TabLoadingFallback label="group roster" /> }
);
const SettlementTab = dynamic(
  () => import('@/components/SettlementTab').then((mod) => mod.SettlementTab),
  { loading: () => <TabLoadingFallback label="analytics and settlement" /> }
);

type TabKey = 'route' | 'expenses' | 'balances' | 'group' | 'settlement';
type AuthTab = 'join' | 'signin';

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 15_000;

export default function TripWorkspacePage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const tripId = params.id;
  const joinCodeParam = searchParams.get('join');

  const [activeTab, setActiveTab] = useState<TabKey>('route');
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Seat Auth / Onboarding Modal
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authTab, setAuthTab] = useState<AuthTab>('join');
  const [guestName, setGuestName] = useState('');
  const [guestUpi, setGuestUpi] = useState('');
  const [guestPin, setGuestPin] = useState('');
  const [claimMemberId, setClaimMemberId] = useState('');
  const [claimPin, setClaimPin] = useState('');
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [joiningGuest, setJoiningGuest] = useState(false);
  const [claimingSeat, setClaimingSeat] = useState(false);
  const [failedPinCount, setFailedPinCount] = useState(0);
  const [pinLockedUntil, setPinLockedUntil] = useState<number>(0);

  const tabButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const showToast = useCallback((msg: string) => {
    setActionToast(msg);
    setTimeout(() => {
      setActionToast((curr) => (curr === msg ? null : curr));
    }, 3600);
  }, []);

  const handleRequireAuth = useCallback((members: Member[]) => {
    setClaimMemberId(members[0]?.id ?? '');
    setAuthModalOpen(true);
  }, []);

  const {
    bundle,
    setBundle,
    loading,
    refreshing,
    error,
    syncNotice,
    actingMember,
    analysis,
    loadBundle,
    signIntoSeat: saveSeatSession,
    clearActorSession,
  } = useTripBundle(tripId, joinCodeParam, {
    onRequireAuth: handleRequireAuth,
  });

  function signIntoSeat(memberId: string, memberName?: string) {
    saveSeatSession(memberId);
    if (typeof window !== 'undefined') {
      const resolvedName =
        memberName ?? bundle?.members.find((m) => m.id === memberId)?.name;
      if (resolvedName) {
        window.localStorage.setItem('tripsplit_user_name', resolvedName);
      }
    }
  }

  function signOutSeat() {
    clearActorSession();
    if (bundle) {
      setClaimMemberId(bundle.members[0]?.id ?? '');
    }
    setClaimPin('');
    setAuthErr(null);
    setAuthTab(bundle?.trip.is_demo ? 'signin' : 'join');
    setAuthModalOpen(true);
  }

  async function handleGuestJoin(e: React.FormEvent) {
    e.preventDefault();
    if (!guestName.trim() || !bundle) return;
    if (!bundle.trip.is_demo && !/^\d{4}$/.test(guestPin.trim())) {
      setAuthErr('Please choose a 4-digit personal PIN to protect your member seat.');
      return;
    }
    setJoiningGuest(true);
    setAuthErr(null);
    try {
      const created = await addMemberToTrip({
        tripId: bundle.trip.id,
        name: guestName.trim(),
        joinedAtIso: new Date().toISOString(),
        upiId: guestUpi.trim() || undefined,
        passcode: guestPin.trim() || undefined,
        existingCount: bundle.members.length,
        actorName: guestName.trim(),
      });
      signIntoSeat(created.id, created.name);
      setGuestName('');
      setGuestUpi('');
      setGuestPin('');
      setAuthModalOpen(false);
      showToast(`Welcome aboard, ${created.name}!`);
      await loadBundle(true);
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Unable to join trip');
    } finally {
      setJoiningGuest(false);
    }
  }

  async function handleClaimSeat(e: React.FormEvent) {
    e.preventDefault();
    if (!bundle || !claimMemberId) return;
    const target = bundle.members.find((m) => m.id === claimMemberId);
    if (!target) {
      setAuthErr('Selected member not found.');
      return;
    }

    const requiresPin =
      !bundle.trip.is_demo && (target.has_pin || Boolean(target.passcode));
    if (requiresPin) {
      if (Date.now() < pinLockedUntil) {
        const secsLeft = Math.ceil((pinLockedUntil - Date.now()) / 1000);
        setAuthErr(`Too many failed PIN attempts. Wait ${secsLeft}s before trying again.`);
        return;
      }
      if (!/^\d{4}$/.test(claimPin.trim())) {
        setAuthErr('Enter your 4-digit PIN.');
        return;
      }
      setClaimingSeat(true);
      setAuthErr(null);
      try {
        const ok = await verifyMemberSeatPin(bundle.trip.id, target.id, claimPin.trim());
        if (!ok) {
          const nextFails = failedPinCount + 1;
          setFailedPinCount(nextFails);
          if (nextFails >= MAX_PIN_ATTEMPTS) {
            setPinLockedUntil(Date.now() + PIN_LOCKOUT_MS);
            setFailedPinCount(0);
            setAuthErr(
              `Too many incorrect PIN attempts for ${target.name}. Wait 15s and try again.`
            );
          } else {
            setAuthErr(`Incorrect 4-digit PIN for ${target.name}.`);
          }
          return;
        }
        setFailedPinCount(0);
        setPinLockedUntil(0);
      } catch (err) {
        setAuthErr(err instanceof Error ? err.message : 'Unable to verify PIN');
        return;
      } finally {
        setClaimingSeat(false);
      }
    }

    setAuthErr(null);
    setClaimPin('');
    signIntoSeat(target.id, target.name);
    setAuthModalOpen(false);
    showToast(`Hello, ${target.name}!`);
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
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF9F6] p-6 dark:bg-slate-950">
        <Compass className="h-10 w-10 animate-spin text-[#FF5A5F]" />
        <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-300">
          Loading collaborative trip workspace...
        </p>
      </div>
    );
  }

  if (error || !bundle || !analysis) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF9F6] p-6 text-center dark:bg-slate-950">
        <div className="max-w-md rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Unable to Open Trip
          </h1>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {error ?? 'Trip missing'}
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#1A2340] px-4 py-2 text-xs font-semibold text-white hover:bg-[#26335c] dark:bg-[#FF5A5F]"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Home
          </Link>
        </div>
      </div>
    );
  }

  const { trip, members, stops, expenses, settlements } = bundle;
  const isReadOnlyGuest = !actingMember;
  const mySummary = actingMember
    ? analysis.memberSummaries.find((s) => s.member.id === actingMember.id)
    : undefined;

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
        label: 'Analysis & Settle',
        icon: BarChart3,
      },
    ];

  return (
    <div className="min-h-screen bg-[#FAF9F6] pb-20 sm:pb-10 dark:bg-slate-950">
      {/* Top Workspace Header (scrolls naturally on mobile for full viewing space; sticky on md+) */}
      <header className="no-print z-30 border-b border-slate-200 bg-[#FAF9F6] md:sticky md:top-0 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-6xl px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link
                href="/"
                aria-label="Back to home page"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                title="Back to all trips"
              >
                <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
                <TripSplitLogo size="sm" showWordmark={false} />
              </Link>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-lg font-bold text-[#1A2340] sm:text-xl dark:text-white">
                    {trip.name}
                  </h1>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      trip.status === 'closed'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                        : 'bg-rose-50 text-[#FF5A5F] dark:bg-rose-950/60 dark:text-rose-300'
                    }`}
                  >
                    {trip.status === 'closed' ? 'Closed & Settled' : 'Active Trip'}
                  </span>
                  <span className="hidden rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600 sm:inline-block dark:bg-slate-800 dark:text-slate-300">
                    #{trip.join_code}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {trip.origin} → {trip.destination} · {trip.start_date} to {trip.end_date}{' '}
                  ({trip.base_currency})
                </p>
              </div>
            </div>

            {/* Locked Member Session Pill (No cross-member impersonation dropdown) */}
            <div className="flex flex-wrap items-center gap-2">
              {syncNotice && (
                <span
                  role="status"
                  aria-live="polite"
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                >
                  <Wifi aria-hidden="true" className="h-3 w-3" /> {syncNotice}
                </span>
              )}

              {actingMember ? (
                <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800">
                  <span
                    aria-hidden="true"
                    className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white"
                    style={{ backgroundColor: actingMember.avatar_color }}
                  >
                    {actingMember.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="font-bold text-[#1A2340] dark:text-white">
                    {actingMember.name}
                  </span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                    {actingMember.role === 'admin' ? 'Admin' : 'Member'}
                  </span>
                  <button
                    type="button"
                    onClick={signOutSeat}
                    title="Sign out of this seat / Join as another member"
                    aria-label={`Sign out of ${actingMember.name}'s seat`}
                    className="ml-0.5 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-white"
                  >
                    <LogOut aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('join');
                    setAuthErr(null);
                    setAuthModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF5A5F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#e14b50]"
                >
                  <UserCheck aria-hidden="true" className="h-3.5 w-3.5" /> Join / Sign In
                </button>
              )}

              <button
                type="button"
                onClick={copyShareLink}
                aria-label="Copy shareable invite link"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {copiedInvite ? (
                  <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">
                  {copiedInvite ? 'Copied Link!' : 'Invite Link'}
                </span>
              </button>
              <span className="sr-only" role="status" aria-live="polite">
                {copiedInvite ? 'Invite link copied to clipboard.' : ''}
              </span>

              <ThemeToggle compact />

              <button
                type="button"
                onClick={() => loadBundle(true)}
                aria-label="Refresh trip data"
                title={
                  isSupabaseConfigured()
                    ? 'Synced via Supabase Realtime (click to force refresh)'
                    : 'Refresh trip data'
                }
                className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-[#FF5A5F]' : ''}`}
                />
              </button>

              {trip.is_demo && (
                <button
                  type="button"
                  onClick={async () => {
                    const fresh = await resetDemoTrip();
                    setBundle(fresh);
                    if (fresh.members[0]) signIntoSeat(fresh.members[0].id);
                  }}
                  aria-label="Reset Rajasthan Demo Trip to initial state"
                  title="Reset Rajasthan Demo Trip to initial state"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  <RotateCcw aria-hidden="true" className="h-3 w-3" /> Reset Demo
                </button>
              )}
            </div>
          </div>

          {/* KPI Strip + Tab Navigation */}
          <div className="mt-3 flex flex-col justify-between gap-2.5 border-t border-slate-200/80 pt-2.5 sm:flex-row sm:items-center dark:border-slate-800">
            <nav
              role="tablist"
              aria-label="Trip sections"
              className="flex flex-nowrap items-center gap-1 overflow-x-auto [scrollbar-width:none] sm:flex-wrap [&::-webkit-scrollbar]:hidden"
            >
              {tabs.map((tab, idx) => {
                const Icon = tab.icon;
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    ref={(el) => {
                      tabButtonRefs.current[idx] = el;
                    }}
                    id={`tab-${tab.key}`}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    aria-controls={`panel-${tab.key}`}
                    tabIndex={active ? 0 : -1}
                    onClick={() => setActiveTab(tab.key)}
                    onKeyDown={(e) => {
                      let nextIdx: number | null = null;
                      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
                      else if (e.key === 'ArrowLeft')
                        nextIdx = (idx - 1 + tabs.length) % tabs.length;
                      else if (e.key === 'Home') nextIdx = 0;
                      else if (e.key === 'End') nextIdx = tabs.length - 1;
                      if (nextIdx !== null) {
                        e.preventDefault();
                        setActiveTab(tabs[nextIdx].key);
                        tabButtonRefs.current[nextIdx]?.focus();
                      }
                    }}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                      active
                        ? 'bg-[#1A2340] text-white dark:bg-[#FF5A5F]'
                        : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                    }`}
                  >
                    <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                    {tab.label}
                    {tab.badge && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-200/70 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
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
                <strong className="font-mono font-extrabold text-[#1A2340] tabular-nums dark:text-white">
                  {formatMoney(analysis.totalCostCents, trip.base_currency)}
                </strong>
              </div>
              {mySummary && (
                <div>
                  <span className="text-slate-400">{mySummary.member.name}&apos;s Net: </span>
                  <strong
                    className={`font-mono font-extrabold tabular-nums ${
                      mySummary.netBalanceCents > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : mySummary.netBalanceCents < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-700 dark:text-slate-300'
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

      {/* Guest Read-Only Banner */}
      {isReadOnlyGuest && (
        <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-orange-200 bg-orange-50 px-4 py-2.5 text-xs text-orange-900 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-200">
            <span>
              Viewing as <strong>Guest (Read-Only)</strong>. Join the trip or sign into your
              member seat to add stops or log expenses.
            </span>
            <button
              type="button"
              onClick={() => {
                setAuthTab('join');
                setAuthErr(null);
                setAuthModalOpen(true);
              }}
              className="font-bold text-[#FF5A5F] hover:underline"
            >
              Join / Sign In →
            </button>
          </div>
        </div>
      )}

      {/* Personal Greeting Strip */}
      {actingMember && mySummary && (
        <div className="no-print mx-auto max-w-6xl px-4 pt-5 sm:px-6">
          {(() => {
            const greeting = getMemberGreeting(
              actingMember,
              mySummary.netBalanceCents,
              trip.base_currency
            );
            return (
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-display text-xl font-bold text-[#1A2340] dark:text-white">
                    {greeting.headline}
                  </span>
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {greeting.subline}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-slate-400">
                  {trip.origin} → {trip.destination}
                </span>
              </div>
            );
          })()}
        </div>
      )}

      {/* Tab Content */}
      <main
        id={`panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`tab-${activeTab}`}
        className="mx-auto max-w-6xl px-4 py-6 sm:px-6"
      >
        {activeTab === 'route' && (
          <RouteTab
            stops={stops}
            members={members}
            actingMember={actingMember}
            isClosed={trip.status === 'closed' || isReadOnlyGuest}
            onSaveStop={async (payload) => {
              await upsertStop({
                tripId: trip.id,
                ...payload,
                existingStops: stops,
                actorName: actingMember?.name,
              });
              showToast(
                payload.stopId
                  ? `Updated "${payload.name}" on the route.`
                  : `Added "${payload.name}" to your route.`
              );
              await loadBundle(true);
            }}
            onChangeLegMode={async (stopId, travelMode) => {
              await updateLegTravelMode({ tripId: trip.id, stopId, travelMode });
              showToast('Travel mode updated.');
              await loadBundle(true);
            }}
            onToggleSkipStop={async (stop) => {
              if (!actingMember) return;
              const currentlySkipped = Boolean(
                stop.skipped_member_ids?.includes(actingMember.id)
              );
              await toggleMemberSkipStop({
                tripId: trip.id,
                stopId: stop.id,
                stopName: stop.name,
                memberId: actingMember.id,
                memberName: actingMember.name,
                currentlySkipped,
                existingSkippedIds: stop.skipped_member_ids ?? [],
              });
              showToast(
                currentlySkipped
                  ? `Rejoined ${stop.name}!`
                  : `Marked skipping ${stop.name}.`
              );
              await loadBundle(true);
            }}
            onReorderStops={async (orderedStopIds) => {
              await reorderStops({ tripId: trip.id, orderedStopIds });
              await loadBundle(true);
            }}
            onDeleteStop={async (stopId) => {
              const target = stops.find((s) => s.id === stopId);
              await deleteStop(trip.id, stopId, target?.name, actingMember?.name);
              showToast(`Removed "${target?.name ?? 'stop'}" from route.`);
              await loadBundle(true);
            }}
          />
        )}

        {activeTab === 'expenses' && (
          <ExpensesTab
            trip={trip}
            members={members}
            stops={stops}
            expenses={expenses}
            actingMember={actingMember}
            onSaveExpense={async (payload) => {
              await addOrUpdateExpense({
                tripId: trip.id,
                ...payload,
                createdByMemberId: actingMember?.id ?? null,
                actorName: actingMember?.name,
                currencyCode: trip.base_currency,
              });
              showToast(
                payload.expenseId
                  ? `Updated "${payload.title}".`
                  : CATEGORY_REACTIONS[payload.category].savedToast
              );
              await loadBundle(true);
            }}
            onDeleteExpense={async (exp) => {
              await deleteExpense(
                trip.id,
                exp.id,
                exp.title,
                exp.amount_cents,
                trip.base_currency,
                actingMember?.name
              );
              showToast(`Deleted "${exp.title}".`);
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
            onJoinTrip={async (payload) => {
              await addMemberToTrip({
                tripId: trip.id,
                name: payload.name,
                joinedAtIso: payload.joinedAtIso,
                upiId: payload.upiId,
                passcode: payload.passcode,
                existingCount: members.length,
                actorName: actingMember?.name,
              });
              showToast(`Added ${payload.name} to the trip!`);
              await loadBundle(true);
            }}
            onUpdateMember={async (payload) => {
              const target = members.find((m) => m.id === payload.memberId);
              await updateMemberStatus({
                tripId: trip.id,
                ...payload,
                memberName: target?.name,
                actorName: actingMember?.name,
              });
              showToast(`Updated ${target?.name ?? 'member'} status.`);
              await loadBundle(true);
            }}
          />
        )}

        {activeTab === 'settlement' && (
          <SettlementTab
            trip={trip}
            members={members}
            stops={stops}
            expenses={expenses}
            settlements={settlements}
            auditLogs={bundle.auditLogs ?? []}
            analysis={analysis}
            actingMember={actingMember}
            onToggleTripStatus={async (nextStatus) => {
              await setTripClosedStatus(trip.id, nextStatus, actingMember?.name);
              showToast(
                nextStatus === 'closed'
                  ? 'Trip closed & final settlement locked!'
                  : 'Trip reopened for edits.'
              );
              await loadBundle(true);
            }}
            onUpdateBudget={async (budgetCents) => {
              await updateTripBudget(
                trip.id,
                budgetCents,
                trip.base_currency,
                actingMember?.name
              );
              showToast(
                budgetCents
                  ? `Budget target updated to ${formatMoney(budgetCents, trip.base_currency)}.`
                  : 'Group budget cleared.'
              );
              await loadBundle(true);
            }}
            onRecordPayment={async (payload) => {
              await recordSettlementPayment({ tripId: trip.id, ...payload });
              showToast('All square! Settlement payment recorded.');
              await loadBundle(true);
            }}
          />
        )}
      </main>

      {/* Personalized Action Feedback Toast */}
      <div aria-live="polite" role="status">
        {actionToast && (
          <div className="no-print fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-[#1A2340] px-4 py-2.5 text-xs font-semibold text-white shadow-lg dark:border-slate-700 dark:bg-slate-800">
            <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-[#FF821C]" />
            <span>{actionToast}</span>
          </div>
        )}
      </div>

      {/* Seat Sign-In / Join Trip Modal */}
      <ModalDialog
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        titleId="auth-modal-title"
        maxWidthClassName="max-w-md"
      >
        <h2
          id="auth-modal-title"
          className="font-display text-xl font-bold text-[#1A2340] dark:text-white"
        >
          Enter &ldquo;{trip.name}&rdquo;
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Each collaborator uses their own member profile and 4-digit PIN.
        </p>

        <div className="mt-4 grid grid-cols-2 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => {
              setAuthTab('join');
              setAuthErr(null);
            }}
            className={`rounded-md py-1.5 text-xs font-semibold transition ${
              authTab === 'join'
                ? 'bg-white text-[#1A2340] shadow-sm dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Join as New Member
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthTab('signin');
              setAuthErr(null);
              if (!claimMemberId && members[0]) setClaimMemberId(members[0].id);
            }}
            className={`rounded-md py-1.5 text-xs font-semibold transition ${
              authTab === 'signin'
                ? 'bg-white text-[#1A2340] shadow-sm dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Sign In to Seat
          </button>
        </div>

        {authErr && (
          <div
            role="alert"
            className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
          >
            {authErr}
          </div>
        )}

        {authTab === 'join' ? (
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
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="e.g. Neha"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
                  value={guestPin}
                  onChange={(e) =>
                    setGuestPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                  }
                  placeholder="e.g. 1234"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tracking-widest text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
                  value={guestUpi}
                  onChange={(e) => setGuestUpi(e.target.value)}
                  placeholder="e.g. neha@okaxis"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Browse Read-Only
              </button>
              <button
                type="submit"
                disabled={joiningGuest}
                className="rounded-lg bg-[#FF5A5F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e14b50] disabled:opacity-50"
              >
                {joiningGuest ? 'Joining...' : 'Join Trip Now'}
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
                value={claimMemberId}
                onChange={(e) => {
                  setClaimMemberId(e.target.value);
                  setAuthErr(null);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.role === 'admin' ? 'Admin' : 'Member'})
                  </option>
                ))}
              </select>
            </div>

            {!trip.is_demo &&
              (() => {
                const selectedTarget = members.find((m) => m.id === claimMemberId);
                return Boolean(selectedTarget?.has_pin || selectedTarget?.passcode);
              })() && (
                <div>
                  <label
                    htmlFor="claim-pin-input"
                    className="flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    <KeyRound aria-hidden="true" className="h-3.5 w-3.5 text-[#FF5A5F]" />
                    Enter Your 4-Digit PIN *
                  </label>
                  <input
                    id="claim-pin-input"
                    type="password"
                    inputMode="numeric"
                    autoComplete="current-password"
                    maxLength={4}
                    required
                    value={claimPin}
                    onChange={(e) =>
                      setClaimPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                    placeholder="••••"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm tracking-widest text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              )}

            {trip.is_demo && (
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                Demo Trip (RAJ101): Switch between Aman, Riya, Karan, and Neha without a PIN to
                preview permissions. Real trips verify each member&apos;s 4-digit PIN.
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Browse Read-Only
              </button>
              <button
                type="submit"
                disabled={claimingSeat}
                className="rounded-lg bg-[#1A2340] px-4 py-2 text-xs font-semibold text-white hover:bg-[#26335c] disabled:opacity-50 dark:bg-[#FF5A5F] dark:hover:bg-[#e14b50]"
              >
                {claimingSeat ? 'Verifying...' : 'Sign In'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
