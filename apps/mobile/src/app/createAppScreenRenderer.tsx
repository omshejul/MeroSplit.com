import { ErrorState } from '../UIStates';
import { SectionHeading } from '../SectionHeading';
import { readPrefetch, readScope } from '../prefetch';
import { quickSplitRouteId, type AppRoute } from '../routes';
import React from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { previewPending } from '../ledger';
import BillIconPicker from '../BillIconPicker';
import { AppFrame, pageContentStyle } from '../AppNavigation';
import HomeTabs, { usesNativeHomeTabs } from '../HomeTabs';
import SwitchAccountDialog from '../SwitchAccountDialog';
import { EmailLinkScreen, EmailLinkStatus, NameOnlyForm } from '../EmailLinkScreens';
import { Button } from '../ui';
import { expenseCategory } from '../categoryIcons';
import { Text } from 'react-native-paper';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppFeedback } from './useAppFeedback';
import type { useAppEmailLinks } from './useAppEmailLinks';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppLedgerView } from './useAppLedgerView';
import type { useAppInteractions } from './useAppInteractions';
import type { useAppRequests } from './useAppRequests';
import type { useAppSessionEffects } from './useAppSessionEffects';
import type { createAppBillMutations } from './createAppBillMutations';
import { renderAppPage } from './renderAppPage';

type Inputs = Pick<ReturnType<typeof useAppAuthState>,
  | 'checkingCookie' | 'emailEntry' | 'authHeld' | 'missingGroupInvite' | 'appLink' | 'setMissingGroupInvite'
>
  & Pick<ReturnType<typeof useAppFeedback>, 'busy' | 'submissions'>
  & Pick<ReturnType<typeof useAppEmailLinks>,
  | 'confirmAccountSwitch' | 'cancelAccountSwitch' | 'finishEmailName' | 'retryEmailLink' | 'renewCurrentEmailLink' | 'leaveEmailLink'
>
  & Pick<ReturnType<typeof useAppNavigationState>,
  | 'session' | 'expired' | 'groups' | 'commands' | 'online' | 'ready' | 'ui' | 'storageError' | 'colors' | 'setShowArchived'
  | 'setShowHidden' | 'navigation'
>
  & Pick<ReturnType<typeof useAppAccountState>,
  | 'quickDraft' | 'owner' | 'foreground' | 'alertOpen' | 'pushInvitationOpen' | 'viewport' | 'scrollEpoch' | 'groupVersions'
  | 'activityOwner' | 'setActivityError'
>
  & Pick<ReturnType<typeof useAppLedgerView>, 'notices' | 'categoryIcons'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate'>
  & Pick<ReturnType<typeof useAppRequests>, 'launch'>
  & Pick<ReturnType<typeof useAppSessionEffects>, 'restore'>
  & Pick<ReturnType<typeof createAppBillMutations>, 'changeExpenseIcon'>
  & Omit<Parameters<typeof renderAppPage>[0],
    'busy' | 'tab' | 'screen' | 'selected' | 'expenseId' | 'expense' | 'preview' | 'route' | 'selfId' | 'previewError' | 'noticeVisibility' | 'groupId'
    |     'pending' | 'browseScope' | 'focused' | 'homeBottomPadding' | 'splitDraft' | 'settlementId' | 'insideHomeTabs' | 'activityEditId' | 'localSplitId'
    |     'split' | 'fromAddBill' | 'initialParticipantIds' | 'billQueued' | 'settlement'
  >;

