import { RateMeroSplit } from '../ReviewRequest';
import { NoticeBanner } from '../UIStates';
import { type AppRoute, type Screen } from '../routes';
import React from 'react';
import { Linking, View } from 'react-native';
import { claimLegacyGroup } from '../api';
import { getDatabase, saveSession, storageIsDurable } from '../native';
import AccountHeader from '../AccountHeader';
import { APP_ORIGIN } from '../appLinks';
import { LegacyRecovery as LegacyRecords } from '../AccountRecovery';
import ProfileSettings from '../ProfileSettings';
import AppUpdates from '../AppUpdates';
import SignOutRow from '../SignOutRow';
import AccountNotifications from '../AccountNotifications';
import MCPSettings from '../MCPSettings';
import { flushChatWrites } from '../billChat';
import DeleteAccount from '../DeleteAccount';
import ExportData from '../ExportData';
import { clearMediaPreviews } from '../media';
import { SettingsRow } from '../ui';
import { Card } from '../Card';
import { cardLayout } from '../theme';
import { uuid } from './appConfig';
import type { useAppNavigationState } from './useAppNavigationState';
import type { createAppProfileActions } from './createAppProfileActions';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppRequests } from './useAppRequests';
import type { useAppInteractions } from './useAppInteractions';
import type { useAppNotifications } from './useAppNotifications';
import type { createAppAccountActions } from './createAppAccountActions';
import type { useAppStorageView } from './useAppStorageView';
import type { useAppFeedback } from './useAppFeedback';
import type { useAppAccountRefresh } from './useAppAccountRefresh';
import type { useAppPushRouting } from './useAppPushRouting';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>,
  | 'session' | 'changeAppearance' | 'changeColorFamily' | 'changeCurrency' | 'methodsRow' | 'expired'
>
  & Pick<ReturnType<typeof createAppProfileActions>, 'refreshProfilePhotos' | 'saveName' | 'saveUPI'>
  & Pick<ReturnType<typeof useAppAccountState>,
  | 'owner' | 'myName' | 'vpa' | 'legacy' | 'legacySelf' | 'setLegacySelf' | 'lock' | 'draftWrites' | 'unavailable' | 'recoveries'
>
  & Pick<ReturnType<typeof useAppRequests>, 'setSubmission' | 'perform' | 'launch'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate' | 'appUpdates'>
  & Pick<ReturnType<typeof useAppNotifications>, 'push' | 'notificationChannels'>
  & Pick<ReturnType<typeof createAppAccountActions>, 'exportData' | 'deleteAccount'>
  & Pick<ReturnType<typeof useAppStorageView>, 'load' | 'changeScope'>
  & Pick<ReturnType<typeof useAppFeedback>, 'setNotice' | 'setFeedbackOpen'>
  & Pick<ReturnType<typeof useAppAccountRefresh>, 'syncAccount'>
  & Pick<ReturnType<typeof useAppPushRouting>, 'endPushSession'>
  & {
  screen: Screen;
  busy: boolean;
  route: AppRoute;
  savedChangesView: React.ReactElement;
};

export function renderAppProfile({
  screen, session, refreshProfilePhotos, owner, myName, busy, setSubmission, route, vpa, saveName, saveUPI, perform, changeAppearance,
  changeColorFamily, changeCurrency, methodsRow, expired, navigate, push, notificationChannels, exportData, savedChangesView, legacy, legacySelf,
  setLegacySelf, launch, load, setNotice, syncAccount, setFeedbackOpen, lock, draftWrites, endPushSession, changeScope, deleteAccount, unavailable,
  recoveries, appUpdates,
}: Inputs) {
  return (screen === 'profile' && session && (
    <View style={{ gap: cardLayout.sectionGap }}>
      <AccountHeader onPhotoChanged={() => refreshProfilePhotos(session)} key={owner} session={session} name={myName} busy={busy}
        onBusyChange={value => setSubmission(value, `${route.key}|profile-photo`)} />
      <ProfileSettings key={`profile-settings|${owner}`} name={myName} vpa={vpa} busy={busy} onSaveName={saveName} onSaveUPI={saveUPI}
        onAppearance={value => perform(() => changeAppearance(value), false, 'appearance')}
        onColorFamily={value => perform(() => changeColorFamily(value), false, 'appearance')}
        onCurrency={value => perform(() => changeCurrency(value), false, 'currency')} />
      <Card list>
        <SettingsRow rowRef={methodsRow} label="Sign-in methods" icon="key" disabled={busy || expired} onPress={() => navigate('signInMethods')} />
        <AccountNotifications key={`account-notifications|${owner}`} session={session} push={push} channels={notificationChannels} busy={busy} />
        <MCPSettings key={`mcp-settings|${owner}`} session={session} busy={busy} onBusyChange={value => setSubmission(value, `${route.key}|mcp`)} />
      </Card>
      <Card list>
        <SettingsRow label="Import from Splitwise" icon="import" disabled={busy} onPress={() => navigate('import')} />
        <ExportData key={`export-data|${owner}`} busy={busy} onExport={exportData} />
      </Card>
      {savedChangesView}
      <LegacyRecords groups={legacy} email={session.email} selected={legacySelf} busy={busy}
        onSelect={(id, person) => setLegacySelf(value => ({ ...value, [id]: person }))}
        onRecover={group => launch(async () => {
          const result = await claimLegacyGroup(await getDatabase(), session, group.id, legacySelf[group.id], uuid);
          await load();
          if (result.status === 'conflict') {
            setNotice('These records need review. Their original copy is saved for export; server balances were not changed.', 'warning');
            return;
          }
          await syncAccount(session); navigate('group', { groupId: group.id }); setNotice('Records recovered.', 'success');
        })} />
      <Card list>
        <SettingsRow label="Feedback" icon="feedback" disabled={busy || expired} onPress={() => setFeedbackOpen(true)} />
        <RateMeroSplit disabled={busy || expired} />
        <SettingsRow external label="Privacy" icon="privacy" disabled={busy} onPress={() => launch(() => Linking.openURL(`${APP_ORIGIN}/privacy`))} />
        <SettingsRow external label="Help and support" icon="help" disabled={busy} onPress={() => launch(() => Linking.openURL(`${APP_ORIGIN}/support`))} />
      </Card>
      <View style={{ gap: cardLayout.rowGap }}>
        <Card list>
          <SignOutRow key={owner} disabled={lock.current} durable={storageIsDurable()} onSignOut={() => launch(async () => {
            await draftWrites.current; await flushChatWrites(); await endPushSession(session);
            await clearMediaPreviews(); await saveSession(null); changeScope(null);
          })} />
        </Card>
        <DeleteAccount email={session.email} busy={lock.current} onDelete={body => perform(() => deleteAccount(body))} />
      </View>
      {!!unavailable.length && <NoticeBanner
        tone="warning">Access to {unavailable.length === 1 ? 'a group has' : 'some groups have'} ended. Saved work is kept for export.</NoticeBanner>}
      {recoveries.some(value => value.status === 'conflict') && <NoticeBanner
        tone="warning">Some earlier records could not be safely combined. Use Export data to review their saved originals.</NoticeBanner>}
      <AppUpdates key={`app-updates|${owner}`} update={appUpdates} />
    </View>
  ));
}
