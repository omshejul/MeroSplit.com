import React, { useState } from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { Button, ErrorText, Icon, SectionHeading, useUI, type IconName } from './ui';

export const sheetHandle = { width: 36, height: 4 } as const;

export function SheetHeader({
  title,
  icon,
  total,
  count,
  disabled,
  requireSelection,
  onDone,
  webTitle,
}: {
  title: string;
  icon: IconName;
  total?: string;
  count?: number;
  disabled: boolean;
  requireSelection?: boolean;
  onDone: () => void;
  webTitle?: React.ReactNode;
}) {
  const { ui } = useUI();
  const [attempted, setAttempted] = useState(false);
  const invalid = requireSelection && count === 0;
  return (
    <>
      {attempted && invalid && <ErrorText live>Choose at least one person.</ErrorText>}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Icon name={icon} />
        {webTitle ?? (
          <SectionHeading numberOfLines={1} style={{ flex: 1 }}>
            {title}
          </SectionHeading>
        )}
        <Button
          title="Done"
          kind="text"
          disabled={disabled && !requireSelection}
          onPress={() => {
            if (!invalid) onDone();
            else setAttempted(true);
          }}
        />
      </View>
      {(total || count !== undefined) && (
        <Text style={ui.caption} numberOfLines={1}>
          {[total, count === undefined ? '' : `${count} selected`].filter(Boolean).join(' · ')}
        </Text>
      )}
    </>
  );
}
