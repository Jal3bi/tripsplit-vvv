'use client';

import { useState } from 'react';
import { Gauge, Pencil } from 'lucide-react';
import { formatMoney, fromCents } from '@/lib/format';
import { toCents } from '@/lib/tripsplit-engine';
import type { BudgetBurnRateSummary, Trip } from '@/lib/types';

interface BudgetBurnCardProps {
  trip: Trip;
  burnRate: BudgetBurnRateSummary | null;
  isAdmin: boolean;
  onUpdateBudget: (budgetCents: number | null) => Promise<void>;
}

export function BudgetBurnCard({
  trip,
  burnRate,
  isAdmin,
  onUpdateBudget,
}: BudgetBurnCardProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(
    trip.budget_cents ? String(fromCents(trip.budget_cents)) : ''
  );
  const [saving, setSaving] = useState(false);

  if (!burnRate && !isAdmin) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const val = draft.trim() ? Number(draft) : 0;
      await onUpdateBudget(val > 0 ? toCents(val) : null);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Gauge
            aria-hidden="true"
            className={`h-4 w-4 ${
              burnRate?.isOverBudget
                ? 'text-rose-600'
                : burnRate && burnRate.percentUsed >= 75
                  ? 'text-brand-orange'
                  : 'text-emerald-600'
            }`}
          />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Live Budget Burn-Rate Meter
          </h3>
        </div>

        {isAdmin && !editing && (
          <button
            type="button"
            onClick={() => {
              setDraft(trip.budget_cents ? String(fromCents(trip.budget_cents)) : '');
              setEditing(true);
            }}
            className="no-print inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Pencil aria-hidden="true" className="h-3 w-3" />
            {burnRate ? 'Edit Budget' : 'Set Group Budget'}
          </button>
        )}
      </div>

      {editing && isAdmin && (
        <form onSubmit={handleSave} className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="number"
            aria-label="Group budget target"
            min="0"
            step="100"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="e.g. 40000"
            className="w-44 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-navy-hover dark:bg-brand-coral"
          >
            {saving ? 'Saving...' : 'Save Budget'}
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
          >
            Cancel
          </button>
        </form>
      )}

      {burnRate ? (
        <div className="mt-3 space-y-2.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
            <span className="font-mono font-bold text-slate-900 dark:text-white">
              {formatMoney(burnRate.spentCents, trip.base_currency)}{' '}
              <span className="font-sans font-normal text-slate-500 dark:text-slate-400">
                of {formatMoney(burnRate.budgetCents, trip.base_currency)} budget
              </span>
            </span>
            <span
              className={`font-mono font-bold ${
                burnRate.isOverBudget
                  ? 'text-rose-600 dark:text-rose-400'
                  : burnRate.percentUsed >= 75
                    ? 'text-brand-orange'
                    : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {burnRate.percentUsed}% used
            </span>
          </div>

          <div
            role="progressbar"
            aria-label="Trip budget used"
            aria-valuenow={Math.min(100, Math.max(0, burnRate.percentUsed))}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
          >
            <div
              className={`h-full rounded-full transition-all ${
                burnRate.isOverBudget
                  ? 'bg-rose-600'
                  : burnRate.percentUsed >= 75
                    ? 'bg-brand-orange'
                    : 'bg-emerald-600'
              }`}
              style={{ width: `${Math.min(100, Math.max(2, burnRate.percentUsed))}%` }}
            />
          </div>

          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
            {burnRate.statusLine}
          </p>
        </div>
      ) : (
        !editing && (
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            No group budget target set yet. Set one to track daily burn-rate and projected
            depletion day.
          </p>
        )
      )}
    </div>
  );
}