// These render callbacks return elements directly so the navigator keeps the same component tree.
export function createAppScreenRenderer(inputs: Inputs) {
  const {
    checkingCookie, emailEntry, busy, confirmAccountSwitch, cancelAccountSwitch, finishEmailName, retryEmailLink, renewCurrentEmailLink,
    leaveEmailLink, submissions, session, expired, groups, quickDraft, owner, commands, notices, authHeld, foreground, alertOpen,
    pushInvitationOpen, viewport, scrollEpoch, online, groupVersions, ready, missingGroupInvite, appLink, ui, setMissingGroupInvite, navigate,
    storageError, colors, launch, restore, setShowArchived, setShowHidden, activityOwner, setActivityError, categoryIcons, changeExpenseIcon,
    navigation,
  } = inputs;
  const emailContent = !checkingCookie && emailEntry?.phase === 'switch' && emailEntry.inspection ? <SwitchAccountDialog
    currentEmail={emailEntry.inspection.currentEmail!} targetEmail={emailEntry.inspection.email} invitation={emailEntry.inspection.purpose === 'invite'}
    busy={busy} onSwitch={confirmAccountSwitch} onCancel={cancelAccountSwitch} />
      : !checkingCookie && emailEntry?.phase === 'name' ? <NameOnlyForm key={emailEntry.id} busy={busy} onSave={finishEmailName} />
      : <EmailLinkStatus opening={checkingCookie || emailEntry?.phase === 'opening' || emailEntry?.phase === 'target'} busy={busy}
        error={emailEntry?.error ?? ''} sent={!!emailEntry?.sent} canRenew={!!emailEntry?.id} onRetry={retryEmailLink}
        onRenew={() => void renewCurrentEmailLink()} onSignIn={leaveEmailLink} />;
  function renderFramedScreen(route: AppRoute, focused: boolean, billQueued: () => void, insideHomeTabs = false, homeBottomPadding = 0) {
    const content = renderScreen(route, focused, billQueued, insideHomeTabs, homeBottomPadding);
    // UIKit places the system tab bar against the window. Each tab insets its own content.
    return usesNativeHomeTabs && React.isValidElement(content) && content.type === HomeTabs ? content : <AppFrame>{content}</AppFrame>;
  }
  function renderScreen(route: AppRoute, focused: boolean, billQueued: () => void, insideHomeTabs = false, homeBottomPadding = 0) {
    const busy = submissions.current.has(route.key!) || submissions.current.has(`${route.key}|attachments`);
    const screen = session && !expired ? route.name : 'login', { tab = 'Groups', groupId = null, expenseId = null, settlementId = null, activityEditId,
      fromAddBill, initialParticipantIds } = route.params ?? {};
    const selected = groups.find(row => row.group.id === groupId) ?? null;
    const localSplitId = quickSplitRouteId(route);
    const split = localSplitId && quickDraft?.owner === owner && quickDraft.groupId === localSplitId ? quickDraft : null;
    const splitDraft = split?.context ?? null;
    const pending = commands.filter(command => command.group_id === groupId);
    const selfId = selected?.group.participants.find(person => session && !person.removed && String(person.user_id) === session.userId)?.id ?? '';
    let preview = selected?.group ?? null, previewError = '';
    if (preview && pending.length) { try { preview = previewPending(preview, pending); } catch (error) { previewError = error instanceof Error ? error.message
      : 'Sync to review saved changes.'; } }
    const expense = preview?.expenses.find(value => value.id === expenseId) ?? (preview?.focused_expense?.id === expenseId ? preview.focused_expense
      : undefined);
    const settlement = preview?.settlements.find(value => value.id === settlementId) ?? (preview?.focused_settlement?.id === settlementId
      ? preview.focused_settlement : undefined);
    const noticeVisibility = { notices: notices.notices, enabled: focused && !authHeld && foreground && !expired && !alertOpen && !pushInvitationOpen
      && !pending.length, viewport, scrollEpoch, onVisible: notices.acknowledgeVisible };
    const browseScope = `${owner}|${session?.token}|${screen}|${tab}|${groupId}|${foreground}|${expired}|${authHeld}|${online}|${groupVersions.current}|${
      selected?.group.version}|${selected?.group.history?.transactions?.query ?? selected?.group.history?.bills?.query ?? ''}`;
    if (!ready) return null;
    if (missingGroupInvite && !appLink) return (
      <View style={pageContentStyle}>
        <SectionHeading level={1}>Invite unavailable</SectionHeading>
        <Text style={ui.body}>Ask the person who invited you to send the group link again.</Text>
        <Button title="Go to MeroSplit" kind="primary" onPress={() => {
          setMissingGroupInvite(false); navigate(session ? 'home' : 'login');
        }} />
      </View>
    );
    if (storageError) return (
      <SafeAreaView role="main" style={[{ flex: 1, backgroundColor: colors.background }, pageContentStyle]}>
        <SectionHeading level={1}>Could not open saved records</SectionHeading>
        <ErrorState error={storageError} disabled={busy} onRetry={() => launch(restore)} />
      </SafeAreaView>
    );
  if (authHeld && !session) return <EmailLinkScreen title={emailEntry?.phase === 'name' ? 'Name' : 'Sign in'} busy={busy}>{emailContent}</EmailLinkScreen>;
  if (screen === 'home' && session && !insideHomeTabs) return <HomeTabs selected={tab} busy={authHeld} onAddBill={() => navigate('addBill')}
    onSelect={value => { setShowArchived(false); setShowHidden(false); if (value === 'Activity') { if (!readPrefetch.fresh(readScope(session),
    '/activity?limit=50')) activityOwner.current = ''; setActivityError(''); } navigate('home', { tab: value }); }}
    render={(value, padding = 16) => (usesNativeHomeTabs ? renderFramedScreen : renderScreen)(
      { ...route, params: { ...route.params, tab: value } }, focused && value === tab, billQueued, true, padding,
    )} />;
  if (screen === 'expenseIcon') return selected && expense ? <BillIconPicker key={`${owner}|${groupId}|${expense.id}`} active={focused}
    category={expenseCategory({ ...expense, groupId: selected.group.id, title: expense.description }, categoryIcons)}
    disabled={busy || authHeld || expired || selected.group.archived || !!expense.deleted || pending.some(row => row.body.id === expense.id && (row.attempted
      || row.state !== 'pending'))}
    onSelect={(category, onQueued) => changeExpenseIcon(expense, category, onQueued)}
      onClose={() => navigation.complete('expenseDetail', { groupId, expenseId })} />
    : <View style={pageContentStyle}>
      <ErrorState error="Bill unavailable. Return to the group and reopen the bill." />
      <Button title="Done" onPress={() => navigation.complete('group', { groupId })} />
    </View>;
  return renderAppPage({
      ...inputs,
      busy, tab, screen, selected, expenseId, expense, preview, route, selfId, previewError, noticeVisibility, groupId, pending, browseScope,
      focused, homeBottomPadding, splitDraft, settlementId, insideHomeTabs, activityEditId, localSplitId, split, fromAddBill,
      initialParticipantIds, billQueued, settlement,
    });
  }
  return {
    emailContent, renderFramedScreen,
  };
}
