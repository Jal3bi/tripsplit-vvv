'use client';

import { memo, useMemo, useState } from 'react';
import { BookmarkCheck, Filter, Lock, Plus, Receipt, X } from 'lucide-react';
import {
  CATEGORY_META,
  checkMemberEligibility,
  computeEqualSplitCents,
  parseQuickExpenseInput,
} from '@/lib/tripsplit-engine';
import type { ExpenseCategory, ExpenseWithSplits, Member, Stop, Trip } from '@/lib/types';
import { ExpenseFormModal } from './expenses/ExpenseFormModal';
import { ExpenseRow } from './expenses/ExpenseRow';
import { QuickAddBar } from './expenses/QuickAddBar';
import { type SaveExpensePayload, useExpenseForm } from './expenses/useExpenseForm';
import { Modal } from './ui/Modal';

interface ExpensesTabProps {
  trip: Trip;
  members: Member[];
  stops: Stop[];
  expenses: ExpenseWithSplits[];
  actingMember: Member | null;
  onSaveExpense: (payload: SaveExpensePayload) => Promise<void>;
  onDeleteExpense: (exp: ExpenseWithSplits) => Promise<void>;
}

const CATEGORIES: ExpenseCategory[] = [
  'stay',
  'food',
  'transport',
  'activities',
  'shopping',
  'other',
];

