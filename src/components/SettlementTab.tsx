'use client';

import { memo, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Flame,
  Gauge,
  Landmark,
  Leaf,
  Lock,
  MessageCircle,
  Pencil,
  Printer,
  RotateCcw,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import {
  buildActivityLog,
  computeBudgetBurnRate,
  computeCarbonFootprint,
  computeCostPerStop,
  computeTripAwards,
  formatMoney,
  fromCents,
  toCents,
} from '@/lib/tripsplit-engine';
import type {
  AuditLogRecord,
  ExpenseWithSplits,
  Member,
  SettlementPayment,
  Stop,
  Trip,
  TripAnalysis,
} from '@/lib/types';
import { SettlementCharts } from './settlement/SettlementCharts';

interface SettlementTabProps {
  trip: Trip;
  members: Member[];
  stops: Stop[];
  expenses: ExpenseWithSplits[];
  settlements: SettlementPayment[];
  auditLogs?: AuditLogRecord[];
  analysis: TripAnalysis;
  actingMember: Member | null;
  onToggleTripStatus: (nextStatus: 'active' | 'closed') => Promise<void>;
  onUpdateBudget: (budgetCents: number | null) => Promise<void>;
  onRecordPayment: (payload: {
    fromMemberId: string;
    toMemberId: string;
    amountCents: number;
  }) => Promise<void>;
}

export const SettlementTab = memo(function SettlementTab({
  trip,
  members,
  stops,
  expenses,
  settlements,
  auditLogs = [],
  analysis,
  actingMember,
  onToggleTripStatus,
  onUpdateBudget,
  onRecordPayment,
}: SettlementTabProps) {
  const isClosed = trip.status === 'closed';
  const isAdmin = actingMember?.role === 'admin';
  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const [copiedSummary, setCopiedSummary] = useState(false);
  const [recordingKey, setRecordingKey] = useState<string | null>(null);
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState(
    trip.budget_cents ? String(fromCents(trip.budget_cents)) : ''
  );
  const [savingBudget, setSavingBudget] = useState(false);

  const burnRate = useMemo(
    () => computeBudgetBurnRate(trip, analysis.totalCostCents, expenses),
    [trip, analysis.totalCostCents, expenses]
  );
  const costPerStop = useMemo(
    () => computeCostPerStop(stops, expenses, analysis.totalCostCents),
    [stops, expenses, analysis.totalCostCents]
  );
  const awards = useMemo(
    () => computeTripAwards(trip, members, analysis),
    [trip, members, analysis]
  );
  const carbon = useMemo(
    () => computeCarbonFootprint(stops, members.length),
    [stops, members.length]
  );
  const activityLog = useMemo(
    () => buildActivityLog(trip, members, stops, expenses, settlements, auditLogs),
    [trip, members, stops, expenses, settlements, auditLogs]
  );

  function isTransferRecorded(fromId: string, toId: string, amountCents: number): boolean {
    return settlements.some(
      (s) =>
        s.is_paid &&
        s.from_member_id === fromId &&
        s.to_member_id === toId &&
        s.amount_cents === amountCents
    );
  }

  function buildShareText(): string {
    const lines: string[] = [
      `*tripsplit Summary — ${trip.name}* (${trip.origin} → ${trip.destination})`,
      `Total Spend: ${formatMoney(analysis.totalCostCents, trip.base_currency)} | Per Person Avg: ${formatMoney(
        analysis.perPersonAverageCents,
        trip.base_currency
      )}`,
    ];
    if (awards.length > 0) {
      lines.push('');
      lines.push('*Trip Awards:*');
      awards.forEach((a) => {
        lines.push(`• ${a.title}: ${a.winner} (${a.detail})`);
      });
    }
    lines.push('');
    lines.push('*Settlement Plan:*');
    if (analysis.simplifiedTransfers.length === 0) {
      lines.push('All settled! No payments required.');
    } else {
      analysis.simplifiedTransfers.forEach((t, idx) => {
        const from = memberMap.get(t.fromMemberId)?.name ?? 'Member';
        const to = memberMap.get(t.toMemberId)?.name ?? 'Member';
        lines.push(
          `${idx + 1}. ${from} pays ${to}: ${formatMoney(t.amountCents, trip.base_currency)}`
        );
      });
    }
    return lines.join('\n');
  }

  function handleCopySummary() {
    navigator.clipboard.writeText(buildShareText());
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2200);
  }

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(buildShareText())}`;

  function handleExportCsv() {
    const rows: string[][] = [
      ['Section', 'Date', 'Title/From', 'Category/To', 'Paid By', 'Amount', 'Details'],
    ];

    for (const exp of expenses) {
      const payer = memberMap.get(exp.paid_by_member_id)?.name ?? 'Unknown';
      const splitDetails = exp.splits
        .filter((s) => s.amount_cents > 0)
        .map(
          (s) =>
            `${memberMap.get(s.member_id)?.name ?? 'Member'}=${fromCents(s.amount_cents)}`
        )
        .join('; ');
      rows.push([
        'Expense',
        exp.expense_date.slice(0, 10),
        exp.title,
        exp.category,
        payer,
        String(fromCents(exp.amount_cents)),
        splitDetails,
      ]);
    }

    for (const t of analysis.simplifiedTransfers) {
      const from = memberMap.get(t.fromMemberId)?.name ?? 'Member';
      const to = memberMap.get(t.toMemberId)?.name ?? 'Member';
      rows.push([
        'Settlement',
        trip.end_date,
        from,
        to,
        from,
        String(fromCents(t.amountCents)),
        'Minimized transfer',
      ]);
    }

    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${trip.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-tripsplit.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Status Banner + Admin Close / Export Controls */}
      <div
        className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-5 ${
          isClosed
            ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/40'
            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
        }`}
      >
        <div>
          <div className="flex items-center gap-2">
            {isClosed ? (
              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" /> Trip Closed &amp; Settled
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[#FF5A5F]">
                <Sparkles className="h-3.5 w-3.5" /> Live Analysis Preview
              </span>
            )}
            {trip.closed_at && (
              <span className="text-xs text-emerald-800 dark:text-emerald-300">
                · {new Date(trip.closed_at).toLocaleDateString()}
              </span>
            )}
          </div>
          <h2 className="mt-1 font-display text-xl font-bold text-[#1A2340] dark:text-white">
            End-of-Trip Analysis &amp; Settlement Plan
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {isClosed
              ? 'Finalized cost breakdown, spending trends, and simplified peer-to-peer payouts.'
              : 'Previewing live analytics. Close the trip when everyone finishes adding expenses to lock the settlement.'}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopySummary}
            aria-label="Copy trip summary for WhatsApp"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {copiedSummary ? (
              <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            {copiedSummary ? 'Copied for WhatsApp!' : 'Copy for WhatsApp'}
          </button>
          <span className="sr-only" role="status" aria-live="polite">
            {copiedSummary ? 'Trip summary copied for WhatsApp.' : ''}
          </span>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
          >
            <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
          </a>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Printer className="h-3.5 w-3.5" /> Print / PDF
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => onToggleTripStatus(isClosed ? 'active' : 'closed')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm transition ${
                isClosed
                  ? 'bg-[#1A2340] hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600'
                  : 'bg-[#FF5A5F] hover:bg-[#e14b50]'
              }`}
            >
              {isClosed ? (
                <>
                  <RotateCcw className="h-3.5 w-3.5" /> Reopen Trip
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" /> Close Trip &amp; Settle
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Ruled KPI Metrics Strip */}
      <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Trip Cost
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-[#1A2340] tabular-nums dark:text-white">
            {formatMoney(analysis.totalCostCents, trip.base_currency)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Across {analysis.expenseCount} expenses
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Avg Per Member
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-[#FF5A5F] tabular-nums">
            {formatMoney(analysis.perPersonAverageCents, trip.base_currency)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {analysis.totalMemberCount} trip members
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Fixed Advance Costs
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-[#FF821C] tabular-nums">
            {formatMoney(analysis.fixedAdvanceTotalCents, trip.base_currency)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Pre-booked stays &amp; travel
          </div>
        </div>

        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Settlement Transfers
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-emerald-600 tabular-nums dark:text-emerald-400">
            {analysis.simplifiedTransfers.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {analysis.unoptimizedTransactionCount > analysis.simplifiedTransfers.length
              ? `Simplified from ${analysis.unoptimizedTransactionCount} raw pairs`
              : 'Minimum possible'}
          </div>
        </div>
      </div>

      {/* Live Budget Burn-Rate Meter */}
      {(burnRate || isAdmin) && (
        <div className="print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Gauge
                className={`h-4 w-4 ${
                  burnRate?.isOverBudget
                    ? 'text-rose-600'
                    : burnRate && burnRate.percentUsed >= 75
                      ? 'text-[#FF821C]'
                      : 'text-emerald-600'
                }`}
              />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Live Budget Burn-Rate Meter
              </h3>
            </div>

            {isAdmin && !editingBudget && (
              <button
                type="button"
                onClick={() => {
                  setBudgetDraft(
                    trip.budget_cents ? String(fromCents(trip.budget_cents)) : ''
                  );
                  setEditingBudget(true);
                }}
                className="no-print inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Pencil className="h-3 w-3" />
                {burnRate ? 'Edit Budget' : 'Set Group Budget'}
              </button>
            )}
          </div>

          {editingBudget && isAdmin && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingBudget(true);
                try {
                  const val = budgetDraft.trim() ? Number(budgetDraft) : 0;
                  await onUpdateBudget(val > 0 ? toCents(val) : null);
                  setEditingBudget(false);
                } finally {
                  setSavingBudget(false);
                }
              }}
              className="mt-3 flex flex-wrap items-center gap-2"
            >
              <input
                type="number"
                min="0"
                step="100"
                value={budgetDraft}
                onChange={(e) => setBudgetDraft(e.target.value)}
                placeholder="e.g. 40000"
                className="w-44 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <button
                type="submit"
                disabled={savingBudget}
                className="rounded-lg bg-[#1A2340] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#26335c] dark:bg-[#FF5A5F]"
              >
                {savingBudget ? 'Saving...' : 'Save Budget'}
              </button>
              <button
                type="button"
                onClick={() => setEditingBudget(false)}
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
                        ? 'text-[#FF821C]'
                        : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {burnRate.percentUsed}% used
                </span>
              </div>

              <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all ${
                    burnRate.isOverBudget
                      ? 'bg-rose-600'
                      : burnRate.percentUsed >= 75
                        ? 'bg-[#FF821C]'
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
            !editingBudget && (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                No group budget target set yet. Set one to track daily burn-rate and
                projected depletion day.
              </p>
            )
          )}
        </div>
      )}

      {/* Category Breakdown, Day-Wise Trend, Cost per Stop & Paid vs Consumed Charts */}
      <SettlementCharts
        trip={trip}
        analysis={analysis}
        costPerStop={costPerStop}
      />

      {/* Minimised Settlement Plan + Before/After Debt Simplification Visualizer */}
      <div className="print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Minimised Settlement Plan
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Exact transactions to settle all balances with zero circular payments.
            </p>
          </div>
          {analysis.rawIouCount > analysis.simplifiedTransfers.length && (
            <span className="rounded-full bg-emerald-50 px-3 py-1 font-mono text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              {Math.round(
                ((analysis.rawIouCount - analysis.simplifiedTransfers.length) /
                  analysis.rawIouCount) *
                  100
              )}
              % fewer UPI pings
            </span>
          )}
        </div>

        {/* Before vs After Debt Simplification Comparison */}
        {analysis.rawIouCount > 0 && (
          <div className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-800/50">
            <div className="space-y-1.5 border-b border-slate-200 pb-3 sm:border-b-0 sm:border-r sm:pb-0 sm:pr-3 dark:border-slate-700">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Before · Raw IOUs
                </span>
                <span className="font-mono text-xs font-extrabold text-rose-600 dark:text-rose-400">
                  {analysis.rawIouCount} expense IOUs ({analysis.rawIouTransfers.length} pairs)
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {analysis.rawIouTransfers.map((r, idx) => (
                  <span
                    key={`raw-${r.fromMemberId}-${r.toMemberId}-${idx}`}
                    className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    {memberMap.get(r.fromMemberId)?.name ?? 'Member'} →{' '}
                    {memberMap.get(r.toMemberId)?.name ?? 'Member'}:{' '}
                    {formatMoney(r.amountCents, trip.base_currency)}
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 sm:pl-1">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  After · tripsplit Plan
                </span>
                <span className="font-mono text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                  {analysis.simplifiedTransfers.length} transfer
                  {analysis.simplifiedTransfers.length === 1 ? '' : 's'}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {analysis.rawIouCount > analysis.simplifiedTransfers.length
                  ? `Collapsed ${analysis.rawIouCount} raw IOUs into ${
                      analysis.simplifiedTransfers.length
                    } direct transfer${
                      analysis.simplifiedTransfers.length === 1 ? '' : 's'
                    } (${
                      analysis.rawIouCount - analysis.simplifiedTransfers.length
                    } fewer awkward UPI pings).`
                  : 'Already at theoretical minimum transfers.'}
              </p>
            </div>
          </div>
        )}

        {analysis.simplifiedTransfers.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            Every member&apos;s balance is zero — nothing left to settle!
          </div>
        ) : (
          <div className="space-y-2.5">
            {analysis.simplifiedTransfers.map((t, idx) => {
              const from = memberMap.get(t.fromMemberId);
              const to = memberMap.get(t.toMemberId);
              const paid = isTransferRecorded(t.fromMemberId, t.toMemberId, t.amountCents);
              const key = `${t.fromMemberId}-${t.toMemberId}-${t.amountCents}`;
              const amountMajor = fromCents(t.amountCents).toFixed(2);
              const upiHref =
                trip.base_currency === 'INR' && to?.upi_id
                  ? `upi://pay?pa=${encodeURIComponent(to.upi_id)}&pn=${encodeURIComponent(
                      to.name
                    )}&am=${amountMajor}&cu=INR&tn=${encodeURIComponent(
                      `tripsplit ${trip.name}`
                    )}`
                  : null;

              return (
                <div
                  key={key}
                  className={`flex flex-col justify-between gap-3 rounded-xl border px-4 py-3.5 sm:flex-row sm:items-center ${
                    paid
                      ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/30'
                      : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                      {idx + 1}
                    </span>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-bold text-rose-600 dark:text-rose-400">
                        {from?.name ?? 'Member'}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        pays
                      </span>
                      <ArrowRight className="h-4 w-4 text-slate-400" />
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        {to?.name ?? 'Member'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-base font-extrabold text-slate-900 tabular-nums dark:text-white">
                      {formatMoney(t.amountCents, trip.base_currency)}
                    </span>

                    {upiHref && !paid && (
                      <a
                        href={upiHref}
                        className="no-print inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-[#181C62] hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                      >
                        <Smartphone className="h-3.5 w-3.5" /> Pay UPI
                      </a>
                    )}

                    {paid ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Settled
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={recordingKey === key}
                        onClick={async () => {
                          setRecordingKey(key);
                          try {
                            await onRecordPayment({
                              fromMemberId: t.fromMemberId,
                              toMemberId: t.toMemberId,
                              amountCents: t.amountCents,
                            });
                          } finally {
                            setRecordingKey(null);
                          }
                        }}
                        className="no-print rounded-lg bg-[#1A2340] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-[#FF5A5F] dark:hover:bg-[#e14b50]"
                      >
                        {recordingKey === key ? 'Saving...' : 'Mark Paid'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Trip Superlatives / Awards & Carbon Summary */}
      {(awards.length > 0 || carbon.totalDistanceKm > 0) && (
        <div className="print-break-inside-avoid space-y-4">
          {awards.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Award className="h-4 w-4 text-[#FF821C]" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Trip Awards
                  </h3>
                </div>
                <span className="text-[11px] text-slate-400">
                  Auto-calculated superlatives
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {awards.map((a) => {
                  const Icon =
                    a.icon === 'bank'
                      ? Landmark
                      : a.icon === 'peak'
                        ? Flame
                        : a.icon === 'late'
                          ? Clock
                          : Award;
                  return (
                    <div
                      key={a.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/60"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <Icon className="h-3.5 w-3.5 text-[#FF5A5F]" />
                        {a.title}
                      </div>
                      <div className="mt-1 text-sm font-extrabold text-[#1A2340] dark:text-white">
                        {a.winner}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {a.detail}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {carbon.totalDistanceKm > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-5 py-3.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/40">
              <div className="flex items-center gap-2.5 text-emerald-900 dark:text-emerald-200">
                <Leaf className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  <strong>Route Carbon Footprint:</strong> {carbon.totalDistanceKm.toLocaleString()} km
                  across {carbon.legCount} legs ·{' '}
                  <strong className="font-mono">{carbon.co2PerPersonKg} kg CO₂</strong> per person (
                  <span className="font-mono">{carbon.totalCo2Kg} kg</span> group total)
                </span>
              </div>
              {carbon.savedVsCarKg > 0 && (
                <span className="rounded-full bg-emerald-600 px-3 py-1 font-mono text-[11px] font-bold text-white">
                  Saved ~{carbon.savedVsCarKg} kg CO₂ vs. driving cars
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Live Activity & Audit Log */}
      <div className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#181C62] dark:text-[#FF5A5F]" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Live Activity &amp; Audit Log
            </h3>
          </div>
          <span className="text-[11px] font-medium text-slate-400">
            Tracks adds, edits, deletions &amp; joins
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {activityLog.map((entry) => (
            <div
              key={entry.id}
              className="flex items-center justify-between gap-4 py-2.5 text-xs"
            >
              <span className="text-slate-700 dark:text-slate-300">
                {entry.message}
              </span>
              <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                {new Date(entry.timestamp).toLocaleTimeString(undefined, {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
});
