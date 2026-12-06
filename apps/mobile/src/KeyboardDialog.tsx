import React, { createContext, useContext, useEffect, useId, useLayoutEffect, useRef } from 'react';
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Dialog as PaperDialog } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScrollView from './KeyboardScrollView';
import { useFoldRegions } from './FoldRegions';
import { usableFoldRegion } from './foldGeometry';
import LoadingOverlay from './LoadingOverlay';
import RowGroup from './RowGroup';
import { pageGutter } from './pageLayout';
import { ToastOverlay } from './Toast';
import { Button, ErrorText, Icon, IconButton, radii, SectionHeading, useUI, type IconName } from './ui';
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
    listeners.forEach((listener) => listener());
    return () => {
      openDialogs--;
      listeners.forEach((listener) => listener());
    };
  }, [active]);
}
const DialogContext = createContext<{ close?: () => void; titleId?: string }>({});
type DialogProps = React.PropsWithChildren<{
  visible: boolean;
  onDismiss: () => void;
  onDismissed?: () => void;
  dismissable?: boolean;
  closeInTitle?: boolean;
  label?: string;
  blocksAppRestart?: boolean;
  placement?: 'center' | 'bottom';
}>;
export default function KeyboardDialog({
  visible,
  onDismiss,
  onDismissed,
  dismissable = true,
  closeInTitle = false,
  children,
  label,
  blocksAppRestart = true,
  placement,
}: DialogProps) {
  const { palette, motion } = useUI(),
    titleId = useId(),
    sheet = placement === 'bottom';
  const close = visible && dismissable ? onDismiss : undefined,
    wasVisible = useRef(false);
  useEffect(() => {
    if (Platform.OS === 'android' && wasVisible.current && !visible) onDismissed?.();
    wasVisible.current = visible;
  }, [visible, onDismissed]);
  const { width, height } = useWindowDimensions(),
    { top, bottom, left, right } = useSafeAreaInsets();
  const pane = usableFoldRegion({ x: left, y: top, width: width - left - right, height: height - top - bottom }, useFoldRegions());
  const below = height - pane.y - pane.height,
    safeBottom = sheet && Math.abs(below - bottom) < 1 ? bottom : 0;
  return (
    <Modal
      visible={visible}
      transparent
      animationType={motion.enabled ? (sheet ? 'slide' : 'fade') : 'none'}
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'portrait-upside-down', 'landscape-left', 'landscape-right']}
      onDismiss={onDismissed}
      onRequestClose={close}
      accessibilityLabel={label}
      aria-labelledby={label ? undefined : titleId}
    >
      {close ? (
        <Button layout="bare" accessible={false} tabIndex={-1} onPress={close}
          style={[StyleSheet.absoluteFill, { backgroundColor: palette.scrim }]} />
      ) : <View accessible={false} style={[StyleSheet.absoluteFill, { backgroundColor: palette.scrim }]} />}
      <KeyboardAvoidingView pointerEvents="box-none" behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <View
          pointerEvents="box-none"
          style={{
            flex: 1,
            justifyContent: sheet ? 'flex-end' : 'center',
            alignItems: 'center',
            overflow: 'hidden',
            marginLeft: pane.x,
            marginRight: width - pane.x - pane.width,
            marginTop: pane.y,
            marginBottom: below - safeBottom,
            paddingHorizontal: pageGutter,
            paddingTop: 16,
            paddingBottom: sheet ? 0 : 16,
          }}
        >
          <View
            accessibilityViewIsModal
            accessibilityLabel={label}
            style={{
              width: '100%',
              maxWidth: 480,
              flexShrink: 1,
              backgroundColor: palette.surface,
              borderRadius: radii.sheet,
              borderBottomLeftRadius: sheet ? 0 : radii.sheet,
              borderBottomRightRadius: sheet ? 0 : radii.sheet,
              paddingBottom: safeBottom,
            }}
          >
            <DialogContext.Provider value={{ close: closeInTitle ? close : undefined, titleId }}>{children}</DialogContext.Provider>
          </View>
        </View>
      </KeyboardAvoidingView>
      <DialogOverlays blocksRestart={blocksAppRestart} />
    </Modal>
  );
}
function DialogOverlays({ blocksRestart }: { blocksRestart: boolean }) {
  useDialogRegistration(blocksRestart);
  return (
    <>
      <LoadingOverlay inline />
      <ToastOverlay inline />
    </>
  );
}
function Title({ children, icon = 'info', ...props }: React.PropsWithChildren<{ icon?: IconName; 'aria-level'?: number }>) {
  const { palette } = useUI(),
    { close, titleId } = useContext(DialogContext);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingHorizontal: pageGutter, paddingTop: 12, paddingBottom: 8 }}>
      <Icon name={icon} size={20} color={palette.muted} />
      <SectionHeading {...props} nativeID={titleId} style={{ flex: 1 }}>
        {children}
      </SectionHeading>
      {close && <IconButton icon="close" accessibilityLabel="Dismiss dialog" onPress={close} />}
    </View>
  );
}
function Actions({ style, children }: React.ComponentProps<typeof PaperDialog.Actions>) {
  return <PaperDialog.Actions style={[{ paddingHorizontal: pageGutter, paddingVertical: 12, gap: 8 }, style]}>{children}</PaperDialog.Actions>;
}
export const Dialog = { Title, Actions };
export const LONG_LIST_MAX = 560;
type ScrollProps = React.PropsWithChildren<{ longList?: boolean; gap?: number; paddingVertical?: number; paddingHorizontal?: number }>;
export function DialogScrollBody({ longList = false, gap = 12, paddingVertical = 12, paddingHorizontal = pageGutter, children }: ScrollProps) {
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      style={{ flexGrow: 0, flexShrink: 1, maxHeight: longList ? LONG_LIST_MAX : undefined }}
      contentContainerStyle={{ paddingVertical, paddingHorizontal }}
    >
      <RowGroup style={{ gap }}>{children}</RowGroup>
    </ScrollView>
  );
}
export function CancelDialogActions({
  disabled,
  onCancel,
  children,
  cancelTitle = 'Cancel',
}: React.PropsWithChildren<{ cancelTitle?: string; disabled: boolean; onCancel: () => void }>) {
  return (
    <Dialog.Actions>
      <Button title={cancelTitle} kind="text" disabled={disabled} onPress={onCancel} />
      {children}
    </Dialog.Actions>
  );
}
export function CloseDialogActions({
  onClose,
  ...button
}: Omit<React.ComponentProps<typeof Button>, 'onPress' | 'title' | 'icon' | 'accessibilityLabel'> & { onClose: () => void }) {
  return (
    <Dialog.Actions>
      <Button title="Done" kind="text" {...button} onPress={onClose} />
    </Dialog.Actions>
  );
}
export function DialogError({ message }: { message?: string }) {
  return <ErrorText live>{message}</ErrorText>;
}
export function FieldDialog({
  title,
  icon,
  visible,
  disabled,
  canSave,
  saveLabel = 'Save',
  onClose,
  onDismissed,
  onSave,
  error,
  children,
}: React.PropsWithChildren<{
  title: string;
  icon?: IconName;
  visible: boolean;
  disabled: boolean;
  canSave: boolean;
  saveLabel?: string;
  onClose: () => void;
  onDismissed?: () => void;
  onSave: () => void;
  error?: string;
}>) {
  return (
    <KeyboardDialog visible={visible} dismissable={!disabled} onDismiss={onClose} onDismissed={onDismissed}>
      <Dialog.Title icon={icon}>{title}</Dialog.Title>
      <DialogScrollBody>
        {children}
        <DialogError message={error} />
      </DialogScrollBody>
      <CancelDialogActions disabled={disabled} onCancel={onClose}>
        <Button
          title={saveLabel}
          kind="primary"
          numberOfLines={1}
          style={{ width: 120, maxWidth: '50%' }}
          disabled={disabled || !canSave}
          onPress={onSave}
        />
      </CancelDialogActions>
    </KeyboardDialog>
  );
}