export const ExpensesTab = memo(function ExpensesTab({
  trip,
  members,
  stops,
  expenses,
  actingMember,
  onSaveExpense,
  onDeleteExpense,
}: ExpensesTabProps) {
  const isClosed = trip.status === 'closed';
  const isReadOnly = isClosed || !actingMember;

  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | 'all' | 'fixed'>(
    'all'
  );
  const [quickInput, setQuickInput] = useState('');
  const [quickSaving, setQuickSaving] = useState(false);
  const [lightboxReceipt, setLightboxReceipt] = useState<{
    title: string;
    url: string;
  } | null>(null);

  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const stopMap = useMemo(() => new Map(stops.map((s) => [s.id, s])), [stops]);
  const sortedStops = useMemo(
    () => [...stops].sort((a, b) => a.order_index - b.order_index),
    [stops]
  );

  const parsedQuick = useMemo(
    () =>
      parseQuickExpenseInput(
        quickInput,
        members,
        sortedStops,
        actingMember?.id ?? members[0]?.id ?? ''
      ),
    [quickInput, members, sortedStops, actingMember?.id]
  );

  const filteredExpenses = useMemo(() => {
    return [...expenses]
      .sort((a, b) => b.expense_date.localeCompare(a.expense_date))
      .filter((exp) => {
        if (categoryFilter === 'all') return true;
        if (categoryFilter === 'fixed') return exp.is_fixed_advance;
        return exp.category === categoryFilter;
      });
  }, [expenses, categoryFilter]);

  const form = useExpenseForm({
    trip,
    members,
    stopMap,
    actingMember,
    onSaveExpense,
  });

  async function handleQuickSave(e: React.FormEvent) {
    e.preventDefault();
    if (!parsedQuick || isReadOnly) return;
    const defaultDateIso = trip.is_demo
      ? '2026-12-04T18:00:00.000Z'
      : new Date().toISOString();
    const stopObj = parsedQuick.stopId ? (stopMap.get(parsedQuick.stopId) ?? null) : null;
    const eligibleIds = members
      .filter((m) => checkMemberEligibility(m, defaultDateIso, stopObj).eligible)
      .map((m) => m.id);
    const targetIds = eligibleIds.length > 0 ? eligibleIds : [parsedQuick.paidByMemberId];
    const computed = computeEqualSplitCents(
      parsedQuick.amountCents,
      targetIds,
      parsedQuick.paidByMemberId
    );
    setQuickSaving(true);
    try {
      await onSaveExpense({
        title: parsedQuick.title,
        amountCents: parsedQuick.amountCents,
        category: parsedQuick.category,
        expenseDateIso: defaultDateIso,
        paidByMemberId: parsedQuick.paidByMemberId,
        splitType: 'equal',
        isFixedAdvance: false,
        notes: null,
        receiptUrl: null,
        stopId: parsedQuick.stopId,
        splits: targetIds.map((memberId) => ({
          memberId,
          amountCents: computed[memberId] ?? 0,
          isExplicitOverride: false,
        })),
      });
      setQuickInput('');
    } finally {
      setQuickSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Shared Expenses
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Supports Equal, Exact, Percentage (%), and Shares splits with receipt photos
            &amp; late-joiner rules.
          </p>
        </div>

        {!isReadOnly ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => form.openAddModal(true)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-800 transition hover:bg-orange-100 dark:border-orange-900 dark:bg-orange-950/50 dark:text-orange-300"
            >
              <BookmarkCheck aria-hidden="true" className="h-3.5 w-3.5 shrink-0" /> +
              Fixed / Advance Cost
            </button>
            <button
              type="button"
              onClick={() => form.openAddModal(false)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-brand-coral px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-brand-coral-hover"
            >
              <Plus aria-hidden="true" className="h-4 w-4 shrink-0" /> Add Expense
            </button>
          </div>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <Lock aria-hidden="true" className="h-3.5 w-3.5" />{' '}
            {isClosed ? 'Trip closed (read-only)' : 'Guest view (join to edit)'}
          </span>
        )}
      </div>

      {!isReadOnly && (
        <QuickAddBar
          quickInput={quickInput}
          onChangeInput={setQuickInput}
          parsedQuick={parsedQuick}
          quickSaving={quickSaving}
          baseCurrency={trip.base_currency}
          memberMap={memberMap}
          stopMap={stopMap}
          onSubmit={handleQuickSave}
          onCustomize={() => {
            if (!parsedQuick) return;
            form.openQuickCustomize(parsedQuick);
            setQuickInput('');
          }}
        />
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 pr-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <Filter aria-hidden="true" className="h-3.5 w-3.5" /> Filter:
        </span>
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
            categoryFilter === 'all'
              ? 'bg-brand-navy text-white dark:bg-brand-coral'
              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
          }`}
        >
          All ({expenses.length})
        </button>
        <button
          type="button"
          onClick={() => setCategoryFilter('fixed')}
          className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
            categoryFilter === 'fixed'
              ? 'bg-brand-orange text-white'
              : 'bg-white text-orange-700 ring-1 ring-orange-200 hover:bg-orange-50 dark:bg-slate-900 dark:text-orange-300 dark:ring-orange-900'
          }`}
        >
          Fixed / Advance ({expenses.filter((e) => e.is_fixed_advance).length})
        </button>
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
              categoryFilter === cat
                ? 'bg-brand-navy text-white dark:bg-brand-coral'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
            }`}
          >
            {CATEGORY_META[cat].label} (
            {expenses.filter((e) => e.category === cat).length})
          </button>
        ))}
      </div>

      {filteredExpenses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <Receipt aria-hidden="true" className="mx-auto mb-3 h-9 w-9 text-slate-400" />
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No expenses logged yet
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Add hotel bookings, meals, transport tickets, or activities to start
            splitting.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredExpenses.map((exp) => (
            <ExpenseRow
              key={exp.id}
              expense={exp}
              baseCurrency={trip.base_currency}
              members={members}
              memberMap={memberMap}
              stopMap={stopMap}
              isReadOnly={isReadOnly}
              onViewReceipt={setLightboxReceipt}
              onEdit={form.openEditModal}
              onDelete={onDeleteExpense}
            />
          ))}
        </div>
      )}

      <Modal
        open={Boolean(lightboxReceipt)}
        onClose={() => setLightboxReceipt(null)}
        titleId="receipt-lightbox-title"
        maxWidthClassName="max-w-lg"
        backdropClassName="bg-slate-950/80 backdrop-blur-sm"
        panelClassName="border border-slate-700 bg-white p-4 shadow-2xl dark:bg-slate-900"
      >
        {lightboxReceipt && (
          <>
            <div className="mb-3 flex items-center justify-between">
              <h4
                id="receipt-lightbox-title"
                className="text-sm font-bold text-slate-900 dark:text-white"
              >
                Receipt — {lightboxReceipt.title}
              </h4>
              <button
                type="button"
                onClick={() => setLightboxReceipt(null)}
                aria-label="Close receipt preview"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxReceipt.url}
              alt={`Receipt for ${lightboxReceipt.title}`}
              className="max-h-[70vh] w-full rounded-xl object-contain"
            />
          </>
        )}
      </Modal>

      <ExpenseFormModal
        form={form}
        trip={trip}
        members={members}
        sortedStops={sortedStops}
      />
    </div>
  );
});
