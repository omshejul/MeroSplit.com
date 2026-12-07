import { ApiError, request } from './api.ts';
import type { Group, Session, Settlement } from './types';

export async function withPayment(active: Session, group: Group, id: string): Promise<Group> {
  const cached = group.settlements.find(value => value.id === id) ?? (group.focused_settlement?.id === id ? group.focused_settlement : undefined);
  if (cached) return group;
  let payment: Settlement & { group_version: number };
  try { payment = await request(active, `/groups/${group.id}/settlements/${encodeURIComponent(id)}?version=${group.version}`); }
  catch (error) { if (cached && !(error instanceof ApiError)) return group; throw error; }
  if (payment.id !== id || payment.group_version !== group.version) throw new Error('This payment changed. Refresh and try again.');
  return { ...group, settlements: group.settlements.map(value => value.id === id ? payment : value), focused_settlement: payment };
}
