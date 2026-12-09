import React from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { IconButton } from './IconButton';
import { KeyboardVisibility } from './KeyboardScrollView';
import { SearchField } from './SearchField';

export default function BillSearch({
  onLayout,
  value,
  onChange,
  onSearch,
  onClose,
  showSubmit,
  autoFocus,
}: {
  onLayout?: (event: LayoutChangeEvent) => void;
  value: string;
  onChange: (value: string) => void;
  onSearch: () => void;
  onClose: () => void;
  showSubmit: boolean;
  busy: boolean;
  autoFocus: boolean;
}) {
  const field = (
    <SearchField
      label="Search bills"
      placeholder="Search bills"
      autoFocus={autoFocus}
      value={value}
      onChangeText={onChange}
      onSubmitEditing={onSearch}
      submitAction={showSubmit ? onSearch : undefined}
      submitAccessibilityLabel="Run bill search"
      containerStyle={s.flex}
    />
  );
  // The group list positions this field on iOS. Skip the second keyboard-driven reveal.
  return (
    <View style={s.search} onLayout={onLayout}>
      {Platform.OS === 'ios' ? <KeyboardVisibility.Provider value={null}>{field}</KeyboardVisibility.Provider> : field}
      <IconButton icon="close" accessibilityLabel="Cancel search" onPress={onClose} />
    </View>
  );
}

const s = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 12 },
  flex: { flex: 1, minWidth: 0 },
});
