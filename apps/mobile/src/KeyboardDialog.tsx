import React, { useId } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DialogContext } from './DialogParts';
import { useDialogRegistration } from './dialogRegistration';
import { useFoldRegions } from './FoldRegions';
import { usableFoldRegion } from './foldGeometry';
import LoadingOverlay from './LoadingOverlay';
import { ToastOverlay } from './Toast';
import { useUI } from './ui';

export default function KeyboardDialog({ visible, onDismiss, onDismissed, onShow, dismissable = true, maxHeight, children, label, blocksAppRestart = true, placement = 'center' }: {
  visible: boolean; onDismiss: () => void; onDismissed?: () => void; onShow?: () => void; dismissable?: boolean; maxHeight?: number; children: React.ReactNode;
  label?: string; blocksAppRestart?: boolean; placement?: 'center' | 'bottom';
}) {
  useDialogRegistration(visible, blocksAppRestart);
  const titleId = useId(), { palette, motion } = useUI();
  const { width, height } = useWindowDimensions(), { top, bottom, left, right } = useSafeAreaInsets();
  const panel = usableFoldRegion({ x: left, y: top, width: width - left - right, height: height - top - bottom }, useFoldRegions());
  const sheet = placement === 'bottom', close = visible && dismissable ? onDismiss : undefined;
  const panelBottom = height - panel.y - panel.height;
  const safeBottom = sheet && panelBottom === bottom ? bottom : 0;
  return <Modal visible={visible} transparent animationType={motion.enabled ? 'fade' : 'none'} statusBarTranslucent navigationBarTranslucent
    supportedOrientations={['portrait', 'portrait-upside-down', 'landscape-left', 'landscape-right']} onDismiss={onDismissed}
    onRequestClose={close ?? (() => {})} onShow={visible ? onShow : undefined} accessibilityLabel={label} aria-labelledby={label ? undefined : titleId}>
    <Pressable accessible={false} tabIndex={-1} disabled={!close} onPress={close} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} />
    <KeyboardAvoidingView pointerEvents="box-none" behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <View pointerEvents="box-none" style={{ flex: 1, justifyContent: sheet ? 'flex-end' : 'center', alignItems: 'center',
        marginLeft: panel.x, marginRight: width - panel.x - panel.width, marginTop: panel.y, marginBottom: panelBottom - safeBottom,
        paddingHorizontal: sheet ? 0 : 16, paddingTop: 16, paddingBottom: sheet ? 0 : 16 }}>
        <View accessibilityViewIsModal accessibilityLabel={label}
          style={{ width: '100%', maxWidth: 480, maxHeight, flexShrink: 1, backgroundColor: palette.surface, borderColor: palette.line,
            borderWidth: 1, borderRadius: 16, paddingBottom: safeBottom, borderBottomLeftRadius: sheet ? 0 : 16, borderBottomRightRadius: sheet ? 0 : 16 }}>
          <DialogContext.Provider value={{ close, titleId }}>{children}</DialogContext.Provider>
        </View>
      </View>
    </KeyboardAvoidingView>
    {visible && <LoadingOverlay inline />}
    {visible && <ToastOverlay inline />}
  </Modal>;
}
