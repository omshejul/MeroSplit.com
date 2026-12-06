import React, { useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pageGutter } from './pageLayout';
import { AppTabs } from './AppNavigation';
import { useHomeTabSwipe } from './useHomeTabSwipe';
import type { HomeTabsProps } from './HomeTabs';

export default function FallbackTabLayout({ selected, busy, onSelect, onAddBill, render }: HomeTabsProps) {
  const { bottom } = useSafeAreaInsets();
  const [barHeight, setBarHeight] = useState(0);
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
              {render(tab, barHeight + bottom + pageGutter)}
            </Animated.View>
          );
        })}
      </View>
      <AppTabs selected={selected} busy={busy} onSelect={selectTab} onAddBill={onAddBill} onHeight={setBarHeight} />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden' },
  hidden: { ...StyleSheet.absoluteFill, opacity: 0 },
});
