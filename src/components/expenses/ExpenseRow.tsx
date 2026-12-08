'use client';

import {
  BookmarkCheck,
  Calendar,
  Edit3,
  Image as ImageIcon,
  MapPin,
  Trash2,
  Users,
} from 'lucide-react';
import { formatDateTime, formatMoney } from '@/lib/format';
import { CATEGORY_META, checkMemberEligibility } from '@/lib/tripsplit-engine';
import type { ExpenseWithSplits, Member, Stop } from '@/lib/types';

interface ExpenseRowProps {
  expense: ExpenseWithSplits;
  baseCurrency: string;
  members: Member[];
  memberMap: Map<string, Member>;
  stopMap: Map<string, Stop>;
  isReadOnly: boolean;
  onViewReceipt: (receipt: { title: string; url: string }) => void;
  onEdit: (exp: ExpenseWithSplits) => void;
  onDelete: (exp: ExpenseWithSplits) => void;
}

const SPLIT_LABELS = {
  equal: 'Equal split',
  percentage: 'Percentage split',
  shares: 'Shares split',
  exact: 'Exact split',
} as const;

export function ExpenseRow({
  expense,
  baseCurrency,
  members,
  memberMap,
  stopMap,
  isReadOnly,
  onViewReceipt,
  onEdit,
  onDelete,
}: ExpenseRowProps) {
  const catMeta = CATEGORY_META[expense.category];
  const payer = memberMap.get(expense.paid_by_member_id);
  const excludedMembers = members.filter(
    (m) => !expense.splits.some((s) => s.member_id === m.id && s.amount_cents > 0)
  );
  const stopTag = expense.stop_id ? stopMap.get(expense.stop_id) : undefined;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${catMeta.bgClass} ${catMeta.textClass}`}
            >
              {catMeta.label}
            </span>
            {expense.is_fixed_advance && (
              <span className="inline-flex items-center gap-1 rounded-full border border-orange-300 bg-orange-50 px-2.5 py-0.5 text-[11px] font-semibold text-orange-800 dark:border-orange-900 dark:bg-orange-950/60 dark:text-orange-300">
                <BookmarkCheck aria-hidden="true" className="h-3 w-3" /> Fixed Advance
              </span>
            )}
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {SPLIT_LABELS[expense.split_type]}
            </span>
            {stopTag && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <MapPin aria-hidden="true" className="h-3 w-3 text-brand-coral" />
                {stopTag.name}
              </span>
            )}
            {expense.receipt_url && (
              <button
                type="button"
                onClick={() =>
                  onViewReceipt({ title: expense.title, url: expense.receipt_url! })
                }
                className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-navy-deep hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
              >
                <ImageIcon aria-hidden="true" className="h-3 w-3" /> View Receipt
              </button>
            )}
          </div>

          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {expense.title}
          </h3>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Paid by{' '}
              <strong className="font-semibold text-slate-800 dark:text-slate-200">
                {payer?.name ?? 'Unknown'}
              </strong>
            </span>
            <span className="inline-flex items-center gap-1">
              <Calendar aria-hidden="true" className="h-3 w-3" />
              {formatDateTime(expense.expense_date)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Users aria-hidden="true" className="h-3 w-3" />
              Split among {expense.splits.filter((s) => s.amount_cents > 0).length}
            </span>
          </div>

          {expense.notes && (
            <p className="text-xs text-slate-600 dark:text-slate-300">{expense.notes}</p>
          )}

          <div className="flex flex-wrap gap-1.5 pt-1">
            {expense.splits
              .filter((s) => s.amount_cents > 0)
              .map((sp) => {
                const mem = memberMap.get(sp.member_id);
                const isSelf = sp.member_id === expense.paid_by_member_id;
                return (
                  <span
                    key={sp.member_id}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium ${
                      isSelf
                        ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800'
                        : 'bg-slate-50 text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700'
                    }`}
                  >
                    {mem?.name ?? 'Member'}:{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {formatMoney(sp.amount_cents, baseCurrency)}
                    </span>
                    {sp.is_explicit_override && (
                      <span
                        title="Included via Admin Override"
                        className="text-orange-600 dark:text-orange-400"
                      >
                        *
                      </span>
                    )}
                  </span>
                );
              })}

            {excludedMembers.map((ex) => {
              const expStop = expense.stop_id
                ? (stopMap.get(expense.stop_id) ?? null)
                : null;
              const elig = checkMemberEligibility(ex, expense.expense_date, expStop);
              const reasonTitle =
                elig.reason === 'late_joiner'
                  ? 'Joined after this expense'
                  : elig.reason === 'left_early'
                    ? 'Left before this expense'
                    : elig.reason === 'skipped_stop'
                      ? `Skipped ${expStop?.name ?? 'this stop'}`
                      : 'Not included in this split';
              return (
                <span
                  key={ex.id}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100/70 px-2 py-0.5 text-[11px] text-slate-400 line-through dark:bg-slate-800/60 dark:text-slate-500"
                  title={reasonTitle}
                >
                  {ex.name}
                </span>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
          <div className="font-mono text-lg font-extrabold text-brand-navy tabular-nums dark:text-white">
            {formatMoney(expense.amount_cents, baseCurrency)}
          </div>

          {!isReadOnly && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onEdit(expense)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-brand-coral dark:hover:bg-rose-950/60"
                title="Edit expense"
                aria-label={`Edit expense ${expense.title}`}
              >
                <Edit3 aria-hidden="true" className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(expense)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                title="Delete expense"
                aria-label={`Delete expense ${expense.title}`}
              >
                <Trash2 aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
