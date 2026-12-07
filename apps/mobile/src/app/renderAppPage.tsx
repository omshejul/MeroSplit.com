import HomeNotice from '../HomeNotice';
import SceneTransition from '../SceneTransition';
import { type AppRoute, type Screen } from '../routes';
import React from 'react';
import { fetchGroup } from '../api';
import { getDatabase, isOnline } from '../native';
import { discardCommand } from '../storage';
import BillActivityRoute from '../BillActivityRoute';
import { screenTitle } from '../screenTitle';
import { type QuickBillDraft } from '../billRoutes';
import BillTargetPicker from '../BillTargetPicker';
import { groupListRows } from '../groupListRows';
import { AddBillButton } from '../AppNavigation';
import { SavedChanges } from '../AccountRecovery';
import { discardQuickSplit } from '../media';
import type { CachedGroup, Command, Expense, Group, Settlement } from '../types';
import { Button } from '../ui';
import { groupDisplayName, visiblePeopleSummary } from '../personalBalances';
import type { WindowFrame } from '../expenseNotices';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppFeedback } from './useAppFeedback';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppRequests } from './useAppRequests';
import type { createAppBillMutations } from './createAppBillMutations';
import type { useAppGroupMutations } from './useAppGroupMutations';
import type { useAppAccountRefresh } from './useAppAccountRefresh';
import type { createAppGroupReads } from './createAppGroupReads';
import type { useAppInteractions } from './useAppInteractions';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppLedgerView } from './useAppLedgerView';
import type { createAppHistory } from './createAppHistory';
import type { useAppActivity } from './useAppActivity';
import type { useAppBackNavigation } from './useAppBackNavigation';
import type { createAppSignInActions } from './createAppSignInActions';
import type { useAppEnvironmentEffects } from './useAppEnvironmentEffects';
import type { useAppNotifications } from './useAppNotifications';
import type { createAppAccountActions } from './createAppAccountActions';
import type { useAppStorageView } from './useAppStorageView';
import type { createAppUPIActions } from './createAppUPIActions';
import type { createAppPaymentReturns } from './createAppPaymentReturns';
import type { createAppProfileActions } from './createAppProfileActions';
import type { useAppPushRouting } from './useAppPushRouting';
import { renderAppGroup } from './renderAppGroup';
import { renderAppActivity } from './renderAppActivity';
import { renderAppSignIn } from './renderAppSignIn';
import { renderAppHeader } from './renderAppHeader';
import { renderAppScroll } from './renderAppScroll';
import type { ExpenseNotice } from '../expenseNotices';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>,
  | 'online' | 'expired' | 'commands' | 'emptyChatScope' | 'session' | 'groups' | 'showHidden' | 'showArchived' | 'needsInvitation'
  | 'motion' | 'setTransfer' | 'expenseClearance' | 'ui' | 'lastConfirmed' | 'pendingFiles' | 'syncing' | 'syncProblem' | 'setLastConfirmed'
  | 'setSyncProblem' | 'colors' | 'verifiedEmptyOwner' | 'setShowArchived' | 'setShowHidden' | 'reviewInput' | 'navigation' | 'reviewCommand'
  | 'setReviewCommand' | 'setReviewInput' | 'transfer' | 'setGroups' | 'changeAppearance' | 'changeColorFamily' | 'changeCurrency'
  | 'methodsRow' | 'setExpenseClearance'
>
  & Pick<ReturnType<typeof useAppFeedback>, 'notice' | 'busyRoutes' | 'reading' | 'setFeedbackOpen' | 'setNotice'>
  & Pick<ReturnType<typeof useAppAccountState>,
  | 'legacy' | 'recoveries' | 'unavailable' | 'returns' | 'activityError' | 'activity' | 'activityOwner' | 'owner' | 'scroll'
  | 'setReturnAttemptId' | 'foreground' | 'ownerRef' | 'confirm' | 'activeSessionRef' | 'setAddPersonRequest' | 'homeGroupOffset'
  | 'setScrollEpoch' | 'lock' | 'draftWrites' | 'addPersonRequest' | 'myName' | 'vpa' | 'legacySelf' | 'setLegacySelf'
