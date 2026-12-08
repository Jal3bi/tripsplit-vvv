'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ArrowUpRight,
  Database,
  Plus,
} from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeProvider';
import { TripSplitLogo } from '@/components/TripSplitLogo';
import { CreateTripModal } from '@/components/home/CreateTripModal';
import { SampleLedgerCard } from '@/components/home/SampleLedgerCard';
import { logNonFatalError, toErrorMessage } from '@/lib/errors';
import { isSupabaseConfigured } from '@/lib/supabase';
import {
  findTripByJoinCode,
  getOrSeedDemoTrip,
  listRecentTrips,
} from '@/lib/trip-repository';
import type { Trip } from '@/lib/types';

const FEATURE_ROWS = [
  [
    {
      num: '01',
      title: 'Mid-route edits & modes',
      body: 'Insert stops between any two cities at any time and assign train, cab, bus, flight, bike, or walking legs on a live route map.',
    },
    {
      num: '02',
      title: 'Calendar-day fairness & stop skips',
      body: 'Late joiners and early leavers are excluded from out-of-window expenses, and members can mark individual cities skipped.',
    },
    {
      num: '03',
      title: 'Exact cent settlement',
      body: 'Supports equal, exact, percentage, and share splits with zero rounding drift—reducing debts into at most N-1 payouts.',
    },
  ],
  [
    {
      num: '04',
      title: 'Quick-type bar & receipts',
      body: 'Type "Dinner 2400 Riya" to auto-fill title, amount, and payer in one shot, upload receipts, and log Fixed/Advance bookings.',
    },
    {
      num: '05',
      title: 'Burn rate, CO2 & trip awards',
      body: 'Inspect day-wise spending trends, budget pace, cost per stop, carbon footprint estimates, and full edit/delete audit logs.',
    },
    {
      num: '06',
      title: 'UPI payouts, WhatsApp & PDF',
      body: 'Trigger UPI payment links directly from settlement cards, copy formatted summaries for chat, or print a clean PDF report.',
    },
  ],
];

function persistCreatorSession(
  tripId: string,
  memberId?: string,
  memberName?: string
) {
  if (typeof window === 'undefined') return;
  if (memberId) window.localStorage.setItem(`tripsplit_actor_${tripId}`, memberId);
  if (memberName) window.localStorage.setItem('tripsplit_user_name', memberName);
}

