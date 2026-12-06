import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, Keyboard, Platform } from 'react-native';

export function useDialogPresentation(visible: boolean, motion: boolean, sheet: boolean, focus: () => void) {
  const [retained, setRetained] = useState(false);
  const [entrance] = useState(() => new Animated.Value(0));
  const [backdrop] = useState(() => new Animated.Value(0));
  const [exit] = useState(() => new Animated.Value(1));
  const useNativeDriver = Platform.OS !== 'web';
  const shown = useRef(false), wasVisible = useRef(false);
  const onShow = useCallback(() => {
    if (!visible || !wasVisible.current) return;
    shown.current = true;
    if (motion) Animated.parallel([
      Animated.timing(entrance, { toValue: 1, duration: sheet ? 250 : 200, easing: Easing.out(Easing.cubic), useNativeDriver }),
      Animated.timing(backdrop, { toValue: 1, duration: 200, useNativeDriver }),
    ]).start();
    else { entrance.setValue(1); backdrop.setValue(1); }
    focus();
  }, [visible, motion, sheet, entrance, backdrop, focus, useNativeDriver]);

  useLayoutEffect(() => {
    const opening = visible && !wasVisible.current;
    wasVisible.current = visible;
    if (visible) {
      setRetained(true);
      exit.setValue(1);
      if (!motion) { entrance.setValue(1); backdrop.setValue(1); }
      else if (opening) { entrance.setValue(0); backdrop.setValue(0); }
      if (opening && shown.current) onShow();
      return;
    }
    if (shown.current) {
      entrance.stopAnimation();
      backdrop.stopAnimation();
      Keyboard.dismiss();
    }
    const unmount = () => { shown.current = false; setRetained(false); };
    if (!motion || !shown.current) { unmount(); return; }
    const animation = Animated.timing(exit, {
      toValue: 0, duration: 150, useNativeDriver,
    });
    let closing = true;
    animation.start(({ finished }) => { if (finished && closing) unmount(); });
    return () => { closing = false; animation.stop(); };
  }, [visible, motion, entrance, backdrop, exit, onShow, useNativeDriver]);

  // Entrance never controls the card's opacity, even if presentation is interrupted.
  return { presented: visible || retained, entrance, backdrop, opacity: visible ? 1 : exit, onShow };
}
