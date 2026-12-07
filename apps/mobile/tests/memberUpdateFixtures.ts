import { production } from './membersComponentsFixtures.ts';

export function updateModule() {
  const calls: string[] = [],
    state: any = {
      currentlyRunning: { isEmergencyLaunch: false, isEmbeddedLaunch: true },
      isUpdatePending: false,
      isUpdateAvailable: false,
    };
  const module: any = {
    isEnabled: true,
    runtimeVersion: 'native-fingerprint',
    channel: 'merosplit-production',
    UpdateInfoType: { ROLLBACK: 'rollback' },
    useUpdates: () => state,
    checkForUpdateAsync: async () => {
      calls.push('check');
      return { isAvailable: true, isRollBackToEmbedded: false };
    },
    fetchUpdateAsync: async () => {
      calls.push('download');
      return { isNew: true, isRollBackToEmbedded: false, manifest: { id: 'downloaded-a' } };
    },
    reloadAsync: async () => {
      calls.push('reload');
    },
  };
  return { module, state, calls };
}

export function updatesApp(native = updateModule(), extra: Record<string, any> = {}) {
  const clock = { now: 1_000_000 },
    modal = { open: false };
  const host = production('useAppUpdates.ts', {
    Updates: native.module,
    checkStoreUpdate: async () => null,
    appStores: {
      ios: {
        name: 'App Store',
        native: 'itms-apps://itunes.apple.com/app/id6823916128',
        web: 'https://apps.apple.com/app/merosplit/id6823916128',
      },
      android: {
        name: 'Google Play',
        native: 'market://details?id=com.omshejul.splitdumb',
        web: 'https://play.google.com/store/apps/details?id=com.omshejul.splitdumb',
      },
    },
    Date: { now: () => clock.now },
    hasOpenDialogs: () => modal.open,
    subscribeDialogs() {
      return () => {};
    },
    useSyncExternalStore: (_subscribe: any, snapshot: any) => snapshot(),
    ...extra,
  });
  const view = production('AppUpdates.tsx', {
    Dialog: { Title: 'Dialog.Title', Content: 'Dialog.Content', Actions: 'Dialog.Actions' },
    ...extra,
  });
  const options = {
    baseUrl: 'https://merosplit.com',
    enabled: true,
    online: true,
    foreground: true,
    safe: true,
    busy: false,
    onRestart: async (reload: () => Promise<void>) => reload(),
  };
  let update: any;
  const render = (changes: Record<string, any> = {}) => {
    Object.assign(options, changes);
    update = host.render('useAppUpdates', options);
    return update;
  };
  return {
    native,
    clock,
    modal,
    options,
    render,
    commit: host.commit,
    unmount: host.unmount,
    timer: host.timer,
    tree: () => view.render('AppUpdates', { update }),
    prompt: () => view.render('AppUpdatePrompt', { update }),
  };
}
