import React from 'react';
import { View } from 'react-native';
import { ChipRow } from './ChipRow';
import { Chip } from './Chip';
import { pageGutter } from './pageLayout';
import { EmptyState } from './UIStates';
import { Icon, SectionHeading, useUI } from './ui';

const suggestions = [
  { label: 'Check my share', text: 'Can you confirm my share?' },
  { label: 'What’s included?', text: 'What’s included in this bill?' },
];

export function ChatEmptyState({
  onSuggest,
  disabled,
  showSuggestions,
}: {
  onSuggest: (text: string) => void;
  disabled: boolean;
  showSuggestions: boolean;
}) {
  const { palette } = useUI();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: pageGutter }}>
      <View style={{ alignItems: 'center', width: '100%' }}>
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
          <View style={{ position: 'absolute', top: '100%', marginTop: 12, maxWidth: '100%' }}>
            <ChipRow>
              {suggestions.map(({ label, text }) => (
                <Chip key={label} label={label} singleLine disabled={disabled} onPress={() => onSuggest(text)} />
              ))}
            </ChipRow>
          </View>
        )}
      </View>
    </View>
  );
}
