'use client';

import { memo, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  Calendar,
  Camera,
  Edit3,
  Filter,
  Image as ImageIcon,
  Lock,
  MapPin,
  Plus,
  Receipt,
  ShieldAlert,
  Trash2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  CATEGORY_META,
  CATEGORY_REACTIONS,
  CURRENCY_META,
  checkMemberEligibility,
  computeEqualSplitCents,
  computePercentageSplitCents,
  computeSharesSplitCents,
  formatMoney,
  fromCents,
  parseQuickExpenseInput,
  toCents,
  validateExactSplitCents,
} from '@/lib/tripsplit-engine';
import type {
  ExpenseCategory,
  ExpenseWithSplits,
  Member,
  SplitType,
  Stop,
  Trip,
} from '@/lib/types';
import { ModalDialog } from './ModalDialog';

interface ExpensesTabProps {
  trip: Trip;
  members: Member[];
  stops: Stop[];
  expenses: ExpenseWithSplits[];
  actingMember: Member | null;
  onSaveExpense: (payload: {
    expenseId?: string;
    expectedVersion?: number;
    title: string;
    amountCents: number;
    category: ExpenseCategory;
    expenseDateIso: string;
    paidByMemberId: string;
    splitType: SplitType;
    isFixedAdvance: boolean;
    notes: string | null;
    receiptUrl: string | null;
    stopId: string | null;
    previousTitle?: string;
    previousAmountCents?: number;
    splits: Array<{
      memberId: string;
      amountCents: number;
      isExplicitOverride: boolean;
    }>;
  }) => Promise<void>;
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

function toDatetimeLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

/**
 * Compresses an uploaded receipt image client-side so it fits cleanly in DB/localStorage.
 */
async function compressReceiptImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const maxWidth = 900;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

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
  const isAdmin = actingMember?.role === 'admin';
  const currencySymbol = CURRENCY_META[trip.base_currency]?.symbol ?? trip.base_currency;

  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | 'all' | 'fixed'>(
    'all'
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseWithSplits | null>(null);
  const [lightboxReceipt, setLightboxReceipt] = useState<{
    title: string;
    url: string;
  } | null>(null);

  const [title, setTitle] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [expenseDateLocal, setExpenseDateLocal] = useState('');
  const [paidById, setPaidById] = useState('');
  const [splitType, setSplitType] = useState<SplitType>('equal');
  const [isFixedAdvance, setIsFixedAdvance] = useState(false);
  const [notes, setNotes] = useState('');
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [selectedStopId, setSelectedStopId] = useState<string>('');
  const [compressingPhoto, setCompressingPhoto] = useState(false);

  // Quick-Type deterministic regex bar
  const [quickInput, setQuickInput] = useState('');
  const [quickSaving, setQuickSaving] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [overriddenIds, setOverriddenIds] = useState<string[]>([]);
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [percentInputs, setPercentInputs] = useState<Record<string, string>>({});
  const [shareInputs, setShareInputs] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );
  const stopMap = useMemo(
    () => new Map(stops.map((s) => [s.id, s])),
    [stops]
  );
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

  const effectiveExpenseIso = useMemo(() => {
    if (!expenseDateLocal) return new Date().toISOString();
    const d = new Date(expenseDateLocal);
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }, [expenseDateLocal]);

  const selectedStopObj = selectedStopId ? stopMap.get(selectedStopId) ?? null : null;

  const eligibilityByMember = useMemo(() => {
    const map = new Map<
      string,
      {
        eligible: boolean;
        reason: 'active' | 'late_joiner' | 'left_early' | 'skipped_stop';
      }
    >();
    for (const m of members) {
      map.set(m.id, checkMemberEligibility(m, effectiveExpenseIso, selectedStopObj));
    }
    return map;
  }, [members, effectiveExpenseIso, selectedStopObj]);

