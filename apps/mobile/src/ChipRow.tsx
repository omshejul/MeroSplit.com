import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';

export function ChipRow({ children, inset = 0 }: React.PropsWithChildren<{ inset?: number }>) {
  return (
    <ScrollView
      horizontal
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={[styles.content, { paddingHorizontal: inset }]}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  content: { gap: 6, alignItems: 'center' },
});
