import React, { useEffect, useRef } from 'react';
import { Animated, Platform, Text, View } from 'react-native';
import { chatBubble } from './theme';
import { useUI } from './ui';

export default function ChatLoadingState() {
  const { palette, ui, motion } = useUI(), opacity = useRef(new Animated.Value(0.65)).current;
  useEffect(() => {
    if (!motion.enabled) { opacity.setValue(1); return; }
    const timing = (toValue: number) => Animated.timing(opacity, { toValue, duration: 900, useNativeDriver: Platform.OS !== 'web', isInteraction: false });
    const pulse = Animated.loop(Animated.sequence([timing(1), timing(0.55)])); pulse.start();
    return () => { pulse.stop(); opacity.setValue(1); };
  }, [motion.enabled, opacity]);
  const bubble = { borderRadius: chatBubble.radius, backgroundColor: palette.soft };
  const left = { ...bubble, borderBottomLeftRadius: chatBubble.tailRadius };
  const right = { ...bubble, alignSelf: 'flex-end' as const, borderBottomRightRadius: chatBubble.tailRadius };
  return <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading messages" accessibilityLiveRegion="polite" pointerEvents="none"
    style={{ flex: 1 }}>
    <Text accessible={false} style={[ui.caption, { textAlign: 'center', paddingTop: 12, paddingBottom: 18 }]}>Loading messages…</Text>
    <Animated.View aria-hidden importantForAccessibility="no-hide-descendants" style={{ gap: 16, opacity }}>
      <View style={[left, { width: '74%', height: 58 }]} />
      <View style={[right, { width: '56%', height: 43 }]} />
      <View style={[left, { width: '65%', height: 76 }]} />
      <View style={[right, { width: '44%', height: 43 }]} />
    </Animated.View>
  </View>;
}
