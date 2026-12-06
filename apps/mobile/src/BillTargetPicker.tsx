import React, { useState } from 'react';
import { SectionList, View } from 'react-native';
import { Text } from 'react-native-paper';
import { billTargetSections } from './billTargets';
import { TextField } from './FormFields';
import ListRow from './ListRow';
import { pageWidthStyle } from './pageLayout';
import ScrollBottomInset from './ScrollBottomInset';
import type { CachedGroup } from './types';
import { Avatar, Icon, IconBadge, SectionHeading, useUI } from './ui';

export default function BillTargetPicker({ groups, userId, disabled, notice, onSelect }: {
  groups: CachedGroup[]; userId: string; disabled: boolean; notice?: React.ReactNode; onSelect: (row: CachedGroup) => void;
}) {
  const { palette, ui } = useUI();
  const [query, setQuery] = useState('');
  const sections = billTargetSections(groups, userId, query);

  return <View style={[pageWidthStyle, { flex: 1, paddingHorizontal: 16, paddingTop: 12 }]}>
    {notice}
    <SectionHeading level={2} style={{ marginBottom: 12 }}>Who is this bill with?</SectionHeading>
    <TextField label="Search groups and people" hideLabel placeholder="Search groups and people"
      onChangeText={setQuery} autoCorrect={false} autoCapitalize="none" returnKeyType="search" editable={!disabled}
      clearButtonMode="while-editing" />
    <SectionList sections={sections} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      stickySectionHeadersEnabled={false} keyExtractor={item => item.row.group.id}
      ListEmptyComponent={<Text accessibilityLiveRegion="polite" style={[ui.caption, { paddingVertical: 20 }]}>
        {query.trim() ? 'No matching groups or people.' : 'Create a group or add a person to get started.'}
      </Text>}
      ListFooterComponent={<ScrollBottomInset />}
      contentContainerStyle={{ paddingBottom: 16 }}
      renderSectionHeader={({ section }) => <Text accessibilityRole="header" style={[ui.label, { paddingTop: 20, paddingBottom: 6 }]}>{section.title}</Text>}
      renderItem={({ item, index, section }) => <ListRow
        accessibilityLabel={item.name}
        disabled={disabled}
        divider={index < section.data.length - 1}
        style={({ pressed }) => [{ minHeight: 56, gap: 12 }, pressed && { backgroundColor: palette.soft }]}
        leading={item.row.group.is_direct || item.photo ? <Avatar name={item.name} photo={item.photo} /> : <IconBadge name="groups" size={21} />}
        trailing={<Icon name="next" size={18} color={palette.muted} />}
        onPress={() => onSelect(item.row)}>
        <Text style={ui.rowTitle}>{item.name}</Text>
      </ListRow>} />
  </View>;
}
