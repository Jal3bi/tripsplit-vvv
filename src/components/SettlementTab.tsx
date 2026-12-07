'use client';

import { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Lock,
  Printer,
  RotateCcw,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { formatMoney, fromCents } from '@/lib/tripsplit-engine';
import type {
  ExpenseWithSplits,
  Member,
  SettlementPayment,
  Trip,
  TripAnalysis,
} from '@/lib/types';

interface SettlementTabProps {
  trip: Trip;
  members: Member[];
  expenses: ExpenseWithSplits[];
  settlements: SettlementPayment[];
  analysis: TripAnalysis;
  actingMember: Member | null;
  onToggleTripStatus: (nextStatus: 'active' | 'closed') => Promise<void>;
  onRecordPayment: (payload: {
    fromMemberId: string;
    toMemberId: string;
    amountCents: number;
  }) => Promise<void>;
}

export function SettlementTab({
  trip,
  members,
  expenses,
  settlements,
  analysis,
  actingMember,
  onToggleTripStatus,
  onRecordPayment,
}: SettlementTabProps) {
  const isClosed = trip.status === 'closed';
  const isAdmin = actingMember?.role === 'admin';
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [recordingKey, setRecordingKey] = useState<string | null>(null);

  const nonZeroCategories = analysis.categoryBreakdown.filter((c) => c.amountCents > 0);
  const maxDayCents = Math.max(
    1,
    ...analysis.dayWiseTrend.map((d) => d.amountCents)
  );
  const maxMemberBarCents = Math.max(
    1,
    ...analysis.memberSummaries.flatMap((m) => [m.paidCents, m.consumedCents])
  );

  // Donut chart SVG geometry
  const donutRadius = 60;
  const donutCircumference = 2 * Math.PI * donutRadius;
  let runningOffset = 0;

  function isTransferRecorded(fromId: string, toId: string, amountCents: number): boolean {
    return settlements.some(
      (s) =>
        s.is_paid &&
        s.from_member_id === fromId &&
        s.to_member_id === toId &&
        s.amount_cents === amountCents
    );
  }

  function handleCopySummary() {
    const lines: string[] = [
      `TripSplit Summary — ${trip.name} (${trip.origin} → ${trip.destination})`,
      `Total Spend: ${formatMoney(analysis.totalCostCents, trip.base_currency)} | Per Person Avg: ${formatMoney(
        analysis.perPersonAverageCents,
        trip.base_currency
      )}`,
      '',
      'Settlement Plan:',
    ];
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
    navigator.clipboard.writeText(lines.join('\n'));
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2200);
  }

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
        className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 shadow-sm ${
          isClosed
            ? 'border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50/70'
            : 'border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50/60'
        }`}
      >
        <div>
          <div className="flex items-center gap-2">
            {isClosed ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                <CheckCircle2 className="h-3.5 w-3.5" /> Trip Closed &amp; Settled
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                <Sparkles className="h-3.5 w-3.5" /> Live Settlement Preview
              </span>
            )}
            {trip.closed_at && (
              <span className="text-xs text-emerald-800">
                Closed {new Date(trip.closed_at).toLocaleDateString()}
              </span>
            )}
          </div>
          <h2 className="mt-1.5 text-lg font-extrabold text-slate-900">
            End-of-Trip Analysis &amp; Settlement Plan
          </h2>
          <p className="text-xs text-slate-600">
            {isClosed
              ? 'Finalized cost breakdown, spending trends, and simplified peer-to-peer payouts.'
              : 'Previewing live analytics. Close the trip when everyone finishes adding expenses to lock the settlement.'}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {copiedSummary ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedSummary ? 'Copied Summary' : 'Copy Summary'}
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" /> Print / PDF
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => onToggleTripStatus(isClosed ? 'active' : 'closed')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm transition ${
                isClosed
                  ? 'bg-slate-800 hover:bg-slate-900'
                  : 'bg-emerald-600 hover:bg-emerald-700'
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

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Trip Cost
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
            {formatMoney(analysis.totalCostCents, trip.base_currency)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            Across {analysis.expenseCount} expenses
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Avg Per Member
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-blue-700 tabular-nums">
            {formatMoney(analysis.perPersonAverageCents, trip.base_currency)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            {analysis.totalMemberCount} trip members
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Fixed Advance Costs
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-amber-700 tabular-nums">
            {formatMoney(analysis.fixedAdvanceTotalCents, trip.base_currency)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">Pre-booked hotels &amp; travel</div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Settlement Transfers
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-emerald-700 tabular-nums">
            {analysis.simplifiedTransfers.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            {analysis.unoptimizedTransactionCount > analysis.simplifiedTransfers.length
              ? `Simplified from ${analysis.unoptimizedTransactionCount} raw pairs`
              : 'Minimum possible'}
          </div>
        </div>
      </div>

      {/* Minimised Settlement Plan */}
      <div className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Minimised Settlement Plan
            </h3>
            <p className="text-xs text-slate-500">
              Exact transactions to settle all balances with zero circular payments.
            </p>
          </div>
        </div>

        {analysis.simplifiedTransfers.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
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
                      `TripSplit ${trip.name}`
                    )}`
                  : null;

              return (
                <div
                  key={key}
                  className={`flex flex-col justify-between gap-3 rounded-xl border px-4 py-3.5 sm:flex-row sm:items-center ${
                    paid
                      ? 'border-emerald-200 bg-emerald-50/50'
                      : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-700">
                      {idx + 1}
                    </span>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-bold text-rose-700">
                        {from?.name ?? 'Member'}
                      </span>
                      <span className="text-xs text-slate-500">pays</span>
                      <ArrowRight className="h-4 w-4 text-slate-400" />
                      <span className="font-bold text-emerald-700">
                        {to?.name ?? 'Member'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-base font-extrabold text-slate-900 tabular-nums">
                      {formatMoney(t.amountCents, trip.base_currency)}
                    </span>

                    {upiHref && !paid && (
                      <a
                        href={upiHref}
                        className="no-print inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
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
                        className="no-print rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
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

      {/* Charts Row: Category Breakdown + Day-Wise Spending Trend */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Category Breakdown (Donut + Bars) */}
        <div className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">Category-Wise Breakdown</h3>
          <p className="text-xs text-slate-500">Share of total spending by category</p>

          {nonZeroCategories.length === 0 ? (
            <p className="mt-8 text-center text-xs text-slate-400">
              No expense data to chart yet.
            </p>
          ) : (
            <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row">
              <div className="relative h-40 w-40 shrink-0">
                <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90">
                  <circle
                    cx="80"
                    cy="80"
                    r={donutRadius}
                    fill="transparent"
                    stroke="#f1f5f9"
                    strokeWidth="22"
                  />
                  {nonZeroCategories.map((cat) => {
                    const segLen = (cat.percentage / 100) * donutCircumference;
                    const dashArray = `${segLen} ${donutCircumference - segLen}`;
                    const dashOffset = -runningOffset;
                    runningOffset += segLen;
                    return (
                      <circle
                        key={cat.category}
                        cx="80"
                        cy="80"
                        r={donutRadius}
                        fill="transparent"
                        stroke={cat.color}
                        strokeWidth="22"
                        strokeDasharray={dashArray}
                        strokeDashoffset={dashOffset}
                      />
                    );
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[10px] font-bold uppercase text-slate-400">Total</span>
                  <span className="font-mono text-xs font-extrabold text-slate-900 tabular-nums">
                    {formatMoney(analysis.totalCostCents, trip.base_currency)}
                  </span>
                </div>
              </div>

              <div className="w-full flex-1 space-y-2.5">
                {nonZeroCategories.map((cat) => (
                  <div key={cat.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        {cat.label}
                      </span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {formatMoney(cat.amountCents, trip.base_currency)}{' '}
                        <span className="font-sans text-[11px] font-medium text-slate-400">
                          ({cat.percentage.toFixed(1)}%)
                        </span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(3, cat.percentage)}%`,
                          backgroundColor: cat.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Day-Wise Spending Trend */}
        <div className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">Day-Wise Spending Trend</h3>
          <p className="text-xs text-slate-500">
            Daily spend &amp; cumulative trip expenditure
          </p>

          {analysis.dayWiseTrend.length === 0 ? (
            <p className="mt-8 text-center text-xs text-slate-400">
              No dated expenses logged yet.
            </p>
          ) : (
            <div className="mt-5 space-y-3">
              <div className="flex h-44 items-end gap-3 overflow-x-auto border-b border-slate-200 px-2 pb-2 pt-6">
                {analysis.dayWiseTrend.map((day) => {
                  const pct = Math.max(8, Math.round((day.amountCents / maxDayCents) * 100));
                  return (
                    <div
                      key={day.date}
                      className="flex min-w-[68px] flex-1 flex-col items-center justify-end gap-1.5"
                    >
                      <span className="font-mono text-[10px] font-bold text-slate-700 tabular-nums">
                        {formatMoney(day.amountCents, trip.base_currency)}
                      </span>
                      <div className="flex h-28 w-full items-end justify-center">
                        <div
                          className="w-9 rounded-t-lg bg-gradient-to-t from-blue-600 to-indigo-500 transition-all"
                          style={{ height: `${pct}%` }}
                          title={`${day.dayLabel}: ${formatMoney(
                            day.amountCents,
                            trip.base_currency
                          )}`}
                        />
                      </div>
                      <span className="text-center text-[10px] font-semibold text-slate-600">
                        {day.dayLabel}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Peak day:{' '}
                  <strong className="text-slate-800">
                    {
                      [...analysis.dayWiseTrend].sort(
                        (a, b) => b.amountCents - a.amountCents
                      )[0]?.dayLabel
                    }
                  </strong>
                </span>
                <span>
                  Cumulative total:{' '}
                  <strong className="font-mono text-slate-900">
                    {formatMoney(analysis.totalCostCents, trip.base_currency)}
                  </strong>
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Paid vs. Consumed Audit Table & Comparison Bars */}
      <div className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Paid vs. Actually Consumed
            </h3>
            <p className="text-xs text-slate-500">
              Transparent audit of what each person paid out of pocket versus their fair
              share of expenses.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" /> Paid
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> Consumed
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <th className="py-2.5 pr-4">Member</th>
                <th className="w-1/3 py-2.5 pr-4">Comparison</th>
                <th className="py-2.5 pr-4 text-right">Paid</th>
                <th className="py-2.5 pr-4 text-right">Consumed</th>
                <th className="py-2.5 text-right">Net Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {analysis.memberSummaries.map((s) => {
                const paidW = Math.round((s.paidCents / maxMemberBarCents) * 100);
                const consW = Math.round((s.consumedCents / maxMemberBarCents) * 100);
                return (
                  <tr key={s.member.id}>
                    <td className="py-3 pr-4">
                      <div className="font-bold text-slate-900">{s.member.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {s.participatedExpenseCount} split
                        {s.participatedExpenseCount === 1 ? '' : 's'}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="space-y-1">
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-blue-600"
                            style={{ width: `${paidW}%` }}
                          />
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-amber-500"
                            style={{ width: `${consW}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-right font-mono font-semibold text-slate-800 tabular-nums">
                      {formatMoney(s.paidCents, trip.base_currency)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono font-semibold text-slate-800 tabular-nums">
                      {formatMoney(s.consumedCents, trip.base_currency)}
                    </td>
                    <td
                      className={`py-3 text-right font-mono font-extrabold tabular-nums ${
                        s.netBalanceCents > 0
                          ? 'text-emerald-700'
                          : s.netBalanceCents < 0
                            ? 'text-rose-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {s.netBalanceCents > 0 ? '+' : ''}
                      {formatMoney(s.netBalanceCents, trip.base_currency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
