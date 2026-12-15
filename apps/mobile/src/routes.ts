export const routePaths = {
  home: 'app', archivedGroups: 'app/archived-groups', removedGroups: 'app/removed-groups',
  profile: 'app/profile', addBill: 'app/add-bill', login: 'app/sign-in', group: 'app/groups/:groupId', create: 'app/new-group',
  expense: { path: 'app/groups/:groupId/draft/:expenseId?', parse: { fromAddBill: (value: string) => value === 'true' } },
  expenseDetail: 'app/groups/:groupId/bills/:expenseId',
  expenseIcon: 'app/groups/:groupId/bills/:expenseId/icon',
  expenseVersions: 'app/groups/:groupId/bills/:expenseId/versions', billChat: { path: 'app/chat/:groupId/:expenseId',
    alias: ['app/groups/:groupId/bills/:expenseId/chat'] },
  settle: 'app/groups/:groupId/payment', members: 'app/groups/:groupId/settings', review: 'app/groups/:groupId/review',
  paymentDetail: 'app/groups/:groupId/payments/:settlementId', savedChanges: 'app/saved-changes', signInMethods: 'app/sign-in-methods', import: 'app/import',
};

export type Screen = keyof typeof routePaths | 'sheet';
export type RouteParams = { tab?: string; groupId?: string | null; expenseId?: string | null; settlementId?: string | null; revealRecord?: string;
  revealRequest?: string; sheetId?: string; ownerKey?: string; activityEditId?: string; fromAddBill?: boolean; initialParticipantIds?: string[] };
export type AppRoute = { key?: string; name: Screen; params?: RouteParams };
export type Routes = { [Name in Screen]: RouteParams | undefined };
export const screenNames: Screen[] = [...Object.keys(routePaths) as Screen[], 'sheet'];

export function isGroupDirectory(screen: Screen) {
  return screen === 'archivedGroups' || screen === 'removedGroups';
}

export function supportsPullToRefresh(screen: Screen) {
  return screen === 'home' || screen === 'group' || isGroupDirectory(screen);
}

const grouped: Screen[] = ['group', 'expense', 'expenseDetail', 'expenseIcon', 'expenseVersions', 'billChat', 'settle', 'members', 'review', 'paymentDetail'];

export function contentRoute(state: { index: number; routes: readonly { key?: string; name: string; params?: object }[] }): AppRoute {
  const routes = state.routes as readonly AppRoute[];
  const top = routes[state.index];
  return top.name === 'sheet' ? routes.slice(0, state.index).findLast(route => route.key === top.params?.ownerKey) ?? routes[state.index - 1] ?? top : top;
}

export function destination(current: AppRoute, name: Screen, params: RouteParams = {}): AppRoute {
  const previous = current.params ?? {};
  return { name, params: { tab: isGroupDirectory(name) ? 'Groups' : params.tab ?? previous.tab ?? 'Groups', ...(grouped.includes(name) ? {
    groupId: params.groupId ?? previous.groupId,
    ...(name === 'expense' && params.fromAddBill ? { fromAddBill: true } : {}),
    ...(name === 'expense' && params.initialParticipantIds ? { initialParticipantIds: params.initialParticipantIds } : {}),
    ...(name === 'group' && params.revealRecord ? { revealRecord: params.revealRecord } : {}),
    ...(['expense', 'expenseDetail', 'expenseIcon', 'expenseVersions', 'billChat'].includes(name) ? { expenseId: params.expenseId === undefined ?
      previous.expenseId : params.expenseId } : {}),
    ...(['expenseDetail', 'expenseVersions'].includes(name) && params.activityEditId ? { activityEditId: params.activityEditId } : {}),
    ...(name === 'paymentDetail' ? { settlementId: params.settlementId ?? previous.settlementId } : {}),
  } : {}) } };
}

export function sameRoute(left: AppRoute, right: AppRoute) {
  return left.name === right.name && left.params?.groupId === right.params?.groupId
    && left.params?.expenseId === right.params?.expenseId && left.params?.settlementId === right.params?.settlementId;
}

export function quickSplitRouteId({ name, params }: AppRoute): string | null {
  return name === 'expense' && !params?.expenseId && params?.groupId?.startsWith('quick-') ? params.groupId : null;
}

// Keep the actual entry point for screens reachable from more than one parent.
export function canPushRoute(from: AppRoute, target: AppRoute, parent?: AppRoute) {
  if (!parent || sameRoute(from, parent)) return true;
  if (target.name === 'savedChanges') return from.name !== 'login' && from.name !== 'expense';
  if (isGroupDirectory(from.name)) return target.name === 'group';
  if (from.name === 'savedChanges' || from.name === 'profile') return target.name === 'group' || target.name === 'review';
  if (from.name === 'expenseDetail' && target.name === 'expense') {
    return from.params?.groupId === target.params?.groupId && from.params?.expenseId === target.params?.expenseId;
  }
  return from.name === 'home' && from.params?.tab === 'Activity'
    && ['expenseDetail', 'paymentDetail', 'billChat'].includes(target.name);
}

// Canonical parents for cold links and destinations outside the current stack.
export function routeParents(route: AppRoute): AppRoute[] {
  const params = route.params ?? {}, home: AppRoute = { name: 'home', params: { tab: isGroupDirectory(route.name) ? 'Groups' : params.tab ?? 'Groups' } };
  if (route.name === 'home' || route.name === 'login') return [];
  if (route.name === 'signInMethods' || route.name === 'import') return [home, destination(home, 'profile')];
  if (route.name === 'expense' && (params.fromAddBill || quickSplitRouteId(route))) return [home, destination(home, 'addBill')];
  if (!grouped.includes(route.name) || !params.groupId) return [home];
  const group = destination(route, 'group');
  if (route.name === 'group') return [home];
  if (['billChat', 'expenseVersions', 'expenseIcon'].includes(route.name) && params.expenseId) return [home, group, destination(route, 'expenseDetail')];
  return [home, group];
}
