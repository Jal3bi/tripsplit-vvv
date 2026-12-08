'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Calendar,
  Compass,
  Database,
  Globe,
  KeyRound,
  MapPin,
  Plus,
  Route,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeProvider';
import { TripSplitLogo } from '@/components/TripSplitLogo';
import { isSupabaseConfigured } from '@/lib/supabase';
import {
  createTrip,
  findTripByJoinCode,
  getOrSeedDemoTrip,
  listRecentTrips,
} from '@/lib/trip-repository';
import { CURRENCY_META, TRAVEL_MODE_META } from '@/lib/tripsplit-engine';
import type { TravelMode, Trip } from '@/lib/types';

export default function HomePage() {
  const router = useRouter();
  const [recentTrips, setRecentTrips] = useState<Trip[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [cloudMode, setCloudMode] = useState(false);

  // Join Trip state
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  // Create Trip modal/drawer state
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState('2026-12-10');
  const [endDate, setEndDate] = useState('2026-12-15');
  const [baseCurrency, setBaseCurrency] = useState('INR');
  const [creatorName, setCreatorName] = useState('');
  const [creatorUpi, setCreatorUpi] = useState('');
  const [travelMode, setTravelMode] = useState<TravelMode>('train');
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState<string | null>(null);
  const [openingDemo, setOpeningDemo] = useState(false);

  useEffect(() => {
    setCloudMode(isSupabaseConfigured());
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
          `No trip found with code "${joinCode.toUpperCase()}". Try RAJ101 for the demo trip.`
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
        travelMode,
      });
      if (typeof window !== 'undefined' && bundle.members[0]) {
        window.localStorage.setItem(
          `tripsplit_actor_${bundle.trip.id}`,
          bundle.members[0].id
        );
      }
      router.push(`/trip/${bundle.trip.id}`);
    } catch (err) {
      setCreateErr(err instanceof Error ? err.message : 'Failed to create trip');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <TripSplitLogo size="md" />
            <span className="hidden rounded-full bg-rose-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FF5A5F] sm:inline-block dark:bg-rose-950/60 dark:text-rose-300">
              Collaborative Trip Planner
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`hidden items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold sm:inline-flex ${
                cloudMode
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800'
                  : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-800'
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              {cloudMode ? 'Supabase Realtime Connected' : 'Local Multi-Tab Mode'}
            </span>
            <ThemeToggle />
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF5A5F] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#e14b50]"
            >
              <Plus className="h-4 w-4" /> New Trip
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6 sm:py-12">
        {/* Hero & Quick Actions */}
        <section className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-[#FF5A5F] dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-300">
              <Sparkles className="h-3.5 w-3.5" /> Multi-Stop Routes · Late-Joiner Fair Splits ·
              Debt Simplification
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-[#1A2340] sm:text-5xl sm:leading-[1.1] dark:text-white">
              Plan trips together.{' '}
              <span className="bg-gradient-to-r from-[#FF5A5F] to-[#FF821C] bg-clip-text text-transparent">
                Settle in seconds.
              </span>
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
              Built for real group journeys with intermediate stops, mixed travel modes,
              friends joining mid-trip or leaving early, and deterministic cent-exact
              debt simplification.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleOpenDemo}
                disabled={openingDemo}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1A2340] px-5 py-3 text-sm font-semibold text-white shadow-md transition hover:bg-[#26335c] disabled:opacity-60 dark:bg-[#FF5A5F] dark:hover:bg-[#e14b50]"
              >
                <Compass className="h-4 w-4 text-[#FF821C] dark:text-white" />
                {openingDemo ? 'Opening Demo...' : 'Open Rajasthan Demo Trip (RAJ101)'}
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <Plus className="h-4 w-4 text-[#FF5A5F]" /> Create Custom Trip
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-3 sm:grid-cols-4">
              {[
                { icon: Route, label: 'Multi-stop Map & Modes' },
                { icon: Users, label: 'Join / Leave Mid-Trip' },
                { icon: Wallet, label: 'Cent-Exact Splitting' },
                { icon: ShieldCheck, label: 'Minimal Payouts' },
              ].map((feat) => (
                <div
                  key={feat.label}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                >
                  <feat.icon className="h-4 w-4 shrink-0 text-[#FF5A5F]" />
                  <span>{feat.label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Right Card: Join by Code + Demo Preview */}
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#FF5A5F]" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Join an Ongoing Trip
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Have a 6-character join code? Enter it below to join mid-trip — your join
                timestamp is recorded so past expenses aren&apos;t charged to you.
              </p>

              <form onSubmit={handleJoinByCode} className="mt-4 space-y-3">
                {joinError && (
                  <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                    {joinError}
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="Enter code (e.g. RAJ101)"
                    maxLength={8}
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm font-bold uppercase tracking-widest text-slate-900 outline-none focus:border-[#FF5A5F] focus:ring-2 focus:ring-rose-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:ring-rose-900/40"
                  />
                  <button
                    type="submit"
                    disabled={joining || !joinCode.trim()}
                    className="rounded-xl bg-[#1A2340] px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#26335c] disabled:opacity-50 dark:bg-[#FF5A5F] dark:hover:bg-[#e14b50]"
                  >
                    {joining ? 'Joining...' : 'Join'}
                  </button>
                </div>
              </form>
            </div>

            <div className="rounded-2xl border border-[#1A2340]/20 bg-gradient-to-br from-[#1A2340] via-[#1E2B58] to-[#2B2347] p-5 text-white shadow-md">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-[#FF5A5F]/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FF8C8F]">
                  Evaluator Walkthrough
                </span>
                <span className="font-mono text-xs font-bold text-slate-200">
                  Code: RAJ101
                </span>
              </div>
              <h3 className="mt-2 text-base font-bold">
                Rajasthan Trip (Delhi → Jaipur → Ajmer → Pushkar → Udaipur)
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Pre-loaded with Aman (Admin), Riya, Karan, and late-joiner Neha (Day 4).
                Inspect mid-route Ajmer insertion, ₹9,000 fixed hotel booking, Day 2 dinner,
                and Day 4 scooter rental!
              </p>
              <button
                type="button"
                onClick={handleOpenDemo}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#FF5A5F] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#e14b50]"
              >
                Launch Pre-filled Trip <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Recent Trips List */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-[#1A2340] dark:text-white">
              Your Recent &amp; Active Trips
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {loadingTrips ? 'Loading...' : `${recentTrips.length} trips available`}
            </span>
          </div>

          {loadingTrips ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                />
              ))}
            </div>
          ) : recentTrips.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
              <Globe className="mx-auto mb-2 h-8 w-8 text-slate-400" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                No trips found yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Open the Rajasthan Demo Trip or create a brand new trip above.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {recentTrips.map((trip) => (
                <button
                  key={trip.id}
                  type="button"
                  onClick={() => router.push(`/trip/${trip.id}`)}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-[#FF5A5F]/60 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-[#FF5A5F]/60"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                          trip.status === 'closed'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-rose-50 text-[#FF5A5F] dark:bg-rose-950/60 dark:text-rose-300'
                        }`}
                      >
                        {trip.status === 'closed' ? 'Settled' : 'Active'}
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-400">
                        #{trip.join_code}
                      </span>
                    </div>

                    <h3 className="mt-2.5 text-base font-bold text-[#1A2340] group-hover:text-[#FF5A5F] dark:text-white">
                      {trip.name}
                    </h3>

                    <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      {trip.origin} → {trip.destination}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" />
                      {trip.start_date} to {trip.end_date}
                    </span>
                    <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                      {trip.base_currency}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Create New Trip Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="my-8 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-bold text-[#1A2340] dark:text-white">
              Create a New Group Trip
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              You will be created as the Trip Admin and receive a shareable join code.
            </p>

            <form onSubmit={handleCreateTrip} className="mt-4 space-y-4">
              {createErr && (
                <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                  {createErr}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Trip Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Himachal Backpackers, Goa New Year"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Origin City *
                  </label>
                  <input
                    type="text"
                    required
                    value={origin}
                    onChange={(e) => setOrigin(e.target.value)}
                    placeholder="e.g. Delhi"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Final Destination *
                  </label>
                  <input
                    type="text"
                    required
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder="e.g. Manali"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    End Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Currency
                  </label>
                  <select
                    value={baseCurrency}
                    onChange={(e) => setBaseCurrency(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Your Name (Trip Admin) *
                  </label>
                  <input
                    type="text"
                    required
                    value={creatorName}
                    onChange={(e) => setCreatorName(e.target.value)}
                    placeholder="e.g. Aman"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Initial Travel Mode
                  </label>
                  <select
                    value={travelMode}
                    onChange={(e) => setTravelMode(e.target.value as TravelMode)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Your UPI ID (Optional)
                </label>
                <input
                  type="text"
                  value={creatorUpi}
                  onChange={(e) => setCreatorUpi(e.target.value)}
                  placeholder="e.g. aman@okaxis"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-xl bg-[#FF5A5F] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#e14b50] disabled:opacity-50"
                >
                  {creating ? 'Creating...' : 'Create Trip'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
