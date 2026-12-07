import SyncStatus from '../SyncStatus';
import { type Screen } from '../routes';
import React from 'react';
import { fetchGroup } from '../api';
import { storageIsDurable, isOnline } from '../native';
import { type QuickBillDraft } from '../billRoutes';
import { ScreenHeader } from '../AppNavigation';
import type { CachedGroup, Group } from '../types';
import { IconAction } from '../ui';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppEnvironmentEffects } from './useAppEnvironmentEffects';
import type { useAppFeedback } from './useAppFeedback';
import type { useAppBackNavigation } from './useAppBackNavigation';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppLedgerView } from './useAppLedgerView';
import type { useAppRequests } from './useAppRequests';
import type { useAppAccountRefresh } from './useAppAccountRefresh';
import type { useAppInteractions } from './useAppInteractions';
import type { createAppGroupReads } from './createAppGroupReads';
import type { useAppActivity } from './useAppActivity';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>,
  | 'session' | 'expired' | 'showArchived' | 'showHidden' | 'lastConfirmed' | 'commands' | 'pendingFiles' | 'syncing' | 'syncProblem'
  | 'online'
>
  & Pick<ReturnType<typeof useAppAuthState>, 'authHeld'>
  & Pick<ReturnType<typeof useAppEnvironmentEffects>, 'openProfile'>
  & Pick<ReturnType<typeof useAppFeedback>, 'busyRoutes' | 'reading' | 'setFeedbackOpen'>
  & Pick<ReturnType<typeof useAppBackNavigation>, 'back'>
  & Pick<ReturnType<typeof useAppAccountState>, 'owner' | 'unavailable' | 'setAddPersonRequest'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'ledgerUpdates' | 'setLedgerRevision'>
  & Pick<ReturnType<typeof useAppRequests>, 'launch' | 'open' | 'browse'>
  & Pick<ReturnType<typeof useAppAccountRefresh>, 'sync'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate'>
  & Pick<ReturnType<typeof createAppGroupReads>, 'saveReadGroup'>
  & Pick<ReturnType<typeof useAppActivity>, 'showReadGroup'>
  & {
  title: string;
  screen: Screen;
  splitDraft: QuickBillDraft['context'] | null;
  groupName: string | undefined;
  preview: Group | null;
  tab: string;
  selected: CachedGroup | null;
  busy: boolean;
  selfId: string;
};

export function renderAppHeader({
  title, screen, splitDraft, groupName, preview, session, authHeld, openProfile, busyRoutes, reading, expired, setFeedbackOpen, tab, showArchived,
  showHidden, back, owner, lastConfirmed, commands, pendingFiles, syncing, syncProblem, online, unavailable, ledgerUpdates, setLedgerRevision,
  launch, sync, navigate, selected, busy, open, browse, saveReadGroup, showReadGroup, selfId, setAddPersonRequest,
}: Inputs) {
  return (<ScreenHeader title={title}
      context={screen === 'expense' ? (splitDraft ? `Quick split with ${splitDraft.group.name}`
        : groupName) : screen === 'settle' ? preview?.name : undefined}
      onProfile={session && !authHeld && screen === 'home' ? openProfile : undefined}
      titleLines={screen === 'expenseDetail' ? 0 : 1} brand={!session} busy={busyRoutes.length > 0 || reading > 0}
      onFeedback={session && !authHeld && !expired && screen === 'home' ? () => setFeedbackOpen(true) : undefined}
      onBack={screen === 'home' && tab === 'Groups' && (showArchived || showHidden) || screen !== 'home' ? back : undefined}
      status={session ?
          <SyncStatus
            key={owner}
            confirmedAt={lastConfirmed}
            commands={commands}
            pendingFiles={pendingFiles}
            durable={storageIsDurable()}
            syncing={syncing}
            problem={syncProblem}
            online={online}
            reviewRequired={expired || authHeld || !!unavailable.length}
            updatesAvailable={screen === 'group' && ledgerUpdates}
            onShowUpdates={() => setLedgerRevision(value => value + 1)}
            onRetry={() => launch(sync)}
            onPress={() => navigate('savedChanges')} /> : undefined}>

      {screen === 'group' && selected && <IconAction name="settings" label="Group settings" disabled={busy}
        onPress={() => open(() => browse(`members:${selected.group.id}`, async current => {
        if (session && isOnline()) {
          const group = await fetchGroup(session, selected.group.id);
          if (!current() || !await saveReadGroup(session, group, current) || !current()) return;
          showReadGroup(group);
        }
        navigate('members');
      }))} />}
      {screen === 'members' && selected && !selected.group.is_direct && !selected.group.archived
        && selected.group.participants.some(person => person.id === selfId && !person.removed && person.user_id != null) && <IconAction name="personAdd"
        label="Add person" disabled={busy} onPress={() => setAddPersonRequest(value => value + 1)} />}
    </ScreenHeader>);
}