>
  & Pick<ReturnType<typeof useAppRequests>, 'open' | 'launch' | 'browse' | 'pullToRefresh' | 'setSubmission' | 'perform'>
  & Pick<ReturnType<typeof createAppBillMutations>,
  | 'openGroup' | 'openQuickSplit' | 'openExpense' | 'saveExpense' | 'saveQuickSplit' | 'clearQuickSplitDraft' | 'reverseExpense'
  | 'savePayment'
>
  & Pick<ReturnType<typeof useAppGroupMutations>,
  | 'reviewChange' | 'groupAction' | 'reversePayment' | 'resolveSavedSetting' | 'remindPayment' | 'changeMembership'
>
  & Pick<ReturnType<typeof useAppAccountRefresh>, 'sync' | 'updateInvitation' | 'syncAccount'>
  & Pick<ReturnType<typeof createAppGroupReads>, 'saveReadGroup' | 'loadBalanceGroup' | 'openBill' | 'openPayment'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate' | 'measureViewport' | 'appUpdates'>
  & Pick<ReturnType<typeof useAppAuthState>,
  | 'authHeld' | 'appLink' | 'emailRequested' | 'retryAt' | 'clock' | 'setEmailRequested' | 'setChallenge' | 'setCode' | 'challenge'
  | 'email' | 'setEmail' | 'code' | 'setAppLink'
>
  & Pick<ReturnType<typeof useAppLedgerView>,
  | 'categoryIcons' | 'ledgerRevision' | 'liveRevision' | 'setLedgerUpdates' | 'activeGroupRef' | 'setVisibleBills' | 'setVisibleActivity'
  | 'ledgerUpdates' | 'setLedgerRevision' | 'returnPayment'
>
  & Pick<ReturnType<typeof createAppHistory>, 'historyPage'>
  & Pick<ReturnType<typeof useAppActivity>, 'chatInboxEmptyChanged' | 'openActivityTarget' | 'refreshActivity' | 'showReadGroup'>
  & Pick<ReturnType<typeof useAppBackNavigation>, 'back'>
  & Pick<ReturnType<typeof createAppSignInActions>, 'sendSignInLink' | 'sendSignInCode' | 'finishGoogleSignIn' | 'finishSignIn'>
  & Pick<ReturnType<typeof useAppEnvironmentEffects>, 'openProfile'>
  & Pick<ReturnType<typeof useAppNotifications>, 'push' | 'providerConnections' | 'notificationChannels'>
  & Pick<ReturnType<typeof createAppAccountActions>, 'createGroup' | 'exportData' | 'deleteAccount'>
  & Pick<ReturnType<typeof useAppStorageView>, 'load' | 'changeScope'>
  & Pick<ReturnType<typeof createAppUPIActions>, 'reviewPaymentAttempt' | 'prepareUPI'>
  & Pick<ReturnType<typeof createAppPaymentReturns>, 'armPaymentReturn' | 'persistPaymentReturn' | 'finishPaymentReturn'>
  & Pick<ReturnType<typeof createAppProfileActions>, 'refreshProfilePhotos' | 'saveName' | 'saveUPI'>
  & Pick<ReturnType<typeof useAppPushRouting>, 'endPushSession'>
  & {
  busy: boolean;
  tab: string;
  screen: Screen;
  selected: CachedGroup | null;
  expenseId: string | null;
  expense: Expense | undefined;
  preview: Group | null;
  route: AppRoute;
  selfId: string;
  previewError: string;
  noticeVisibility: { notices: ExpenseNotice[]; enabled: boolean; viewport: WindowFrame | null; scrollEpoch: number; onVisible: (groupId: string,
    expenseId: string, version: number, stillVisible: () => boolean) => void; };
  groupId: string | null;
  pending: Command[];
  browseScope: string;
  focused: boolean;
  homeBottomPadding: number;
  splitDraft: QuickBillDraft['context'] | null;
  settlementId: string | null;
  insideHomeTabs: boolean;
  activityEditId: string | undefined;
  localSplitId: string | null;
  split: QuickBillDraft | null;
  fromAddBill: boolean | undefined;
  initialParticipantIds: string[] | undefined;
  billQueued: () => void;
  settlement: Settlement | undefined;
};

