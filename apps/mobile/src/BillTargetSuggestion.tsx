import { pageGutter } from './pageLayout';
import React from 'react';
import { Animated, StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { BillTargetAvatar } from './BillTargetAvatar';
import { Card } from './Card';
import ListRow from './ListRow';
import { concentricRadius, surfaceColors } from './theme';
import type { CachedGroup } from './types';
import { Icon, radii, useUI } from './ui';
import { pinnedGap, type useBillSuggestions } from './useBillSuggestions';

type Suggestion = ReturnType<typeof useBillSuggestions>;
type Props = Pick<Suggestion, 'card' | 'cardTop' | 'cardHeight' | 'fadeIn' | 'hasSuggestion' | 'pinOffset' | 'scrollY' | 'slide'> & {
  disabled: boolean;
  onOpen: (row: CachedGroup, participantIds?: string[]) => void;
};

export function BillTargetSuggestion({ card, cardTop, cardHeight, fadeIn, hasSuggestion, pinOffset, scrollY, slide, disabled, onOpen }: Props) {
  const { palette, ui, dark } = useUI();
  if (!card || cardTop <= 0) return null;
  const inset = 12;
  const avatarSize = Math.max(40, cardHeight - inset * 2);
  // The card follows the list until it reaches the pinned gap.
  return (
    <Animated.View
      pointerEvents={hasSuggestion ? 'box-none' : 'none'}
      aria-hidden={!hasSuggestion}
      style={[
        styles.suggestionOverlay,
        {
          height: cardHeight,
          opacity: fadeIn,
          transform: [
            {
              translateY: Animated.add(
                slide,
                scrollY.interpolate({
                  inputRange: [0, pinOffset],
                  outputRange: [pinOffset, 0],
                  extrapolateRight: 'clamp',
                }),
              ),
            },
          ],
        },
      ]}
    >
      {/* Composite the existing tint over an opaque backing once the card pins. */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.suggestionShape,
          {
            backgroundColor: palette.background,
            boxShadow: `0 4px 12px ${surfaceColors[dark ? 'dark' : 'light'].shadow}`,
            opacity: scrollY.interpolate({ inputRange: [pinOffset - 1, pinOffset], outputRange: [0, 1], extrapolate: 'clamp' }),
          },
        ]}
      />
      <Card style={[styles.suggestionShape, styles.suggestionCard, { backgroundColor: palette.accentTint }]}>
        <ListRow
          key={card.match.target.key}
          accessibilityRole="button"
          accessibilityLabel={`Add to ${card.match.target.name}, ${card.subtitle}`}
          disabled={disabled || !hasSuggestion}
          divider={false}
          leading={<BillTargetAvatar target={card.match.target} size={avatarSize} radius={concentricRadius(radii.surface, inset)} />}
          trailing={<Icon name="next" size={18} color={palette.accent} />}
          style={[styles.suggestion, { paddingHorizontal: inset }]}
          onPress={() => onOpen(card.match.target.row, card.match.participantIds)}
        >
          <Text numberOfLines={1} style={ui.rowTitle}>{`Add to ${card.match.target.name}`}</Text>
          <Text numberOfLines={2} style={ui.rowSub}>
            {card.subtitle}
          </Text>
        </ListRow>
      </Card>
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  suggestionOverlay: { position: 'absolute', top: pinnedGap, left: 0, right: 0 },
  suggestionShape: { marginHorizontal: pageGutter, borderRadius: radii.surface },
  suggestionCard: { flex: 1, paddingHorizontal: 0 },
  suggestion: { flex: 1, gap: 10 },
});
