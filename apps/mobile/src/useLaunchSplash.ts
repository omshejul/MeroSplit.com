import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { shownAppIcon } from './appIcon';
import { appIcons, type AppIcon } from './appIcons';

if (Platform.OS !== 'web') void SplashScreen.preventAutoHideAsync().catch(() => {});

export function useLaunchSplash(ready: boolean) {
  const [launchIcon, setLaunchIcon] = useState<AppIcon | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let live = true;
    void shownAppIcon().then(id => {
      if (live) setLaunchIcon(appIcons.find(icon => icon.id === id) ?? null);
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (Platform.OS === 'web' || (!ready && !(Platform.OS === 'ios' && launchIcon))) return;
    const frame = requestAnimationFrame(() => { void SplashScreen.hideAsync().catch(() => {}); });
    return () => cancelAnimationFrame(frame);
  }, [ready, launchIcon]);
  return launchIcon;
}
