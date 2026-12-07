import React from 'react';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { FoldProvider } from './src/FoldRegions';
import { UIProvider } from './src/ui';
import { LoadingProvider } from './src/LoadingOverlay';
import { useAppNavigationState } from './src/app/useAppNavigationState';
import { useAppFeedback } from './src/app/useAppFeedback';
import { useAppAuthState } from './src/app/useAppAuthState';
import { useAppAccountState } from './src/app/useAppAccountState';
import { useAppNotifications } from './src/app/useAppNotifications';
import { useAppLedgerView } from './src/app/useAppLedgerView';
import { useAppInteractions } from './src/app/useAppInteractions';
import { useAppStorageView } from './src/app/useAppStorageView';
import { useAppRequests } from './src/app/useAppRequests';
import { createAppProfileActions } from './src/app/createAppProfileActions';
import { useAppAccountRefresh } from './src/app/useAppAccountRefresh';
import { createAppGroupReads } from './src/app/createAppGroupReads';
import { useAppActivity } from './src/app/useAppActivity';
import { createAppPaymentReturns } from './src/app/createAppPaymentReturns';
import { createAppHistory } from './src/app/createAppHistory';
import { useAppEnvironmentEffects } from './src/app/useAppEnvironmentEffects';
import { useAppRouteLinks } from './src/app/useAppRouteLinks';
import { useAppSessionEffects } from './src/app/useAppSessionEffects';
import { useAppPushRouting } from './src/app/useAppPushRouting';
import { useAppBackNavigation } from './src/app/useAppBackNavigation';
import { createAppBillMutations } from './src/app/createAppBillMutations';
import { useAppGroupMutations } from './src/app/useAppGroupMutations';
import { createAppUPIActions } from './src/app/createAppUPIActions';
import { createAppSignInActions } from './src/app/createAppSignInActions';
import { createAppAccountActions } from './src/app/createAppAccountActions';
import { useAppEmailLinks } from './src/app/useAppEmailLinks';
import { createAppScreenRenderer } from './src/app/createAppScreenRenderer';
import { renderAppRoot } from './src/app/renderAppRoot';

