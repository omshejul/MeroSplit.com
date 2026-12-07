import React, { useState } from 'react';
import { Animated, View } from 'react-native';
import { useMotionValue } from './motion';
import { Button, ErrorText, useUI } from './ui';

export function SheetActions({ count, requireSelection, disabled, onDone }: {
  count?: number;
  requireSelection?: boolean;
  disabled: boolean;
  onDone: () => void;
}) {
  const { motion } = useUI();
  const [attempted, setAttempted] = useState(false);
  const invalid = !!requireSelection && count === 0;
  const showError = attempted && invalid;
  const opacity = useMotionValue(showError ? 1 : 0, motion.enabled);
  return (
    <View style={{ gap: 4 }}>
      {requireSelection && (
        <Animated.View style={{ opacity }} aria-hidden={!showError} accessibilityElementsHidden={!showError}
          importantForAccessibility={showError ? 'auto' : 'no-hide-descendants'}>
          <ErrorText live={showError} animate={false}>Choose at least one person.</ErrorText>
        </Animated.View>
      )}
      <Button
        title="Done"
        kind="text"
        disabled={disabled && !requireSelection}
        style={{ alignSelf: 'flex-end', minWidth: 0, paddingHorizontal: 0 }}
        onPress={() => {
          if (invalid) setAttempted(true);
          else onDone();
        }}
      />
    </View>
  );
}
