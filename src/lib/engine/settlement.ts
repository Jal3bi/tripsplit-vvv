import type { SimplifiedTransfer } from '../types';

/**
 * Computes a near-minimal set of settlement transactions (guaranteed <= N - 1)
 * from member net balances:
 * - Circular debts (A->B->C->A) cancel automatically in net balances.
 * - Pass 1: Matches exact 2-person zero-sum pairs (+X and -X).
 * - Pass 2: Matches 3-person zero-sum subgroups (2 creditors = 1 debtor or 1 creditor = 2 debtors)
 *   to collapse independent triangles into fewer transfers.
 * - Pass 3: Greedy largest-creditor / largest-debtor matching on remaining balances.
 */
export function simplifyDebts(
  netBalanceByMember: Record<string, number>
): SimplifiedTransfer[] {
  const creditors: { id: string; amount: number }[] = [];
  const debtors: { id: string; amount: number }[] = [];

  for (const [id, net] of Object.entries(netBalanceByMember)) {
    const rounded = Math.round(net);
    if (rounded > 0) {
      creditors.push({ id, amount: rounded });
    } else if (rounded < 0) {
      debtors.push({ id, amount: -rounded });
    }
  }

  creditors.sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));
  debtors.sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));

  const transfers: SimplifiedTransfer[] = [];

  // Pass 1: Exact 2-member opposite matches
  for (let i = 0; i < debtors.length; i++) {
    if (debtors[i].amount === 0) continue;
    const matchIdx = creditors.findIndex(
      (c) => c.amount > 0 && c.amount === debtors[i].amount
    );
    if (matchIdx !== -1) {
      transfers.push({
        fromMemberId: debtors[i].id,
        toMemberId: creditors[matchIdx].id,
        amountCents: debtors[i].amount,
      });
      debtors[i].amount = 0;
      creditors[matchIdx].amount = 0;
    }
  }

  // Pass 2: Exact 3-member zero-sum subgroup matching (for manageable group sizes)
  if (creditors.length <= 16 && debtors.length <= 16) {
    // Case A: 2 debtors sum to 1 creditor
    for (let cIdx = 0; cIdx < creditors.length; cIdx++) {
      const cred = creditors[cIdx];
      if (cred.amount === 0) continue;
      let matched = false;
      for (let i = 0; i < debtors.length && !matched; i++) {
        if (debtors[i].amount === 0) continue;
        for (let j = i + 1; j < debtors.length; j++) {
          if (debtors[j].amount === 0) continue;
          if (debtors[i].amount + debtors[j].amount === cred.amount) {
            transfers.push({
              fromMemberId: debtors[i].id,
              toMemberId: cred.id,
              amountCents: debtors[i].amount,
            });
            transfers.push({
              fromMemberId: debtors[j].id,
              toMemberId: cred.id,
              amountCents: debtors[j].amount,
            });
            debtors[i].amount = 0;
            debtors[j].amount = 0;
            cred.amount = 0;
            matched = true;
            break;
          }
        }
      }
    }

    // Case B: 2 creditors sum to 1 debtor
    for (let dIdx = 0; dIdx < debtors.length; dIdx++) {
      const debt = debtors[dIdx];
      if (debt.amount === 0) continue;
      let matched = false;
      for (let i = 0; i < creditors.length && !matched; i++) {
        if (creditors[i].amount === 0) continue;
        for (let j = i + 1; j < creditors.length; j++) {
          if (creditors[j].amount === 0) continue;
          if (creditors[i].amount + creditors[j].amount === debt.amount) {
            transfers.push({
              fromMemberId: debt.id,
              toMemberId: creditors[i].id,
              amountCents: creditors[i].amount,
            });
            transfers.push({
              fromMemberId: debt.id,
              toMemberId: creditors[j].id,
              amountCents: creditors[j].amount,
            });
            creditors[i].amount = 0;
            creditors[j].amount = 0;
            debt.amount = 0;
            matched = true;
            break;
          }
        }
      }
    }
  }

  // Pass 3: Greedy largest-creditor & largest-debtor matching
  const remCreditors = creditors
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));
  const remDebtors = debtors
    .filter((d) => d.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));

  let ci = 0;
  let di = 0;
  while (ci < remCreditors.length && di < remDebtors.length) {
    const cred = remCreditors[ci];
    const debt = remDebtors[di];
    const settleAmount = Math.min(cred.amount, debt.amount);

    if (settleAmount > 0) {
      transfers.push({
        fromMemberId: debt.id,
        toMemberId: cred.id,
        amountCents: settleAmount,
      });
      cred.amount -= settleAmount;
      debt.amount -= settleAmount;
    }

    if (cred.amount === 0) ci++;
    if (debt.amount === 0) di++;
  }

  return transfers;
}
