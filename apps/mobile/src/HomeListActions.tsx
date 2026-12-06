import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { Animated, Platform } from 'react-native';
import { Card } from './Card';
import { SettingsRow, useUI, type IconName } from './ui';

type Action = 'archived' | 'hidden' | 'review' | 'payment';
type Props = Partial<Record<Action, () => void>> & { disabled: boolean };

const appearance: Record<Action, { icon: IconName; label: string }> = {
  archived: { icon: 'archive', label: 'Archived groups' },
  hidden: { icon: 'hidden', label: 'Removed from my list' },
  review: { icon: 'history', label: 'Review saved work' },
  payment: { icon: 'payment', label: 'Review payment' },
};
const actionOrder: Action[] = ['archived', 'hidden', 'review', 'payment'];
const cardSpacing = { marginTop: 24, paddingHorizontal: 16 };

function FooterRow({ animate, ...row }: React.ComponentProps<typeof SettingsRow> & { animate: boolean }) {
  const { motion } = useUI();
  const pending = useRef(animate && motion.enabled);
  const opacity = useRef(new Animated.Value(pending.current ? 0 : 1)).current;
  useEffect(() => {
    const shouldFade = pending.current && motion.enabled;
    pending.current = false;
    if (!shouldFade) {
      opacity.setValue(1);
      return;
    }
    const fade = Animated.timing(opacity, {
      toValue: 1, duration: 150, useNativeDriver: Platform.OS !== 'web', isInteraction: false,
    });
    fade.start();
    return () => { fade.stop(); opacity.setValue(1); };
  }, [motion.enabled, opacity]);
  return <Animated.View style={{ opacity: motion.enabled ? opacity : 1 }}><SettingsRow {...row} iconTile /></Animated.View>;
}

export default function HomeListActions({ disabled, ...actions }: Props) {
  const previous = useRef<Action[] | null>(null);
  const next = actionOrder.filter(action => actions[action] !== undefined);
  const retained = previous.current?.filter(action => next.includes(action)) ?? [];
  // Append newly available actions after retained rows to keep their positions.
  const ordered = [...retained, ...next.filter(action => !retained.includes(action))];
  useLayoutEffect(() => { previous.current = ordered; }, [ordered]);
  if (!ordered.length) return null;
  return <Card style={cardSpacing}>
    {ordered.map(action => <FooterRow key={action} {...appearance[action]} onPress={actions[action]!}
      disabled={action === 'review' ? false : disabled} animate={previous.current !== null && !retained.includes(action)} />)}
  </Card>;
}
