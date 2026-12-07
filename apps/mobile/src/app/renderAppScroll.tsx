import { groupSettingReview } from '../groupSettingReview';
import ScrollView from '../KeyboardScrollView';
import HomeListActions from '../HomeListActions';
import { type AppRoute, type Screen } from '../routes';
import React from 'react';
import { Platform, RefreshControl, View } from 'react-native';
import { accountOwner } from '../api';
import { getDatabase } from '../native';
import { discardCommand } from '../storage';
import { PaymentDetail } from '../GroupScreen';
import { type QuickBillDraft } from '../billRoutes';
import MembersScreen from '../MembersScreen';
import SavedChangeScreen from '../SavedChangeScreen';
import SplitwiseImportScreen from '../SplitwiseImportScreen';
import GroupList from '../GroupList';
import { pageContentStyle } from '../AppNavigation';
import HomeCreateButton from '../HomeCreateButton';
import ScrollBottomInset from '../ScrollBottomInset';
import CreateGroupForm from '../CreateGroupForm';
import SignInMethods from '../SignInMethods';
import type { CachedGroup, Command, Expense, Group, Settlement } from '../types';
import type { WindowFrame } from '../expenseNotices';
import { Text } from 'react-native-paper';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppInteractions } from './useAppInteractions';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppRequests } from './useAppRequests';
import type { useAppNotifications } from './useAppNotifications';
import type { createAppSignInActions } from './createAppSignInActions';
import type { createAppBillMutations } from './createAppBillMutations';
import type { useAppEnvironmentEffects } from './useAppEnvironmentEffects';
import type { createAppAccountActions } from './createAppAccountActions';
import type { useAppLedgerView } from './useAppLedgerView';
import type { useAppAuthState } from './useAppAuthState';
import type { createAppGroupReads } from './createAppGroupReads';
import type { useAppStorageView } from './useAppStorageView';
import type { useAppGroupMutations } from './useAppGroupMutations';
import type { createAppUPIActions } from './createAppUPIActions';
import type { createAppPaymentReturns } from './createAppPaymentReturns';
import type { useAppBackNavigation } from './useAppBackNavigation';
import type { useAppAccountRefresh } from './useAppAccountRefresh';
import type { useAppFeedback } from './useAppFeedback';
import type { createAppProfileActions } from './createAppProfileActions';
import type { useAppPushRouting } from './useAppPushRouting';
import { renderAppProfile } from './renderAppProfile';
import { renderAppBill } from './renderAppBill';
import { renderAppSettlement } from './renderAppSettlement';
import type { ExpenseNotice } from '../expenseNotices';

const addBillScrollClearance = 120;
const homeCreateMargin = 12;

type Inputs = Pick<ReturnType<typeof useAppAccountState>,
  | 'scroll' | 'homeGroupOffset' | 'owner' | 'setScrollEpoch' | 'lock' | 'legacy' | 'unavailable' | 'draftWrites' | 'foreground' | 'confirm'
  | 'ownerRef' | 'setReturnAttemptId' | 'addPersonRequest' | 'myName' | 'vpa' | 'legacySelf' | 'setLegacySelf' | 'recoveries'
>
  & Pick<ReturnType<typeof useAppInteractions>, 'measureViewport' | 'navigate' | 'appUpdates'>
  & Pick<ReturnType<typeof useAppNavigationState>,
  | 'showArchived' | 'showHidden' | 'session' | 'expired' | 'colors' | 'verifiedEmptyOwner' | 'commands' | 'setShowArchived'
  | 'setShowHidden' | 'reviewInput' | 'navigation' | 'reviewCommand' | 'setReviewCommand' | 'setReviewInput' | 'transfer' | 'online'
  | 'setGroups' | 'changeAppearance' | 'changeColorFamily' | 'changeCurrency' | 'methodsRow'
