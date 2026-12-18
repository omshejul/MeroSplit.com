import ScrollView from './KeyboardScrollView';
import ScrollBottomInset from './ScrollBottomInset';
import AppLogo from './AppLogo';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, View, useWindowDimensions } from 'react-native';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconAction, useUI } from './ui';
import { mobileText, radii, sectionSpacing } from './theme';
import { pageGutter } from './pageLayout';
import { signInTopPadding } from './authLayoutMetrics';

export default function SignInLayout({
  children,
  busy,
  onBack,
}: {
  children: React.ReactNode;
  busy: boolean;
  onBack?: () => void;
}) {
  const { palette, ui } = useUI(),
    insets = useSafeAreaInsets(),
    { width } = useWindowDimensions(),
    web = Platform.OS === 'web',
    framed = web && width >= 560;
  const [height, setHeight] = useState(0),
    [contentHeight, setContentHeight] = useState(0);
  const [visualHeight, setVisualHeight] = useState<number>();
  useEffect(() => {
    if (Platform.OS !== 'web' || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const resize = () => setVisualHeight(viewport.height);
    resize();
    viewport.addEventListener('resize', resize);
    return () => viewport.removeEventListener('resize', resize);
  }, []);
  const viewport = (
    <View
      testID="signin-viewport"
      style={{
        flex: 1,
        ...(visualHeight !== undefined && { maxHeight: Math.max(0, visualHeight - insets.top - insets.bottom) }),
      }}
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
    >
      <ScrollView
        role="main"
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'android' ? 'none' : 'on-drag'}
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: pageGutter,
          paddingTop: signInTopPadding(height, contentHeight),
          paddingBottom: 24,
        }}
      >
        <View
          testID="signin-group"
          style={{
            width: '100%',
            maxWidth: framed ? 428 : 380,
            alignSelf: 'center',
            gap: 24,
            ...(framed && {
              padding: sectionSpacing.above,
              borderRadius: radii.sheet,
              borderWidth: 1,
              borderColor: palette.line,
              backgroundColor: palette.surfaceRaised,
            }),
          }}
          onLayout={(event) => setContentHeight(event.nativeEvent.layout.height)}
        >
          {onBack && (
            <View style={{ alignSelf: 'flex-start' }}>
              <IconAction name="back" label="Back" disabled={busy} onPress={onBack} />
            </View>
          )}
          <View style={{ alignItems: web ? 'center' : 'flex-start', flexDirection: web ? 'row' : 'column', gap: 12 }}>
            <AppLogo size={web ? 52 : 40} />
            <View style={{ gap: web ? sectionSpacing.tight : sectionSpacing.below, ...(web ? { flex: 1, minWidth: 0 } : { width: '100%' }) }}>
              <Text accessibilityRole="header" aria-level={1} style={[ui.section, mobileText.screenTitle]}>
                Sign in to MeroSplit
              </Text>
              <Text style={[ui.body, { color: palette.muted, lineHeight: 22 }]}>
                Split costs with friends, trips and households.
              </Text>
            </View>
          </View>
          <View style={{ gap: 12 }}>{children}</View>
        </View>
        <ScrollBottomInset />
      </ScrollView>
    </View>
  );
  // Android edge-to-edge windows may overlay the IME despite adjustResize.
  return Platform.OS === 'android' ? (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={insets.top} style={{ flex: 1 }}>
      {viewport}
    </KeyboardAvoidingView>
  ) : (
    viewport
  );
}
