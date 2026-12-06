import { addExpense, addSettlement, proposeTransfers } from '../src/accounting.ts';
import type { Command, Expense, Group, Session } from '../src/types.ts';

export const bill = (id: string, paid: Record<string, string>, shares: Record<string, string>, deleted = false): Expense => ({
  id,
  description: id,
  total: Object.values(paid)
    .reduce((sum, amount) => sum + BigInt(amount), 0n)
    .toString(),
  paid,
  shares,
  split: { mode: 'exact', values: shares },
  deleted,
  version: 1,
  date: '2026-10-19',
  category: 'general',
  notes: '',
});

export function ledger(expenses: Expense[], settlements: Group['settlements'] = [], opening?: Group['opening_balance']): Group {
  const participants = ['A', 'B', 'C', 'D'].map((id) => ({ id, name: id }));
  let balances = Object.fromEntries(
    participants.map((person) => [person.id, opening?.accepted ? (opening.balances[person.id] ?? '0') : '0']),
  );
  for (const row of expenses) if (!row.deleted) balances = addExpense(balances, row.paid, row.shares);
  for (const row of settlements) if (!row.reversed) balances = addSettlement(balances, row.sender, row.recipient, row.amount);
  return {
    id: 'group',
    name: 'Trip',
    version: 7,
    participants,
    expenses,
    settlements,
    opening_balance: opening,
    balances,
    transfers: proposeTransfers(balances),
    activity: [],
  };
}