>
  & Pick<ReturnType<typeof useAppRequests>, 'pullToRefresh' | 'launch' | 'open' | 'setSubmission' | 'perform'>
  & Pick<ReturnType<typeof useAppNotifications>, 'providerConnections' | 'push' | 'notificationChannels'>
  & Pick<ReturnType<typeof createAppSignInActions>, 'finishGoogleSignIn'>
  & Pick<ReturnType<typeof createAppBillMutations>,
  | 'openGroup' | 'saveExpense' | 'saveQuickSplit' | 'clearQuickSplitDraft' | 'openExpense' | 'reverseExpense' | 'savePayment'
>
  & Pick<ReturnType<typeof useAppEnvironmentEffects>, 'openProfile'>
  & Pick<ReturnType<typeof createAppAccountActions>, 'createGroup' | 'exportData' | 'deleteAccount'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'categoryIcons' | 'returnPayment'>
  & Pick<ReturnType<typeof useAppAuthState>, 'authHeld'>
  & Pick<ReturnType<typeof createAppGroupReads>, 'saveReadGroup'>
  & Pick<ReturnType<typeof useAppStorageView>, 'load' | 'changeScope'>
  & Pick<ReturnType<typeof useAppGroupMutations>, 'resolveSavedSetting' | 'remindPayment' | 'groupAction' | 'reversePayment' | 'changeMembership'>
  & Pick<ReturnType<typeof createAppUPIActions>, 'reviewPaymentAttempt' | 'prepareUPI'>
  & Pick<ReturnType<typeof createAppPaymentReturns>, 'armPaymentReturn' | 'persistPaymentReturn' | 'finishPaymentReturn'>
  & Pick<ReturnType<typeof useAppBackNavigation>, 'back'>
  & Pick<ReturnType<typeof useAppAccountRefresh>, 'sync' | 'syncAccount'>
  & Pick<ReturnType<typeof useAppFeedback>, 'setNotice' | 'setFeedbackOpen'>
  & Pick<ReturnType<typeof createAppProfileActions>, 'refreshProfilePhotos' | 'saveName' | 'saveUPI'>
  & Pick<ReturnType<typeof useAppPushRouting>, 'endPushSession'>
  & {
  screen: Screen;
  focused: boolean;
  tab: string;
  groupId: string | null;
  showAddBill: boolean;
  homeBottomPadding: number;
  homeContext: React.JSX.Element | null;
  direct: boolean;
  archivedGroups: CachedGroup[];
  hiddenGroups: CachedGroup[];
  mascotEligible: boolean;
  visibleGroups: CachedGroup[];
  busy: boolean;
  showCreate: boolean;
  onReviewPayment: (() => void) | undefined;
  viewGroupList: (show: (visible: boolean) => void) => void;
  expenseId: string | null;
  selected: CachedGroup | null;
  preview: Group | null;
  expense: Expense | undefined;
  localSplitId: string | null;
  split: QuickBillDraft | null;
  fromAddBill: boolean | undefined;
  initialParticipantIds: string[] | undefined;
  selfId: string;
  pending: Command[];
  noticeVisibility: { notices: ExpenseNotice[]; enabled: boolean; viewport: WindowFrame | null; scrollEpoch: number; onVisible: (groupId: string,
    expenseId: string, version: number, stillVisible: () => boolean) => void; };
  billQueued: () => void;
  activityEditId: string | undefined;
  route: AppRoute;
  settlement: Settlement | undefined;
  savedChangesView: React.ReactElement;
};

