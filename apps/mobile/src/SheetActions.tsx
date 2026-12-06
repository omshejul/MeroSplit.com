import React, { useState } from 'react';
import { View } from 'react-native';
import { Button, ErrorText } from './ui';

export function SheetActions({ count, onDone }: { count?: number; onDone: () => void }) {
  const [attempted, setAttempted] = useState(false);
  const invalid = count === 0;
  return (
    <View style={{ gap: 4 }}>
      <ErrorText live>{attempted && invalid ? 'Choose at least one person.' : undefined}</ErrorText>
      <Button
        title="Done"
        kind="text"
        style={{ alignSelf: 'flex-end' }}
        onPress={() => {
          if (invalid) setAttempted(true);
          else onDone();
        }}
      />
    </View>
  );
}
