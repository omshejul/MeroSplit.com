import React from 'react';
import { View } from 'react-native';
import { Chip } from './Chip';
import { EmptyState } from './UIStates';
import { Icon, SectionHeading, useUI } from './ui';

const suggestions = [
  { label: 'Check my share', text: 'Can you confirm my share?' },
  { label: 'What’s included?', text: 'What’s included in this bill?' },
];

export function ChatEmptyState({ onSuggest, disabled, showSuggestions }: {
  onSuggest: (text: string) => void;
  disabled: boolean;
  showSuggestions: boolean;
}) {
  const { palette } = useUI();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
      <EmptyState
        message="Ask a question or clarify a split."
        illustration={
          <>
            <Icon name="feedback" size={40} color={palette.accent} />
            <SectionHeading>Talk about this bill</SectionHeading>
          </>
        }
        style={{ alignItems: 'center' }}
      />
      {showSuggestions && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
          {suggestions.map(({ label, text }) => (
            <Chip key={label} label={label} singleLine disabled={disabled} onPress={() => onSuggest(text)} />
          ))}
        </View>
      )}
    </View>
  );
}