  function seedDefaultPercentagesAndShares(selIds: string[]) {
    const n = Math.max(1, selIds.length);
    const pctMap: Record<string, string> = {};
    const shrMap: Record<string, string> = {};
    const basePct = Math.floor((100 / n) * 100) / 100;
    let usedPct = 0;
    selIds.forEach((id, idx) => {
      if (idx === selIds.length - 1) {
        pctMap[id] = String(Math.round((100 - usedPct) * 100) / 100);
      } else {
        pctMap[id] = String(basePct);
        usedPct += basePct;
      }
      shrMap[id] = '1';
    });
    setPercentInputs(pctMap);
    setShareInputs(shrMap);
  }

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
    setReceiptUrl(null);
    setSelectedStopId('');
    setOverriddenIds([]);
    const eligible = members
      .filter((m) => checkMemberEligibility(m, defaultDateIso, null).eligible)
      .map((m) => m.id);
    setSelectedIds(eligible);
    setExactInputs({});
    seedDefaultPercentagesAndShares(eligible);
    setErrorMsg(null);
    setModalOpen(true);
  }

  function openQuickCustomize() {
    if (!parsedQuick) return;
    const defaultDateIso =
      trip.is_demo
        ? '2026-12-04T18:00:00.000Z'
        : new Date().toISOString();
    const stopObj = parsedQuick.stopId ? stopMap.get(parsedQuick.stopId) ?? null : null;
    setEditingExpense(null);
    setTitle(parsedQuick.title);
    setAmountInput(String(fromCents(parsedQuick.amountCents)));
    setCategory(parsedQuick.category);
    setExpenseDateLocal(toDatetimeLocal(defaultDateIso));
    setPaidById(parsedQuick.paidByMemberId);
    setSplitType('equal');
    setIsFixedAdvance(false);
    setNotes('');
    setReceiptUrl(null);
    setSelectedStopId(parsedQuick.stopId ?? '');
    setOverriddenIds([]);
    const eligible = members
      .filter((m) => checkMemberEligibility(m, defaultDateIso, stopObj).eligible)
      .map((m) => m.id);
    setSelectedIds(eligible);
    setExactInputs({});
    seedDefaultPercentagesAndShares(eligible);
    setErrorMsg(null);
    setQuickInput('');
    setModalOpen(true);
  }

  async function handleQuickSave(e: React.FormEvent) {
    e.preventDefault();
    if (!parsedQuick || isReadOnly) return;
    const defaultDateIso =
      trip.is_demo
        ? '2026-12-04T18:00:00.000Z'
        : new Date().toISOString();
    const stopObj = parsedQuick.stopId ? stopMap.get(parsedQuick.stopId) ?? null : null;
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
    setReceiptUrl(exp.receipt_url ?? null);
    setSelectedStopId(exp.stop_id ?? '');

    const sel = exp.splits.filter((s) => s.amount_cents > 0).map((s) => s.member_id);
    const ovr = exp.splits
      .filter((s) => s.is_explicit_override)
      .map((s) => s.member_id);
    const exactMap: Record<string, string> = {};
    const pctMap: Record<string, string> = {};
    const shrMap: Record<string, string> = {};
    for (const s of exp.splits) {
      exactMap[s.member_id] = String(fromCents(s.amount_cents));
      pctMap[s.member_id] =
        exp.amount_cents > 0
          ? String(Math.round((s.amount_cents / exp.amount_cents) * 10000) / 100)
          : '0';
      shrMap[s.member_id] = s.amount_cents > 0 ? '1' : '0';
    }
    setSelectedIds(sel);
    setOverriddenIds(ovr);
    setExactInputs(exactMap);
    setPercentInputs(pctMap);
    setShareInputs(shrMap);
    setErrorMsg(null);
    setModalOpen(true);
  }

  function recomputeEligibilityFor(iso: string, stopIdVal: string) {
    const stopObj = stopIdVal ? stopMap.get(stopIdVal) ?? null : null;
    const nextSelected: string[] = [];
    for (const m of members) {
      const elig = checkMemberEligibility(m, iso, stopObj);
      if (elig.eligible) {
        nextSelected.push(m.id);
      } else if (overriddenIds.includes(m.id) && selectedIds.includes(m.id)) {
        nextSelected.push(m.id);
      }
    }
    setSelectedIds(nextSelected);
  }

  function handleDateChange(nextLocal: string) {
    setExpenseDateLocal(nextLocal);
    if (!nextLocal) return;
    const d = new Date(nextLocal);
    if (Number.isNaN(d.getTime())) return;
    recomputeEligibilityFor(d.toISOString(), selectedStopId);
  }

  function handleStopTagChange(nextStopId: string) {
    setSelectedStopId(nextStopId);
    recomputeEligibilityFor(effectiveExpenseIso, nextStopId);
  }

  function toggleMemberSplit(memberId: string) {
    const elig = eligibilityByMember.get(memberId);
    if (elig && !elig.eligible && !overriddenIds.includes(memberId)) {
      return;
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

  const percentValidation = useMemo(() => {
    const map: Record<string, number> = {};
    for (const id of selectedIds) {
      map[id] = Number(percentInputs[id] || 0);
    }
    return computePercentageSplitCents(totalCents, map, paidById);
  }, [selectedIds, percentInputs, totalCents, paidById]);

  const sharesValidation = useMemo(() => {
    const map: Record<string, number> = {};
    for (const id of selectedIds) {
      map[id] = Number(shareInputs[id] ?? 1);
    }
    return computeSharesSplitCents(totalCents, map, paidById);
  }, [selectedIds, shareInputs, totalCents, paidById]);

  async function handleReceiptUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressingPhoto(true);
    setErrorMsg(null);
    try {
      const dataUrl = await compressReceiptImage(file);
      setReceiptUrl(dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to attach receipt');
    } finally {
      setCompressingPhoto(false);
    }
  }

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
    } else if (splitType === 'exact') {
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
    } else if (splitType === 'percentage') {
      if (!percentValidation.valid) {
        setErrorMsg(
          `Percentages must total 100% (currently ${percentValidation.totalPercent}%).`
        );
        return;
      }
      finalSplits = selectedIds.map((memberId) => ({
        memberId,
        amountCents: percentValidation.splits[memberId] ?? 0,
        isExplicitOverride: overriddenIds.includes(memberId),
      }));
    } else {
      if (!sharesValidation.valid) {
        setErrorMsg('Total shares must be greater than 0.');
        return;
      }
      finalSplits = selectedIds.map((memberId) => ({
        memberId,
        amountCents: sharesValidation.splits[memberId] ?? 0,
        isExplicitOverride: overriddenIds.includes(memberId),
      }));
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      await onSaveExpense({
        expenseId: editingExpense?.id,
        expectedVersion: editingExpense?.version,
        title: title.trim(),
        amountCents: totalCents,
        category,
        expenseDateIso: effectiveExpenseIso,
        paidByMemberId: paidById,
        splitType,
        isFixedAdvance,
        notes: notes.trim() || null,
        receiptUrl,
        stopId: selectedStopId || null,
        previousTitle: editingExpense?.title,
        previousAmountCents: editingExpense?.amount_cents,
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
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Shared Expenses
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Supports Equal, Exact, Percentage (%), and Shares splits with receipt photos &amp;
            late-joiner rules.
          </p>
        </div>

        {!isReadOnly ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openAddModal(true)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-800 transition hover:bg-orange-100 dark:border-orange-900 dark:bg-orange-950/50 dark:text-orange-300"
            >
              <BookmarkCheck className="h-3.5 w-3.5 shrink-0" /> + Fixed / Advance Cost
            </button>
            <button
              type="button"
              onClick={() => openAddModal(false)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#FF5A5F] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#e14b50]"
            >
              <Plus className="h-4 w-4 shrink-0" /> Add Expense
            </button>
          </div>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <Lock className="h-3.5 w-3.5" />{' '}
            {isClosed ? 'Trip closed (read-only)' : 'Guest view (join to edit)'}
          </span>
        )}
      </div>

      {/* Quick-Type Expense Bar (100% deterministic regex parser, zero AI) */}
      {!isReadOnly && (
        <form
          onSubmit={handleQuickSave}
          className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
              <Zap className="h-4 w-4 shrink-0 text-[#FF821C]" />
              <input
                type="text"
                value={quickInput}
                onChange={(e) => setQuickInput(e.target.value)}
                placeholder='Quick-Type: e.g. "Dinner 2400 Riya" or "Scooter 1200 Karan Pushkar"'
                className="w-full bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400 dark:text-white"
              />
            </div>
            {parsedQuick && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openQuickCustomize}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Edit Split
                </button>
                <button
                  type="submit"
                  disabled={quickSaving}
                  className="rounded-lg bg-[#1A2340] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#26335c] disabled:opacity-50 dark:bg-[#FF5A5F] dark:hover:bg-[#e14b50]"
                >
                  {quickSaving ? 'Adding...' : 'Quick Add'}
                </button>
              </div>
            )}
          </div>
          {parsedQuick && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
              <span className="font-semibold text-slate-900 dark:text-white">
                Parsed:
              </span>
              <span>{parsedQuick.title}</span>
              <span>·</span>
              <span className="font-mono font-bold text-[#FF5A5F]">
                {formatMoney(parsedQuick.amountCents, trip.base_currency)}
              </span>
              <span>·</span>
              <span>
                Paid by{' '}
                <strong>
                  {memberMap.get(parsedQuick.paidByMemberId)?.name ?? 'Member'}
                </strong>
              </span>
              <span>·</span>
              <span>{CATEGORY_META[parsedQuick.category].label}</span>
              {parsedQuick.stopId && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-0.5 font-medium">
                    <MapPin className="h-3 w-3 text-[#FF5A5F]" />
                    {stopMap.get(parsedQuick.stopId)?.name}
                  </span>
                </>
              )}
            </div>
          )}
        </form>
      )}

      {/* Category Filter Bar — wraps cleanly across all screen widths */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 pr-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <Filter className="h-3.5 w-3.5" /> Filter:
        </span>
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
            categoryFilter === 'all'
              ? 'bg-[#1A2340] text-white dark:bg-[#FF5A5F]'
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
              ? 'bg-[#FF821C] text-white'
              : 'bg-white text-orange-700 ring-1 ring-orange-200 hover:bg-orange-50 dark:bg-slate-900 dark:text-orange-300 dark:ring-orange-900'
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
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                categoryFilter === cat
                  ? 'bg-[#1A2340] text-white dark:bg-[#FF5A5F]'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
              }`}
            >
              {CATEGORY_META[cat].label} ({count})
            </button>
          );
        })}
      </div>

      {/* Expense List */}
      {filteredExpenses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <Receipt className="mx-auto mb-3 h-9 w-9 text-slate-400" />
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No expenses logged yet
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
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
            const splitLabel =
              exp.split_type === 'equal'
                ? 'Equal split'
                : exp.split_type === 'percentage'
                  ? 'Percentage split'
                  : exp.split_type === 'shares'
                    ? 'Shares split'
                    : 'Exact split';

            return (
              <div
                key={exp.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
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
                        <span className="inline-flex items-center gap-1 rounded-full border border-orange-300 bg-orange-50 px-2.5 py-0.5 text-[11px] font-semibold text-orange-800 dark:border-orange-900 dark:bg-orange-950/60 dark:text-orange-300">
                          <BookmarkCheck className="h-3 w-3" /> Fixed Advance
                        </span>
                      )}
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {splitLabel}
                      </span>
                      {exp.stop_id && stopMap.get(exp.stop_id) && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          <MapPin className="h-3 w-3 text-[#FF5A5F]" />
                          {stopMap.get(exp.stop_id)?.name}
                        </span>
                      )}
                      {exp.receipt_url && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxReceipt({
                              title: exp.title,
                              url: exp.receipt_url!,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#181C62] hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
                        >
                          <ImageIcon className="h-3 w-3" /> View Receipt
                        </button>
                      )}
                    </div>

                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {exp.title}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        Paid by{' '}
                        <strong className="font-semibold text-slate-800 dark:text-slate-200">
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
                      <p className="text-xs text-slate-600 dark:text-slate-300">{exp.notes}</p>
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
                                  ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800'
                                  : 'bg-slate-50 text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700'
                              }`}
                            >
                              {mem?.name ?? 'Member'}:{' '}
                              <span className="font-mono font-semibold tabular-nums">
                                {formatMoney(sp.amount_cents, trip.base_currency)}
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
                        const expStop = exp.stop_id ? stopMap.get(exp.stop_id) ?? null : null;
                        const elig = checkMemberEligibility(ex, exp.expense_date, expStop);
                        return (
                          <span
                            key={ex.id}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-100/70 px-2 py-0.5 text-[11px] text-slate-400 line-through dark:bg-slate-800/60 dark:text-slate-500"
                            title={
                              elig.reason === 'late_joiner'
                                ? 'Joined after this expense'
                                : elig.reason === 'left_early'
                                  ? 'Left before this expense'
                                  : elig.reason === 'skipped_stop'
                                    ? `Skipped ${expStop?.name ?? 'this stop'}`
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
                    <div className="font-mono text-lg font-extrabold text-[#1A2340] tabular-nums dark:text-white">
                      {formatMoney(exp.amount_cents, trip.base_currency)}
                    </div>

                    {!isReadOnly && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(exp)}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-[#FF5A5F] dark:hover:bg-rose-950/60"
                          title="Edit expense"
                          aria-label={`Edit expense ${exp.title}`}
                        >
                          <Edit3 aria-hidden="true" className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteExpense(exp)}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                          title="Delete expense"
                          aria-label={`Delete expense ${exp.title}`}
                        >
                          <Trash2 aria-hidden="true" className="h-4 w-4" />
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

      {/* Receipt Lightbox Modal */}
      <ModalDialog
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
      </ModalDialog>

      {/* Add / Edit Expense Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        titleId="expense-modal-title"
        maxWidthClassName="max-w-xl"
        backdropClassName="bg-slate-900/60 backdrop-blur-sm"
        panelClassName="my-8 border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
      >
        <h3
          id="expense-modal-title"
          className="text-lg font-bold text-slate-900 dark:text-white"
        >
          {editingExpense ? 'Edit Expense' : 'Add Shared Expense'}
        </h3>
        <p className="mt-0.5 text-xs font-medium text-[#FF5A5F]">
          {CATEGORY_REACTIONS[category].prompt}
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
            >
              <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Jaipur Hotel, Dinner, Scooter Rental"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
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
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm font-semibold text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_META[c].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Date &amp; Time
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={expenseDateLocal}
                    onChange={(e) => handleDateChange(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Paid By *
                  </label>
                  <select
                    value={paidById}
                    onChange={(e) => setPaidById(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} {m.status === 'left' ? '(Left)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Fixed Advance Cost + Optional Stop Tag */}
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
                    checked={isFixedAdvance}
                    onChange={(e) => setIsFixedAdvance(e.target.checked)}
                    className="h-4 w-4 rounded border-orange-400 text-[#FF821C] focus:ring-[#FF821C]"
                  />
                </label>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Stop Tag (Excludes Skippers)
                  </label>
                  <select
                    value={selectedStopId}
                    onChange={(e) => handleStopTagChange(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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

              {/* Split Type Switcher: Equal | Exact | Percentage | Shares */}
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Split Among Members
                  </label>
                  <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
                    {(
                      [
                        { key: 'equal', label: 'Equal' },
                        { key: 'exact', label: 'Exact' },
                        { key: 'percentage', label: '%' },
                        { key: 'shares', label: 'Shares' },
                      ] as Array<{ key: SplitType; label: string }>
                    ).map((mode) => (
                      <button
                        key={mode.key}
                        type="button"
                        onClick={() => setSplitType(mode.key)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                          splitType === mode.key
                            ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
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
                          lockedOut
                            ? 'bg-slate-50/80 dark:bg-slate-800/40'
                            : 'bg-white dark:bg-slate-900'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={lockedOut}
                            onChange={() => toggleMemberSplit(m.id)}
                            className="h-4 w-4 rounded border-slate-300 text-[#FF5A5F] focus:ring-[#FF5A5F] disabled:opacity-40"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`text-xs font-semibold ${
                                  lockedOut
                                    ? 'text-slate-400'
                                    : 'text-slate-800 dark:text-slate-200'
                                }`}
                              >
                                {m.name}
                              </span>
                              {m.id === paidById && (
                                <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                  Payer
                                </span>
                              )}
                              {elig.reason === 'late_joiner' && (
                                <span className="rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700 dark:bg-orange-950/60 dark:text-orange-300">
                                  Joined {new Date(m.joined_at).toLocaleDateString()} — excluded
                                </span>
                              )}
                              {elig.reason === 'left_early' && (
                                <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                                  Left {m.left_at ? new Date(m.left_at).toLocaleDateString() : ''} —
                                  excluded
                                </span>
                              )}
                              {elig.reason === 'skipped_stop' && (
                                <span className="rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700 dark:bg-orange-950/60 dark:text-orange-300">
                                  Skipped {selectedStopObj?.name ?? 'stop'} — excluded
                                </span>
                              )}
                            </div>

                            {!elig.eligible && (
                              <div className="mt-0.5">
                                {isAdmin ? (
                                  <button
                                    type="button"
                                    onClick={() => toggleAdminOverride(m.id)}
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FF5A5F] hover:underline"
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

                        {splitType === 'equal' && (
                          <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                            {isChecked && equalPreview[m.id] !== undefined
                              ? formatMoney(equalPreview[m.id], trip.base_currency)
                              : '—'}
                          </span>
                        )}

                        {splitType === 'exact' && (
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
                              className="w-24 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs font-semibold text-slate-900 outline-none focus:border-[#FF5A5F] disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:disabled:bg-slate-800/40"
                            />
                          </div>
                        )}

                        {splitType === 'percentage' && (
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                              {isChecked && percentValidation.splits[m.id] !== undefined
                                ? formatMoney(percentValidation.splits[m.id], trip.base_currency)
                                : '—'}
                            </span>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                max="100"
                                disabled={!isChecked}
                                value={percentInputs[m.id] ?? ''}
                                onChange={(e) =>
                                  setPercentInputs((prev) => ({
                                    ...prev,
                                    [m.id]: e.target.value,
                                  }))
                                }
                                placeholder="0"
                                className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs font-semibold text-slate-900 outline-none focus:border-[#FF5A5F] disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                              />
                              <span className="text-xs text-slate-400">%</span>
                            </div>
                          </div>
                        )}

                        {splitType === 'shares' && (
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                              {isChecked && sharesValidation.splits[m.id] !== undefined
                                ? formatMoney(sharesValidation.splits[m.id], trip.base_currency)
                                : '—'}
                            </span>
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                disabled={!isChecked}
                                value={shareInputs[m.id] ?? '1'}
                                onChange={(e) =>
                                  setShareInputs((prev) => ({
                                    ...prev,
                                    [m.id]: e.target.value,
                                  }))
                                }
                                placeholder="1"
                                className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs font-semibold text-slate-900 outline-none focus:border-[#FF5A5F] disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                              />
                              <span className="text-xs text-slate-400">×</span>
                            </div>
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
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-orange-50 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300'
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

                {splitType === 'percentage' && (
                  <div
                    className={`mt-2 flex items-center justify-between rounded-xl px-3 py-1.5 text-xs font-semibold ${
                      percentValidation.valid
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-orange-50 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300'
                    }`}
                  >
                    <span>Total percentage: {percentValidation.totalPercent}% / 100%</span>
                    <span>
                      {percentValidation.valid ? 'Ready to split' : 'Must equal 100%'}
                    </span>
                  </div>
                )}

                {splitType === 'shares' && (
                  <div className="mt-2 flex items-center justify-between rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    <span>Total shares: {sharesValidation.totalShares}×</span>
                    <span>Proportional cent-exact split</span>
                  </div>
                )}
              </div>

              {/* Notes & Receipt Photo Attachment */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Notes
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional bill ref or context..."
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-[#FF5A5F] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Receipt Photo (Optional)
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
                      <Camera className="h-3.5 w-3.5 text-[#FF5A5F]" />
                      {compressingPhoto
                        ? 'Compressing...'
                        : receiptUrl
                          ? 'Replace Photo'
                          : 'Attach Receipt'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleReceiptUpload}
                        className="hidden"
                      />
                    </label>
                    {receiptUrl && (
                      <button
                        type="button"
                        onClick={() => setReceiptUrl(null)}
                        className="rounded-lg p-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60"
                        title="Remove receipt"
                        aria-label="Remove attached receipt photo"
                      >
                        <X aria-hidden="true" className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {receiptUrl && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-800/50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={receiptUrl}
                    alt="Receipt preview"
                    className="max-h-36 w-full rounded-lg object-contain"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || compressingPhoto}
                  className="rounded-xl bg-[#FF5A5F] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#e14b50] disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingExpense ? 'Update Expense' : 'Save Expense'}
                </button>
              </div>
            </form>
      </ModalDialog>
    </div>
  );
});
