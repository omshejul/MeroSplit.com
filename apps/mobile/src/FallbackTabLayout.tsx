import React, { useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { AppTabs } from './AppNavigation';
import { useHomeTabSwipe } from './useHomeTabSwipe';
import type { HomeTabsProps } from './HomeTabs';

export default function FallbackTabLayout({ selected, busy, onSelect, onAddBill, render }: HomeTabsProps) {
  const visited = useRef(new Set<string>());
  visited.current.add(selected);
  const { content, selectTab } = useHomeTabSwipe(selected, busy, onSelect);
  return (
    <>
      <View style={styles.container}>
        {Array.from(visited.current).map((tab) => {
          const active = tab === selected;
          return (
            <Animated.View
              key={tab}
              pointerEvents={active ? 'auto' : 'none'}
              aria-hidden={!active || undefined}
              accessibilityElementsHidden={!active}
              importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
              {...(active ? content : { style: styles.hidden })}
            >
              {render(tab)}
            </Animated.View>
          );
        })}
      </View>
      <AppTabs selected={selected} busy={busy} onSelect={selectTab} onAddBill={onAddBill} />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden' },
  hidden: { ...StyleSheet.absoluteFill, opacity: 0 },
});
