'use client';

import { useCallback, useMemo, useReducer } from 'react';
import { toErrorMessage } from '@/lib/errors';
import { toDatetimeLocalInput } from '@/lib/format';
import {
  CURRENCY_META,
  checkMemberEligibility,
  computeEqualSplitCents,
  computePercentageSplitCents,
  computeSharesSplitCents,
  fromCents,
  parseQuickExpenseInput,
  toCents,
  validateExactSplitCents,
} from '@/lib/tripsplit-engine';
import type { ExpenseWithSplits, Member, Stop, Trip } from '@/lib/types';
import {
  type ExpenseFormState,
  INITIAL_EXPENSE_FORM_STATE,
  type SaveExpensePayload,
  buildEditSplitMaps,
  buildSeededWeights,
  compressReceiptImage,
  expenseFormReducer,
  validateExpenseSplits,
} from './expenseFormReducer';

export type { ExpenseFormState, SaveExpensePayload };
export { compressReceiptImage };

export function useExpenseForm(params: {
  trip: Trip;
  members: Member[];
  stopMap: Map<string, Stop>;
  actingMember: Member | null;
  onSaveExpense: (payload: SaveExpensePayload) => Promise<void>;
}) {
  const { trip, members, stopMap, actingMember, onSaveExpense } = params;
  const [state, dispatch] = useReducer(expenseFormReducer, INITIAL_EXPENSE_FORM_STATE);
  const isAdmin = actingMember?.role === 'admin';
  const currencySymbol = CURRENCY_META[trip.base_currency]?.symbol ?? trip.base_currency;

  const effectiveExpenseIso = useMemo(() => {
    if (!state.expenseDateLocal) return new Date().toISOString();
    const d = new Date(state.expenseDateLocal);
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }, [state.expenseDateLocal]);

  const selectedStopObj = state.selectedStopId
    ? (stopMap.get(state.selectedStopId) ?? null)
    : null;

  const eligibilityByMember = useMemo(() => {
    const map = new Map<string, { eligible: boolean; reason: string }>();
    for (const m of members) {
      map.set(m.id, checkMemberEligibility(m, effectiveExpenseIso, selectedStopObj));
    }
    return map;
  }, [members, effectiveExpenseIso, selectedStopObj]);

  const totalCents = toCents(Number(state.amountInput));

  const equalPreview = useMemo(() => {
    if (state.splitType !== 'equal' || totalCents <= 0 || state.selectedIds.length === 0)
      return {};
    return computeEqualSplitCents(totalCents, state.selectedIds, state.paidById);
  }, [state.splitType, totalCents, state.selectedIds, state.paidById]);

  const exactValidation = useMemo(() => {
    const map: Record<string, number> = {};
    for (const id of state.selectedIds)
      map[id] = toCents(Number(state.exactInputs[id] || 0));
    return { map, ...validateExactSplitCents(totalCents, map) };
  }, [state.selectedIds, state.exactInputs, totalCents]);

  const percentValidation = useMemo(() => {
    const map: Record<string, number> = {};
    for (const id of state.selectedIds) map[id] = Number(state.percentInputs[id] || 0);
    return computePercentageSplitCents(totalCents, map, state.paidById);
  }, [state.selectedIds, state.percentInputs, totalCents, state.paidById]);

  const sharesValidation = useMemo(() => {
    const map: Record<string, number> = {};
    for (const id of state.selectedIds) map[id] = Number(state.shareInputs[id] ?? 1);
    return computeSharesSplitCents(totalCents, map, state.paidById);
  }, [state.selectedIds, state.shareInputs, totalCents, state.paidById]);

  const openAddModal = useCallback(
    (presetFixed = false) => {
      const defaultDateIso = trip.is_demo
        ? '2026-12-04T18:00:00.000Z'
        : new Date().toISOString();
      const eligible = members
        .filter((m) => checkMemberEligibility(m, defaultDateIso, null).eligible)
        .map((m) => m.id);
      const { pctMap, shrMap } = buildSeededWeights(eligible);
      dispatch({
        type: 'PATCH',
        patch: {
          ...INITIAL_EXPENSE_FORM_STATE,
          modalOpen: true,
          category: presetFixed ? 'stay' : 'food',
          expenseDateLocal: toDatetimeLocalInput(defaultDateIso),
          paidById: actingMember?.id ?? members[0]?.id ?? '',
          isFixedAdvance: presetFixed,
          selectedIds: eligible,
          percentInputs: pctMap,
          shareInputs: shrMap,
        },
      });
    },
    [trip.is_demo, members, actingMember?.id]
  );

  const openQuickCustomize = useCallback(
    (parsedQuick: NonNullable<ReturnType<typeof parseQuickExpenseInput>>) => {
      const defaultDateIso = trip.is_demo
        ? '2026-12-04T18:00:00.000Z'
        : new Date().toISOString();
      const stopObj = parsedQuick.stopId
        ? (stopMap.get(parsedQuick.stopId) ?? null)
        : null;
      const eligible = members
        .filter((m) => checkMemberEligibility(m, defaultDateIso, stopObj).eligible)
        .map((m) => m.id);
      const { pctMap, shrMap } = buildSeededWeights(eligible);
      dispatch({
        type: 'PATCH',
        patch: {
          ...INITIAL_EXPENSE_FORM_STATE,
          modalOpen: true,
          title: parsedQuick.title,
          amountInput: String(fromCents(parsedQuick.amountCents)),
          category: parsedQuick.category,
          expenseDateLocal: toDatetimeLocalInput(defaultDateIso),
          paidById: parsedQuick.paidByMemberId,
          selectedStopId: parsedQuick.stopId ?? '',
          selectedIds: eligible,
          percentInputs: pctMap,
          shareInputs: shrMap,
        },
      });
    },
    [trip.is_demo, members, stopMap]
  );

  const openEditModal = useCallback((exp: ExpenseWithSplits) => {
    const { exactMap, pctMap, shrMap } = buildEditSplitMaps(exp);
    dispatch({
      type: 'PATCH',
      patch: {
        modalOpen: true,
        editingExpense: exp,
        title: exp.title,
        amountInput: String(fromCents(exp.amount_cents)),
        category: exp.category,
        expenseDateLocal: toDatetimeLocalInput(exp.expense_date),
        paidById: exp.paid_by_member_id,
        splitType: exp.split_type,
        isFixedAdvance: exp.is_fixed_advance,
        notes: exp.notes ?? '',
        receiptUrl: exp.receipt_url ?? null,
        selectedStopId: exp.stop_id ?? '',
        selectedIds: exp.splits.filter((s) => s.amount_cents > 0).map((s) => s.member_id),
        overriddenIds: exp.splits
          .filter((s) => s.is_explicit_override)
          .map((s) => s.member_id),
        exactInputs: exactMap,
        percentInputs: pctMap,
        shareInputs: shrMap,
        saving: false,
        errorMsg: null,
      },
    });
  }, []);

  const recomputeSelected = useCallback(
    (iso: string, stopIdVal: string) => {
      const stopObj = stopIdVal ? (stopMap.get(stopIdVal) ?? null) : null;
      const next = members
        .filter((m) => {
          const elig = checkMemberEligibility(m, iso, stopObj);
          return (
            elig.eligible ||
            (state.overriddenIds.includes(m.id) && state.selectedIds.includes(m.id))
          );
        })
        .map((m) => m.id);
      dispatch({ type: 'PATCH', patch: { selectedIds: next } });
    },
    [members, stopMap, state.overriddenIds, state.selectedIds]
  );

  const handleDateChange = (nextLocal: string) => {
    dispatch({ type: 'PATCH', patch: { expenseDateLocal: nextLocal } });
    if (!nextLocal) return;
    const d = new Date(nextLocal);
    if (!Number.isNaN(d.getTime()))
      recomputeSelected(d.toISOString(), state.selectedStopId);
  };

  const handleStopTagChange = (nextStopId: string) => {
    dispatch({ type: 'PATCH', patch: { selectedStopId: nextStopId } });
    recomputeSelected(effectiveExpenseIso, nextStopId);
  };

  const toggleMemberSplit = (memberId: string) => {
    const elig = eligibilityByMember.get(memberId);
    if (elig && !elig.eligible && !state.overriddenIds.includes(memberId)) return;
    const next = state.selectedIds.includes(memberId)
      ? state.selectedIds.filter((id) => id !== memberId)
      : [...state.selectedIds, memberId];
    dispatch({ type: 'PATCH', patch: { selectedIds: next } });
  };

  const toggleAdminOverride = (memberId: string) => {
    if (!isAdmin) return;
    const overridden = state.overriddenIds.includes(memberId);
    dispatch({
      type: 'PATCH',
      patch: {
        overriddenIds: overridden
          ? state.overriddenIds.filter((id) => id !== memberId)
          : [...state.overriddenIds, memberId],
        selectedIds: overridden
          ? state.selectedIds.filter((id) => id !== memberId)
          : state.selectedIds.includes(memberId)
            ? state.selectedIds
            : [...state.selectedIds, memberId],
      },
    });
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    dispatch({ type: 'PATCH', patch: { compressingPhoto: true, errorMsg: null } });
    try {
      const receiptUrl = await compressReceiptImage(file);
      dispatch({ type: 'PATCH', patch: { receiptUrl } });
    } catch (err) {
      dispatch({
        type: 'PATCH',
        patch: { errorMsg: toErrorMessage(err, 'Failed to attach receipt') },
      });
    } finally {
      dispatch({ type: 'PATCH', patch: { compressingPhoto: false } });
    }
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error, splits } = validateExpenseSplits({
      state,
      totalCents,
      baseCurrency: trip.base_currency,
      equalPreview,
      exactValidation,
      percentValidation,
      sharesValidation,
    });
    if (error) {
      dispatch({ type: 'PATCH', patch: { errorMsg: error } });
      return;
    }
    dispatch({ type: 'PATCH', patch: { saving: true, errorMsg: null } });
    try {
      await onSaveExpense({
        expenseId: state.editingExpense?.id,
        expectedVersion: state.editingExpense?.version,
        title: state.title.trim(),
        amountCents: totalCents,
        category: state.category,
        expenseDateIso: effectiveExpenseIso,
        paidByMemberId: state.paidById,
        splitType: state.splitType,
        isFixedAdvance: state.isFixedAdvance,
        notes: state.notes.trim() || null,
        receiptUrl: state.receiptUrl,
        stopId: state.selectedStopId || null,
        previousTitle: state.editingExpense?.title,
        previousAmountCents: state.editingExpense?.amount_cents,
        splits,
      });
      dispatch({ type: 'CLOSE' });
    } catch (err) {
      dispatch({
        type: 'PATCH',
        patch: { errorMsg: toErrorMessage(err, 'Could not save expense') },
      });
    } finally {
      dispatch({ type: 'PATCH', patch: { saving: false } });
    }
  };

  return {
    state,
    dispatch,
    currencySymbol,
    isAdmin,
    totalCents,
    selectedStopObj,
    eligibilityByMember,
    equalPreview,
    exactValidation,
    percentValidation,
    sharesValidation,
    openAddModal,
    openQuickCustomize,
    openEditModal,
    handleDateChange,
    handleStopTagChange,
    toggleMemberSplit,
    toggleAdminOverride,
    handleReceiptUpload,
    submitForm,
  };
}