function AppContent() {
  // Keep these hook calls in render order. Callbacks to later stages are resolved when invoked.
  const {
    colors, ui, motion, changeAppearance, changeColorFamily, changeCurrency, session, setSession, ready, setReady, expired, setExpired, launchIcon,
    storageError, setStorageError, verifiedEmptyOwner, setVerifiedEmptyOwner, emptyChatScope, setEmptyChatScope, online, setOnline, lastConfirmed,
    setLastConfirmed, syncProblem, setSyncProblem, syncing, setSyncing, pendingFiles, setPendingFiles, setDownloadingOwner, offlineDownload, groups,
    setGroups, commands, setCommands, expenseClearance, setExpenseClearance, showArchived, setShowArchived, showHidden, setShowHidden, needsInvitation,
    setNeedsInvitation, invitationStatus, invitationRequest, navigation, screen, tab, groupId, expenseId, settlementId, navigationScope,
    setNavigationScope, initialScreen, transfer, setTransfer, reviewCommand, setReviewCommand, reviewInput, setReviewInput, methodsRow, googleReturn,
  } = useAppNavigationState();
  const {
    busyRoutes, setBusyRoutes, pulling, setPulling, feedback, submissions, busy, reading, setReading, startLoading, opening, openRequests, feedbackOpen,
    setFeedbackOpen, notice, setNotice,
  } = useAppFeedback();
  const {
    email, setEmail, code, setCode, challenge, setChallenge, retryAt, setRetryAt, clock, setClock, appLink, setAppLink, missingGroupInvite,
    setMissingGroupInvite, resolvedRoute, initialEmailLink, emailProof, emailEntry, setEmailEntry, emailEntryRef, emailRequested, setEmailRequested,
    checkingCookie, setCheckingCookie, nativeLinksReady, setNativeLinksReady, authEpoch, cookieCheck, validatedBrowserSession, authHeld, authHeldRef,
    protectedContent, authPending,
  } = useAppAuthState({
    ready, expired, session,
  });
  const {
    myName, setMyName, quickDraft, setQuickDraft, resumeQuickSplit, addPersonRequest, setAddPersonRequest, newPersonInvite, setNewPersonInvite,
    newPersonInviteError, setNewPersonInviteError, foreground, setForeground, homeGroupOffset, scroll, suppressPush, viewport, setViewport, scrollEpoch,
    setScrollEpoch, confirm, confirmation, alertOpen, vpa, setVpa, upiSetup, setUpiSetup, upiAfterSplit, setUpiAfterSplit, upiPrompts, profileRevision,
    returnAttemptId, setReturnAttemptId, returns, setReturns, activity, setActivity, activityError, setActivityError, activityOwner, groupVersions,
    legacy, setLegacy, recoveries, setRecoveries, unavailable, setUnavailable, legacySelf, setLegacySelf, scopeGeneration, owner, ownerRef, deferredSync,
    lock, draftWrites, activeSessionRef, pushOpportunity, setPushOpportunity, pushInvitationOpen, setPushInvitationOpen, pushTarget, setPushTarget,
  } = useAppAccountState({
    navigationScope, navigation, session, authHeld, expired, busy, launch: action => launch(action), authPending,
  });
  const {
    notificationChannels, push, providerConnections,
  } = useAppNotifications({
    authPending, session, setPushTarget, ready, authHeldRef, lock, syncQuietly: () => syncQuietly(), suppressPush, foreground, online,
    expired, authHeld, screen, tab,
  });
  const {
    activeGroupRef, selected, browseCurrent, ledgerRevision, setLedgerRevision, liveRevision, setLiveRevision, ledgerUpdates, setLedgerUpdates,
    visibleBills, setVisibleBills, setVisibleActivity, pending, selfId, expense, categoryIcons, returnPayment, settlement, invitePerson,
    showNewPersonInvite, notices,
  } = useAppLedgerView({
    groupId, groups, owner, session, screen, tab, foreground, expired, authHeld, online, groupVersions, commands, expenseId, activityOwner, activity,
    ready, returns, returnAttemptId, settlementId, newPersonInvite, setNewPersonInvite, setNewPersonInviteError, authHeldRef, activeSessionRef,
    syncAccount: (active, ids) => syncAccount(active, ids), authPending, lock, reading, syncing, setExpired, suppressPush,
  });
  const {
    profilePromptSafe, appUpdates, engage, measureViewport, navigate,
  } = useAppInteractions({
    screen, tab, feedbackOpen, alertOpen, appLink, newPersonInvite, upiSetup, ready, session, expired, authHeld, foreground, busy, syncing, reading,
    pulling, storageError, emailEntry, pushInvitationOpen, returnAttemptId, returns, reviewCommand, pushTarget, activeSessionRef, authEpoch, lock,
    authHeldRef, draftWrites, online, opening, profileRevision, notices, scroll, setViewport, setNotice, navigation,
  });
  const {
    changeScope, publishIfChanged, load,
  } = useAppStorageView({
    scopeGeneration, setFeedbackOpen, setUpiSetup, setUpiAfterSplit, session, setAppLink, setVerifiedEmptyOwner, setEmptyChatScope, ownerRef,
    activeSessionRef, invitationStatus, setShowArchived, setShowHidden, setNeedsInvitation, setSession, setExpired, setGroups, setCommands, setLegacy,
    setRecoveries, setUnavailable, setLegacySelf, setVpa, setLastConfirmed, setSyncProblem, setSyncing, setPendingFiles, setDownloadingOwner,
    initialScreen, googleReturn, setNavigationScope, setMyName, setQuickDraft, setReviewCommand, setReviewInput, setReturns, setReturnAttemptId,
    setActivity, setActivityError, activityOwner, groupVersions, setNotice, activeGroupRef,
  });
  const {
    setSubmission, perform, background, browse, launch, open, syncQuietly, pullToRefresh,
  } = useAppRequests({
    submissions, lock, setBusyRoutes, navigation, activeSessionRef, setNotice, setExpired, publishIfChanged, session, scopeGeneration, setReading,
    browseCurrent, authHeldRef, openRequests, opening, startLoading, sync: () => sync(), setPulling, screen, tab,
    refreshActivity: (more, signal, force) => refreshActivity(more, signal, force),
    owner, groupId, ownerRef, activeGroupRef, setLedgerRevision, expired, authHeld, busy,
  });
  const {
    readProfile, saveName, saveUPI, refreshProfilePhotos,
  } = createAppProfileActions({
    ownerRef, activeSessionRef, setSession, setMyName, navigation, profileRevision, setVpa, profilePromptSafe, upiPrompts, setUpiSetup, perform, session,
    load, setNotice, scopeGeneration,
  });
  const {
    updateInvitation, refreshInvitation, syncAccount, sync,
  } = useAppAccountRefresh({
    invitationStatus, setNeedsInvitation, invitationRequest, scopeGeneration, groupVersions, ownerRef, activeSessionRef, authHeldRef, setSyncing,
    setSyncProblem, setVerifiedEmptyOwner, readProfile, load, setLiveRevision, activeGroupRef, navigate, setNotice, setExpired, publishIfChanged,
    offlineDownload, setDownloadingOwner, session,
  });
  const {
    loadBalanceGroup, saveReadGroup, openBill, openPayment,
  } = createAppGroupReads({
    activeSessionRef, owner, ownerRef, browse, selected, session, pending, navigate,
  });
  const {
    refreshActivity, chatInboxEmptyChanged, showReadGroup, openActivityTarget,
  } = useAppActivity({
    session, ready, foreground, online, expired, authHeld, busy, syncing, activeSessionRef, ownerRef, setActivity, activityOwner, screen, selected,
    pending, visibleBills, owner, groupId, browseCurrent, activity, setActivityError, setExpired, background, browse, tab, activityError, liveRevision,
    setEmptyChatScope, setGroups, setLedgerRevision, saveReadGroup, navigate,
  });
  const {
    armPaymentReturn, persistPaymentReturn, finishPaymentReturn,
  } = createAppPaymentReturns({
    session, groupId, selected, pending, selfId, owner, ownerRef, activeSessionRef, setReturnAttemptId, setReturns, returnPayment, perform, setTransfer,
    navigation, setActivity, activityOwner, setNotice,
  });
  const { historyPage } = createAppHistory({
    session, selected, browseCurrent, setGroups, navigate, load, activeSessionRef, saveReadGroup, activeGroupRef, setLedgerRevision, selfId, setExpired,
    browse,
  });
  const { openProfile } = useAppEnvironmentEffects({
    ready, session, foreground, expired, authHeld, notices, activityOwner, setForeground, measureViewport, engage, commands, pendingFiles, setOnline,
    navigate, challenge, emailRequested, setClock,
  });
  useAppRouteLinks({
    ready, session, authHeld, authHeldRef, activeSessionRef, expired, busy, appLink, navigation, setAppLink, open, browse, draftWrites, perform,
    saveReadGroup, showReadGroup, navigate, setPushOpportunity, setNotice, groupId, resolvedRoute, selected, expenseId, expense, settlementId,
    settlement, screen,
  });
  const { restore } = useAppSessionEffects({
    authHeld, screen, session, expired, background, readProfile, authEpoch, resumeQuickSplit, changeScope, setStorageError, authHeldRef,
    activeSessionRef, setEmail, setReady, ready, owner, navigation, appLink, pushTarget, quickDraft, ownerRef, draftWrites, setQuickDraft, navigate,
    setNotice, load, online, queueCookieCheck: force => queueCookieCheck(force), lock, syncQuietly, deferredSync, validatedBrowserSession,
    foreground, setExpired, lastConfirmed, syncProblem, busy,
  });
  const { endPushSession } = useAppPushRouting({
    ready, busy, authHeld, pushTarget, setPushTarget, session, open, browse, draftWrites, saveReadGroup, showReadGroup, navigate, setNotice, push,
  });
  const { back } = useAppBackNavigation({
    screen, tab, showArchived, showHidden, homeGroupOffset, owner, setShowArchived, setShowHidden, ownerRef, scroll, motion, navigation, session,
    methodsRow, authHeldRef,
  });
  const {
    command, requireConnectionForTemporaryStorage, queue, openGroup, openExpense, openQuickSplit, saveQuickSplit, clearQuickSplitDraft,
    changeExpenseIcon, reverseExpense, saveExpense, savePayment,
  } = createAppBillMutations({
    groupId, selected, session, owner, load, ownerRef, setSyncProblem, setSyncing, setExpired, browse, draftWrites, setGroups, navigate,
    setPushOpportunity, groups, myName, activeSessionRef, perform, navigation, setQuickDraft, setReviewCommand, setReviewInput, expenseId, vpa, selfId,
    reviewCommand, upiPrompts, setUpiAfterSplit, setUpiSetup, pending,
  });
  const {
    reviewChange, reversePayment, resolveSavedSetting, changeMembership, remindPayment, groupAction,
  } = useAppGroupMutations({
    browse, session, owner, ownerRef, activeSessionRef, saveReadGroup, load, setReviewInput, setReviewCommand, navigate, selected, queue, command,
    groupId, perform, reviewCommand, sync, navigation, draftWrites, setShowArchived, setShowHidden, setNotice, pending,
    requireConnectionForTemporaryStorage, setSyncing,
  });
  const {
    reviewPaymentAttempt, prepareUPI,
  } = createAppUPIActions({
    session, groupId, ownerRef, activeSessionRef, activeGroupRef, saveReadGroup, load, perform, pending, owner, command,
  });
  const {
    sendSignInLink, sendSignInCode, finishSignIn, finishGoogleSignIn,
  } = createAppSignInActions({
    email, setEmailRequested, setChallenge, setCode, setRetryAt, setClock, challenge, authEpoch, authHeldRef, activeSessionRef, setCheckingCookie,
    draftWrites, code, session, endPushSession, push, validatedBrowserSession, changeScope, syncAccount, emailEntryRef, providerConnections, setNotice,
  });
  const {
    createGroup, sendNewPersonInvite, exportData, deleteAccount,
  } = createAppAccountActions({
    tab, navigation, session, requireConnectionForTemporaryStorage, myName, owner, load, setNewPersonInvite, setNewPersonInviteError, setSyncing,
    setExpired, setSyncProblem, ownerRef, navigate, newPersonInvite, busy, groupId, invitePerson, groupAction, browse, draftWrites, activeSessionRef,
    setNotice, push, setPushTarget, changeScope,
  });
  const {
    queueCookieCheck, finishEmailName, renewCurrentEmailLink, retryEmailLink, confirmAccountSwitch, cancelAccountSwitch, leaveEmailLink,
  } = useAppEmailLinks({
    emailProof, emailEntryRef, authEpoch, authHeldRef, activeSessionRef, cookieCheck, setCheckingCookie, setAppLink, setPushTarget, setEmailEntry,
    readProfile, saveReadGroup, load, navigate, setNativeLinksReady, initialEmailLink, draftWrites, session, push, changeScope, setSession,
    validatedBrowserSession, setChallenge, setCode, setEmailRequested, ready, nativeLinksReady, busy, lock, foreground, emailEntry, perform, setNotice,
    checkingCookie, saveName, setExpired,
  });
  const {
    emailContent, renderFramedScreen,
  } = createAppScreenRenderer({
    checkingCookie, emailEntry, busy, confirmAccountSwitch, cancelAccountSwitch, finishEmailName, retryEmailLink, renewCurrentEmailLink, leaveEmailLink,
    submissions, session, expired, groups, quickDraft, owner, commands, notices, authHeld, foreground, alertOpen, pushInvitationOpen, viewport,
    scrollEpoch, online, groupVersions, ready, missingGroupInvite, appLink, ui, setMissingGroupInvite, navigate, storageError, colors, launch, restore,
    setShowArchived, setShowHidden, activityOwner, setActivityError, categoryIcons, changeExpenseIcon, navigation, notice, legacy, recoveries,
    unavailable, returns, activityError, activity, emptyChatScope, showHidden, showArchived, open, openGroup, reviewChange, sync, needsInvitation,
    updateInvitation, scroll, motion, browse, saveReadGroup, setReturnAttemptId, setTransfer, expenseClearance, groupAction, ledgerRevision,
    liveRevision, setLedgerUpdates, loadBalanceGroup, pullToRefresh, ownerRef, activeGroupRef, setVisibleBills, historyPage, openBill, openPayment,
    confirm, reversePayment, activeSessionRef, setVisibleActivity, chatInboxEmptyChanged, openActivityTarget, refreshActivity, back, emailRequested,
    retryAt, clock, sendSignInLink, setEmailRequested, setChallenge, setCode, challenge, email, setEmail, sendSignInCode, finishGoogleSignIn, code,
    finishSignIn, setAppLink, openProfile, busyRoutes, reading, setFeedbackOpen, lastConfirmed, pendingFiles, syncing, syncProblem, ledgerUpdates,
    setLedgerRevision, showReadGroup, setAddPersonRequest, openQuickSplit, openExpense, push, setLastConfirmed, setSyncProblem, measureViewport,
    homeGroupOffset, setScrollEpoch, lock, providerConnections, verifiedEmptyOwner, createGroup, reviewInput, saveExpense, saveQuickSplit,
    clearQuickSplitDraft, draftWrites, reverseExpense, setSubmission, load, reviewCommand, resolveSavedSetting, setReviewCommand, setReviewInput,
    transfer, remindPayment, reviewPaymentAttempt, prepareUPI, returnPayment, armPaymentReturn, persistPaymentReturn, finishPaymentReturn, savePayment,
    changeMembership, addPersonRequest, setGroups, setNotice, refreshProfilePhotos, myName, vpa, saveName, saveUPI, perform, changeAppearance,
    changeColorFamily, changeCurrency, methodsRow, notificationChannels, exportData, legacySelf, setLegacySelf, syncAccount, endPushSession, changeScope,
    deleteAccount, appUpdates, setExpenseClearance,
  });
  return renderAppRoot({
    ready, authHeld, expired, session, navigation, engage, protectedContent, owner, navigationScope, initialScreen, renderFramedScreen, launchIcon,
    colors, appUpdates, confirmation, upiAfterSplit, upiSetup, appLink, feedbackOpen, screen, busy, saveName, saveUPI, setUpiSetup, setFeedbackOpen,
    activeSessionRef, ownerRef, setAppLink, navigate, scopeGeneration, authHeldRef, refreshInvitation, load, setPushOpportunity, groupId, foreground,
    profileRevision, online, pulling, reading, syncing, syncProblem, storageError, commands, pendingFiles, emailEntry, alertOpen, pushInvitationOpen,
    newPersonInvite, reviewCommand, returnAttemptId, returns, notice, feedback, push, setPushInvitationOpen, pushOpportunity, selected,
    showNewPersonInvite, newPersonInviteError, sendNewPersonInvite, setNewPersonInvite, setNewPersonInviteError, emailContent, draftWrites,
  });
}

export default function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <FoldProvider>
        <UIProvider>
          <LoadingProvider>
            <AppContent />
          </LoadingProvider>
        </UIProvider>
      </FoldProvider>
    </SafeAreaProvider>
  );
}
