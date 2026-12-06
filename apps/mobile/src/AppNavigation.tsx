import { pageWidthStyle } from './pageLayout';
import AppLogo from './AppLogo';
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
import { Button, Icon, IconAction, radii, useUI } from './ui';
import { newBillGlyphSize, newBillGlyphStroke } from './newBillGlyph';
import TabBarSurface from './TabBarSurface';
import { accentForeground } from './theme';

export function AppFrame({ children, onTouchStart, windowOnly = false }: { children: React.ReactNode; onTouchStart?: () => void; windowOnly?: boolean }) {
  const { palette, dark } = useUI();
  // iOS scroll views own bottom insets so their surfaces reach the window edge.
  // Headers keep the top/cutout inset; sticky controls protect their own bottom edge.
  return <View style={{ flex: 1, backgroundColor: palette.background }} onTouchStart={onTouchStart}>
    <StatusBar style={dark ? 'light' : 'dark'} />
    {/* A side status bar can leave no top inset. Keep a content margin without adding to larger system insets. */}
    {windowOnly ? children : <SafeAreaView style={{ flex: 1, paddingTop: Platform.OS === 'web' ? 0 : 16 }} edges={{ top: Platform.OS === 'web' ? 'additive' : 'maximum', left: 'additive', right: 'additive', bottom: Platform.OS === 'ios' ? 'off' : 'additive' }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><View style={{ flex: 1 }}>{children}</View></KeyboardAvoidingView>
    </SafeAreaView>}
  </View>;
}

export { pageWidthStyle } from './pageLayout';
export const pageContentStyle = { padding: 16, gap: 12, paddingBottom: 24, ...pageWidthStyle };

export function ScreenHeader({ title, subtitle, busy, onBack, onFeedback, onProfile, brand = false, children, status, showTitle = true }: { showTitle?: boolean; brand?: boolean; title: string; subtitle?: string; busy: boolean; onProfile?: () => void; onFeedback?: () => void; onBack?: () => void; children?: React.ReactNode; status?: React.ReactNode }) {
  const { palette, ui } = useUI();
  if (subtitle) return <View role="banner" style={[styles.header, styles.headerWithSubtitle]}>
    <View style={styles.titleRow}>
      <Button kind="plain" accessibilityLabel="Back" onPress={onBack} style={styles.headerSide}><Icon name="back" size={22} /></Button>
      <View style={styles.titleArea}>
        <Text accessibilityRole="header" aria-level={1} style={[ui.rowTitle, styles.centeredTitle]}>{title}</Text>
      </View>
      <View style={styles.headerSide}>{status}</View>
    </View>
    <Text numberOfLines={2} style={[ui.label, styles.subtitle, { color: palette.accent, backgroundColor: palette.soft }]}>{subtitle}</Text>
  </View>;
  return <View role="banner" style={styles.header}>
    {brand && <AppLogo />}
    {onBack && <IconAction name="back" label="Back" onPress={onBack} />}
    <View style={styles.titleArea}>
      {showTitle && <Text style={[styles.title, { color: palette.text }]} accessibilityRole="header" aria-level={1} numberOfLines={1} ellipsizeMode="tail" accessibilityLabel={title}>{title}</Text>}
    </View>
    {status}
    {children}
    {onFeedback && <IconAction name="feedback" label="Feedback" onPress={onFeedback} />}
    {onProfile && <Button kind="text" iconOnly icon="me" accessibilityLabel="Profile" onPress={onProfile} style={styles.profile} />}

  </View>;
}

const tabs = [{ value: 'Groups', label: 'Groups', icon: 'groups' }, { value: 'Friends', label: 'People', icon: 'people' }, { value: 'Activity', label: 'Activity', icon: 'history' }] as const;
function TabButton({ item, selected, busy, onSelect }: { item: typeof tabs[number]; selected: boolean; busy: boolean; onSelect: (value: string) => void }) {
  const { palette } = useUI();
  return <Button kind="plain" accessibilityRole={Platform.OS === 'web' ? 'button' : 'tab'} aria-current={Platform.OS === 'web' && selected ? 'page' : undefined} accessibilityState={Platform.OS === 'web' ? undefined : { selected }} disabled={busy} onPress={() => onSelect(item.value)} style={styles.tab}>
    {selected && <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { borderRadius: radii.navigation, backgroundColor: palette.soft }]} />}
    <View style={styles.tabContent}>
      <Icon name={item.icon} color={selected ? palette.accent : palette.muted} />
      <Text style={[styles.tabText, { color: selected ? palette.accent : palette.muted }]}>{item.label}</Text>
    </View>
  </Button>;
}
const addBillDiameter = 56;
// Extend the action into the space above the bar while preserving the row's footprint.
const addBillOverhang = addBillDiameter - 30;

