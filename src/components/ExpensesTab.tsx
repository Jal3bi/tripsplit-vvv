'use client';

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  Calendar,
  Edit3,
  Filter,
  Lock,
  Plus,
  Receipt,
  ShieldAlert,
  Trash2,
  Users,
} from 'lucide-react';
import {
  CATEGORY_META,
  CURRENCY_META,
  checkMemberEligibility,
  computeEqualSplitCents,
  formatMoney,
  fromCents,
  toCents,
  validateExactSplitCents,
} from '@/lib/tripsplit-engine';
import type {
  ExpenseCategory,
  ExpenseWithSplits,
  Member,
  SplitType,
  Trip,
} from '@/lib/types';

interface ExpensesTabProps {
  trip: Trip;
  members: Member[];
  expenses: ExpenseWithSplits[];
  actingMember: Member | null;
  onSaveExpense: (payload: {
    expenseId?: string;
    title: string;
    amountCents: number;
    category: ExpenseCategory;
    expenseDateIso: string;
    paidByMemberId: string;
    splitType: SplitType;
    isFixedAdvance: boolean;
    notes: string | null;
    splits: Array<{
      memberId: string;
      amountCents: number;
      isExplicitOverride: boolean;
    }>;
  }) => Promise<void>;
  onDeleteExpense: (expenseId: string) => Promise<void>;
}

const CATEGORIES: ExpenseCategory[] = [
  'stay',
  'food',
  'transport',
  'activities',
  'shopping',
  'other',
];

function toDatetimeLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function ExpensesTab({
  trip,
  members,
  expenses,
  actingMember,
  onSaveExpense,
  onDeleteExpense,
}: ExpensesTabProps) {
  const isClosed = trip.status === 'closed';
  const isAdmin = actingMember?.role === 'admin';
  const currencySymbol = CURRENCY_META[trip.base_currency]?.symbol ?? trip.base_currency;

  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | 'all' | 'fixed'>(
    'all'
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseWithSplits | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [expenseDateLocal, setExpenseDateLocal] = useState('');
  const [paidById, setPaidById] = useState('');
  const [splitType, setSplitType] = useState<SplitType>('equal');
  const [isFixedAdvance, setIsFixedAdvance] = useState(false);
  const [notes, setNotes] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [overriddenIds, setOverriddenIds] = useState<string[]>([]);
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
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

  const effectiveExpenseIso = useMemo(() => {
    if (!expenseDateLocal) return new Date().toISOString();
    const d = new Date(expenseDateLocal);
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }, [expenseDateLocal]);

  const eligibilityByMember = useMemo(() => {
    const map = new Map<
      string,
      { eligible: boolean; reason: 'active' | 'late_joiner' | 'left_early' }
    >();
    for (const m of members) {
      map.set(m.id, checkMemberEligibility(m, effectiveExpenseIso));
    }
    return map;
  }, [members, effectiveExpenseIso]);

  function openAddModal(presetFixed = false) {
    const defaultDateIso =
      trip.is_demo
        ? '2026-12-04T18:00:00.000Z'
        : new Date().toISOString();
    setEditingExpense(null);
    setTitle('');
    setAmountInput('');
    setCategory(presetFixed ? 'stay' : 'food');
    setExpenseDateLocal(toDatetimeLocal(defaultDateIso));
    setPaidById(actingMember?.id ?? members[0]?.id ?? '');
    setSplitType('equal');
    setIsFixedAdvance(presetFixed);
    setNotes('');
    setOverriddenIds([]);
    const eligible = members
      .filter((m) => checkMemberEligibility(m, defaultDateIso).eligible)
      .map((m) => m.id);
    setSelectedIds(eligible);
    setExactInputs({});
    setErrorMsg(null);
    setModalOpen(true);
  }

  function openEditModal(exp: ExpenseWithSplits) {
    setEditingExpense(exp);
    setTitle(exp.title);
    setAmountInput(String(fromCents(exp.amount_cents)));
    setCategory(exp.category);
    setExpenseDateLocal(toDatetimeLocal(exp.expense_date));
    setPaidById(exp.paid_by_member_id);
    setSplitType(exp.split_type);
    setIsFixedAdvance(exp.is_fixed_advance);
    setNotes(exp.notes ?? '');

    const sel = exp.splits.filter((s) => s.amount_cents > 0).map((s) => s.member_id);
    const ovr = exp.splits
      .filter((s) => s.is_explicit_override)
      .map((s) => s.member_id);
    const exactMap: Record<string, string> = {};
    for (const s of exp.splits) {
      exactMap[s.member_id] = String(fromCents(s.amount_cents));
    }
    setSelectedIds(sel);
    setOverriddenIds(ovr);
    setExactInputs(exactMap);
    setErrorMsg(null);
    setModalOpen(true);
  }

  function handleDateChange(nextLocal: string) {
    setExpenseDateLocal(nextLocal);
    if (!nextLocal) return;
    const d = new Date(nextLocal);
    if (Number.isNaN(d.getTime())) return;
    const iso = d.toISOString();

    // Re-apply late-joiner / early-leaver defaults unless explicitly overridden
    const nextSelected: string[] = [];
    for (const m of members) {
      const elig = checkMemberEligibility(m, iso);
      if (elig.eligible || overriddenIds.includes(m.id)) {
        // Keep previously selected or auto-include newly eligible active members
        if (elig.eligible) {
          nextSelected.push(m.id);
        } else if (overriddenIds.includes(m.id) && selectedIds.includes(m.id)) {
          nextSelected.push(m.id);
        }
      }
    }
    setSelectedIds(nextSelected);
  }

  function toggleMemberSplit(memberId: string) {
    const elig = eligibilityByMember.get(memberId);
    if (elig && !elig.eligible && !overriddenIds.includes(memberId)) {
      return; // Cannot select ineligible member without Admin override
    }
    setSelectedIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  }

  function toggleAdminOverride(memberId: string) {
    if (!isAdmin) return;
    const isCurrentlyOverridden = overriddenIds.includes(memberId);
    if (isCurrentlyOverridden) {
      setOverriddenIds((prev) => prev.filter((id) => id !== memberId));
      setSelectedIds((prev) => prev.filter((id) => id !== memberId));
    } else {
      setOverriddenIds((prev) => [...prev, memberId]);
      setSelectedIds((prev) =>
        prev.includes(memberId) ? prev : [...prev, memberId]
      );
    }
  }

  const totalCents = toCents(Number(amountInput));

  const equalPreview = useMemo(() => {
    if (splitType !== 'equal' || totalCents <= 0 || selectedIds.length === 0) {
      return {};
    }
    return computeEqualSplitCents(totalCents, selectedIds, paidById);
  }, [splitType, totalCents, selectedIds, paidById]);

  const exactValidation = useMemo(() => {
    const map: Record<string, number> = {};
    for (const id of selectedIds) {
      map[id] = toCents(Number(exactInputs[id] || 0));
    }
    return {
      map,
      ...validateExactSplitCents(totalCents, map),
    };
  }, [selectedIds, exactInputs, totalCents]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Please enter an expense title.');
      return;
    }
    if (totalCents <= 0) {
      setErrorMsg('Amount must be greater than 0.');
      return;
    }
    if (!paidById) {
      setErrorMsg('Please select who paid for this expense.');
      return;
    }
    if (selectedIds.length === 0) {
      setErrorMsg('Select at least one member to split this expense among.');
      return;
    }

    let finalSplits: Array<{
      memberId: string;
      amountCents: number;
      isExplicitOverride: boolean;
    }> = [];

    if (splitType === 'equal') {
      const computed = computeEqualSplitCents(totalCents, selectedIds, paidById);
      finalSplits = selectedIds.map((memberId) => ({
        memberId,
        amountCents: computed[memberId] ?? 0,
        isExplicitOverride: overriddenIds.includes(memberId),
      }));
    } else {
      if (!exactValidation.valid) {
        setErrorMsg(
          `Exact split amounts must add up to ${formatMoney(
            totalCents,
            trip.base_currency
          )}. Difference: ${formatMoney(
            Math.abs(exactValidation.diffCents),
            trip.base_currency
          )}`
        );
        return;
      }
      finalSplits = selectedIds.map((memberId) => ({
        memberId,
        amountCents: exactValidation.map[memberId] ?? 0,
        isExplicitOverride: overriddenIds.includes(memberId),
      }));
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      await onSaveExpense({
        expenseId: editingExpense?.id,
        title: title.trim(),
        amountCents: totalCents,
        category,
        expenseDateIso: effectiveExpenseIso,
        paidByMemberId: paidById,
        splitType,
        isFixedAdvance,
        notes: notes.trim() || null,
        splits: finalSplits,
      });
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save expense');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Header + Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-900">Shared Expenses</h2>
          <p className="text-xs text-slate-500">
            Late-joiner &amp; early-leaver rules are enforced automatically by expense date.
          </p>
        </div>

        {!isClosed ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openAddModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
            >
              <BookmarkCheck className="h-3.5 w-3.5" /> + Fixed / Advance Cost
            </button>
            <button
              type="button"
              onClick={() => openAddModal(false)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" /> Add Expense
            </button>
          </div>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
            <Lock className="h-3.5 w-3.5" /> Trip closed (read-only)
          </span>
        )}
      </div>

      {/* Category Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <span className="inline-flex items-center gap-1 pr-1 text-xs font-semibold text-slate-500">
          <Filter className="h-3.5 w-3.5" /> Filter:
        </span>
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
            categoryFilter === 'all'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
          }`}
        >
          All ({expenses.length})
        </button>
        <button
          type="button"
          onClick={() => setCategoryFilter('fixed')}
          className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
            categoryFilter === 'fixed'
              ? 'bg-amber-600 text-white'
              : 'bg-white text-amber-700 ring-1 ring-amber-200 hover:bg-amber-50'
          }`}
        >
          Fixed / Advance ({expenses.filter((e) => e.is_fixed_advance).length})
        </button>
        {CATEGORIES.map((cat) => {
          const count = expenses.filter((e) => e.category === cat).length;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                categoryFilter === cat
                  ? 'bg-blue-600 text-white'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              {CATEGORY_META[cat].label.split(' ')[0]} ({count})
            </button>
          );
        })}
      </div>

      {/* Expense List */}
      {filteredExpenses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Receipt className="mx-auto mb-3 h-9 w-9 text-slate-400" />
          <h3 className="text-sm font-semibold text-slate-800">No expenses logged yet</h3>
          <p className="mt-1 text-xs text-slate-500">
            Add hotel bookings, meals, transport tickets, or activities to start splitting.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredExpenses.map((exp) => {
            const catMeta = CATEGORY_META[exp.category];
            const payer = memberMap.get(exp.paid_by_member_id);
            const excludedMembers = members.filter(
              (m) => !exp.splits.some((s) => s.member_id === m.id && s.amount_cents > 0)
            );

            return (
              <div
                key={exp.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300"
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${catMeta.bgClass} ${catMeta.textClass}`}
                      >
                        {catMeta.label}
                      </span>
                      {exp.is_fixed_advance && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                          <BookmarkCheck className="h-3 w-3" /> Fixed Advance
                        </span>
                      )}
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {exp.split_type === 'equal' ? 'Equal split' : 'Exact split'}
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-slate-900">{exp.title}</h3>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>
                        Paid by{' '}
                        <strong className="font-semibold text-slate-800">
                          {payer?.name ?? 'Unknown'}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {new Date(exp.expense_date).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3" />
                        Split among {exp.splits.filter((s) => s.amount_cents > 0).length}
                      </span>
                    </div>

                    {exp.notes && (
                      <p className="text-xs text-slate-600">{exp.notes}</p>
                    )}

                    {/* Per-member split breakdown chips */}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {exp.splits
                        .filter((s) => s.amount_cents > 0)
                        .map((sp) => {
                          const mem = memberMap.get(sp.member_id);
                          const isSelf = sp.member_id === exp.paid_by_member_id;
                          return (
                            <span
                              key={sp.member_id}
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium ${
                                isSelf
                                  ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                                  : 'bg-slate-50 text-slate-700 ring-1 ring-slate-200'
                              }`}
                            >
                              {mem?.name ?? 'Member'}:{' '}
                              <span className="font-mono font-semibold tabular-nums">
                                {formatMoney(sp.amount_cents, trip.base_currency)}
                              </span>
                              {sp.is_explicit_override && (
                                <span title="Included via Admin Override" className="text-amber-600">
                                  *
                                </span>
                              )}
                            </span>
                          );
                        })}

                      {excludedMembers.map((ex) => {
                        const elig = checkMemberEligibility(ex, exp.expense_date);
                        return (
                          <span
                            key={ex.id}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-100/70 px-2 py-0.5 text-[11px] text-slate-400 line-through"
                            title={
                              elig.reason === 'late_joiner'
                                ? 'Joined after this expense'
                                : elig.reason === 'left_early'
                                  ? 'Left before this expense'
                                  : 'Not included in this split'
                            }
                          >
                            {ex.name}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                    <div className="font-mono text-lg font-extrabold text-slate-900 tabular-nums">
                      {formatMoney(exp.amount_cents, trip.base_currency)}
                    </div>

                    {!isClosed && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(exp)}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-blue-50 hover:text-blue-600"
                          title="Edit expense"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteExpense(exp.id)}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                          title="Delete expense"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Expense Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="my-8 w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              {editingExpense ? 'Edit Expense' : 'Add Shared Expense'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Deterministic cent-exact math automatically protects against rounding errors and
              late-joiner charges.
            </p>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {errorMsg && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700">Title *</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Jaipur Hotel, Dinner, Scooter Rental"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Amount ({currencySymbol}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="0.00"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 font-mono text-sm font-semibold text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-blue-500"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_META[c].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Date &amp; Time
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={expenseDateLocal}
                    onChange={(e) => handleDateChange(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Paid By *
                  </label>
                  <select
                    value={paidById}
                    onChange={(e) => setPaidById(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} {m.status === 'left' ? '(Left)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Fixed Advance Cost Toggle */}
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-bold text-amber-900">
                    Inherent / Fixed Advance Cost
                  </div>
                  <div className="text-[11px] text-amber-700">
                    Pre-booked hotel, cab, rental, or tickets paid up front
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={isFixedAdvance}
                  onChange={(e) => setIsFixedAdvance(e.target.checked)}
                  className="h-4 w-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                />
              </label>

              {/* Split Type Switcher */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">
                    Split Among Members
                  </label>
                  <div className="inline-flex rounded-xl bg-slate-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => setSplitType('equal')}
                      className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                        splitType === 'equal'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      Equal Split
                    </button>
                    <button
                      type="button"
                      onClick={() => setSplitType('exact')}
                      className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                        splitType === 'exact'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      Exact Amounts
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {members.map((m) => {
                    const elig = eligibilityByMember.get(m.id) ?? {
                      eligible: true,
                      reason: 'active',
                    };
                    const isOverridden = overriddenIds.includes(m.id);
                    const isChecked = selectedIds.includes(m.id);
                    const lockedOut = !elig.eligible && !isOverridden;

                    return (
                      <div
                        key={m.id}
                        className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 ${
                          lockedOut ? 'bg-slate-50/80' : 'bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={lockedOut}
                            onChange={() => toggleMemberSplit(m.id)}
                            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 disabled:opacity-40"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`text-xs font-semibold ${
                                  lockedOut ? 'text-slate-400' : 'text-slate-800'
                                }`}
                              >
                                {m.name}
                              </span>
                              {m.id === paidById && (
                                <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                  Payer (own share deducted)
                                </span>
                              )}
                              {elig.reason === 'late_joiner' && (
                                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                                  Joined {new Date(m.joined_at).toLocaleDateString()} — excluded
                                </span>
                              )}
                              {elig.reason === 'left_early' && (
                                <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                                  Left {m.left_at ? new Date(m.left_at).toLocaleDateString() : ''} —
                                  excluded
                                </span>
                              )}
                            </div>

                            {!elig.eligible && (
                              <div className="mt-0.5">
                                {isAdmin ? (
                                  <button
                                    type="button"
                                    onClick={() => toggleAdminOverride(m.id)}
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
                                  >
                                    <ShieldAlert className="h-3 w-3" />
                                    {isOverridden
                                      ? 'Remove Admin Override'
                                      : 'Admin Override: Include anyway'}
                                  </button>
                                ) : (
                                  <span className="text-[10px] text-slate-400">
                                    Only Trip Admin can override date eligibility
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {splitType === 'equal' ? (
                          <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                            {isChecked && equalPreview[m.id] !== undefined
                              ? formatMoney(equalPreview[m.id], trip.base_currency)
                              : '—'}
                          </span>
                        ) : (
                          <div className="flex items-center gap-1">
                            <span className="text-xs text-slate-400">{currencySymbol}</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={!isChecked}
                              value={exactInputs[m.id] ?? ''}
                              onChange={(e) =>
                                setExactInputs((prev) => ({
                                  ...prev,
                                  [m.id]: e.target.value,
                                }))
                              }
                              placeholder="0.00"
                              className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right font-mono text-xs font-semibold text-slate-900 outline-none focus:border-blue-500 disabled:bg-slate-100"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {splitType === 'exact' && totalCents > 0 && (
                  <div
                    className={`mt-2 flex items-center justify-between rounded-xl px-3 py-1.5 text-xs font-semibold ${
                      exactValidation.valid
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    <span>
                      Entered: {formatMoney(exactValidation.sumCents, trip.base_currency)} /{' '}
                      {formatMoney(totalCents, trip.base_currency)}
                    </span>
                    <span>
                      {exactValidation.valid
                        ? 'Exact match'
                        : `${formatMoney(
                            Math.abs(exactValidation.diffCents),
                            trip.base_currency
                          )} ${exactValidation.diffCents > 0 ? 'remaining' : 'over'}`}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional receipt ref or context..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingExpense ? 'Update Expense' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
