import type { Transfer } from './accounting';
import type { ExpenseIcons } from './categoryIcons';
import type { BalanceSource } from './balanceExplanationStorage';
import type { NoticeVisibility } from './useExpenseNotices';
import type { BillRow, Command, Group, Settlement, HistoryResource, Session } from './types';

export type GroupScreenProps = {
  revealRecord?: string;
  revealRequest?: string;
  session?: Session | null;
  iconsActive?: boolean;
  bottomClearance?: number;
  categoryIcons?: ExpenseIcons;
  noticeVisibility?: NoticeVisibility;
  header?: React.ReactNode;
  revision?: number;
  liveRevision?: number;
  onUpdatesAvailable?: (available: boolean) => void;
  previewError?: string;
  group: Group;
  accepted: Group;
  pending: Command[];
  busy: boolean;
  selfId: string;
  onLoadBalanceGroup?: (expected: Group) => Promise<BalanceSource>;
  onHistoryPage?: (
    resource: HistoryResource,
    direction: 'next' | 'previous' | 'search',
    query?: string,
    signal?: AbortSignal,
    target?: Group,
  ) => Promise<boolean>;
  pagingScope?: string;
  active?: boolean;
  online?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  onVisibleBills?: (ids: string[]) => void;
  onPrefetchBill?: (bill: BillRow) => void;
  onPrefetchPayment?: (payment: Settlement) => void;
  onExpense: (expense: BillRow) => void;
  onPayment: (payment: Settlement) => void;
  onSettle: (transfer?: Transfer) => void;
  onReverse: (settlement: Settlement) => void;
};
