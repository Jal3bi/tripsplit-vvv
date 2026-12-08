'use client';

import { useMemo, useState } from 'react';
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
  MapPin,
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

/**
 * Computes a clean rounded Y-axis ceiling for charts (e.g. 9000 -> 10000).
 */
function computeNiceMaxCents(rawMaxCents: number): number {
  if (rawMaxCents <= 0) return 100000; // ₹1,000 default
  const major = rawMaxCents / 100;
  const magnitude = Math.pow(10, Math.floor(Math.log10(major)));
  const norm = major / magnitude;
  let niceNorm = 10;
  if (norm <= 1) niceNorm = 1;
  else if (norm <= 2) niceNorm = 2;
  else if (norm <= 2.5) niceNorm = 2.5;
  else if (norm <= 5) niceNorm = 5;
  else if (norm <= 7.5) niceNorm = 7.5;
  return Math.ceil(niceNorm * magnitude) * 100;
}

/**
 * Builds a smooth Catmull-Rom-like cubic SVG path through chart points.
 */
function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX.toFixed(1)} ${p0.y.toFixed(1)}, ${midX.toFixed(1)} ${p1.y.toFixed(
      1
    )}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export function SettlementTab({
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
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState(
    trip.budget_cents ? String(fromCents(trip.budget_cents)) : ''
  );
  const [savingBudget, setSavingBudget] = useState(false);

  const nonZeroCategories = analysis.categoryBreakdown.filter((c) => c.amountCents > 0);
  const burnRate = useMemo(
    () => computeBudgetBurnRate(trip, analysis.totalCostCents, expenses),
    [trip, analysis.totalCostCents, expenses]
  );
  const costPerStop = useMemo(
    () => computeCostPerStop(stops, expenses, analysis.totalCostCents),
    [stops, expenses, analysis.totalCostCents]
  );
  const maxStopCents = Math.max(1, ...costPerStop.map((s) => s.amountCents));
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

  // Donut chart geometry (clean ring with crisp white/dark gaps)
  const donutRadius = 56;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const gapPx = nonZeroCategories.length > 1 ? 3 : 0;
  let runningOffset = 0;

  // Day-wise Spending Trend combo bar+line SVG geometry
  const dayChartW = 480;
  const dayChartH = 220;
  const dayPad = { top: 18, right: 16, bottom: 34, left: 54 };
  const dayInnerW = dayChartW - dayPad.left - dayPad.right;
  const dayInnerH = dayChartH - dayPad.top - dayPad.bottom;
  const dayNiceMax = computeNiceMaxCents(
    Math.max(0, ...analysis.dayWiseTrend.map((d) => d.amountCents))
  );
  const dayYGridTicks = [0, 0.25, 0.5, 0.75, 1];
  const dayCount = Math.max(1, analysis.dayWiseTrend.length);
  const daySlotW = dayInnerW / dayCount;
  const dayBarW = Math.min(44, Math.max(14, daySlotW * 0.62));
  const dayPoints = analysis.dayWiseTrend.map((d, idx) => {
    const cx = dayPad.left + daySlotW * idx + daySlotW / 2;
    const ratio = Math.min(1, d.amountCents / dayNiceMax);
    const cy = dayPad.top + dayInnerH - ratio * dayInnerH;
    return { x: cx, y: cy, item: d };
  });
  const dayTrendPath = buildSmoothPath(dayPoints);

  // Paid vs Consumed by Member grouped vertical bar chart geometry
  const memChartW = 780;
  const memChartH = 220;
  const memPad = { top: 18, right: 20, bottom: 34, left: 60 };
  const memInnerW = memChartW - memPad.left - memPad.right;
  const memInnerH = memChartH - memPad.top - memPad.bottom;
  const memNiceMax = computeNiceMaxCents(
    Math.max(0, ...analysis.memberSummaries.flatMap((m) => [m.paidCents, m.consumedCents]))
  );
  const memCount = Math.max(1, analysis.memberSummaries.length);
  const memSlotW = memInnerW / memCount;
  const memBarW = Math.min(54, Math.max(16, memSlotW * 0.3));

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
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {copiedSummary ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copiedSummary ? 'Copied for WhatsApp!' : 'Copy for WhatsApp'}
          </button>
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

      {/* Top Charts Row: Category-wise Breakdown + Day-wise Spending Trend */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Category-wise Breakdown (Donut Ring + Clean Legend Table) */}
        <div className="print-break-inside-avoid flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Category-wise Breakdown
            </h3>
          </div>

          {nonZeroCategories.length === 0 ? (
            <p className="my-12 text-center text-xs text-slate-400">
              No expense data to chart yet.
            </p>
          ) : (
            <div className="mt-4 flex flex-col items-center gap-6">
              <div className="relative h-44 w-44 shrink-0">
                <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90">
                  <circle
                    cx="80"
                    cy="80"
                    r={donutRadius}
                    fill="transparent"
                    className="stroke-slate-100 dark:stroke-slate-800"
                    strokeWidth="26"
                  />
                  {nonZeroCategories.map((cat) => {
                    const segLen = Math.max(
                      0,
                      (cat.percentage / 100) * donutCircumference - gapPx
                    );
                    const dashArray = `${segLen} ${donutCircumference - segLen}`;
                    const dashOffset = -runningOffset;
                    runningOffset += (cat.percentage / 100) * donutCircumference;
                    const strokeColor =
                      cat.category === 'stay' ? 'var(--chart-navy)' : cat.color;
                    return (
                      <circle
                        key={cat.category}
                        cx="80"
                        cy="80"
                        r={donutRadius}
                        fill="transparent"
                        stroke={strokeColor}
                        strokeWidth="26"
                        strokeDasharray={dashArray}
                        strokeDashoffset={dashOffset}
                      />
                    );
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Total
                  </span>
                  <span className="font-mono text-xs font-extrabold text-slate-900 tabular-nums dark:text-white">
                    {formatMoney(analysis.totalCostCents, trip.base_currency)}
                  </span>
                </div>
              </div>

              <div className="w-full space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                {nonZeroCategories.map((cat) => {
                  const dotColor =
                    cat.category === 'stay' ? 'var(--chart-navy)' : cat.color;
                  return (
                    <div
                      key={cat.category}
                      className="flex items-center justify-between text-xs"
                    >
                      <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: dotColor }}
                        />
                        {cat.label}
                      </span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                        {formatMoney(cat.amountCents, trip.base_currency)}{' '}
                        <span className="text-slate-400">
                          ({Math.round(cat.percentage)}%)
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Day-wise Spending Trend (Combo Bar + Smooth Trend Line Chart) */}
        <div className="print-break-inside-avoid flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Day-wise Spending Trend
            </h3>
            {hoveredDayIdx !== null && analysis.dayWiseTrend[hoveredDayIdx] && (
              <span className="rounded-lg bg-orange-50 px-2 py-0.5 font-mono text-[11px] font-bold text-[#FF821C] dark:bg-orange-950/50">
                {analysis.dayWiseTrend[hoveredDayIdx].shortDate}:{' '}
                {formatMoney(
                  analysis.dayWiseTrend[hoveredDayIdx].amountCents,
                  trip.base_currency
                )}
              </span>
            )}
          </div>

          {analysis.dayWiseTrend.length === 0 ? (
            <p className="my-12 text-center text-xs text-slate-400">
              No trip dates configured.
            </p>
          ) : (
            <div className="mt-3">
              <svg
                viewBox={`0 0 ${dayChartW} ${dayChartH}`}
                className="h-56 w-full overflow-visible"
              >
                {/* Horizontal gridlines & Y-axis labels */}
                {dayYGridTicks.map((t) => {
                  const y = dayPad.top + dayInnerH - t * dayInnerH;
                  const valCents = Math.round(dayNiceMax * t);
                  return (
                    <g key={t}>
                      <line
                        x1={dayPad.left}
                        y1={y}
                        x2={dayChartW - dayPad.right}
                        y2={y}
                        className={
                          t === 0
                            ? 'stroke-slate-300 dark:stroke-slate-700'
                            : 'stroke-slate-200 dark:stroke-slate-800'
                        }
                        strokeDasharray={t === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={dayPad.left - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-slate-400 font-mono text-[10px]"
                      >
                        {formatMoney(valCents, trip.base_currency)}
                      </text>
                    </g>
                  );
                })}

                {/* Vertical gridlines + Daily Spend Orange Bars + X labels */}
                {dayPoints.map((pt, idx) => {
                  const barH = Math.max(0, dayPad.top + dayInnerH - pt.y);
                  const bx = pt.x - dayBarW / 2;
                  return (
                    <g
                      key={pt.item.date}
                      onMouseEnter={() => setHoveredDayIdx(idx)}
                      onMouseLeave={() => setHoveredDayIdx(null)}
                      className="cursor-pointer"
                    >
                      <line
                        x1={pt.x}
                        y1={dayPad.top}
                        x2={pt.x}
                        y2={dayPad.top + dayInnerH}
                        className="stroke-slate-100 dark:stroke-slate-800/80"
                        strokeDasharray="3 3"
                      />
                      {barH > 0 && (
                        <rect
                          x={bx}
                          y={pt.y}
                          width={dayBarW}
                          height={barH}
                          rx={5}
                          ry={5}
                          fill="#FF821C"
                          opacity={hoveredDayIdx === idx ? 1 : 0.92}
                        />
                      )}
                      <text
                        x={pt.x}
                        y={dayPad.top + dayInnerH + 16}
                        textAnchor="middle"
                        className="fill-slate-500 text-[10px] font-medium dark:fill-slate-400"
                      >
                        {pt.item.shortDate}
                      </text>
                    </g>
                  );
                })}

                {/* Smooth Trend Curve */}
                {dayPoints.length > 1 && (
                  <path
                    d={dayTrendPath}
                    fill="none"
                    stroke="var(--chart-navy)"
                    strokeWidth="2.25"
                    strokeLinecap="round"
                  />
                )}

                {/* Trend Data Dots */}
                {dayPoints.map((pt, idx) => (
                  <circle
                    key={`dot-${pt.item.date}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={hoveredDayIdx === idx ? 4.5 : 3.2}
                    fill="var(--chart-navy)"
                    className="stroke-white dark:stroke-slate-900"
                    strokeWidth="1.2"
                  />
                ))}
              </svg>

              <div className="mt-2 flex items-center justify-center gap-5 text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-[#FF821C]">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#FF821C]" />
                  Daily Spend
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#181C62] dark:text-zinc-300">
                  <span className="inline-flex items-center">
                    <span className="h-0.5 w-3 bg-[#181C62] dark:bg-zinc-300" />
                    <span className=" -ml-1.5 h-2 w-2 rounded-full bg-[#181C62] dark:bg-zinc-300" />
                  </span>
                  Trend
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Cost-Per-Stop Bar Chart */}
      {costPerStop.length > 0 && (
        <div className="print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Cost per Stop
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Which cities &amp; stops drove your trip spending
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {costPerStop.map((item) => {
              const barPct = Math.max(
                4,
                Math.round((item.amountCents / maxStopCents) * 100)
              );
              return (
                <div key={item.stopId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                      <MapPin className="h-3.5 w-3.5 text-[#FF5A5F]" />
                      {item.stopName}
                      <span className="text-[11px] font-normal text-slate-400">
                        ({item.expenseCount} expense{item.expenseCount === 1 ? '' : 's'})
                      </span>
                    </span>
                    <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                      {formatMoney(item.amountCents, trip.base_currency)}{' '}
                      <span className="text-[11px] font-normal text-slate-400">
                        ({Math.round(item.percentage)}%)
                      </span>
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-[#FF5A5F]"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Paid vs Consumed by Member (Grouped Vertical Bar Chart + Clean Audit Table) */}
      <div className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Paid vs Consumed by Member
        </h3>

        {analysis.memberSummaries.length > 0 && (
          <div className="mt-4">
            <div className="overflow-x-auto">
              <svg
                viewBox={`0 0 ${memChartW} ${memChartH}`}
                className="h-56 w-full min-w-[460px]"
              >
                {dayYGridTicks.map((t) => {
                  const y = memPad.top + memInnerH - t * memInnerH;
                  const valCents = Math.round(memNiceMax * t);
                  return (
                    <g key={t}>
                      <line
                        x1={memPad.left}
                        y1={y}
                        x2={memChartW - memPad.right}
                        y2={y}
                        className={
                          t === 0
                            ? 'stroke-slate-300 dark:stroke-slate-700'
                            : 'stroke-slate-200 dark:stroke-slate-800'
                        }
                        strokeDasharray={t === 0 ? undefined : '3 3'}
                      />
                      <text
                        x={memPad.left - 10}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-slate-400 font-mono text-[10px]"
                      >
                        {formatMoney(valCents, trip.base_currency)}
                      </text>
                    </g>
                  );
                })}

                {analysis.memberSummaries.map((s, idx) => {
                  const cx = memPad.left + memSlotW * idx + memSlotW / 2;
                  const paidH = Math.max(
                    0,
                    (s.paidCents / memNiceMax) * memInnerH
                  );
                  const consH = Math.max(
                    0,
                    (s.consumedCents / memNiceMax) * memInnerH
                  );
                  const gap = 4;
                  const paidX = cx - memBarW - gap / 2;
                  const consX = cx + gap / 2;

                  return (
                    <g key={s.member.id}>
                      <line
                        x1={cx}
                        y1={memPad.top}
                        x2={cx}
                        y2={memPad.top + memInnerH}
                        className="stroke-slate-100 dark:stroke-slate-800/80"
                        strokeDasharray="3 3"
                      />
                      {paidH > 0 && (
                        <rect
                          x={paidX}
                          y={memPad.top + memInnerH - paidH}
                          width={memBarW}
                          height={paidH}
                          rx={5}
                          fill="var(--chart-navy)"
                        >
                          <title>
                            {s.member.name} Paid:{' '}
                            {formatMoney(s.paidCents, trip.base_currency)}
                          </title>
                        </rect>
                      )}
                      {consH > 0 && (
                        <rect
                          x={consX}
                          y={memPad.top + memInnerH - consH}
                          width={memBarW}
                          height={consH}
                          rx={5}
                          fill="#FF821C"
                        >
                          <title>
                            {s.member.name} Consumed:{' '}
                            {formatMoney(s.consumedCents, trip.base_currency)}
                          </title>
                        </rect>
                      )}
                      <text
                        x={cx}
                        y={memPad.top + memInnerH + 18}
                        textAnchor="middle"
                        className="fill-slate-600 text-[11px] font-semibold dark:fill-slate-300"
                      >
                        {s.member.name}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="mt-1 flex items-center justify-center gap-6 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-[#FF821C]">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#FF821C]" />
                Consumed
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#181C62] dark:text-zinc-300">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#181C62] dark:bg-zinc-300" />
                Paid
              </span>
            </div>
          </div>
        )}

        <div className="mt-5 overflow-x-auto border-t border-slate-100 pt-3 dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 pr-4">Member</th>
                <th className="py-2.5 pr-4 text-right">Paid</th>
                <th className="py-2.5 pr-4 text-right">Consumed</th>
                <th className="py-2.5 text-right">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {analysis.memberSummaries.map((s) => (
                <tr key={s.member.id}>
                  <td className="py-3 pr-4 font-semibold text-slate-900 dark:text-slate-100">
                    {s.member.name}
                    {s.member.status === 'left' && (
                      <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        Left
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono font-medium text-slate-800 tabular-nums dark:text-slate-200">
                    {formatMoney(s.paidCents, trip.base_currency)}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono font-medium text-slate-800 tabular-nums dark:text-slate-200">
                    {formatMoney(s.consumedCents, trip.base_currency)}
                  </td>
                  <td
                    className={`py-3 text-right font-mono font-bold tabular-nums ${
                      s.netBalanceCents > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : s.netBalanceCents < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500'
                    }`}
                  >
                    {s.netBalanceCents > 0 ? '+' : ''}
                    {formatMoney(s.netBalanceCents, trip.base_currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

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
}
