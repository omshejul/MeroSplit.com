import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Animated, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DialogInputs } from './dialogInputs';
import { useDialogPresentation } from './useDialogPresentation';
import { DialogContext } from './DialogParts';
import { useDialogRegistration } from './dialogRegistration';
import { useFoldRegions } from './FoldRegions';
import { usableFoldRegion } from './foldGeometry';
import LoadingOverlay from './LoadingOverlay';
import { ToastOverlay } from './Toast';
import { useUI } from './ui';

export default function KeyboardDialog({ visible, onDismiss, onDismissed, dismissable = true, maxHeight, children, label, blocksAppRestart = true, placement = 'center' }: {
  visible: boolean; onDismiss: () => void; onDismissed?: () => void; dismissable?: boolean; maxHeight?: number; children: React.ReactNode;
  label?: string; blocksAppRestart?: boolean; placement?: 'center' | 'bottom';
}) {
  const titleId = useId(), { palette, motion } = useUI();
  const inputs = useRef(new Set<() => void>()).current, lastChildren = useRef(children);
  const focus = useCallback(() => inputs.values().next().value?.(), [inputs]);
  const sheet = placement === 'bottom', [sheetHeight, setSheetHeight] = useState(0);
  const { presented, entrance, backdrop, opacity, onShow } = useDialogPresentation(visible, motion.enabled, sheet, focus);
  useDialogRegistration(presented, blocksAppRestart);
  const wasPresented = useRef(false);
  useEffect(() => {
    if (Platform.OS === 'android' && wasPresented.current && !presented) onDismissed?.();
    wasPresented.current = presented;
  }, [presented, onDismissed]);
  useLayoutEffect(() => { if (visible) lastChildren.current = children; }, [visible, children]);
  const { width, height } = useWindowDimensions(), { top, bottom, left, right } = useSafeAreaInsets();
  const panel = usableFoldRegion({ x: left, y: top, width: width - left - right, height: height - top - bottom }, useFoldRegions());
  const close = visible && dismissable ? onDismiss : undefined;
  const panelBottom = height - panel.y - panel.height;
  const safeBottom = sheet && panelBottom === bottom ? bottom : 0;
  const transform = motion.enabled && presented ? [
    { scale: sheet ? 1 : entrance.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
    { translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [sheet ? sheetHeight || height : 8, 0] }) },
  ] : undefined;
  return <Modal visible={presented} transparent animationType="none" statusBarTranslucent navigationBarTranslucent
    supportedOrientations={['portrait', 'portrait-upside-down', 'landscape-left', 'landscape-right']} onDismiss={onDismissed}
    onRequestClose={close ?? (() => {})} onShow={visible ? onShow : undefined} accessibilityLabel={label} aria-labelledby={label ? undefined : titleId}>
    <Animated.View pointerEvents={visible ? 'box-none' : 'none'} style={{ flex: 1, opacity }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.4)', opacity: motion.enabled ? backdrop : 1 }]} />
      <Pressable accessible={false} tabIndex={-1} disabled={!close} onPress={close} style={StyleSheet.absoluteFill} />
      <KeyboardAvoidingView pointerEvents="box-none" behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <View pointerEvents="box-none" style={{ flex: 1, justifyContent: sheet ? 'flex-end' : 'center', alignItems: 'center',
          marginLeft: panel.x, marginRight: width - panel.x - panel.width, marginTop: panel.y, marginBottom: panelBottom - safeBottom,
          paddingHorizontal: 16, paddingTop: 16, paddingBottom: sheet ? 0 : 16 }}>
          <Animated.View accessibilityViewIsModal accessibilityLabel={label} onLayout={sheet ? event => setSheetHeight(event.nativeEvent.layout.height) : undefined}
            style={{ width: '100%', maxWidth: 480, maxHeight, flexShrink: 1, transform, backgroundColor: palette.surface, borderColor: palette.line,
              borderWidth: 1, borderRadius: 16, paddingBottom: safeBottom, borderBottomLeftRadius: sheet ? 0 : 16, borderBottomRightRadius: sheet ? 0 : 16 }}>
            <DialogContext.Provider value={{ close, titleId }}><DialogInputs.Provider value={inputs}>{visible ? children : lastChildren.current}</DialogInputs.Provider></DialogContext.Provider>
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
      {visible && <LoadingOverlay inline />}
      {presented && <ToastOverlay inline />}
    </Animated.View>
  </Modal>;
}
