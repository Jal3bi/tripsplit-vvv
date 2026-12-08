import { formatMoney, fromCents } from '@/lib/tripsplit-engine';
import type { ExpenseCategory, ExpenseWithSplits, SplitType } from '@/lib/types';

export interface SaveExpensePayload {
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
}

export interface ExpenseFormState {
  modalOpen: boolean;
  editingExpense: ExpenseWithSplits | null;
  title: string;
  amountInput: string;
  category: ExpenseCategory;
  expenseDateLocal: string;
  paidById: string;
  splitType: SplitType;
  isFixedAdvance: boolean;
  notes: string;
  receiptUrl: string | null;
  compressingPhoto: boolean;
  selectedStopId: string;
  selectedIds: string[];
  overriddenIds: string[];
  exactInputs: Record<string, string>;
  percentInputs: Record<string, string>;
  shareInputs: Record<string, string>;
  saving: boolean;
  errorMsg: string | null;
}

export type ExpenseFormAction =
  | { type: 'PATCH'; patch: Partial<ExpenseFormState> }
  | { type: 'SET_EXACT'; memberId: string; value: string }
  | { type: 'SET_PERCENT'; memberId: string; value: string }
  | { type: 'SET_SHARE'; memberId: string; value: string }
  | { type: 'CLOSE' };

export const INITIAL_EXPENSE_FORM_STATE: ExpenseFormState = {
  modalOpen: false,
  editingExpense: null,
  title: '',
  amountInput: '',
  category: 'food',
  expenseDateLocal: '',
  paidById: '',
  splitType: 'equal',
  isFixedAdvance: false,
  notes: '',
  receiptUrl: null,
  compressingPhoto: false,
  selectedStopId: '',
  selectedIds: [],
  overriddenIds: [],
  exactInputs: {},
  percentInputs: {},
  shareInputs: {},
  saving: false,
  errorMsg: null,
};

export function expenseFormReducer(
  state: ExpenseFormState,
  action: ExpenseFormAction
): ExpenseFormState {
  switch (action.type) {
    case 'PATCH':
      return { ...state, ...action.patch };
    case 'SET_EXACT':
      return {
        ...state,
        exactInputs: { ...state.exactInputs, [action.memberId]: action.value },
      };
    case 'SET_PERCENT':
      return {
        ...state,
        percentInputs: { ...state.percentInputs, [action.memberId]: action.value },
      };
    case 'SET_SHARE':
      return {
        ...state,
        shareInputs: { ...state.shareInputs, [action.memberId]: action.value },
      };
    case 'CLOSE':
      return { ...state, modalOpen: false };
    default:
      return state;
  }
}

export async function compressReceiptImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const maxWidth = 900;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function buildSeededWeights(ids: string[]) {
  const pctMap: Record<string, string> = {};
  const shrMap: Record<string, string> = {};
  if (ids.length > 0) {
    const base = Math.floor(100 / ids.length);
    let rem = 100 - base * ids.length;
    for (const id of ids) {
      pctMap[id] = String(base + (rem > 0 ? 1 : 0));
      if (rem > 0) rem -= 1;
      shrMap[id] = '1';
    }
  }
  return { pctMap, shrMap };
}

export function buildEditSplitMaps(exp: ExpenseWithSplits) {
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
  return { exactMap, pctMap, shrMap };
}

export function validateExpenseSplits(params: {
  state: ExpenseFormState;
  totalCents: number;
  baseCurrency: string;
  equalPreview: Record<string, number>;
  exactValidation: { valid: boolean; diffCents: number; map: Record<string, number> };
  percentValidation: {
    valid: boolean;
    totalPercent: number;
    splits: Record<string, number>;
  };
  sharesValidation: { valid: boolean; splits: Record<string, number> };
}): { error: string | null; splits: SaveExpensePayload['splits'] } {
  const {
    state,
    totalCents,
    baseCurrency,
    equalPreview,
    exactValidation,
    percentValidation,
    sharesValidation,
  } = params;
  if (!state.title.trim()) return { error: 'Please enter an expense title.', splits: [] };
  if (totalCents <= 0) return { error: 'Amount must be greater than 0.', splits: [] };
  if (!state.paidById)
    return { error: 'Please select who paid for this expense.', splits: [] };
  if (state.selectedIds.length === 0) {
    return {
      error: 'Select at least one member to split this expense among.',
      splits: [],
    };
  }
  if (state.splitType === 'exact' && !exactValidation.valid) {
    return {
      error: `Exact split amounts must add up to ${formatMoney(totalCents, baseCurrency)}. Difference: ${formatMoney(Math.abs(exactValidation.diffCents), baseCurrency)}`,
      splits: [],
    };
  }
  if (state.splitType === 'percentage' && !percentValidation.valid) {
    return {
      error: `Percentages must total 100% (currently ${percentValidation.totalPercent}%).`,
      splits: [],
    };
  }
  if (state.splitType === 'shares' && !sharesValidation.valid) {
    return { error: 'Total shares must be greater than 0.', splits: [] };
  }

  const map =
    state.splitType === 'equal'
      ? equalPreview
      : state.splitType === 'exact'
        ? exactValidation.map
        : state.splitType === 'percentage'
          ? percentValidation.splits
          : sharesValidation.splits;

  return {
    error: null,
    splits: state.selectedIds.map((memberId) => ({
      memberId,
      amountCents: map[memberId] ?? 0,
      isExplicitOverride: state.overriddenIds.includes(memberId),
    })),
  };
}
