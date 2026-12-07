import React from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton } from './IconButton';
import { SearchField } from './SearchField';

export default function BillSearch({
  value,
  onChange,
  onSearch,
  onClose,
  showSubmit,
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  onSearch: () => void;
  onClose: () => void;
  showSubmit: boolean;
  busy: boolean;
  autoFocus: boolean;
}) {
  return (
    <View style={s.search}>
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
      <IconButton icon="close" accessibilityLabel="Cancel search" onPress={onClose} />
    </View>
  );
}

const s = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 12 },
  flex: { flex: 1, minWidth: 0 },
});
