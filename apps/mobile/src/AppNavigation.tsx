import { pageGutter, pageWidthStyle } from './pageLayout';
import FloatingActionContainer from './FloatingActionContainer';
import BottomSafeArea from './BottomSafeArea';
import AddActionButton from './AddActionButton';
import React from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Text } from 'react-native-paper';
import { HugeiconsIcon } from '@hugeicons/react-native';
import NoteEditIcon from '@hugeicons/core-free-icons/NoteEditIcon';
import { Button, Icon, radii, useUI } from './ui';
import { newBillGlyphSize, newBillGlyphStroke } from './newBillGlyph';
import TabBarSurface from './TabBarSurface';
import { accentForeground } from './theme';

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
        <Icon name={item.icon} color={selected ? palette.accent : palette.muted} />
        <Text style={[styles.tabText, { color: selected ? palette.accent : palette.muted }]}>{item.label}</Text>
      </View>
    </Button>
  );
}
const addBillDiameter = 56;
// Extend the action into the space above the bar while preserving the row's footprint.
const addBillOverhang = addBillDiameter - 30;

export function AppTabs({
  selected,
  busy,
  onSelect,
  onAddBill,
}: {
  selected: string;
  busy: boolean;
  onSelect: (value: string) => void;
  onAddBill: () => void;
}) {
  const { palette, dark } = useUI();
  return (
    <BottomSafeArea
      testID="home-tabs"
      role="navigation"
      accessibilityLabel="Main navigation"
      pointerEvents="box-none"
      style={[pageWidthStyle, styles.navigationInset]}
    >
      <View pointerEvents="box-none" style={styles.navigation}>
        <TabBarSurface style={styles.tabs}>
          {tabs.map((item) => (
            <TabButton key={item.value} item={item} selected={selected === item.value} busy={busy} onSelect={onSelect} />
          ))}
        </TabBarSurface>
        <Button
          testID="add-bill"
          layout="bare"
          accessibilityLabel="New bill"
          disabled={busy}
          onPress={onAddBill}
          style={({ pressed }) => [styles.addBill, { opacity: pressed || busy ? 0.55 : 1 }]}
        >
          <View accessible={false} aria-hidden style={[styles.addBillCircle, { backgroundColor: palette.accent }]}>
            <HugeiconsIcon
              icon={NoteEditIcon}
              size={newBillGlyphSize}
              color={accentForeground(dark)}
              strokeWidth={newBillGlyphStroke}
              absoluteStrokeWidth
            />
          </View>
          <Text style={[styles.tabText, styles.addBillText, { color: palette.accent }]}>New bill</Text>
        </Button>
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
  navigationInset: { marginTop: -addBillOverhang },
  navigation: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginBottom: 8, gap: 8 },
  tabs: { flex: 1, flexDirection: 'row', borderRadius: radii.pill, padding: 4, gap: 4, marginTop: addBillOverhang },
  addBill: {
    minWidth: 64,
    maxWidth: '30%',
    minHeight: 56 + addBillOverhang,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    gap: 2,
    borderRadius: radii.badge,
  },
  addBillCircle: {
    width: addBillDiameter,
    height: addBillDiameter,
    borderRadius: addBillDiameter / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBillText: { textAlign: 'center' },
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: radii.pill, paddingVertical: 6 },
  tabContent: { zIndex: 1, alignItems: 'center', gap: Platform.OS === 'ios' ? 4 : 1 },
  tabText: { fontSize: 13, fontWeight: '500' },
});
