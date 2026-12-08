import type {
  ExpenseSplit,
  ExpenseWithSplits,
  Member,
  SettlementPayment,
  Stop,
  Trip,
} from '../types';

export function toMemberDbRow(member: Member) {
  const { has_pin: _hasPin, ...dbRow } = member;
  return dbRow;
}

export function mapSafeMemberRow(raw: Member, fromRpc: boolean): Member {
  return {
    ...raw,
    passcode: null,
    has_pin: fromRpc ? Boolean(raw.has_pin) : false,
  };
}

export function sanitizeLocalMembers(members: Member[]): Member[] {
  return members.map((m) => ({
    ...m,
    passcode: null,
    has_pin: m.has_pin ?? Boolean(m.passcode),
  }));
}

export function groupSplitsByExpense(
  splitRows: Array<ExpenseSplit & { expenses?: unknown }>
): Map<string, ExpenseSplit[]> {
  const map = new Map<string, ExpenseSplit[]>();
  for (const row of splitRows) {
    if (!row.expense_id) continue;
    const list = map.get(row.expense_id) ?? [];
    list.push({
      id: row.id,
      expense_id: row.expense_id,
      member_id: row.member_id,
      amount_cents: Number(row.amount_cents),
      is_explicit_override: Boolean(row.is_explicit_override),
    });
    map.set(row.expense_id, list);
  }
  return map;
}

export function mapExpenseRows(
  rows: ExpenseWithSplits[],
  splitMap: Map<string, ExpenseSplit[]>
): ExpenseWithSplits[] {
  return rows.map((e) => ({
    ...e,
    amount_cents: Number(e.amount_cents),
    splits: splitMap.get(e.id) ?? [],
  }));
}

export function mapStopRows(rows: Stop[]): Stop[] {
  return [...rows].sort((a, b) => a.order_index - b.order_index);
}

export function mapSettlementRows(rows: SettlementPayment[]): SettlementPayment[] {
  return rows.map((s) => ({
    ...s,
    amount_cents: Number(s.amount_cents),
  }));
}

export function toTripSummaryList(trips: Trip[]): Trip[] {
  return [...trips].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}
