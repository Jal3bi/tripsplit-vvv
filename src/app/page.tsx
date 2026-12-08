'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ArrowUpRight,
  Database,
  KeyRound,
  Plus,
} from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeProvider';
import { TripSplitLogo } from '@/components/TripSplitLogo';
import { ModalDialog } from '@/components/ModalDialog';
import { isSupabaseConfigured } from '@/lib/supabase';
import {
  createTrip,
  findTripByJoinCode,
  getOrSeedDemoTrip,
  listRecentTrips,
} from '@/lib/trip-repository';
import { CURRENCY_META, TRAVEL_MODE_META, toCents } from '@/lib/tripsplit-engine';
import type { TravelMode, Trip } from '@/lib/types';

export default function HomePage() {
  const router = useRouter();
  const [savedUserName, setSavedUserName] = useState<string | null>(null);
  const [recentTrips, setRecentTrips] = useState<Trip[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [cloudMode, setCloudMode] = useState(false);

  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState('2026-12-10');
  const [endDate, setEndDate] = useState('2026-12-15');
  const [baseCurrency, setBaseCurrency] = useState('INR');
  const [creatorName, setCreatorName] = useState('');
  const [creatorPasscode, setCreatorPasscode] = useState('');
  const [creatorUpi, setCreatorUpi] = useState('');
  const [budgetInput, setBudgetInput] = useState('');
  const [travelMode, setTravelMode] = useState<TravelMode>('train');
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState<string | null>(null);
  const [openingDemo, setOpeningDemo] = useState(false);

  useEffect(() => {
    setCloudMode(isSupabaseConfigured());
    if (typeof window !== 'undefined') {
      setSavedUserName(window.localStorage.getItem('tripsplit_user_name'));
    }
    listRecentTrips()
      .then((trips) => setRecentTrips(trips))
      .catch(() => {})
      .finally(() => setLoadingTrips(false));
  }, []);

  async function handleOpenDemo() {
    setOpeningDemo(true);
    try {
      const bundle = await getOrSeedDemoTrip();
      if (typeof window !== 'undefined' && bundle.members[0]) {
        window.localStorage.setItem(
          `tripsplit_actor_${bundle.trip.id}`,
          bundle.members[0].id
        );
        window.localStorage.setItem('tripsplit_user_name', bundle.members[0].name);
      }
      router.push(`/trip/${bundle.trip.id}`);
    } finally {
      setOpeningDemo(false);
    }
  }

  async function handleJoinByCode(e: React.FormEvent) {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setJoining(true);
    setJoinError(null);
    try {
      const trip = await findTripByJoinCode(joinCode);
      if (!trip) {
        setJoinError(
          `No trip found for "${joinCode.toUpperCase()}". Try RAJ101.`
        );
        return;
      }
      router.push(`/trip/${trip.id}?join=${trip.join_code}`);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Unable to look up code');
    } finally {
      setJoining(false);
    }
  }

  async function handleCreateTrip(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !origin.trim() || !destination.trim() || !creatorName.trim()) {
      setCreateErr('Please fill all required fields.');
      return;
    }
    if (!/^\d{4}$/.test(creatorPasscode.trim())) {
      setCreateErr('Please set a 4-digit Admin PIN to protect your account.');
      return;
    }
    if (endDate < startDate) {
      setCreateErr('End date must be on or after start date.');
      return;
    }
    setCreating(true);
    setCreateErr(null);
    try {
      const bundle = await createTrip({
        name,
        origin,
        destination,
        startDate,
        endDate,
        baseCurrency,
        creatorName,
        creatorUpiId: creatorUpi,
        creatorPasscode: creatorPasscode.trim(),
        budgetCents:
          budgetInput.trim() && Number(budgetInput) > 0
            ? toCents(Number(budgetInput))
            : null,
        travelMode,
      });
      if (typeof window !== 'undefined' && bundle.members[0]) {
        window.localStorage.setItem(
          `tripsplit_actor_${bundle.trip.id}`,
          bundle.members[0].id
        );
        window.localStorage.setItem('tripsplit_user_name', bundle.members[0].name);
      }
      router.push(`/trip/${bundle.trip.id}`);
    } catch (err) {
      setCreateErr(err instanceof Error ? err.message : 'Failed to create trip');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] dark:bg-slate-950">
      {/* Crisp Editorial Header (scrolls naturally on mobile for full viewport height) */}
      <header className="z-30 border-b border-slate-200 bg-[#FAF9F6] md:sticky md:top-0 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <TripSplitLogo size="md" />

          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 text-xs font-medium text-slate-500 sm:inline-flex dark:text-slate-400">
              <Database className="h-3.5 w-3.5 text-[#1A2340] dark:text-[#FF5A5F]" />
              {cloudMode ? 'Supabase Live Sync' : 'Local Mode'}
            </span>
            <ThemeToggle />
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A2340] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#26335c] dark:bg-[#FF5A5F] dark:hover:bg-[#e14b50]"
            >
              <Plus className="h-3.5 w-3.5" /> New Trip
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pt-16">
        {/* Asymmetric Hero Section */}
        <section className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Editorial Column */}
          <div className="space-y-6 lg:col-span-7">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#FF5A5F]">
              {savedUserName
                ? `Hello, ${savedUserName.split(' ')[0]} · Group Travel Ledger`
                : 'Group Travel · Expense Ledger'}
            </p>

            <h1 className="font-display text-4xl font-bold tracking-tight text-[#1A2340] sm:text-6xl sm:leading-[1.06] dark:text-white">
              Plan multi-stop trips.{' '}
              <span className="italic text-[#FF5A5F]">Settle cleanly.</span>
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
                className="inline-flex items-center gap-2 rounded-lg bg-[#FF5A5F] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#e14b50]"
              >
                <Plus className="h-4 w-4" />
                Create a Trip
              </button>

              <button
                type="button"
                onClick={handleOpenDemo}
                disabled={openingDemo}
                className="inline-flex items-center gap-1.5 border-b-2 border-[#1A2340] pb-1 text-sm font-bold text-[#1A2340] transition hover:border-[#FF5A5F] hover:text-[#FF5A5F] disabled:opacity-60 dark:border-slate-300 dark:text-white dark:hover:border-[#FF5A5F] dark:hover:text-[#FF5A5F]"
              >
                {openingDemo ? 'Opening Demo...' : 'Explore Rajasthan Demo (RAJ101)'}
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Right Column: Live Ledger Sample + Join Code Sheet */}
          <div className="lg:col-span-5">
            <div className="border border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-900">
              {/* Ledger Header */}
              <div className="flex items-baseline justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                <div>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    Sample Ledger · RAJ101
                  </span>
                  <h2 className="mt-0.5 text-sm font-bold text-[#1A2340] dark:text-white">
                    Delhi → Jaipur → Ajmer → Pushkar → Udaipur
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleOpenDemo}
                  className="font-mono text-xs font-bold text-[#FF5A5F] hover:underline"
                >
                  Inspect →
                </button>
              </div>

              {/* Big Number + Split Summary */}
              <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                <div className="px-5 py-4">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Total Spend
                  </div>
                  <div className="mt-1 font-mono text-xl font-bold text-[#1A2340] tabular-nums dark:text-white">
                    ₹12,600
                  </div>
                </div>
                <div className="px-4 py-4">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Late Joiner
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-800 dark:text-slate-200">
                    Neha (Day 4)
                  </div>
                </div>
                <div className="px-4 py-4">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Payouts
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400">
                    3 transfers
                  </div>
                </div>
              </div>

              {/* Sample Member Net Rows */}
              <div className="divide-y divide-slate-100 px-5 py-2 text-xs dark:divide-slate-800">
                {[
                  { name: 'Aman (Admin)', note: 'Paid hotel ₹9,000', net: '+₹4,900', pos: true },
                  { name: 'Karan', note: 'Paid scooter ₹1,200', net: '-₹2,900', pos: false },
                  { name: 'Riya', note: 'Paid dinner ₹2,400', net: '-₹1,700', pos: false },
                  { name: 'Neha', note: 'Day 4 only', net: '-₹300', pos: false },
                ].map((row) => (
                  <div
                    key={row.name}
                    className="flex items-center justify-between py-2.5"
                  >
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {row.name}
                      </span>
                      <span className="ml-2 text-slate-400">{row.note}</span>
                    </div>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        row.pos
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {row.net}
                    </span>
                  </div>
                ))}
              </div>

              {/* Embedded Join by Code Bar */}
              <form
                onSubmit={handleJoinByCode}
                className="border-t border-slate-200 bg-slate-50/70 px-5 py-4 dark:border-slate-800 dark:bg-slate-900/80"
              >
                <label
                  htmlFor="join-code-input"
                  className="flex items-center gap-1.5 text-xs font-bold text-[#1A2340] dark:text-slate-200"
                >
                  <KeyRound className="h-3.5 w-3.5 text-[#FF5A5F]" />
                  Join an existing trip by code
                </label>
                {joinError && (
                  <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {joinError}
                  </p>
                )}
                <div className="mt-2 flex gap-2">
                  <input
                    id="join-code-input"
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="RAJ101"
                    maxLength={8}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-bold uppercase tracking-widest text-slate-900 outline-none focus:border-[#1A2340] dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FF5A5F]"
                  />
                  <button
                    type="submit"
                    disabled={joining || !joinCode.trim()}
                    className="rounded-lg bg-[#1A2340] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#26335c] disabled:opacity-50 dark:bg-[#FF5A5F] dark:hover:bg-[#e14b50]"
                  >
                    {joining ? 'Checking...' : 'Join Trip'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </section>

        {/* Ruled Editorial Feature Grid (Two clean 3-column rows, zero pill spam) */}
        <section className="mt-16 divide-y divide-slate-200 border-y border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {[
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
          ].map((row, rowIdx) => (
            <div
              key={rowIdx}
              className="grid grid-cols-1 divide-y divide-slate-200 md:grid-cols-3 md:divide-x md:divide-y-0 dark:divide-slate-800"
            >
              {row.map((item) => (
                <div
                  key={item.num}
                  className="flex items-start gap-4 py-6 md:px-7 md:first:pl-0 md:last:pr-0"
                >
                  <span className="font-display text-2xl font-bold italic text-[#FF5A5F]">
                    {item.num}
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-[#1A2340] dark:text-white">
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

        {/* Recent Trips Ledger List */}
        <section className="mt-14 space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-2xl font-bold text-[#1A2340] dark:text-white">
              Recent Trips
            </h2>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {loadingTrips ? 'Loading...' : `${recentTrips.length} recorded`}
            </span>
          </div>

          {loadingTrips ? (
            <div className="space-y-2">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="h-14 animate-pulse border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                />
              ))}
            </div>
          ) : recentTrips.length === 0 ? (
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
              {recentTrips.map((trip) => (
                <button
                  key={trip.id}
                  type="button"
                  onClick={() => router.push(`/trip/${trip.id}`)}
                  className="group flex w-full flex-col justify-between gap-2 px-5 py-4 text-left transition hover:bg-slate-50 sm:flex-row sm:items-center dark:hover:bg-slate-800/60"
                >
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-sm font-bold text-[#1A2340] group-hover:text-[#FF5A5F] dark:text-white">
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
                          : 'text-[#FF5A5F]'
                      }`}
                    >
                      {trip.status === 'closed' ? 'Settled' : 'Active'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[#FF5A5F]" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Create New Trip Modal */}
      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        titleId="create-trip-modal-title"
        maxWidthClassName="max-w-lg"
        panelClassName="my-8 border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
      >
        <h2
          id="create-trip-modal-title"
          className="font-display text-xl font-bold text-[#1A2340] dark:text-white"
        >
          Create a New Group Trip
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          You will be created as the Trip Admin and receive a shareable join code.
        </p>

        <form onSubmit={handleCreateTrip} className="mt-4 space-y-4">
          {createErr && (
            <div
              role="alert"
              className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
            >
              {createErr}
            </div>
          )}

          <div>
            <label
              htmlFor="create-trip-name"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Trip Name *
            </label>
            <input
              id="create-trip-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Himachal Backpackers, Goa New Year"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="create-trip-origin"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Origin City *
              </label>
              <input
                id="create-trip-origin"
                type="text"
                required
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                placeholder="e.g. Delhi"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="create-trip-dest"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Final Destination *
              </label>
              <input
                id="create-trip-dest"
                type="text"
                required
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="e.g. Manali"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="create-trip-start"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Start Date *
              </label>
              <input
                id="create-trip-start"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="create-trip-end"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                End Date *
              </label>
              <input
                id="create-trip-end"
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="create-trip-currency"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Currency
              </label>
              <select
                id="create-trip-currency"
                value={baseCurrency}
                onChange={(e) => setBaseCurrency(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {Object.values(CURRENCY_META).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.symbol} {c.code}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="create-trip-creator"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Your Name (Trip Admin) *
              </label>
              <input
                id="create-trip-creator"
                type="text"
                required
                value={creatorName}
                onChange={(e) => setCreatorName(e.target.value)}
                placeholder="e.g. Aman"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="create-trip-mode"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Initial Travel Mode
              </label>
              <select
                id="create-trip-mode"
                value={travelMode}
                onChange={(e) => setTravelMode(e.target.value as TravelMode)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {(['car', 'train', 'bus', 'flight', 'bike', 'walking'] as TravelMode[]).map(
                  (m) => (
                    <option key={m} value={m}>
                      {TRAVEL_MODE_META[m].label}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="creator-pin-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Your 4-Digit Admin PIN *
              </label>
              <input
                id="creator-pin-input"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={4}
                required
                value={creatorPasscode}
                onChange={(e) => setCreatorPasscode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="e.g. 1234"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm tracking-widest text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <p className="mt-1 text-[10px] text-slate-400">
                Prevents other trip members from accessing your Admin controls.
              </p>
            </div>
            <div>
              <label
                htmlFor="create-trip-upi"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Your UPI ID (Optional)
              </label>
              <input
                id="create-trip-upi"
                type="text"
                value={creatorUpi}
                onChange={(e) => setCreatorUpi(e.target.value)}
                placeholder="e.g. aman@okaxis"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="create-trip-budget"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Optional Group Budget Target ({CURRENCY_META[baseCurrency]?.symbol ?? baseCurrency})
            </label>
            <input
              id="create-trip-budget"
              type="number"
              min="0"
              step="100"
              value={budgetInput}
              onChange={(e) => setBudgetInput(e.target.value)}
              placeholder="e.g. 40000 (enables live burn-rate meter)"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-xs text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-[#FF5A5F] px-5 py-2 text-xs font-semibold text-white hover:bg-[#e14b50] disabled:opacity-50"
            >
              {creating ? 'Creating...' : 'Create Trip'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