export function AppTabs({ selected, busy, onSelect, onAddBill }: { selected: string; busy: boolean; onSelect: (value: string) => void; onAddBill: () => void }) {
  const { palette, dark } = useUI();
  return <BottomSafeArea testID="home-tabs" role="navigation" accessibilityLabel="Main navigation" pointerEvents="box-none" style={[pageWidthStyle, styles.navigationInset]}>
    <View pointerEvents="box-none" style={styles.navigation}>
      <TabBarSurface style={styles.tabs}>
        {tabs.map(item => <TabButton key={item.value} item={item} selected={selected === item.value} busy={busy} onSelect={onSelect} />)}
      </TabBarSurface>
      <Button testID="add-bill" kind="plain" accessibilityLabel="New bill" disabled={busy} onPress={onAddBill}
        style={({ pressed }) => [styles.addBill, { opacity: pressed || busy ? 0.55 : 1 }]}>
        <View accessible={false} aria-hidden style={[styles.addBillCircle, { backgroundColor: palette.accent }]}>
          <HugeiconsIcon icon={NoteEditIcon} size={newBillGlyphSize} color={accentForeground(dark)} strokeWidth={newBillGlyphStroke} absoluteStrokeWidth />
        </View>
        <Text style={[styles.tabText, styles.addBillText, { color: palette.accent }]}>New bill</Text>
      </Button>
    </View>
  </BottomSafeArea>;
}
export function AddExpenseButton({ disabled, onPress, onHeight }: { disabled: boolean; onPress: () => void; onHeight?: (height: number) => void }) {
  return <FloatingActionContainer onHeight={onHeight}><AddActionButton title="Add expense" disabled={disabled} onPress={onPress} /></FloatingActionContainer>;
}
const styles = StyleSheet.create({
  floating: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: 16 },
  floatingContent: { width: '100%', alignItems: 'flex-end', paddingHorizontal: 16 },
  header: { ...pageWidthStyle, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  profile: { width: 44, height: 44 },
  titleArea: { flex: 1, minWidth: 0, overflow: 'hidden', justifyContent: 'center' },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '600' },
  headerSide: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerWithSubtitle: { flexDirection: 'column', alignItems: 'stretch', gap: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  centeredTitle: { fontWeight: '600', textAlign: 'center' },
  subtitle: { alignSelf: 'center', marginHorizontal: 52, textAlign: 'center', borderRadius: radii.navigation, overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 2 },
  navigationInset: { marginTop: -addBillOverhang },
  navigation: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginBottom: 8, gap: 8 },
  tabs: { flex: 1, flexDirection: 'row', borderRadius: radii.navigation, padding: 4, gap: 4, marginTop: addBillOverhang },
  addBill: { minWidth: 64, maxWidth: '30%', minHeight: 56 + addBillOverhang, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', padding: 4, gap: 2, borderRadius: radii.control },
  addBillCircle: { width: addBillDiameter, height: addBillDiameter, borderRadius: addBillDiameter / 2, alignItems: 'center', justifyContent: 'center' },
  addBillText: { textAlign: 'center' },
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: radii.navigation, paddingVertical: 6 },
  tabContent: { zIndex: 1, alignItems: 'center', gap: Platform.OS === 'ios' ? 4 : 1 },
  tabText: { fontSize: 13, fontWeight: '500' },
});
