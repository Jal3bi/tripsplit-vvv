'use client';

import { useRef } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BarChart3,
  Check,
  Copy,
  LogOut,
  Receipt,
  RefreshCw,
  RotateCcw,
  Route,
  Scale,
  UserCheck,
  Users,
  Wifi,
} from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeProvider';
import { TripSplitLogo } from '@/components/TripSplitLogo';
import { formatMoney } from '@/lib/format';
import { isSupabaseConfigured } from '@/lib/supabase';
import type { Member, MemberFinancialSummary, Trip, TripAnalysis } from '@/lib/types';

export type TabKey = 'route' | 'expenses' | 'balances' | 'group' | 'settlement';

interface TripHeaderProps {
  trip: Trip;
  stopsCount: number;
  expensesCount: number;
  membersCount: number;
  actingMember: Member | null;
  mySummary?: MemberFinancialSummary;
  analysis: TripAnalysis;
  activeTab: TabKey;
  syncNotice: string | null;
  copiedInvite: boolean;
  refreshing: boolean;
  onSelectTab: (tab: TabKey) => void;
  onOpenAuthModal: () => void;
  onSignOutSeat: () => void;
  onCopyInvite: () => void;
  onRefresh: () => void;
  onResetDemo: () => void;
}

export function TripHeader({
  trip,
  stopsCount,
  expensesCount,
  membersCount,
  actingMember,
  mySummary,
  analysis,
  activeTab,
  syncNotice,
  copiedInvite,
  refreshing,
  onSelectTab,
  onOpenAuthModal,
  onSignOutSeat,
  onCopyInvite,
  onRefresh,
  onResetDemo,
}: TripHeaderProps) {
  const tabButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabs: Array<{ key: TabKey; label: string; icon: typeof Route; badge?: string }> =
    [
      { key: 'route', label: 'Route & Map', icon: Route, badge: String(stopsCount) },
      { key: 'expenses', label: 'Expenses', icon: Receipt, badge: String(expensesCount) },
      { key: 'balances', label: 'Balances', icon: Scale },
      { key: 'group', label: 'Group', icon: Users, badge: String(membersCount) },
      { key: 'settlement', label: 'Analysis & Settle', icon: BarChart3 },
    ];

  return (
    <header className="no-print z-30 border-b border-slate-200 bg-brand-paper md:sticky md:top-0 dark:border-slate-800 dark:bg-slate-900">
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
                <h1 className="font-display text-lg font-bold text-brand-navy sm:text-xl dark:text-white">
                  {trip.name}
                </h1>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    trip.status === 'closed'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                      : 'bg-rose-50 text-brand-coral dark:bg-rose-950/60 dark:text-rose-300'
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
                <span className="font-bold text-brand-navy dark:text-white">
                  {actingMember.name}
                </span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                  {actingMember.role === 'admin' ? 'Admin' : 'Member'}
                </span>
                <button
                  type="button"
                  onClick={onSignOutSeat}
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
                onClick={onOpenAuthModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-coral px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-coral-hover"
              >
                <UserCheck aria-hidden="true" className="h-3.5 w-3.5" /> Join / Sign In
              </button>
            )}

            <button
              type="button"
              onClick={onCopyInvite}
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
              onClick={onRefresh}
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
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-brand-coral' : ''}`}
              />
            </button>

            {trip.is_demo && (
              <button
                type="button"
                onClick={onResetDemo}
                aria-label="Reset Rajasthan Demo Trip to initial state"
                title="Reset Rajasthan Demo Trip to initial state"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <RotateCcw aria-hidden="true" className="h-3 w-3" /> Reset Demo
              </button>
            )}
          </div>
        </div>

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
                  onClick={() => onSelectTab(tab.key)}
                  onKeyDown={(e) => {
                    let nextIdx: number | null = null;
                    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
                    else if (e.key === 'ArrowLeft')
                      nextIdx = (idx - 1 + tabs.length) % tabs.length;
                    else if (e.key === 'Home') nextIdx = 0;
                    else if (e.key === 'End') nextIdx = tabs.length - 1;
                    if (nextIdx !== null) {
                      e.preventDefault();
                      onSelectTab(tabs[nextIdx].key);
                      tabButtonRefs.current[nextIdx]?.focus();
                    }
                  }}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-brand-navy text-white dark:bg-brand-coral'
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
              <strong className="font-mono font-extrabold text-brand-navy tabular-nums dark:text-white">
                {formatMoney(analysis.totalCostCents, trip.base_currency)}
              </strong>
            </div>
            {mySummary && (
              <div>
                <span className="text-slate-400">
                  {mySummary.member.name}&apos;s Net:{' '}
                </span>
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
  );
}
