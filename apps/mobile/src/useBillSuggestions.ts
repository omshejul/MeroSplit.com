import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { suggestionSubtitle, type namedMatch, type PersonBillTarget } from './billTargets';

const nativeDriver = Platform.OS !== 'web';
export const topListPadding = 10;
export const pinnedGap = 8;

export function useBillSuggestions(
  suggestion: ReturnType<typeof namedMatch>,
  selected: PersonBillTarget[],
  searching: boolean,
  motionEnabled: boolean,
) {
  const [suggestionPresent, setSuggestionPresent] = useState(false);
  const lastSuggestion = useRef<{ match: NonNullable<typeof suggestion>; subtitle: string } | null>(null);
  if (suggestion) lastSuggestion.current = { match: suggestion, subtitle: suggestionSubtitle(suggestion.exact, selected) };
  const card = !searching && (suggestion || (motionEnabled && suggestionPresent)) ? lastSuggestion.current : null;
  const [{ y: cardTop, height: cardHeight }, setCardFrame] = useState({ y: 0, height: 0 });
  const pinOffset = topListPadding + cardTop - pinnedGap;
  const scrollY = useRef(new Animated.Value(0)).current,
    scrollOffset = useRef(0);
  const fade = useRef(new Animated.Value(0)).current,
    slide = useRef(new Animated.Value(0)).current;
  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: nativeDriver,
        listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
          scrollOffset.current = event.nativeEvent.contentOffset.y;
        },
      }),
    [scrollY],
  );
  const hasSuggestion = !!suggestion;
  useLayoutEffect(() => {
    if (!motionEnabled || searching) {
      fade.setValue(hasSuggestion ? 1 : 0);
      slide.setValue(0);
      setSuggestionPresent(hasSuggestion);
      return;
    }
    if (!hasSuggestion && !suggestionPresent) return;
    const pinned = cardHeight > 0 && scrollOffset.current >= pinOffset;
    const duration = !hasSuggestion && pinned ? 150 : 200;
    const hiddenY = -cardHeight - pinnedGap;
    if (hasSuggestion && !suggestionPresent) {
      slide.setValue(pinned ? hiddenY : 0);
      if (pinned) fade.setValue(1);
      setSuggestionPresent(true);
    }
    const config = { duration, useNativeDriver: nativeDriver, isInteraction: false };
    const animation = Animated.parallel([
      Animated.timing(fade, { ...config, toValue: hasSuggestion ? 1 : 0 }),
      Animated.timing(slide, { ...config, toValue: !hasSuggestion && pinned ? hiddenY : 0 }),
    ]);
    animation.start(({ finished }) => {
      if (finished && !hasSuggestion) setSuggestionPresent(false);
    });
    return () => animation.stop();
  }, [hasSuggestion, motionEnabled, searching]);
  const fadeIn = motionEnabled ? fade : Number(hasSuggestion);
  return { card, cardHeight, cardTop, fadeIn, hasSuggestion, onScroll, pinOffset, scrollY, setCardFrame, slide };
}
