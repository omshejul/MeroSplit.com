import { avatarCorner, selection } from './theme';
import { pageGutter } from './pageLayout';
import React from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { BillTargetAvatar } from './BillTargetAvatar';
import { shortPersonName, type BillTarget } from './billTargets';
import { SelectionIndicator } from './SelectionIndicator';
import { Button, SectionHeading, useUI } from './ui';
import type { useBillSuggestions } from './useBillSuggestions';

const avatarSize = 56;
const badgeInset = avatarCorner(avatarSize) - selection.badge / 2;

type Suggestion = ReturnType<typeof useBillSuggestions>;
type Props = Pick<Suggestion, 'fadeIn' | 'hasSuggestion' | 'setCardFrame'> & {
  recent: BillTarget[];
  suggestionVisible: boolean;
  disabled: boolean;
  isSelected: (target: BillTarget) => boolean;
  onOpen: (target: BillTarget) => void;
  targetAccessibility: (target: BillTarget, checked: boolean) => React.ComponentProps<typeof Button>;
};

export function BillTargetRecent({
  recent,
  suggestionVisible,
  hasSuggestion,
  fadeIn,
  setCardFrame,
  disabled,
  isSelected,
  onOpen,
  targetAccessibility,
}: Props) {
  const { ui } = useUI();
  if (!recent.length && !suggestionVisible) return null;
  return (
    <View style={styles.recent}>
      <Animated.View
        pointerEvents="none"
        aria-hidden={hasSuggestion || !recent.length}
        style={{ opacity: recent.length ? Animated.subtract(1, fadeIn) : 0 }}
      >
        <SectionHeading style={styles.sectionMargin}>Recent</SectionHeading>
      </Animated.View>
      {suggestionVisible && (
        <Animated.View pointerEvents="none" aria-hidden={!hasSuggestion} style={[styles.suggestionHeading, { opacity: fadeIn }]}>
          <SectionHeading style={styles.sectionMargin}>Suggested</SectionHeading>
        </Animated.View>
      )}
      <Animated.View
        pointerEvents={hasSuggestion ? 'none' : 'auto'}
        aria-hidden={hasSuggestion}
        style={[styles.recentRow, { opacity: Animated.subtract(1, fadeIn) }]}
        onLayout={(event) => {
          const { y, height } = event.nativeEvent.layout;
          setCardFrame((frame) => (frame.y === y && frame.height === height ? frame : { y, height }));
        }}
      >
        <ScrollView
          horizontal
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.recentContent}
        >
          {recent.map((target) => {
            const checked = isSelected(target);
            return (
              <Button
                key={target.key}
                layout="bare"
                disabled={disabled}
                {...targetAccessibility(target, checked)}
                onPress={() => onOpen(target)}
                style={styles.recentItem}
              >
                <View>
                  <BillTargetAvatar target={target} size={avatarSize} />
                  {checked && <SelectionIndicator checked badge badgeInset={badgeInset} />}
                </View>
                <Text numberOfLines={1} ellipsizeMode="tail" style={[ui.caption, styles.recentLabel]}>
                  {target.kind === 'person' ? shortPersonName(target.name) : target.name}
                </Text>
              </Button>
            );
          })}
        </ScrollView>
      </Animated.View>
    </View>
  );
}
const styles = StyleSheet.create({
  sectionMargin: { marginHorizontal: pageGutter },
  recent: { gap: 8, marginBottom: 10 },
  recentRow: { minHeight: 80 },
  recentContent: { paddingHorizontal: pageGutter - 8 },
  recentItem: { width: 72, minHeight: 80, alignItems: 'center', gap: 4 },
  recentLabel: { width: 62, textAlign: 'center' },
  suggestionHeading: { position: 'absolute', top: 0, left: 0, right: 0 },
});
