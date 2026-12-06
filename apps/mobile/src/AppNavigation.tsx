import { pageGutter, pageWidthStyle } from './pageLayout';
import FloatingActionContainer from './FloatingActionContainer';
import BottomSafeArea from './BottomSafeArea';
import AddActionButton from './AddActionButton';
import React from 'react';
import { Animated, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Text } from 'react-native-paper';
import { HugeiconsIcon } from '@hugeicons/react-native';
import NoteEditIcon from '@hugeicons/core-free-icons/NoteEditIcon';
import { Button, Icon, radii, useUI } from './ui';
import { newBillGlyphStroke } from './newBillGlyph';
import { homeTab } from './theme';
import TabBarSurface from './TabBarSurface';
import { useMotionValue } from './motion';

export function AppFrame({
  children,
  onTouchStart,
  windowOnly = false,
}: {
  children: React.ReactNode;
  onTouchStart?: () => void;
  windowOnly?: boolean;
}) {
  const { palette, dark } = useUI();
  // iOS scroll views own bottom insets so their surfaces reach the window edge.
  // Headers keep the top/cutout inset; sticky controls protect their own bottom edge.
  return (
    <View style={{ flex: 1, backgroundColor: palette.background }} onTouchStart={onTouchStart}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {/* A side status bar can leave no top inset. Keep a content margin without adding to larger system insets. */}
      {windowOnly ? (
        children
      ) : (
        <SafeAreaView
          style={{ flex: 1, paddingTop: Platform.OS === 'web' ? 0 : 16 }}
          edges={{
            top: Platform.OS === 'web' ? 'additive' : 'maximum',
            left: 'additive',
            right: 'additive',
            bottom: Platform.OS === 'ios' ? 'off' : 'additive',
          }}
        >
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={{ flex: 1 }}>{children}</View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      )}
    </View>
  );
}

export { pageWidthStyle } from './pageLayout';
export const pageContentStyle = { padding: pageGutter, gap: 12, paddingBottom: 24, ...pageWidthStyle };

export { ScreenHeader } from './ScreenHeader';

const tabs = [
  { value: 'Groups', label: 'Groups', icon: 'groups' },
  { value: 'Friends', label: 'People', icon: 'people' },
  { value: 'Activity', label: 'Activity', icon: 'history' },
] as const;

function TabButton({
  item,
  selected,
  busy,
  onSelect,
}: {
  item: (typeof tabs)[number];
  selected: boolean;
  busy: boolean;
  onSelect: (value: string) => void;
}) {
  const { palette } = useUI();
  return (
    <Button
      layout="bare"
      accessibilityRole={Platform.OS === 'web' ? 'button' : 'tab'}
      accessibilityLabel={item.label}
      aria-current={Platform.OS === 'web' && selected ? 'page' : undefined}
      accessibilityState={Platform.OS === 'web' ? undefined : { selected }}
      disabled={busy}
      onPress={() => onSelect(item.value)}
      style={styles.tab}
    >
      {selected && (
        <View
          pointerEvents="none"
          accessible={false}
          style={[StyleSheet.absoluteFill, { borderRadius: radii.pill, backgroundColor: palette.soft }]}
        />
      )}
      <View style={styles.tabContent}>
        <Icon name={item.icon} size={homeTab.iconSize} color={selected ? palette.accent : palette.muted} />
        <Text style={[styles.tabText, { color: selected ? palette.accent : palette.muted }]}>{item.label}</Text>
      </View>
    </Button>
  );
}
export function AppTabs({
  selected,
  busy,
  onSelect,
  onAddBill,
  onHeight,
}: {
  selected: string;
  busy: boolean;
  onSelect: (value: string) => void;
  onAddBill: () => void;
  onHeight?: (height: number) => void;
}) {
  const { palette, motion } = useUI();
  const showAddBill = selected !== 'Activity';
  const opacity = useMotionValue(showAddBill ? 1 : 0, motion.enabled, 150);
  return (
    <BottomSafeArea
      testID="home-tabs"
      role="navigation"
      accessibilityLabel="Main navigation"
      pointerEvents="box-none"
      style={pageWidthStyle}
    >
      <View pointerEvents="box-none" style={styles.navigation} onLayout={event => onHeight?.(event.nativeEvent.layout.height + styles.navigation.marginBottom)}>
        <TabBarSurface style={styles.tabs}>
          {tabs.map((item) => (
            <TabButton key={item.value} item={item} selected={selected === item.value} busy={busy} onSelect={onSelect} />
          ))}
        </TabBarSurface>
        <Animated.View
          pointerEvents={showAddBill ? 'auto' : 'none'}
          aria-hidden={!showAddBill}
          accessibilityElementsHidden={!showAddBill}
          importantForAccessibility={showAddBill ? 'auto' : 'no-hide-descendants'}
          style={[styles.actionSlot, { opacity: motion.enabled ? opacity : showAddBill ? 1 : 0 }]}
        >
          <Button
            testID="add-bill"
            layout="bare"
            accessibilityRole="button"
            accessibilityLabel="New bill"
            tabIndex={showAddBill ? undefined : -1}
            disabled={busy}
            onPress={showAddBill ? onAddBill : undefined}
            style={[styles.tab, { backgroundColor: palette.accent }]}
          >
            <View style={styles.tabContent} accessible={false} aria-hidden>
              <HugeiconsIcon icon={NoteEditIcon} size={homeTab.iconSize} color={palette.onAccent} strokeWidth={newBillGlyphStroke} absoluteStrokeWidth />
              <Text style={[styles.tabText, { color: palette.onAccent }]}>New bill</Text>
            </View>
          </Button>
        </Animated.View>
      </View>
    </BottomSafeArea>
  );
}
export function AddBillButton({ disabled, onPress, onHeight }: { disabled: boolean; onPress: () => void; onHeight?: (height: number) => void }) {
  return (
    <FloatingActionContainer onHeight={onHeight}>
      <AddActionButton title="Add bill" disabled={disabled} onPress={onPress} />
    </FloatingActionContainer>
  );
}
const styles = StyleSheet.create({
  navigation: { flexDirection: 'row', marginHorizontal: pageGutter, marginBottom: 8, gap: pageGutter },
  tabs: {
    flexGrow: tabs.length,
    flexShrink: 1,
    flexBasis: 2 * homeTab.padding + (tabs.length - 1) * homeTab.gap,
    minWidth: 0,
    flexDirection: 'row',
    borderRadius: radii.pill,
    padding: homeTab.padding,
    gap: homeTab.gap,
  },
  actionSlot: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  tab: { flex: 1, minWidth: 0, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radii.pill,
    paddingVertical: homeTab.itemPaddingVertical },
  tabContent: { zIndex: 1, alignItems: 'center', gap: Platform.OS === 'ios' ? homeTab.iconLabelGap.ios : homeTab.iconLabelGap.default, width: '100%' },
  tabText: { fontSize: homeTab.labelSize, lineHeight: homeTab.labelLineHeight, fontWeight: '500', textAlign: 'center' },
});
