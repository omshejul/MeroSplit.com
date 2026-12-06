import React, { useLayoutEffect, useState } from 'react';
import { Text } from 'react-native-paper';
import { animateLayout } from './layoutTransition';
import { useUI } from './ui';

type Props = Omit<React.ComponentProps<typeof Text>, 'children'> & {
  children?: string | null;
  live?: boolean;
  animate?: boolean;
};

export function ErrorText({ children, live = false, animate = true, style, ...text }: Props) {
  const { ui, motion } = useUI();
  const animateChange = animate && motion?.enabled;
  const [message, setMessage] = useState(animateChange ? '' : children);

  useLayoutEffect(() => {
    if (message === children) return;
    animateLayout(!!animateChange, 150);
    setMessage(children);
  }, [children, message, animateChange]);

  return message ? (
    <Text {...text} accessibilityRole="alert" accessibilityLiveRegion={live ? 'polite' : undefined} style={[ui.error, style]}>
      {message}
    </Text>
  ) : null;
}