export function renderAppPage({
  online, busy, expired, notice, commands, legacy, recoveries, unavailable, returns, activityError, activity, activityOwner, owner, emptyChatScope,
  session, tab, groups, showHidden, showArchived, screen, selected, expenseId, expense, open, openGroup, reviewChange, launch, sync,
  needsInvitation, updateInvitation, scroll, motion, browse, saveReadGroup, setReturnAttemptId, setTransfer, navigate, preview, route, foreground,
  authHeld, expenseClearance, categoryIcons, selfId, groupAction, previewError, noticeVisibility, groupId, ledgerRevision, liveRevision,
  setLedgerUpdates, pending, loadBalanceGroup, browseScope, focused, pullToRefresh, ownerRef, activeGroupRef, setVisibleBills, historyPage,
  openBill, openPayment, confirm, reversePayment, homeBottomPadding, activeSessionRef, setVisibleActivity, chatInboxEmptyChanged,
  openActivityTarget, refreshActivity, back, ui, appLink, emailRequested, retryAt, clock, sendSignInLink, setEmailRequested, setChallenge, setCode,
  challenge, email, setEmail, sendSignInCode, finishGoogleSignIn, code, finishSignIn, setAppLink, splitDraft, openProfile, busyRoutes, reading,
  setFeedbackOpen, lastConfirmed, pendingFiles, syncing, syncProblem, ledgerUpdates, setLedgerRevision, showReadGroup, setAddPersonRequest,
  settlementId, insideHomeTabs, openQuickSplit, openExpense, activityEditId, push, setLastConfirmed, setSyncProblem, measureViewport,
  homeGroupOffset, setScrollEpoch, colors, lock, providerConnections, verifiedEmptyOwner, setShowArchived, setShowHidden, createGroup, reviewInput,
  localSplitId, split, fromAddBill, initialParticipantIds, saveExpense, saveQuickSplit, clearQuickSplitDraft, billQueued, draftWrites, navigation,
  reverseExpense, setSubmission, load, reviewCommand, resolveSavedSetting, setReviewCommand, setReviewInput, transfer, remindPayment,
  reviewPaymentAttempt, prepareUPI, returnPayment, armPaymentReturn, persistPaymentReturn, finishPaymentReturn, savePayment, settlement,
  changeMembership, addPersonRequest, setGroups, setNotice, refreshProfilePhotos, myName, vpa, saveName, saveUPI, perform, changeAppearance,
  changeColorFamily, changeCurrency, methodsRow, notificationChannels, exportData, legacySelf, setLegacySelf, syncAccount, endPushSession,
  changeScope, deleteAccount, appUpdates, setExpenseClearance,
}: Inputs) {
  const mascotEligible = online && isOnline() && !busy && !expired && !notice && !commands.length && !legacy.length && !recoveries.length
    && !unavailable.length && !returns.length;
  const activityEmptyVerified = mascotEligible && !activityError && activity?.firstPage === true && activityOwner.current === owner
    && emptyChatScope === `${owner}|${session?.token}`;
  const direct = tab === 'Friends';
  const hiddenGroups = groups.filter(row => row.group.hidden);
  const listedGroups = groups.filter(row => !row.group.hidden || commands.some(value => value.group_id === row.group.id) || !!session
    && row.group.participants.some(person => !person.removed && String(person.user_id) === session.userId && BigInt(row.group.balances[person.id]
    ?? '0') !== 0n));
  const archivedGroups = groupListRows(listedGroups, true);
  const visibleGroups = !direct && showHidden ? hiddenGroups : direct ? listedGroups.filter(row => !!session && visiblePeopleSummary(row.group, session.userId,
    commands.some(command => command.group_id === row.group.id))) : groupListRows(listedGroups, showArchived);
  const showAddBill = screen === 'group' && !!selected && !selected.group.archived;
  const showCreate = screen === 'home' && (direct || tab === 'Groups' && !showArchived && !showHidden);
  const groupName = selected ? groupDisplayName(selected.group, session?.userId) : undefined;
  const title = screenTitle({ screen, tab, direct, showHidden, showArchived, editing: !!expenseId, billName: expense?.description, groupName });
  const savedChangesView = <SavedChanges expanded={screen === 'savedChanges'} commands={commands} groups={groups} busy={busy} expired={expired}
    onOpen={row => open(() => openGroup(row))} onReview={value => open(() => reviewChange(value))}
    onDiscard={value => launch(async () => { const db = await getDatabase();
      if (session && value.path === '/quick-splits/expenses') await discardQuickSplit(db, session, value);
      else await discardCommand(db, owner, value.command_id);
    })} onRetry={() => launch(sync)} />;
  const homeContext = screen === 'home' && needsInvitation
    ? <HomeNotice onDismiss={() => updateInvitation('dismissed')}>A new bill includes your email. Ask a group member to send you
        an invitation to see the bill.</HomeNotice> : null;
  function viewGroupList(show: (visible: boolean) => void) {
    show(true);
    scroll.current?.scrollTo({ y: 0, animated: motion.enabled });
  }
  const reviewPayment = screen === 'home' && session &&
    returns.find(value => value.launch === 'opened' || value.decision !== null || value.launch === 'opening');
  const onReviewPayment = reviewPayment && session ? () => open(() => browse(`return:${reviewPayment.attemptId}`, async current => {
      const group = await fetchGroup(session, reviewPayment.groupId);
      if (!current() || !await saveReadGroup(session, group, current) || !current()) return;
      setReturnAttemptId(reviewPayment.attemptId);
      setTransfer({ sender: reviewPayment.sender, recipient: reviewPayment.recipient, amount: reviewPayment.amount });
      navigate('settle', { groupId: group.id });
    })) : undefined;
  const paymentReturns = onReviewPayment && <Button title="Review payment" disabled={busy} onPress={onReviewPayment} />;
  const groupContent = renderAppGroup({
    screen, selected, preview, route, session, foreground, expired, authHeld, expenseClearance, categoryIcons, selfId, busy, groupAction,
    previewError, noticeVisibility, owner, groupId, ledgerRevision, liveRevision, setLedgerUpdates, pending, loadBalanceGroup, browseScope,
    focused, online, pullToRefresh, ownerRef, activeGroupRef, setVisibleBills, historyPage, openBill, openPayment, setReturnAttemptId, setTransfer,
    navigate, confirm, reversePayment,
  });
  const activityContent = renderAppActivity({
    screen, tab, session, liveRevision, categoryIcons, homeBottomPadding, ownerRef, owner, activeSessionRef, setVisibleActivity, homeContext,
    paymentReturns, focused, foreground, authHeld, expired, online, busy, chatInboxEmptyChanged, openActivityTarget, activityEmptyVerified,
    activity, activityError, browseScope, pullToRefresh, refreshActivity,
  });
  const loginContent = renderAppSignIn({
    busy, session, expired, back, ui, appLink, emailRequested, retryAt, clock, launch, sendSignInLink, setEmailRequested, setChallenge, setCode,
    challenge, email, setEmail, sendSignInCode, finishGoogleSignIn, code, finishSignIn, setAppLink, navigate,
  });
    return <>
    {screen !== 'login' && screen !== 'addBill' && renderAppHeader({
      title, screen, splitDraft, groupName, preview, session, authHeld, openProfile, busyRoutes, reading, expired, setFeedbackOpen, tab,
      showArchived, showHidden, back, owner, lastConfirmed, commands, pendingFiles, syncing, syncProblem, online, unavailable, ledgerUpdates,
      setLedgerRevision, launch, sync, navigate, selected, busy, open, browse, saveReadGroup, showReadGroup, selfId, setAddPersonRequest,
    })}
    <SceneTransition changeKey={`${screen}|${tab}|${groupId ?? ''}|${expenseId ?? ''}|${settlementId ?? ''}|${screen === 'login'
      && challenge ? 'code' : 'entry'}`} active={focused && !insideHomeTabs}>
    {screen === 'login' ? loginContent : screen === 'addBill' && session ? <BillTargetPicker groups={groups} userId={session.userId}
      disabled={!focused || authHeld} onClose={back} onQuickSplit={openQuickSplit}
      onSelect={(target, participantIds) => open(() => openExpense(undefined, target, participantIds))} />
            : groupContent ? groupContent : activityContent ? activityContent
      : (screen === 'billChat' || screen === 'expenseVersions') && session && selected && expense ?
        <BillActivityRoute {...{ screen, session, owner, expense, activityEditId, online }} group={selected.group}
          active={focused && foreground && !authHeld && !expired} onOpenBill={() => navigate('expenseDetail')}
          onRead={() => void push.clearReadPrompts().catch(() => {})} onInvalidated={() => {
            if (ownerRef.current !== owner || activeSessionRef.current?.token !== session.token) return;
            setLastConfirmed(null);
            setSyncProblem(true);
          }} /> :
        renderAppScroll({
          screen, focused, scroll, measureViewport, tab, showArchived, showHidden, homeGroupOffset, owner, setScrollEpoch, groupId, showAddBill,
          homeBottomPadding, session, expired, colors, pullToRefresh, homeContext, lock, providerConnections, launch, finishGoogleSignIn, direct,
          archivedGroups, hiddenGroups, mascotEligible, verifiedEmptyOwner, visibleGroups, commands, busy, open, openGroup, showCreate, navigate,
          legacy, unavailable, openProfile, onReviewPayment, viewGroupList, setShowArchived, setShowHidden, createGroup, expenseId, selected,
          preview, expense, reviewInput, localSplitId, split, fromAddBill, initialParticipantIds, selfId, pending, categoryIcons, noticeVisibility,
          saveExpense, saveQuickSplit, clearQuickSplitDraft, billQueued, draftWrites, foreground, authHeld, activityEditId, navigation,
          openExpense, confirm, reverseExpense, setSubmission, route, saveReadGroup, ownerRef, load, reviewCommand, resolveSavedSetting,
          setReviewCommand, setReviewInput, transfer, online, remindPayment, reviewPaymentAttempt, prepareUPI, groupAction, returnPayment,
          armPaymentReturn, persistPaymentReturn, finishPaymentReturn, savePayment, setReturnAttemptId, back, settlement, reversePayment, sync,
          changeMembership, addPersonRequest, savedChangesView, setGroups, setNotice, refreshProfilePhotos, myName, vpa, saveName, saveUPI,
          perform, changeAppearance, changeColorFamily, changeCurrency, methodsRow, push, notificationChannels, exportData, legacySelf,
          setLegacySelf, syncAccount, setFeedbackOpen, endPushSession, changeScope, deleteAccount, recoveries, appUpdates,
        })}
    </SceneTransition>
    {showAddBill &&
      <AddBillButton
        disabled={busy}
        onHeight={height => setExpenseClearance(Math.max(120, Math.ceil(height) + 16))}
        onPress={() => open(() => openExpense())} />}

    </>;
}
