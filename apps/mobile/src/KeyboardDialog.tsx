import React, { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView as HorizontalScroll, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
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
  return () => { listeners.delete(listener); };
}
export function useDialogRegistration(active: boolean) {
  useLayoutEffect(() => {
    if (!active) return;
    openDialogs++;
    listeners.forEach(listener => listener());
    return () => { openDialogs--; listeners.forEach(listener => listener()); };
  }, [active]);
}

const DialogContext = createContext<{ close?: () => void; titleId?: string; inputs?: Set<React.RefObject<{ focus(): void } | null>> }>({});
export function useDialogInput(ref: React.RefObject<{ focus(): void } | null>, editable?: boolean, autoFocus?: boolean) {
  const { inputs } = useContext(DialogContext);
  useLayoutEffect(() => {
    if (!inputs || editable === false) return;
    inputs.add(ref);
    return () => { inputs.delete(ref); };
  }, [inputs, ref, editable]);
  return !inputs && autoFocus;
}

const easing = Easing.out(Easing.cubic);
const native = Platform.OS !== 'web';
const timing = (value: Animated.Value, toValue: number, duration: number, useNativeDriver = native) => Animated.timing(value, { toValue, duration, easing, useNativeDriver, isInteraction: false });
type DialogProps = React.PropsWithChildren<{
  visible: boolean; onDismiss: () => void; onDismissed?: () => void; dismissable?: boolean;
  label?: string; blocksAppRestart?: boolean; placement?: 'center' | 'bottom';
}>;

function useDialogPresentation(visible: boolean, enabled: boolean, sheet: boolean, focus: () => void, onDismissed?: () => void) {
  const [retained, retain] = useState(false);
  const [enter] = useState(() => new Animated.Value(0)), [slide] = useState(() => new Animated.Value(0));
  const [exit] = useState(() => new Animated.Value(1));
  const shown = useRef(false);
  const presented = visible || retained;
  const onShow = () => {
    shown.current = true;
    timing(enter, 1, enabled ? 200 : 0).start();
    if (sheet) timing(slide, 1, enabled ? 250 : 0).start();
    focus();
  };
  useLayoutEffect(() => {
    if (visible) {
      retain(true);
      exit.setValue(1);
      if (shown.current) onShow();
      return;
    }
    if (!retained) return;
    if (shown.current) Keyboard.dismiss();
    const finish = () => {
      shown.current = false;
      enter.setValue(0);
      slide.setValue(0);
      retain(false);
    };
    if (!enabled || !shown.current) { finish(); return; }
    const animation = timing(exit, 0, 150);
    animation.start(({ finished }) => { if (finished) finish(); });
    return () => animation.stop();
  }, [visible, enabled]);

  const wasPresented = useRef(false);
  useEffect(() => {
    if (Platform.OS === 'android' && wasPresented.current && !presented) onDismissed?.();
    wasPresented.current = presented;
  }, [presented, onDismissed]);
  return { presented, enter, slide, opacity: visible ? 1 : exit, onShow };
}

export default function KeyboardDialog({ visible, onDismiss, onDismissed, dismissable = true, children, label, blocksAppRestart = true, placement }: DialogProps) {
  const { palette, motion } = useUI(), titleId = useId(), sheet = placement === 'bottom';
  const lastChildren = useRef(children), [sheetHeight, setSheetHeight] = useState(0);
  const [inputs] = useState(() => new Set<React.RefObject<{ focus(): void } | null>>());
  const { presented, enter, slide, opacity, onShow } = useDialogPresentation(visible, motion.enabled, sheet,
    () => inputs.values().next().value?.current?.focus(), onDismissed);
  useDialogRegistration(presented && blocksAppRestart);
  useLayoutEffect(() => { if (visible) lastChildren.current = children; }, [visible, children]);
  const close = visible && dismissable ? onDismiss : undefined;
  const { width, height } = useWindowDimensions(), { top, bottom, left, right } = useSafeAreaInsets();
  const pane = usableFoldRegion({ x: left, y: top, width: width - left - right, height: height - top - bottom }, useFoldRegions());
  const below = height - pane.y - pane.height, safeBottom = sheet && Math.abs(below - bottom) < 1 ? bottom : 0;
  const transform = motion.enabled ? [
    { translateY: (sheet ? slide : enter).interpolate({ inputRange: [0, 1], outputRange: [sheet ? sheetHeight || height : 8, 0] }) },
    { scale: sheet ? 1 : enter.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
  ] : undefined;

  return <Modal visible={presented} transparent animationType="none" statusBarTranslucent navigationBarTranslucent
    supportedOrientations={['portrait', 'portrait-upside-down', 'landscape-left', 'landscape-right']}
    onShow={visible ? onShow : undefined} onDismiss={onDismissed} onRequestClose={close}
    accessibilityLabel={label} aria-labelledby={label ? undefined : titleId}>
    <Animated.View pointerEvents={visible ? 'box-none' : 'none'} style={{ flex: 1, opacity }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.4)', opacity: motion.enabled ? enter : 1 }]} />
      <Pressable accessible={false} tabIndex={-1} disabled={!close} onPress={close} style={StyleSheet.absoluteFill} />
      <KeyboardAvoidingView pointerEvents="box-none" behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <View pointerEvents="box-none" style={{ flex: 1, justifyContent: sheet ? 'flex-end' : 'center', alignItems: 'center', overflow: 'hidden',
          marginLeft: pane.x, marginRight: width - pane.x - pane.width, marginTop: pane.y, marginBottom: below - safeBottom,
          paddingHorizontal: 16, paddingTop: 16, paddingBottom: sheet ? 0 : 16 }}>
          <Animated.View accessibilityViewIsModal accessibilityLabel={label} onLayout={sheet ? event => setSheetHeight(event.nativeEvent.layout.height) : undefined}
            style={{ width: '100%', maxWidth: 480, flexShrink: 1, transform,
            backgroundColor: palette.surface, borderColor: palette.line, borderWidth: 1, borderTopLeftRadius: 16, borderTopRightRadius: 16,
            borderBottomLeftRadius: sheet ? 0 : 16, borderBottomRightRadius: sheet ? 0 : 16, paddingBottom: safeBottom }}>
            <DialogContext.Provider value={{ close, titleId, inputs }}>{visible ? children : lastChildren.current}</DialogContext.Provider>
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
      {visible && <LoadingOverlay inline />}
      {presented && <ToastOverlay inline />}
    </Animated.View>
  </Modal>;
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

export function DialogScrollBody({ maxHeight = 520, gap = 12, paddingVertical = 12, paddingHorizontal = 20, children }: React.PropsWithChildren<{
  maxHeight?: number; gap?: number; paddingVertical?: number; paddingHorizontal?: number;
}>) {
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
  const { ui, motion } = useUI(), { fontScale } = useWindowDimensions();
  const [height] = useState(() => new Animated.Value(0)), lineHeight = Math.ceil(18 * fontScale);
  useLayoutEffect(() => {
    if (!motion.enabled) { height.setValue(lineHeight); return; }
    const animation = timing(height, lineHeight, 150, false);
    animation.start();
    return () => animation.stop();
  }, [motion.enabled, height, lineHeight]);
  return <Animated.View style={{ height: motion.enabled ? height : lineHeight, overflow: 'hidden' }}>
    <HorizontalScroll horizontal nestedScrollEnabled keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="alert" accessibilityLiveRegion="polite" numberOfLines={1} style={[ui.error, { lineHeight: 18, flexShrink: 0 }]}>{message}</Text>
    </HorizontalScroll>
  </Animated.View>;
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
