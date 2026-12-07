import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, PanResponder, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScrollView from './KeyboardScrollView';
import { ScrollPrefetch } from './ScrollPrefetch';
import LoadingOverlay from './LoadingOverlay';
import RowGroup from './RowGroup';
import { RaisedListSurface } from './cardRows';
import { DialogScrollEdge, useDialogScrollMetrics, useDialogScrollEdge } from './dialogScrollEdge';
import { useDialogRegistration } from './KeyboardDialog';
import NativeSheet from './NativeSheet';
import { pageGutter } from './pageLayout';
import { SheetActions } from './SheetActions';
import { SheetHeader, sheetHandle } from './SheetHeader';
import { Button, radii, useUI, type IconName } from './ui';

export default function BottomSheet(props: React.ComponentProps<typeof Sheet>) {
  return <DialogScrollEdge><Sheet {...props} /></DialogScrollEdge>;
}

function Sheet({
  visible,
  onDismiss,
  title,
  icon,
  total,
  count,
  disabled,
  requireSelection,
  summaryAction,
  gap = 0,
  children,
}: {
  visible: boolean;
  onDismiss: () => void;
  title: string;
  icon: IconName;
  total?: string;
  count?: number;
  disabled: boolean;
  requireSelection?: boolean;
  summaryAction?: React.ReactNode;
  gap?: number;
  children: React.ReactNode;
}) {
  const { palette, motion } = useUI(),
    insets = useSafeAreaInsets(),
    ios = Platform.OS === 'ios';
  const { height } = useWindowDimensions();
  const metrics = useDialogScrollMetrics();
  const { clipped } = useDialogScrollEdge();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [viewport] = useState(() => ({ bottom: 0, listeners: new Set<() => void>() }));
  const checkPrefetch = () =>
    scroll.current?.measureInWindow((_x, y, _width, height) => {
      viewport.bottom = y + height;
      viewport.listeners.forEach((check) => check());
    });
  useDialogRegistration(visible);
  const close = () => {
    if (!disabled) onDismiss();
  };
  const drag = ios && !disabled ? PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => dy > 6 && dy > Math.abs(dx),
    onPanResponderRelease: (_, { dy, vy }) => {
      if (dy > 56 || (dy > 20 && vy > 0.4)) close();
    },
  }).panHandlers : undefined;
  const content = (
    <View accessibilityViewIsModal accessibilityLabel={title} onAccessibilityEscape={close} style={[
      styles.content,
      !ios && { maxHeight: height * 0.9 },
    ]}>
      <View style={styles.header}>
        {ios && (
          <View accessible={false} style={styles.grabber} {...drag}>
            <View style={[styles.handle, { backgroundColor: palette.outline }]} />
          </View>
        )}
        {visible && <SheetHeader title={title} icon={icon} total={total} count={count} summaryAction={summaryAction} />}
      </View>
      <ScrollView
        ref={scroll}
        onScroll={event => { metrics.onScroll(event); checkPrefetch(); }}
        onLayout={event => { metrics.onLayout(event); checkPrefetch(); }}
        onContentSizeChange={(width, height) => { metrics.onContentSizeChange(width, height); checkPrefetch(); }}
        scrollEventThrottle={100}
        style={styles.body}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.bodyContent}
      >
        <ScrollPrefetch.Provider value={viewport}>
          <RaisedListSurface.Provider value>
            <RowGroup style={{ gap }}>{children}</RowGroup>
          </RaisedListSurface.Provider>
        </ScrollPrefetch.Provider>
      </ScrollView>
      {visible && (
        <View style={{ paddingBottom: insets.bottom }}>
          <SheetActions count={count} requireSelection={requireSelection} disabled={disabled} onDone={close} />
        </View>
      )}
      <LoadingOverlay inline />
    </View>
  );
  if (ios) {
    // A transparent modal lets the 24pt sheet shape control the corners. Keep removal outside native-stack on iOS.
    return (
      <Modal
        visible={visible}
        transparent
        presentationStyle="overFullScreen"
        animationType={motion.enabled ? 'fade' : 'none'}
        onRequestClose={close}
        supportedOrientations={['portrait', 'portrait-upside-down', 'landscape-left', 'landscape-right']}
      >
        {disabled ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: palette.scrim }]} />
        ) : (
          <Button layout="bare" accessible={false} tabIndex={-1} onPress={close}
            style={[StyleSheet.absoluteFill, { backgroundColor: palette.scrim }]} />
        )}
        <KeyboardAvoidingView pointerEvents="box-none" behavior="padding" style={[styles.viewport, { marginTop: insets.top }]}>
          <View style={[styles.surface, {
            backgroundColor: palette.surface, marginLeft: insets.left, marginRight: insets.right,
          }]}>
            {content}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    );
  }
  return (
    <NativeSheet visible={visible} disabled={disabled} onDismiss={onDismiss}>
      <DialogScrollEdge clippedOverride={clipped}>{content}</DialogScrollEdge>
    </NativeSheet>
  );
}

const styles = StyleSheet.create({
  viewport: { flex: 1, justifyContent: 'flex-end' },
  content: { flexShrink: 1 },
  body: { flexGrow: 0, flexShrink: 1 },
  bodyContent: { paddingHorizontal: pageGutter },
  surface: { flexShrink: 1, borderTopLeftRadius: radii.sheet, borderTopRightRadius: radii.sheet, overflow: 'hidden' },
  header: { paddingHorizontal: pageGutter, paddingBottom: 12, gap: 4 },
  grabber: { height: 24, alignItems: 'center', justifyContent: 'center' },
  handle: { ...sheetHandle, borderRadius: radii.pill },
});
