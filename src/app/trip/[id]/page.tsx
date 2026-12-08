'use client';

import { useCallback, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { ArrowLeft, Compass } from 'lucide-react';
import { RouteTab } from '@/components/RouteTab';
import { AuthSeatModal, type AuthTab } from '@/components/trip/AuthSeatModal';
import { type TabKey, TripHeader } from '@/components/trip/TripHeader';
import { Toast } from '@/components/ui/Toast';
import { useTripBundle } from '@/hooks/useTripBundle';
import { formatMoney } from '@/lib/format';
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
} from '@/lib/trip-repository';
import { CATEGORY_REACTIONS, getMemberGreeting } from '@/lib/tripsplit-engine';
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

export default function TripWorkspacePage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const tripId = params.id;
  const joinCodeParam = searchParams.get('join');

  const [activeTab, setActiveTab] = useState<TabKey>('route');
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [authModal, setAuthModal] = useState<{
    open: boolean;
    tab: AuthTab;
    claimMemberId: string;
  }>({ open: false, tab: 'join', claimMemberId: '' });

  const showToast = useCallback((msg: string) => {
    setActionToast(msg);
    setTimeout(() => {
      setActionToast((curr) => (curr === msg ? null : curr));
    }, 3600);
  }, []);

  const handleRequireAuth = useCallback((members: Member[]) => {
    setAuthModal({ open: true, tab: 'join', claimMemberId: members[0]?.id ?? '' });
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
  } = useTripBundle(tripId, joinCodeParam, { onRequireAuth: handleRequireAuth });

  function signIntoSeat(memberId: string, memberName?: string) {
    saveSeatSession(memberId);
    if (typeof window !== 'undefined') {
      const resolvedName =
        memberName ?? bundle?.members.find((m) => m.id === memberId)?.name;
      if (resolvedName) window.localStorage.setItem('tripsplit_user_name', resolvedName);
    }
  }

  function signOutSeat() {
    clearActorSession();
    setAuthModal({
      open: true,
      tab: bundle?.trip.is_demo ? 'signin' : 'join',
      claimMemberId: bundle?.members[0]?.id ?? '',
    });
  }

  function copyShareLink() {
    if (!bundle || typeof window === 'undefined') return;
    navigator.clipboard.writeText(
      `${window.location.origin}/trip/${bundle.trip.id}?join=${bundle.trip.join_code}`
    );
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  }

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-brand-paper p-6 dark:bg-slate-950">
        <Compass aria-hidden="true" className="h-10 w-10 animate-spin text-brand-coral" />
        <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-300">
          Loading collaborative trip workspace...
        </p>
      </div>
    );
  }

  if (error || !bundle || !analysis) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-brand-paper p-6 text-center dark:bg-slate-950">
        <div className="max-w-md rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Unable to Open Trip
          </h1>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {error ?? 'Trip missing'}
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-brand-navy-hover dark:bg-brand-coral"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" /> Back to Home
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
  const greeting =
    actingMember && mySummary
      ? getMemberGreeting(actingMember, mySummary.netBalanceCents, trip.base_currency)
      : null;

  return (
    <div className="min-h-screen bg-brand-paper pb-20 sm:pb-10 dark:bg-slate-950">
      <TripHeader
        trip={trip}
        stopsCount={stops.length}
        expensesCount={expenses.length}
        membersCount={members.length}
        actingMember={actingMember}
        mySummary={mySummary}
        analysis={analysis}
        activeTab={activeTab}
        syncNotice={syncNotice}
        copiedInvite={copiedInvite}
        refreshing={refreshing}
        onSelectTab={setActiveTab}
        onOpenAuthModal={() =>
          setAuthModal({ open: true, tab: 'join', claimMemberId: members[0]?.id ?? '' })
        }
        onSignOutSeat={signOutSeat}
        onCopyInvite={copyShareLink}
        onRefresh={() => loadBundle(true)}
        onResetDemo={async () => {
          const fresh = await resetDemoTrip();
          setBundle(fresh);
          if (fresh.members[0]) signIntoSeat(fresh.members[0].id);
        }}
      />

      {isReadOnlyGuest && (
        <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-orange-200 bg-orange-50 px-4 py-2.5 text-xs text-orange-900 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-200">
            <span>
              Viewing as <strong>Guest (Read-Only)</strong>. Join the trip or sign into your
              member seat to add stops or log expenses.
            </span>
            <button
              type="button"
              onClick={() =>
                setAuthModal({ open: true, tab: 'join', claimMemberId: members[0]?.id ?? '' })
              }
              className="font-bold text-brand-coral hover:underline"
            >
              Join / Sign In →
            </button>
          </div>
        </div>
      )}

      {greeting && (
        <div className="no-print mx-auto max-w-6xl px-4 pt-5 sm:px-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-display text-xl font-bold text-brand-navy dark:text-white">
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
        </div>
      )}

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
              showToast(currentlySkipped ? `Rejoined ${stop.name}!` : `Marked skipping ${stop.name}.`);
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

      <Toast message={actionToast} />

      <AuthSeatModal
        open={authModal.open}
        initialTab={authModal.tab}
        initialMemberId={authModal.claimMemberId}
        trip={trip}
        members={members}
        onClose={() => setAuthModal((prev) => ({ ...prev, open: false }))}
        onSignedIn={async (memberId, memberName, welcome) => {
          signIntoSeat(memberId, memberName);
          showToast(welcome);
          await loadBundle(true);
        }}
      />
    </div>
  );
}
