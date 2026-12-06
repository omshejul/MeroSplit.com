import FallbackTabLayout from './FallbackTabLayout';
import React, { useRef } from 'react';
import { Animated, Platform } from 'react-native';
import { Tabs } from 'react-native-screens';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { HomeTabsProps } from './HomeTabs';
import { useUI } from './ui';
import { useHomeTabSwipe } from './useHomeTabSwipe';

// Older iOS keeps the rounded app bar. iOS 26+ owns the entire glass control.
const [iosMajor, iosMinor = 0] = String(Platform.Version).split('.').map(Number);
export const usesNativeHomeTabs = iosMajor >= 26;
const addBillKey = 'AddBill';
// The app's own Hugeicons, pre-rendered by scripts/generate-tab-icons.mjs and tinted by iOS.
const tabs = [
  { value: 'Groups', label: 'Groups', icon: require('../assets/tab-icons/groups.png'), selectedIcon: require('../assets/tab-icons/groups-selected.png') },
  { value: 'Friends', label: 'People', icon: require('../assets/tab-icons/people.png'), selectedIcon: require('../assets/tab-icons/people-selected.png') },
  {
    value: 'Activity', label: 'Activity',
    icon: require('../assets/tab-icons/activity.png'),
    selectedIcon: require('../assets/tab-icons/activity-selected.png'),
  },
] as const;
const newBillIcons = {
  basic: { light: require('../assets/tab-icons/new-bill-basic-light.png'), dark: require('../assets/tab-icons/new-bill-basic-dark.png') },
  cove: { light: require('../assets/tab-icons/new-bill-cove-light.png'), dark: require('../assets/tab-icons/new-bill-cove-dark.png') },
  orchid: { light: require('../assets/tab-icons/new-bill-orchid-light.png'), dark: require('../assets/tab-icons/new-bill-orchid-dark.png') },
  rose: { light: require('../assets/tab-icons/new-bill-rose-light.png'), dark: require('../assets/tab-icons/new-bill-rose-dark.png') },
} as const;

export default function HomeTabs({ selected, busy, onSelect, onAddBill, render }: HomeTabsProps) {
  const { palette, dark, colorFamily } = useUI();
  const showAddBill = selected !== 'Activity';
  const provenance = useRef(0);
  const visited = useRef(new Set<string>()); visited.current.add(selected);
  const { content, selectTab } = useHomeTabSwipe(selected, busy, onSelect);
  if (!usesNativeHomeTabs) return <FallbackTabLayout selected={selected} busy={busy} onSelect={onSelect} onAddBill={onAddBill} render={render} />;
  return <Tabs.Host
    colorScheme={dark ? 'dark' : 'light'}
    nativeContainerStyle={{ backgroundColor: palette.background }}
    navStateRequest={{ selectedScreenKey: selected, baseProvenance: provenance.current }}
    ios={{
      tabBarTintColor: palette.accent,
      tabBarMinimizeBehavior: 'never',
      tabBarControllerMode: 'tabBar',
      prominentScreenKey: iosMajor >= 27 && showAddBill ? addBillKey : undefined,
    }}
    onTabSelected={({ nativeEvent }) => {
      provenance.current = nativeEvent.provenance;
      if (!busy && (nativeEvent.actionOrigin === 'user' || nativeEvent.actionOrigin === 'implicit')) selectTab(nativeEvent.selectedScreenKey);
    }}
    onTabSelectionPrevented={({ nativeEvent }) => {
      // A tap can arrive while the account lock is being released.
      provenance.current = nativeEvent.provenance;
      if (busy) return;
      if (nativeEvent.preventedScreenKey === addBillKey) {
        if (showAddBill) onAddBill();
      } else selectTab(nativeEvent.preventedScreenKey);
    }}>
    {tabs.map(tab => <Tabs.Screen key={tab.value} screenKey={tab.value} title={tab.label}
      tabBarItemAccessibilityLabel={tab.label} tabBarItemTestID={`tab-${tab.value}`}
      preventNativeSelection={busy}
      specialEffects={{ repeatedTabSelection: { popToRoot: false, scrollToTop: false } }}
      style={{ backgroundColor: palette.background }}
      ios={{
        overrideScrollViewContentInsetAdjustmentBehavior: false,
        icon: { type: 'imageSource', imageSource: tab.icon, renderingMode: 'template' },
        selectedIcon: { type: 'imageSource', imageSource: tab.selectedIcon, renderingMode: 'template' },
      }}>
      <SafeAreaProvider>
        {visited.current.has(tab.value) && <Animated.View
          pointerEvents={selected === tab.value ? 'auto' : 'none'}
          aria-hidden={selected !== tab.value || undefined}
          accessibilityElementsHidden={selected !== tab.value}
          importantForAccessibility={selected === tab.value ? 'auto' : 'no-hide-descendants'}
          {...(selected === tab.value ? content : { style: { flex: 1 } })}
        >{render(tab.value)}</Animated.View>}
      </SafeAreaProvider>
    </Tabs.Screen>)}
    {showAddBill && <Tabs.Screen screenKey={addBillKey} title="" tabBarItemAccessibilityLabel="New bill" tabBarItemTestID="add-bill" preventNativeSelection
      ios={{
        // UIKit's detached search item predates the prominent tab API.
        role: iosMajor === 26 && iosMinor >= 1 ? 'search' : undefined,
        systemItem: iosMajor === 26 && iosMinor === 0 ? 'search' : undefined,
        icon: {
          type: 'imageSource',
          imageSource: newBillIcons[colorFamily === 'obsidian' ? 'basic' : colorFamily][dark ? 'dark' : 'light'],
          renderingMode: 'original',
        },
      }} />}
  </Tabs.Host>;
}
