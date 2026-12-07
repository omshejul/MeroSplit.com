import React, { createContext, useEffect, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import { Text } from 'react-native-paper';
import { formatMoney } from './accounting';
import { absolute } from './balanceExplanationDisplay';
import { motionDuration } from './motion';
import { useRowBoundary } from './rowDividers';
import { balanceColor, Button, Icon, useUI, type IconName } from './ui';

export const HistoryOpen = createContext(true);

export default function InlineDetails({
  title,
  expandedTitle,
  icon = 'history',
  amount,
  amountEffect,
  groupEffect = false,
  onOpenBill,
  children,
}: {
  groupEffect?: boolean;
  title: string;
  expandedTitle?: string;
  icon?: IconName;
  amount?: string;
  amountEffect?: string;
  onOpenBill?: () => void;
  children: React.ReactNode;
}) {
  const { ui, palette, motion } = useUI(),
    [open, setOpen] = useState(false),
    [mounted, setMounted] = useState(false),
    [height, setHeight] = useState(0);
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    progress.stopAnimation();
    if (!motion.enabled) {
      progress.setValue(open ? 1 : 0);
      if (!open) setMounted(false);
      return;
    }
    if (open && !height) return;
    const animation = Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: motionDuration.feedback,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
      isInteraction: false,
    });
    animation.start(({ finished }) => {
      if (finished && !open) setMounted(false);
    });
    return () => animation.stop();
  }, [open, height, motion.enabled, progress]);
  const effectLabel =
    amountEffect === undefined
      ? ''
      : groupEffect
        ? BigInt(amountEffect) > 0n
          ? ', increases your group balance'
          : BigInt(amountEffect) < 0n
            ? ', decreases your group balance'
            : ', no change to your group balance'
        : BigInt(amountEffect) > 0n
          ? ', adds to what you are owed'
          : BigInt(amountEffect) < 0n
            ? ', adds to what you owe'
            : ', no change to your balance';
  return (
    <View style={useRowBoundary()}>
      <Button
        layout="bare"
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={[
          open ? (expandedTitle ?? title) : title,
          ...(amount === undefined ? [] : [`${BigInt(amount) < 0n ? 'minus' : 'plus'} ${formatMoney(absolute(amount))}${effectLabel}`]),
        ].join(', ')}
        onPress={() => {
          if (!open) setMounted(true);
          setOpen((value) => !value);
        }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          minHeight: 48,
          paddingVertical: 10,
        }}
      >
        <Icon name={icon} size={20} color={palette.muted} />
        <Text numberOfLines={1} ellipsizeMode="tail" style={[ui.body, { flex: 1 }]}>{open ? (expandedTitle ?? title) : title}</Text>
        {amount !== undefined && (
          <Text
            style={[
              ui.body,
              {
                color: amountEffect === undefined ? palette.text : balanceColor(amountEffect, palette),
                fontVariant: ['tabular-nums'],
                flexShrink: 1,
              },
            ]}
          >
            {BigInt(amount) < 0n ? '−' : '+'}
            {formatMoney(absolute(amount))}
          </Text>
        )}
        <Animated.View style={{ transform: [{ rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
          <Icon name="down" size={18} color={palette.muted} />
        </Animated.View>
      </Button>
      {mounted && (
        <Animated.View
          pointerEvents={open ? 'auto' : 'none'}
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
          style={{
            overflow: 'hidden',
            height: motion.enabled ? progress.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) : undefined,
            opacity: motion.enabled ? progress : 1,
          }}
        >
          <View
            onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
            style={{ gap: 8, paddingBottom: 12, ...(motion.enabled ? { position: 'absolute', top: 0, left: 0, right: 0 } : {}) }}
          >
            <HistoryOpen.Provider value={open}>{children}</HistoryOpen.Provider>
            {onOpenBill && (
              <Button
                title="Open bill"
                icon="bill"
                kind="tonal"
                disabled={!open}
                accessibilityLabel={`Open bill: ${title}`}
                onPress={onOpenBill}
                style={{ alignSelf: 'flex-start' }}
              />
            )}
          </View>
        </Animated.View>
      )}
    </View>
  );
}
