import React, { useLayoutEffect, useState } from 'react';
import { Animated, Easing, ScrollView, Text, useWindowDimensions } from 'react-native';
import { useUI } from './ui';

export default function DialogError({ message }: { message: string }) {
  const { ui, motion } = useUI(), { fontScale } = useWindowDimensions();
  const [height] = useState(() => new Animated.Value(0));
  const lineHeight = 18, measuredHeight = Math.ceil(lineHeight * fontScale);
  useLayoutEffect(() => {
    if (!motion.enabled) { height.setValue(measuredHeight); return; }
    const animation = Animated.timing(height, { toValue: measuredHeight, duration: 150, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    animation.start();
    return () => animation.stop();
  }, [height, measuredHeight, motion.enabled]);
  return <Animated.View style={{ height: motion.enabled ? height : measuredHeight, overflow: 'hidden' }}>
    <ScrollView horizontal nestedScrollEnabled keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="alert" accessibilityLiveRegion="polite" numberOfLines={1} style={[ui.error, { lineHeight, flexShrink: 0 }]}>{message}</Text>
    </ScrollView>
  </Animated.View>;
}
