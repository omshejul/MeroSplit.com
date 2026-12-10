import LoadingSpinner from '../LoadingSpinner';
import ReviewRequest from '../ReviewRequest';
import { PhotoSession } from '../Avatar';
import PushInvitation from '../PushInvitation';
import { pushOpportunityReady } from '../pushInvitationRules';
import AppStack, { NavigationContainer, webLinking } from '../AppStack';
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { accountOwner, fetchGroup, request } from '../api';
import { getDatabase } from '../native';
import { saveGroup } from '../storage';
import SendInviteDialog from '../SendInviteDialog';
import GroupJoinDialog from '../GroupJoinDialog';
import { saveGroupInvite } from '../groupInviteStore';
import { forgetGroupInvite } from '../groupInvite';
import FeedbackDialog from '../FeedbackDialog';
import UPISetupDialog from '../UPISetupDialog';
import { AppFrame } from '../AppNavigation';
import { EmailLinkDialog } from '../EmailLinkScreens';
import { AppIconPreview } from '../AppIconSettings';
import { AppUpdatePrompt } from '../AppUpdates';
import OAuthContinuation from '../OAuthContinuation';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppInteractions } from './useAppInteractions';
import type { useAppAccountState } from './useAppAccountState';
import type { createAppScreenRenderer } from './createAppScreenRenderer';
import type { useAppFeedback } from './useAppFeedback';
import type { createAppProfileActions } from './createAppProfileActions';
import type { useAppAccountRefresh } from './useAppAccountRefresh';
import type { useAppStorageView } from './useAppStorageView';
import type { useAppNotifications } from './useAppNotifications';
import type { useAppLedgerView } from './useAppLedgerView';
import type { createAppAccountActions } from './createAppAccountActions';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>,
  | 'ready' | 'expired' | 'session' | 'navigation' | 'navigationScope' | 'initialScreen' | 'launchIcon' | 'colors' | 'screen' | 'groupId'
  | 'online' | 'syncing' | 'syncProblem' | 'storageError' | 'commands' | 'pendingFiles' | 'reviewCommand'
>
  & Pick<ReturnType<typeof useAppAuthState>, 'authHeld' | 'protectedContent' | 'appLink' | 'setAppLink' | 'authHeldRef' | 'emailEntry'>
  & Pick<ReturnType<typeof useAppInteractions>, 'engage' | 'appUpdates' | 'navigate'>
  & Pick<ReturnType<typeof useAppAccountState>,
  | 'owner' | 'confirmation' | 'upiAfterSplit' | 'upiSetup' | 'setUpiSetup' | 'activeSessionRef' | 'ownerRef' | 'scopeGeneration'
  | 'setPushOpportunity' | 'foreground' | 'profileRevision' | 'alertOpen' | 'pushInvitationOpen' | 'newPersonInvite' | 'returnAttemptId'
  | 'returns' | 'setPushInvitationOpen' | 'pushOpportunity' | 'newPersonInviteError' | 'setNewPersonInvite' | 'setNewPersonInviteError'
  | 'draftWrites'
>
  & Pick<ReturnType<typeof createAppScreenRenderer>, 'renderFramedScreen' | 'emailContent'>
  & Pick<ReturnType<typeof useAppFeedback>, 'feedbackOpen' | 'busy' | 'setFeedbackOpen' | 'pulling' | 'reading' | 'notice' | 'feedback'>
  & Pick<ReturnType<typeof createAppProfileActions>, 'saveName' | 'saveUPI'>
  & Pick<ReturnType<typeof useAppAccountRefresh>, 'refreshInvitation'>
  & Pick<ReturnType<typeof useAppStorageView>, 'load'>
  & Pick<ReturnType<typeof useAppNotifications>, 'push'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'selected' | 'showNewPersonInvite'>
  & Pick<ReturnType<typeof createAppAccountActions>, 'sendNewPersonInvite'>;

