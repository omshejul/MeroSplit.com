import React, { useLayoutEffect, useState } from 'react';
import { Text } from 'react-native-paper';
import { animateLayout } from './layoutTransition';
import { useUI } from './ui';

type Props = Omit<React.ComponentProps<typeof Text>, 'children'> & {
  children?: string | null;
  live?: boolean;
};

export function ErrorText({ children, live = false, style, ...text }: Props) {
  const { ui, motion } = useUI();
  const [message, setMessage] = useState(motion?.enabled ? '' : children);

  useLayoutEffect(() => {
    if (message === children) return;
    animateLayout(!!motion?.enabled, 150);
    setMessage(children);
  }, [children, message, motion?.enabled]);

  return message ? (
    <Text {...text} accessibilityRole="alert" accessibilityLiveRegion={live ? 'polite' : undefined} style={[ui.error, style]}>
      {message}
    </Text>
  ) : null;
}
