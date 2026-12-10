import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

const wrappedGap = 8;

export function ChipRow({ children, inset = 0, wrap = false }: React.PropsWithChildren<{ inset?: number; wrap?: boolean }>) {
  if (wrap) return <View style={[styles.wrapped, { paddingHorizontal: inset }]}>{children}</View>;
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
  wrapped: { flexDirection: 'row', flexWrap: 'wrap', gap: wrappedGap },
  scroll: { flexGrow: 0 },
  content: { gap: 6, alignItems: 'center' },
});