export function renderAppScroll({
  screen, focused, scroll, measureViewport, tab, showArchived, showHidden, homeGroupOffset, owner, setScrollEpoch, groupId, showAddBill,
  homeBottomPadding, session, expired, colors, pullToRefresh, homeContext, lock, providerConnections, launch, finishGoogleSignIn, direct,
  archivedGroups, hiddenGroups, mascotEligible, verifiedEmptyOwner, visibleGroups, commands, busy, open, openGroup, showCreate, navigate, legacy,
  unavailable, openProfile, onReviewPayment, viewGroupList, setShowArchived, setShowHidden, createGroup, expenseId, selected, preview, expense,
  reviewInput, localSplitId, split, fromAddBill, initialParticipantIds, selfId, pending, categoryIcons, noticeVisibility, saveExpense,
  saveQuickSplit, clearQuickSplitDraft, billQueued, draftWrites, foreground, authHeld, activityEditId, navigation, openExpense, confirm,
  reverseExpense, setSubmission, route, saveReadGroup, ownerRef, load, reviewCommand, resolveSavedSetting, setReviewCommand, setReviewInput,
  transfer, online, remindPayment, reviewPaymentAttempt, prepareUPI, groupAction, returnPayment, armPaymentReturn, persistPaymentReturn,
  finishPaymentReturn, savePayment, setReturnAttemptId, back, settlement, reversePayment, sync, changeMembership, addPersonRequest,
  savedChangesView, setGroups, setNotice, refreshProfilePhotos, myName, vpa, saveName, saveUPI, perform, changeAppearance, changeColorFamily,
  changeCurrency, methodsRow, push, notificationChannels, exportData, legacySelf, setLegacySelf, syncAccount, setFeedbackOpen, endPushSession,
  changeScope, deleteAccount, recoveries, appUpdates,
}: Inputs) {
  return (<ScrollView
          role="main"
          maintainVisibleContentPosition={screen === 'home' ? { minIndexForVisible: 0 } : undefined}
          ref={focused ? scroll : undefined}
          onLayout={focused ? measureViewport : undefined}
          onScroll={event => {
            if (screen === 'home' && tab === 'Groups' && !showArchived && !showHidden) {
              homeGroupOffset.current = { owner, y: event.nativeEvent.contentOffset.y };
            }
            setScrollEpoch(value => value + 1);
          }}
          scrollEventThrottle={100}
          key={`${owner}|${screen}|${groupId ?? ''}`}
          contentContainerStyle={[pageContentStyle, showAddBill && { paddingBottom: addBillScrollClearance },
            screen === 'home' && { gap: 0, paddingBottom: homeBottomPadding }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
      contentInsetAdjustmentBehavior={Platform.OS === 'ios' ? 'automatic' : undefined}
      refreshControl={session && !expired && (screen === 'home' || screen === 'group') ? <RefreshControl refreshing={false} tintColor={colors.accent}
        colors={[colors.accent]} onRefresh={pullToRefresh} /> : undefined}>
      {screen === 'home' && <View collapsable={false}>{homeContext}</View>}
      {screen === 'signInMethods' && session && <SignInMethods key={owner} session={session} busy={lock.current || expired} connections={providerConnections}
        onGoogle={authenticate => launch(() => finishGoogleSignIn('connect', authenticate))}
        onApple={authenticate => launch(() => finishGoogleSignIn('connect', authenticate, 'Apple'))} />}

      {screen === 'home' && (tab === 'Groups' || tab === 'Friends') && <>
        <GroupList emptyLabel={!direct && showHidden ? 'No removed groups' : !direct && showArchived ? 'No archived groups' : !direct
          && archivedGroups.length ? 'No active groups' : undefined}
          emptyVerified={!showArchived && !showHidden && !archivedGroups.length && !hiddenGroups.length && mascotEligible && !!owner
          && verifiedEmptyOwner === owner} decorated={!showArchived && !showHidden && !archivedGroups.length && !hiddenGroups.length} groups={visibleGroups}
          commands={commands} userId={session?.userId} busy={busy} direct={direct} onOpen={row => open(() => openGroup(row))} />
        {showCreate && <HomeCreateButton direct={direct} disabled={busy} style={{ marginTop: homeCreateMargin }} onPress={() => navigate('create')} />}
        <HomeListActions disabled={busy} review={legacy.length || unavailable.length ? openProfile : undefined} payment={onReviewPayment}
          archived={!direct && !showArchived && !showHidden && archivedGroups.length ? () => viewGroupList(setShowArchived) : undefined}
          hidden={!direct && !showArchived && !showHidden && hiddenGroups.length ? () => viewGroupList(setShowHidden) : undefined} />
      </>}
      {screen === 'create' && session && <CreateGroupForm direct={direct} busy={busy} onCreate={values => launch(() => createGroup(values))} />}
      {renderAppBill({
        screen, owner, groupId, expenseId, selected, preview, expense, reviewInput, localSplitId, split, fromAddBill, initialParticipantIds,
        focused, busy, selfId, pending, session, categoryIcons, noticeVisibility, navigate, saveExpense, saveQuickSplit, clearQuickSplitDraft,
        billQueued, draftWrites, foreground, authHeld, expired, activityEditId, scroll, navigation, open, openExpense, confirm, reverseExpense,
        setSubmission, route, saveReadGroup, ownerRef, load,
      })}
      {screen === 'review' && selected && reviewCommand && <SavedChangeScreen command={reviewCommand} group={selected.group} busy={busy}
        onApplySetting={() => void resolveSavedSetting(true)}
        onDiscard={() => groupSettingReview(reviewCommand, selected.group) ? confirm('Keep the current setting?',
        'Only this unsent setting change will be removed. Your saved bills will stay and continue syncing.', () => resolveSavedSetting(false),
        'Keep current setting') : confirm('Discard this unsent change?', 'Accepted records remain. Your saved change will be removed from this phone.',
        async () => { await discardCommand(await getDatabase(), owner, reviewCommand.command_id); setReviewCommand(null); navigate('group'); },
        'Discard change')} onEditSaved={value => { setReviewInput(value); navigate('expense', { expenseId: reviewCommand.method === 'PUT' ? value.id : null });
        }} />}
      {renderAppSettlement({
        screen, selected, preview, owner, groupId, transfer, busy, selfId, online, pending, remindPayment, reviewPaymentAttempt, prepareUPI,
        groupAction, session, load, returnPayment, armPaymentReturn, persistPaymentReturn, finishPaymentReturn, savePayment, setReturnAttemptId,
        back,
      })}
      {screen === 'paymentDetail' && selected && settlement && <PaymentDetail
        onShowInGroup={() => navigate('group', { groupId, revealRecord: `payment:${settlement.id}` })} payment={settlement} group={preview ?? selected.group}
        selfId={selfId} busy={busy} canReverse={!pending.length && !selected.group.archived}
        onReverse={() => confirm('Reverse payment record?', 'This removes the payment from the group’s balances.', () => reversePayment(settlement),
        'Reverse payment')} />}
      {screen === 'members' && selected && <MembersScreen key={`${owner}|${groupId}`} owner={owner} session={session} onPhotoChanged={sync}
        group={preview ?? selected.group} selfId={selfId} busy={busy} onAction={groupAction}
        onMembership={action => launch(() => changeMembership(action))} addPersonRequest={addPersonRequest} />}
      {screen === 'savedChanges' && (commands.length ? savedChangesView : <Text>Nothing is waiting to sync.</Text>)}
      {screen === 'import' && session && <SplitwiseImportScreen key={owner} session={session} busy={busy}
        onBusyChange={value => setSubmission(value, `${route.key}|import`)} onCancel={back}
        onImported={(group, alreadyImported) => { if (ownerRef.current !== accountOwner(session)) return; setGroups(rows => [...rows.filter(row =>
          row.group.id !== group.id), { kind: 'shared', group }]); if (navigation.ref.getCurrentRoute()?.key !== route.key) return; navigate('group',
          { groupId: group.id, expenseId: null, tab: 'Groups' }); setNotice(alreadyImported ? 'Already imported.' : 'Imported.', 'success'); }} />}
      {renderAppProfile({
        screen, session, refreshProfilePhotos, owner, myName, busy, setSubmission, route, vpa, saveName, saveUPI, perform, changeAppearance,
        changeColorFamily, changeCurrency, methodsRow, expired, navigate, push, notificationChannels, exportData, savedChangesView, legacy,
        legacySelf, setLegacySelf, launch, load, setNotice, syncAccount, setFeedbackOpen, lock, draftWrites, endPushSession, changeScope,
        deleteAccount, unavailable, recoveries, appUpdates,
      })}
    {screen !== 'home' && <ScrollBottomInset />}
    </ScrollView>);
}
