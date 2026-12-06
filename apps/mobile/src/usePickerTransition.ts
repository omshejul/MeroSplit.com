import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform } from 'react-native';

// Keep the picker selection panel mounted until its exit fade completes.
export function usePickerTransition(visible: boolean, enabled: boolean) {
  const [present, setPresent] = useState(visible);
  const progress = useRef(new Animated.Value(visible && !enabled ? 1 : 0)).current;
  const latest = useRef(visible); latest.current = visible;
  useEffect(() => {
    if (visible && !present) { progress.setValue(enabled ? 0 : 1); setPresent(true); return; }
    if (!present) return;
    progress.stopAnimation();
    if (!enabled) { progress.setValue(visible ? 1 : 0); if (!visible) setPresent(false); return; }
    const animation = Animated.timing(progress, { toValue: visible ? 1 : 0, duration: visible ? 180 : 140,
      easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web', isInteraction: false });
    animation.start(({ finished }) => { if (finished && !latest.current) setPresent(false); });
    return () => animation.stop();
  }, [visible, present, enabled, progress]);
  return { present, opacity: progress, translateY: enabled ? progress.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) : 0 };
}
