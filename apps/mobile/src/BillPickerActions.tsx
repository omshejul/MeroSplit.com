import { pageGutter } from './pageLayout';
import React from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import BottomSafeArea from './BottomSafeArea';
import { shortPersonName, type PersonBillTarget } from './billTargets';
import { Chip } from './Chip';
import { surfaceColors } from './theme';
import type { usePickerTransition } from './usePickerTransition';
import { Button, useUI } from './ui';

type Props = {
  panel: ReturnType<typeof usePickerTransition>;
  hasSelection: boolean;
  people: PersonBillTarget[];
  title: string;
  disabled: boolean;
  onRemove: (target: PersonBillTarget) => void;
  onContinue: () => void;
  onHeight: (height: number) => void;
};

export function BillPickerActions({ panel, hasSelection, people, title, disabled, onRemove, onContinue, onHeight }: Props) {
  const { palette, dark } = useUI();
  if (!panel.present) return null;
  return (
    <Animated.View
      pointerEvents={hasSelection ? 'box-none' : 'none'}
      aria-hidden={!hasSelection}
      style={[styles.overlay, { opacity: panel.opacity, transform: [{ translateY: panel.translateY }] }]}
    >
      <View pointerEvents="none" style={[styles.backdrop, { backgroundColor: surfaceColors[dark ? 'dark' : 'light'].overlayTint }]} />
      <BottomSafeArea
        onLayout={(event) => {
          onHeight(Math.ceil(event.nativeEvent.layout.height));
        }}
        style={[styles.actionArea, { backgroundColor: palette.background, borderTopColor: palette.line }]}
      >
        <ScrollView
          horizontal
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
          style={styles.chips}
          contentContainerStyle={styles.chipList}
        >
          {people.map((target) => (
            <Chip
              key={target.key}
              label={shortPersonName(target.name)}
              accessibilityLabel={`Remove ${target.name}`}
              disabled={disabled || !hasSelection}
              trailingIcon="close"
              onPress={() => onRemove(target)}
              style={styles.selectionChip}
            />
          ))}
        </ScrollView>
        <Button kind="primary" size="large" title={title} numberOfLines={1} disabled={disabled || !hasSelection} onPress={onContinue} />
      </BottomSafeArea>
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  selectionChip: { maxWidth: 160 },
  chips: { flexGrow: 0 },
  chipList: { gap: 6, alignItems: 'center' },
  overlay: { position: 'absolute', bottom: 0, left: 0, right: 0 },
  backdrop: { position: 'absolute', top: -8, height: 8, left: 0, right: 0 },
  actionArea: { gap: 8, paddingHorizontal: pageGutter, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
});