export function renderAppRoot({
  ready, authHeld, expired, session, navigation, engage, protectedContent, owner, navigationScope, initialScreen, renderFramedScreen, launchIcon,
  colors, appUpdates, confirmation, upiAfterSplit, upiSetup, appLink, feedbackOpen, screen, busy, saveName, saveUPI, setUpiSetup, setFeedbackOpen,
  activeSessionRef, ownerRef, setAppLink, navigate, scopeGeneration, authHeldRef, refreshInvitation, load, setPushOpportunity, groupId, foreground,
  profileRevision, online, pulling, reading, syncing, syncProblem, storageError, commands, pendingFiles, emailEntry, alertOpen, pushInvitationOpen,
  newPersonInvite, reviewCommand, returnAttemptId, returns, notice, feedback, push, setPushInvitationOpen, pushOpportunity, selected,
  showNewPersonInvite, newPersonInviteError, sendNewPersonInvite, setNewPersonInvite, setNewPersonInviteError, emailContent, draftWrites,
}: Inputs) {
  // Mount web linking after session restoration establishes the first account
  // navigation key. Changing that key on startup discards the URL-derived stack.
  if (Platform.OS === 'web' && !ready) return <AppFrame><View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
    <LoadingSpinner visible label="Loading" />
  </View></AppFrame>;
  return <PhotoSession.Provider value={authHeld || expired ? null : session}><NavigationContainer ref={navigation.ref} linking={webLinking}><><AppFrame
    windowOnly onTouchStart={engage}><View ref={protectedContent} style={{ flex: 1 }} pointerEvents={authHeld ? 'none' : 'auto'}
    accessibilityElementsHidden={authHeld} importantForAccessibility={authHeld ? 'no-hide-descendants' : 'auto'} aria-hidden={authHeld}>
    <AppStack scope={`${owner}|${navigationScope}|${expired}`} initialScreen={expired ? 'login' : initialScreen.current} render={renderFramedScreen}
      blocked={authHeld} />
  </View>
    {!ready && launchIcon && <View pointerEvents="none"
      style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }]}>
      <AppIconPreview icon={launchIcon} size={112} />
    </View>}
  </AppFrame>
    <AppUpdatePrompt update={appUpdates} />
    {confirmation}
    {session && !authHeld && !expired && <UPISetupDialog key={`upi-setup|${owner}|${session.token}`} afterFirstSplit={upiAfterSplit}
      visible={upiSetup && !(appLink && 'groupInviteToken' in appLink) && !feedbackOpen && screen !== 'settle' && screen !== 'expense'
      && screen !== 'billChat' && screen !== 'expenseVersions'} busy={busy} needsName={!session.displayName?.trim()}
      onSaveName={value => saveName(value, true)} onSave={saveUPI} onSkip={() => setUpiSetup(false)} />}
    {session && !authHeld && !expired && <FeedbackDialog key={`feedback|${owner}|${session.token}`} visible={feedbackOpen}
      onClose={() => setFeedbackOpen(false)} onSubmit={async body => {
      const active = session;
      if (activeSessionRef.current?.token !== active.token || ownerRef.current !== accountOwner(active)) throw new Error('Sign in again.');
      const result = await request<{ id: string; saved: boolean }>(active, '/me/feedback', 'POST', body);
      if (activeSessionRef.current?.token !== active.token || ownerRef.current !== accountOwner(active) || result.id !== body.id
        || result.saved !== true) throw new Error('Could not confirm feedback.');
    }} />}
    {session && !authHeld && !expired && appLink && 'groupInviteToken' in appLink && <GroupJoinDialog key={`${session.token}|${appLink.groupInviteToken}`}
      session={session} token={appLink.groupInviteToken}
      onCancel={() => { forgetGroupInvite(); void saveGroupInvite(null).catch(() => {}); setAppLink(null); navigate(session ? 'home' : 'login'); }}
      onJoined={async id => {
      const active = session, generation = scopeGeneration.current;
      const current = () => scopeGeneration.current === generation && activeSessionRef.current?.token === active.token && !authHeldRef.current;
      if (!current()) return;
      const group = await fetchGroup(active, id);
      if (!current()) return;
      await saveGroup(await getDatabase(), accountOwner(active), group, 'shared');
      if (!current()) return;
      void refreshInvitation(active, current);
      forgetGroupInvite(); void saveGroupInvite(null).catch(() => {}); setAppLink(null); navigate('group', { groupId: group.id,
        tab: 'Groups' }); await load(accountOwner(active));
      if (current()) setPushOpportunity({ owner: accountOwner(active), token: active.token, groupId: group.id });
    }} />}
    {session && <ReviewRequest key={`review-request|${owner}`} owner={owner} groupId={groupId} foreground={foreground} interaction={profileRevision}
      eligible={ready && online && !expired && !authHeld && !busy && !pulling && !reading && !syncing && !syncProblem && !storageError && !commands.length
        && !pendingFiles && !appLink && !emailEntry && !feedbackOpen && !alertOpen && !upiSetup && !pushInvitationOpen && !newPersonInvite && !reviewCommand
        && !returnAttemptId && !returns.length && !appUpdates.promptVisible && !(notice && feedback.tone === 'error') && screen === 'group'} />}
    {session && <PushInvitation key={`push-invitation|${owner}|${session.token}`} owner={owner} session={session} push={push}
      onVisibility={setPushInvitationOpen}
      eligible={ready && foreground && online && !expired && !authHeld && !busy && !reading && !syncing && !storageError && !appLink && !emailEntry
        && !feedbackOpen && !alertOpen && !upiSetup && !newPersonInvite && !reviewCommand && !returnAttemptId && screen === 'group'
        && pushOpportunityReady(pushOpportunity, owner, session.token, selected, commands)} />}
    {newPersonInvite && <SendInviteDialog visible={showNewPersonInvite && !authHeld && !expired} email={newPersonInvite.email} busy={busy}
      error={newPersonInviteError} onSend={() => void sendNewPersonInvite()}
      onCancel={() => { if (!busy) { setNewPersonInvite(null); setNewPersonInviteError(''); } }} />}
    {authHeld && !!session && !!emailEntry && (emailEntry.phase === 'switch' ? emailContent : <EmailLinkDialog
      title={emailEntry.phase === 'name' ? 'Name' : 'Sign in'}>{emailContent}</EmailLinkDialog>)}
    {session && !authHeld && !expired && Platform.OS === 'web' && <OAuthContinuation key={`oauth-continuation|${owner}|${session.token}`} session={session}
      busy={busy} onSaveName={value => saveName(value, true)} beforeContinue={async () => { await draftWrites.current; }} />}
  </></NavigationContainer></PhotoSession.Provider>;
}
