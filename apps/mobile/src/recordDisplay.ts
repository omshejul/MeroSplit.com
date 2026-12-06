import { formatMoney } from './accounting.ts';

export const displayDate = (value?: string | null) => {
  if (!value) return 'Date unavailable';
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};
export function billImpact(value: string) {
  const amount = BigInt(value);
  if (!amount) return 'No balance impact';
  return `Balance ${amount > 0n ? '+' : '−'}${formatMoney((amount < 0n ? -amount : amount).toString())}`;
}
