import type { Screen } from './routes';

const titles: Partial<Record<Screen, string>> = {
  profile: 'Profile',
  savedChanges: 'Saved changes',
  signInMethods: 'Sign-in methods',
  login: 'Sign in',
  expenseVersions: 'Version history',
  billChat: 'Chat',
  settle: 'Payment',
  members: 'Group settings',
  review: 'Review saved change',
  paymentDetail: 'Payment record',
  import: 'Import from Splitwise',
};

export function screenTitle({
  screen,
  tab,
  direct,
  showHidden,
  showArchived,
  editing,
  billName,
  groupName,
}: {
  screen: Screen;
  tab: string;
  direct: boolean;
  showHidden: boolean;
  showArchived: boolean;
  editing: boolean;
  billName?: string;
  groupName?: string;
}) {
  if (screen === 'home') {
    if (direct) return 'People';
    if (tab === 'Groups' && showHidden) return 'Removed from my list';
    if (tab === 'Groups' && showArchived) return 'Archived groups';
    return tab;
  }
  if (screen === 'create') return direct ? 'Add person' : 'New group';
  if (screen === 'expense') return editing ? 'Edit bill' : 'Add bill';
  if (screen === 'expenseDetail') return billName ?? 'Bill';
  return titles[screen] ?? groupName ?? 'Group';
}
