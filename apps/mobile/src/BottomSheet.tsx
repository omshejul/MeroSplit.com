import ScrollView from './KeyboardScrollView';
import { ScrollPrefetch } from './ScrollPrefetch';
import LoadingOverlay from './LoadingOverlay';
import RowGroup from './RowGroup';
import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDialogRegistration } from './KeyboardDialog';
import NativeSheet from './NativeSheet';
import { SheetHeader, sheetHandle } from './SheetHeader';
import { radii, useUI, type IconName } from './ui';

export default function BottomSheet({
  visible,
  onDismiss,
  title,
  icon,
  total,
  count,
  disabled,
  requireSelection,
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
  gap?: number;
  children: React.ReactNode;
}) {
  const { palette, motion } = useUI(),
    { height } = useWindowDimensions(),
    insets = useSafeAreaInsets();
  const [headerHeight, setHeaderHeight] = useState(100),
    [sheetHeight, setSheetHeight] = useState(height);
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
  const content = (
    <View accessibilityViewIsModal accessibilityLabel={title} style={{ flex: 1 }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? Math.max(0, height - sheetHeight) : 0}
        style={{ flex: 1 }}
      >
        <ScrollView
          ref={scroll}
          onScroll={checkPrefetch}
          onLayout={checkPrefetch}
          onContentSizeChange={checkPrefetch}
          scrollEventThrottle={100}
          style={{ flex: 1, marginTop: headerHeight }}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12 + insets.bottom }}
        >
          <ScrollPrefetch.Provider value={viewport}>
            <RowGroup style={{ gap }}>{children}</RowGroup>
          </ScrollPrefetch.Provider>
        </ScrollView>
        <View
          onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16, gap: 6 }}
        >
          <View
            accessible={false}
            pointerEvents="none"
            style={{ position: 'absolute', top: 8, ...sheetHandle, borderRadius: radii.pill, backgroundColor: palette.outline, alignSelf: 'center' }}
          />
          {visible && <SheetHeader title={title} icon={icon} total={total} count={count} disabled={disabled}
            requireSelection={requireSelection} onDone={close} />}
        </View>
      </KeyboardAvoidingView>
      <LoadingOverlay inline />
    </View>
  );
  // Keep iOS dismissal in UIKit; native-stack removal crashes Fabric on the shipped runtime.
  if (Platform.OS === 'ios')
    return (
      <Modal
        visible={visible}
        presentationStyle="pageSheet"
        animationType={motion.enabled ? 'slide' : 'none'}
        allowSwipeDismissal={!disabled}
        onRequestClose={close}
      >
        <View
          onLayout={(event) => setSheetHeight(event.nativeEvent.layout.height)}
          style={{
            flex: 1,
            backgroundColor: palette.surface,
            borderTopLeftRadius: radii.sheet,
            borderTopRightRadius: radii.sheet,
            overflow: 'hidden',
          }}
        >
          {content}
        </View>
      </Modal>
    );
  return (
    <NativeSheet visible={visible} disabled={disabled} onDismiss={onDismiss}>
      {content}
    </NativeSheet>
  );
}
