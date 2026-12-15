import type { Screen } from './routes';

const titles: Partial<Record<Screen, string>> = {
  archivedGroups: 'Archived groups',
  removedGroups: 'Removed from my list',
  profile: 'Profile',
  savedChanges: 'Saved changes',
  signInMethods: 'Sign-in methods',
  login: 'Sign in',
  expenseVersions: 'Versions',
  billChat: 'Chat',
  settle: 'Payment',
  members: 'Group settings',
  review: 'Review saved change',
  paymentDetail: 'Payment record',
  import: 'Splitwise import',
};

export function screenTitle({
  screen,
  tab,
  direct,
  editing,
  billName,
  groupName,
}: {
  screen: Screen;
  tab: string;
  direct: boolean;
  editing: boolean;
  billName?: string;
  groupName?: string;
}) {
  if (screen === 'home') {
    if (direct) return 'People';
    return tab;
  }
  if (screen === 'create') return direct ? 'Add person' : 'New group';
  if (screen === 'expense') return editing ? 'Edit bill' : 'Add bill';
  if (screen === 'expenseDetail') return billName ?? 'Bill';
  return titles[screen] ?? groupName ?? 'Group';
}
