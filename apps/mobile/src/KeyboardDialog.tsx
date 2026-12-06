import React, { createContext, useContext, useEffect, useId, useLayoutEffect, useRef } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Dialog as PaperDialog } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScrollView from './KeyboardScrollView';
import { useFoldRegions } from './FoldRegions';
import { usableFoldRegion } from './foldGeometry';
import LoadingOverlay from './LoadingOverlay';
import RowGroup from './RowGroup';
import { ToastOverlay } from './Toast';
import { Button, Icon, useUI, type IconName } from './ui';
let openDialogs = 0;
const listeners = new Set<() => void>();
export const hasOpenDialogs = () => openDialogs > 0;
export function subscribeDialogs(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function useDialogRegistration(active: boolean) {
  useLayoutEffect(() => {
    if (!active) return;
    openDialogs++;
    listeners.forEach(listener => listener());
    return () => { openDialogs--; listeners.forEach(listener => listener()); };
  }, [active]);
}
const DialogContext = createContext<{ close?: () => void; titleId?: string }>({});
type DialogProps = React.PropsWithChildren<{
  visible: boolean; onDismiss: () => void; onDismissed?: () => void; dismissable?: boolean;
  label?: string; blocksAppRestart?: boolean; placement?: 'center' | 'bottom';
}>;
export default function KeyboardDialog({ visible, onDismiss, onDismissed, dismissable = true, children, label, blocksAppRestart = true, placement }: DialogProps) {
  const { palette, motion } = useUI(), titleId = useId(), sheet = placement === 'bottom';
  const close = visible && dismissable ? onDismiss : undefined, wasVisible = useRef(false);
  useEffect(() => {
    if (Platform.OS === 'android' && wasVisible.current && !visible) onDismissed?.();
    wasVisible.current = visible;
  }, [visible, onDismissed]);
  const { width, height } = useWindowDimensions(), { top, bottom, left, right } = useSafeAreaInsets();
  const pane = usableFoldRegion({ x: left, y: top, width: width - left - right, height: height - top - bottom }, useFoldRegions());
  const below = height - pane.y - pane.height, safeBottom = sheet && Math.abs(below - bottom) < 1 ? bottom : 0;
  return <Modal visible={visible} transparent animationType={motion.enabled ? (sheet ? 'slide' : 'fade') : 'none'}
    statusBarTranslucent navigationBarTranslucent supportedOrientations={['portrait', 'portrait-upside-down', 'landscape-left', 'landscape-right']}
    onDismiss={onDismissed} onRequestClose={close} accessibilityLabel={label} aria-labelledby={label ? undefined : titleId}>
    <Pressable accessible={false} tabIndex={-1} disabled={!close} onPress={close} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.4)' }]} />
    <KeyboardAvoidingView pointerEvents="box-none" behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <View pointerEvents="box-none" style={{ flex: 1, justifyContent: sheet ? 'flex-end' : 'center', alignItems: 'center', overflow: 'hidden',
        marginLeft: pane.x, marginRight: width - pane.x - pane.width, marginTop: pane.y, marginBottom: below - safeBottom,
        paddingHorizontal: 16, paddingTop: 16, paddingBottom: sheet ? 0 : 16 }}>
        <View accessibilityViewIsModal accessibilityLabel={label} style={{ width: '100%', maxWidth: 480, flexShrink: 1, backgroundColor: palette.surface,
          borderColor: palette.line, borderWidth: 1, borderRadius: 16, borderBottomLeftRadius: sheet ? 0 : 16, borderBottomRightRadius: sheet ? 0 : 16, paddingBottom: safeBottom }}>
          <DialogContext.Provider value={{ close, titleId }}>{children}</DialogContext.Provider>
        </View>
      </View>
    </KeyboardAvoidingView>
    <DialogOverlays blocksRestart={blocksAppRestart} />
  </Modal>;
}
function DialogOverlays({ blocksRestart }: { blocksRestart: boolean }) {
  useDialogRegistration(blocksRestart);
  return <><LoadingOverlay inline /><ToastOverlay inline /></>;
}
function Title({ children, icon = 'info', ...props }: React.PropsWithChildren<{ icon?: IconName; 'aria-level'?: number }>) {
  const { ui, palette } = useUI(), { close, titleId } = useContext(DialogContext);
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
    <Icon name={icon} size={20} color={palette.muted} />
    <Text {...props} nativeID={titleId} accessibilityRole="header" style={[ui.section, { flex: 1, fontSize: 18 }]}>{children}</Text>
    <Button kind="text" iconOnly icon="close" accessibilityLabel="Close dialog" disabled={!close} onPress={close} style={{ width: 44, height: 44, minWidth: 44 }} />
  </View>;
}
function Actions({ style, children }: React.ComponentProps<typeof PaperDialog.Actions>) {
  const { palette } = useUI();
  return <PaperDialog.Actions style={[{ paddingHorizontal: 20, paddingVertical: 12, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.line }, style]}>{children}</PaperDialog.Actions>;
}
export const Dialog = { Title, Actions };
type ScrollProps = React.PropsWithChildren<{ maxHeight?: number; gap?: number; paddingVertical?: number; paddingHorizontal?: number }>;
export function DialogScrollBody({ maxHeight = 520, gap = 12, paddingVertical = 12, paddingHorizontal = 20, children }: ScrollProps) {
  return <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 1, maxHeight }}
    contentContainerStyle={{ paddingVertical, paddingHorizontal }}><RowGroup style={{ gap }}>{children}</RowGroup></ScrollView>;
}
export function CancelDialogActions({ disabled, onCancel, children, cancelTitle = 'Cancel' }: React.PropsWithChildren<{ cancelTitle?: string; disabled: boolean; onCancel: () => void }>) {
  return <Dialog.Actions><Button title={cancelTitle} kind="text" icon="close" disabled={disabled} onPress={onCancel} />{children}</Dialog.Actions>;
}
export function CloseDialogActions({ onClose, title = 'Done', ...button }: Omit<React.ComponentProps<typeof Button>, 'onPress'> & { onClose: () => void }) {
  return <Dialog.Actions><Button title={title} {...button} onPress={onClose} /></Dialog.Actions>;
}
export function DialogError({ message }: { message: string }) {
  const { ui } = useUI();
  return <Text accessibilityRole="alert" accessibilityLiveRegion="polite" numberOfLines={1} style={ui.error}>{message}</Text>;
}
export function FieldDialog({ title, icon, visible, disabled, canSave, saveLabel = 'Save', onClose, onDismissed, onSave, error, children, maxHeight = 280 }: React.PropsWithChildren<{
  title: string; icon?: IconName; visible: boolean; disabled: boolean; canSave: boolean; saveLabel?: string; onClose: () => void; onDismissed?: () => void; onSave: () => void; error?: string; maxHeight?: number;
}>) {
  return <KeyboardDialog visible={visible} dismissable={!disabled} onDismiss={onClose} onDismissed={onDismissed}>
    <Dialog.Title icon={icon}>{title}</Dialog.Title><DialogScrollBody maxHeight={maxHeight}>{children}</DialogScrollBody>
    {!!error && <View style={{ paddingHorizontal: 20 }}><DialogError message={error} /></View>}
    <CancelDialogActions disabled={disabled} onCancel={onClose}><Button title={saveLabel} kind="primary" numberOfLines={1} style={{ width: 120, maxWidth: '50%' }} disabled={disabled || !canSave} onPress={onSave} /></CancelDialogActions>
  </KeyboardDialog>;
}
