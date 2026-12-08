'use client';

import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Lock,
  MessageCircle,
  Printer,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { formatMoney, formatShortDate, fromCents } from '@/lib/format';
import type {
  ExpenseWithSplits,
  Member,
  Trip,
  TripAnalysis,
  TripAward,
} from '@/lib/types';

interface ExportActionsProps {
  trip: Trip;
  expenses: ExpenseWithSplits[];
  analysis: TripAnalysis;
  awards: TripAward[];
  memberMap: Map<string, Member>;
  isAdmin: boolean;
  onToggleTripStatus: (nextStatus: 'active' | 'closed') => Promise<void>;
}

function buildShareText(
  trip: Trip,
  analysis: TripAnalysis,
  awards: TripAward[],
  memberMap: Map<string, Member>
): string {
  const lines: string[] = [
    `*tripsplit Summary — ${trip.name}* (${trip.origin} → ${trip.destination})`,
    `Total Spend: ${formatMoney(analysis.totalCostCents, trip.base_currency)} | Per Person Avg: ${formatMoney(
      analysis.perPersonAverageCents,
      trip.base_currency
    )}`,
  ];
  if (awards.length > 0) {
    lines.push('', '*Trip Awards:*');
    for (const a of awards) {
      lines.push(`• ${a.title}: ${a.winner} (${a.detail})`);
    }
  }
  lines.push('', '*Settlement Plan:*');
  if (analysis.simplifiedTransfers.length === 0) {
    lines.push('All settled! No pending transfers.');
  } else {
    for (const t of analysis.simplifiedTransfers) {
      const from = memberMap.get(t.fromMemberId)?.name ?? 'Member';
      const to = memberMap.get(t.toMemberId)?.name ?? 'Member';
      lines.push(
        `• ${from} pays ${to}: ${formatMoney(t.amountCents, trip.base_currency)}`
      );
    }
  }
  return lines.join('\n');
}

function downloadTripCsv(
  trip: Trip,
  expenses: ExpenseWithSplits[],
  analysis: TripAnalysis,
  memberMap: Map<string, Member>
) {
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
      'Near-minimal transfer',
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

export function ExportActions({
  trip,
  expenses,
  analysis,
  awards,
  memberMap,
  isAdmin,
  onToggleTripStatus,
}: ExportActionsProps) {
  const [copiedSummary, setCopiedSummary] = useState(false);
  const isClosed = trip.status === 'closed';
  const shareText = buildShareText(trip, analysis, awards, memberMap);
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  function handleCopy() {
    navigator.clipboard.writeText(shareText);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2200);
  }

  return (
    <>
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
                <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" /> Trip Closed
                &amp; Settled
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-wider text-brand-coral">
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5" /> Live Analysis
                Preview
              </span>
            )}
            {trip.closed_at && (
              <span className="text-xs text-emerald-800 dark:text-emerald-300">
                · {formatShortDate(trip.closed_at)}
              </span>
            )}
          </div>
          <h2 className="mt-1 font-display text-xl font-bold text-brand-navy dark:text-white">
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
            onClick={handleCopy}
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
            <MessageCircle aria-hidden="true" className="h-3.5 w-3.5" /> WhatsApp
          </a>
          <button
            type="button"
            onClick={() => downloadTripCsv(trip, expenses, analysis, memberMap)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download aria-hidden="true" className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Printer aria-hidden="true" className="h-3.5 w-3.5" /> Print / PDF
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => onToggleTripStatus(isClosed ? 'active' : 'closed')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm transition ${
                isClosed
                  ? 'bg-brand-navy hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600'
                  : 'bg-brand-coral hover:bg-brand-coral-hover'
              }`}
            >
              {isClosed ? (
                <>
                  <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" /> Reopen Trip
                </>
              ) : (
                <>
                  <Lock aria-hidden="true" className="h-3.5 w-3.5" /> Close Trip &amp;
                  Settle
                </>
              )}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
        <div className="p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Trip Cost
          </div>
          <div className="mt-1 font-mono text-2xl font-extrabold text-brand-navy tabular-nums dark:text-white">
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
          <div className="mt-1 font-mono text-2xl font-extrabold text-brand-coral tabular-nums">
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
          <div className="mt-1 font-mono text-2xl font-extrabold text-brand-orange tabular-nums">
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
              : 'At most N-1 payouts'}
          </div>
        </div>
      </div>
    </>
  );
}
