'use client';

import { AlertCircle } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { CATEGORY_META, CATEGORY_REACTIONS } from '@/lib/tripsplit-engine';
import type { ExpenseCategory, Member, Stop, Trip } from '@/lib/types';
import { ReceiptUploader } from './ReceiptUploader';
import { SplitEditor } from './SplitEditor';
import type { useExpenseForm } from './useExpenseForm';

const CATEGORIES: ExpenseCategory[] = [
  'stay',
  'food',
  'transport',
  'activities',
  'shopping',
  'other',
];

interface ExpenseFormModalProps {
  form: ReturnType<typeof useExpenseForm>;
  trip: Trip;
  members: Member[];
  sortedStops: Stop[];
}

export function ExpenseFormModal({
  form,
  trip,
  members,
  sortedStops,
}: ExpenseFormModalProps) {
  const { state, dispatch } = form;

  return (
    <Modal
      open={state.modalOpen}
      onClose={() => dispatch({ type: 'CLOSE' })}
      titleId="expense-modal-title"
      maxWidthClassName="max-w-xl"
      backdropClassName="bg-slate-900/60 backdrop-blur-sm"
      panelClassName="my-8 border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
    >
      <h3
        id="expense-modal-title"
        className="text-lg font-bold text-slate-900 dark:text-white"
      >
        {state.editingExpense ? 'Edit Expense' : 'Add Shared Expense'}
      </h3>
      <p className="mt-0.5 text-xs font-medium text-brand-coral">
        {CATEGORY_REACTIONS[state.category].prompt}
      </p>

      <form onSubmit={form.submitForm} className="mt-4 space-y-4">
        {state.errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
          >
            <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{state.errorMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label
              htmlFor="expense-title-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Title *
            </label>
            <input
              id="expense-title-input"
              type="text"
              required
              value={state.title}
              onChange={(e) =>
                dispatch({ type: 'PATCH', patch: { title: e.target.value } })
              }
              placeholder="e.g. Jaipur Hotel, Dinner, Scooter Rental"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div>
            <label
              htmlFor="expense-amount-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Amount ({form.currencySymbol}) *
            </label>
            <input
              id="expense-amount-input"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={state.amountInput}
              onChange={(e) =>
                dispatch({ type: 'PATCH', patch: { amountInput: e.target.value } })
              }
              placeholder="0.00"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm font-semibold text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="expense-category-select"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Category
            </label>
            <select
              id="expense-category-select"
              value={state.category}
              onChange={(e) =>
                dispatch({
                  type: 'PATCH',
                  patch: { category: e.target.value as ExpenseCategory },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_META[c].label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="expense-date-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Date &amp; Time
            </label>
            <input
              id="expense-date-input"
              type="datetime-local"
              required
              value={state.expenseDateLocal}
              onChange={(e) => form.handleDateChange(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="expense-paidby-select"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Paid By *
            </label>
            <select
              id="expense-paidby-select"
              value={state.paidById}
              onChange={(e) =>
                dispatch({ type: 'PATCH', patch: { paidById: e.target.value } })
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} {m.status === 'left' ? '(Left)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-orange-200 bg-orange-50/70 px-3.5 py-2.5 dark:border-orange-900/70 dark:bg-orange-950/30">
            <div>
              <div className="text-xs font-bold text-orange-900 dark:text-orange-200">
                Fixed Advance Cost
              </div>
              <div className="text-[11px] text-orange-700 dark:text-orange-300">
                Pre-booked hotel, cab, or tickets
              </div>
            </div>
            <input
              type="checkbox"
              checked={state.isFixedAdvance}
              onChange={(e) =>
                dispatch({ type: 'PATCH', patch: { isFixedAdvance: e.target.checked } })
              }
              className="h-4 w-4 rounded border-orange-400 text-brand-orange focus:ring-brand-orange"
            />
          </label>

          <div>
            <label
              htmlFor="expense-stop-select"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Stop Tag (Excludes Skippers)
            </label>
            <select
              id="expense-stop-select"
              value={state.selectedStopId}
              onChange={(e) => form.handleStopTagChange(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="">All Stops / General</option>
              {sortedStops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {(s.skipped_member_ids?.length ?? 0) > 0
                    ? ` (${s.skipped_member_ids!.length} skipping)`
                    : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <SplitEditor
          members={members}
          paidById={state.paidById}
          splitType={state.splitType}
          totalCents={form.totalCents}
          baseCurrency={trip.base_currency}
          currencySymbol={form.currencySymbol}
          selectedStopObj={form.selectedStopObj}
          eligibilityByMember={form.eligibilityByMember}
          isAdmin={Boolean(form.isAdmin)}
          selectedIds={state.selectedIds}
          overriddenIds={state.overriddenIds}
          exactInputs={state.exactInputs}
          percentInputs={state.percentInputs}
          shareInputs={state.shareInputs}
          equalPreview={form.equalPreview}
          exactValidation={form.exactValidation}
          percentValidation={form.percentValidation}
          sharesValidation={form.sharesValidation}
          onChangeSplitType={(splitType) =>
            dispatch({ type: 'PATCH', patch: { splitType } })
          }
          onToggleMember={form.toggleMemberSplit}
          onToggleOverride={form.toggleAdminOverride}
          onChangeExact={(memberId, value) =>
            dispatch({ type: 'SET_EXACT', memberId, value })
          }
          onChangePercent={(memberId, value) =>
            dispatch({ type: 'SET_PERCENT', memberId, value })
          }
          onChangeShare={(memberId, value) =>
            dispatch({ type: 'SET_SHARE', memberId, value })
          }
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="expense-notes-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Notes
            </label>
            <input
              id="expense-notes-input"
              type="text"
              value={state.notes}
              onChange={(e) =>
                dispatch({ type: 'PATCH', patch: { notes: e.target.value } })
              }
              placeholder="Optional bill ref or context..."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-brand-coral dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <ReceiptUploader
            receiptUrl={state.receiptUrl}
            compressing={state.compressingPhoto}
            onUpload={form.handleReceiptUpload}
            onClear={() => dispatch({ type: 'PATCH', patch: { receiptUrl: null } })}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => dispatch({ type: 'CLOSE' })}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={state.saving || state.compressingPhoto}
            className="rounded-xl bg-brand-coral px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-coral-hover disabled:opacity-50"
          >
            {state.saving
              ? 'Saving...'
              : state.editingExpense
                ? 'Update Expense'
                : 'Save Expense'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
