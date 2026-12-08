'use client';

import { KeyRound } from 'lucide-react';

interface SampleLedgerCardProps {
  joinCode: string;
  joining: boolean;
  joinError: string | null;
  onChangeJoinCode: (val: string) => void;
  onSubmitJoin: (e: React.FormEvent) => void;
  onInspectDemo: () => void;
}

const SAMPLE_ROWS = [
  { name: 'Aman (Admin)', note: 'Paid hotel ₹9,000', net: '+₹4,900', pos: true },
  { name: 'Karan', note: 'Paid scooter ₹1,200', net: '-₹2,900', pos: false },
  { name: 'Riya', note: 'Paid dinner ₹2,400', net: '-₹1,700', pos: false },
  { name: 'Neha', note: 'Day 4 only', net: '-₹300', pos: false },
];

export function SampleLedgerCard({
  joinCode,
  joining,
  joinError,
  onChangeJoinCode,
  onSubmitJoin,
  onInspectDemo,
}: SampleLedgerCardProps) {
  return (
    <div className="border border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-baseline justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div>
          <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Sample Ledger · RAJ101
          </span>
          <h2 className="mt-0.5 text-sm font-bold text-brand-navy dark:text-white">
            Delhi → Jaipur → Ajmer → Pushkar → Udaipur
          </h2>
        </div>
        <button
          type="button"
          onClick={onInspectDemo}
          className="font-mono text-xs font-bold text-brand-coral hover:underline"
        >
          Inspect →
        </button>
      </div>

      <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 dark:divide-slate-800 dark:border-slate-800">
        <div className="px-5 py-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Total Spend
          </div>
          <div className="mt-1 font-mono text-xl font-bold text-brand-navy tabular-nums dark:text-white">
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

      <div className="divide-y divide-slate-100 px-5 py-2 text-xs dark:divide-slate-800">
        {SAMPLE_ROWS.map((row) => (
          <div key={row.name} className="flex items-center justify-between py-2.5">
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

      <form
        onSubmit={onSubmitJoin}
        className="border-t border-slate-200 bg-slate-50/70 px-5 py-4 dark:border-slate-800 dark:bg-slate-900/80"
      >
        <label
          htmlFor="join-code-input"
          className="flex items-center gap-1.5 text-xs font-bold text-brand-navy dark:text-slate-200"
        >
          <KeyRound aria-hidden="true" className="h-3.5 w-3.5 text-brand-coral" />
          Join an existing trip by code
        </label>
        {joinError && (
          <p
            role="alert"
            className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400"
          >
            {joinError}
          </p>
        )}
        <div className="mt-2 flex gap-2">
          <input
            id="join-code-input"
            type="text"
            value={joinCode}
            onChange={(e) => onChangeJoinCode(e.target.value.toUpperCase())}
            placeholder="RAJ101"
            maxLength={8}
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-bold uppercase tracking-widest text-slate-900 outline-none focus:border-brand-navy dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-brand-coral"
          />
          <button
            type="submit"
            disabled={joining || !joinCode.trim()}
            className="rounded-lg bg-brand-navy px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-navy-hover disabled:opacity-50 dark:bg-brand-coral dark:hover:bg-brand-coral-hover"
          >
            {joining ? 'Checking...' : 'Join Trip'}
          </button>
        </div>
      </form>
    </div>
  );
}
