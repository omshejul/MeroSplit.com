import { formatMoney } from './accounting';
import type { explainTransfer } from './balanceExplanation';
import type { Group } from './types';

export type Explanation = ReturnType<typeof explainTransfer>;
export const nameFor = (group: Group, selfId: string, id: string) =>
  id === selfId ? 'You' : (group.participants.find((person) => person.id === id)?.name ?? 'Former member');
export const netText = (name: string, amount: string) =>
  BigInt(amount) > 0n
    ? `${name} ${name === 'You' ? 'are' : 'is'} owed ${formatMoney(amount)}`
    : BigInt(amount) < 0n
      ? `${name} ${name === 'You' ? 'owe' : 'owes'} ${formatMoney((-BigInt(amount)).toString())}`
      : `${name} ${name === 'You' ? 'are' : 'is'} settled up`;
export const dateText = (date: string | null) =>
  date ? new Date(`${date}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Date unavailable';
export const absolute = (amount: string) => (BigInt(amount) < 0n ? -BigInt(amount) : BigInt(amount)).toString();
export function balanceText(group: Group, selfId: string, amount: string, past = false) {
  if (amount === '0') return 'Settled up · ' + formatMoney('0');
  if (group.participants.length !== 2)
    return past ? `You ${BigInt(amount) > 0n ? 'were owed' : 'owed'} ${formatMoney(absolute(amount))}` : netText('You', amount);
  const other = group.participants.find((person) => person.id !== selfId)!.name;
  return BigInt(amount) < 0n
    ? `You ${past ? 'owed' : 'owe'} ${other} ${formatMoney(absolute(amount))}`
    : `${other} ${past ? 'owed' : 'owes'} you ${formatMoney(amount)}`;
}