function RecentTripsList({
  loading,
  trips,
  onSelectTrip,
}: {
  loading: boolean;
  trips: Trip[];
  onSelectTrip: (tripId: string) => void;
}) {
  return (
    <section className="mt-14 space-y-4">
      <div className="flex items-baseline justify-between">
        <h2 className="font-display text-2xl font-bold text-brand-navy dark:text-white">
          Recent Trips
        </h2>
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
          {loading ? 'Loading...' : `${trips.length} recorded`}
        </span>
      </div>

      {loading ? (
        <div className="space-y-2">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-14 animate-pulse border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : trips.length === 0 ? (
        <div className="border border-dashed border-slate-300 bg-white p-8 text-left dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            No trips saved yet.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Open the Rajasthan Demo Trip or create a new trip above.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {trips.map((trip) => (
            <button
              key={trip.id}
              type="button"
              onClick={() => onSelectTrip(trip.id)}
              className="group flex w-full flex-col justify-between gap-2 px-5 py-4 text-left transition hover:bg-slate-50 sm:flex-row sm:items-center dark:hover:bg-slate-800/60"
            >
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-sm font-bold text-brand-navy group-hover:text-brand-coral dark:text-white">
                  {trip.name}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {trip.origin} → {trip.destination}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  {trip.start_date} – {trip.end_date}
                </span>
                <span className="font-mono font-bold text-slate-600 dark:text-slate-300">
                  #{trip.join_code}
                </span>
                <span
                  className={`font-mono text-[11px] font-bold uppercase ${
                    trip.status === 'closed'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-brand-coral'
                  }`}
                >
                  {trip.status === 'closed' ? 'Settled' : 'Active'}
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand-coral" />
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export default function HomePage() {
  const router = useRouter();
  const [meta, setMeta] = useState<{
    savedUserName: string | null;
    recentTrips: Trip[];
    loadingTrips: boolean;
    cloudMode: boolean;
  }>({
    savedUserName: null,
    recentTrips: [],
    loadingTrips: true,
    cloudMode: false,
  });
  const [joinState, setJoinState] = useState<{
    code: string;
    joining: boolean;
    error: string | null;
  }>({ code: '', joining: false, error: null });
  const [createOpen, setCreateOpen] = useState(false);
  const [openingDemo, setOpeningDemo] = useState(false);

  useEffect(() => {
    const cloud = isSupabaseConfigured();
    const userName =
      typeof window !== 'undefined'
        ? window.localStorage.getItem('tripsplit_user_name')
        : null;
    setMeta((prev) => ({ ...prev, cloudMode: cloud, savedUserName: userName }));
    listRecentTrips()
      .then((trips) => setMeta((prev) => ({ ...prev, recentTrips: trips })))
      .catch((err) => logNonFatalError('HomePage.listRecentTrips', err))
      .finally(() => setMeta((prev) => ({ ...prev, loadingTrips: false })));
  }, []);

  async function handleOpenDemo() {
    setOpeningDemo(true);
    try {
      const bundle = await getOrSeedDemoTrip();
      persistCreatorSession(
        bundle.trip.id,
        bundle.members[0]?.id,
        bundle.members[0]?.name
      );
      router.push(`/trip/${bundle.trip.id}`);
    } finally {
      setOpeningDemo(false);
    }
  }

  async function handleJoinByCode(e: React.FormEvent) {
    e.preventDefault();
    if (!joinState.code.trim()) return;
    setJoinState((prev) => ({ ...prev, joining: true, error: null }));
    try {
      const trip = await findTripByJoinCode(joinState.code);
      if (!trip) {
        setJoinState((prev) => ({
          ...prev,
          error: `No trip found for "${joinState.code.toUpperCase()}". Try RAJ101.`,
        }));
        return;
      }
      router.push(`/trip/${trip.id}?join=${trip.join_code}`);
    } catch (err) {
      setJoinState((prev) => ({
        ...prev,
        error: toErrorMessage(err, 'Unable to look up code'),
      }));
    } finally {
      setJoinState((prev) => ({ ...prev, joining: false }));
    }
  }

  return (
    <div className="min-h-screen bg-brand-paper dark:bg-slate-950">
      <header className="z-30 border-b border-slate-200 bg-brand-paper md:sticky md:top-0 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <TripSplitLogo size="md" />
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 text-xs font-medium text-slate-500 sm:inline-flex dark:text-slate-400">
              <Database className="h-3.5 w-3.5 text-brand-navy dark:text-brand-coral" />
              {meta.cloudMode ? 'Supabase Live Sync' : 'Local Mode'}
            </span>
            <ThemeToggle />
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-navy px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-navy-hover dark:bg-brand-coral dark:hover:bg-brand-coral-hover"
            >
              <Plus className="h-3.5 w-3.5" /> New Trip
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pt-16">
        <section className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="space-y-6 lg:col-span-7">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brand-coral">
              {meta.savedUserName
                ? `Hello, ${meta.savedUserName.split(' ')[0]} · Group Travel Ledger`
                : 'Group Travel · Expense Ledger'}
            </p>
            <h1 className="font-display text-4xl font-bold tracking-tight text-brand-navy sm:text-6xl sm:leading-[1.06] dark:text-white">
              Plan multi-stop trips.{' '}
              <span className="italic text-brand-coral">Settle cleanly.</span>
            </h1>
            <p className="max-w-lg text-base leading-relaxed text-slate-600 dark:text-slate-300">
              Stop reconciling screenshots in chat threads. Plot routes with mixed travel
              modes, respect when friends join late, skip a stop, or leave early, and close
              the trip with near-minimal peer-to-peer payouts.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-brand-coral px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-coral-hover"
              >
                <Plus className="h-4 w-4" />
                Create a Trip
              </button>
              <button
                type="button"
                onClick={handleOpenDemo}
                disabled={openingDemo}
                className="inline-flex items-center gap-1.5 border-b-2 border-brand-navy pb-1 text-sm font-bold text-brand-navy transition hover:border-brand-coral hover:text-brand-coral disabled:opacity-60 dark:border-slate-300 dark:text-white dark:hover:border-brand-coral dark:hover:text-brand-coral"
              >
                {openingDemo ? 'Opening Demo...' : 'Explore Rajasthan Demo (RAJ101)'}
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <SampleLedgerCard
              joinCode={joinState.code}
              joining={joinState.joining}
              joinError={joinState.error}
              onChangeJoinCode={(code) => setJoinState((prev) => ({ ...prev, code }))}
              onSubmitJoin={handleJoinByCode}
              onInspectDemo={handleOpenDemo}
            />
          </div>
        </section>

        <section className="mt-16 divide-y divide-slate-200 border-y border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {FEATURE_ROWS.map((row, rowIdx) => (
            <div
              key={rowIdx}
              className="grid grid-cols-1 divide-y divide-slate-200 md:grid-cols-3 md:divide-x md:divide-y-0 dark:divide-slate-800"
            >
              {row.map((item) => (
                <div
                  key={item.num}
                  className="flex items-start gap-4 py-6 md:px-7 md:first:pl-0 md:last:pr-0"
                >
                  <span className="font-display text-2xl font-bold italic text-brand-coral">
                    {item.num}
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-brand-navy dark:text-white">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {item.body}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </section>

        <RecentTripsList
          loading={meta.loadingTrips}
          trips={meta.recentTrips}
          onSelectTrip={(id) => router.push(`/trip/${id}`)}
        />
      </main>

      <CreateTripModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(tripId, creatorId, creatorName) => {
          persistCreatorSession(tripId, creatorId, creatorName);
          router.push(`/trip/${tripId}`);
        }}
      />
    </div>
  );
}
