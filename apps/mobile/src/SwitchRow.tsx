import React from 'react';
import { Switch } from 'react-native';
import { Text } from 'react-native-paper';
import ListRow from './ListRow';
import { useUI } from './ui';

type Props = React.ComponentProps<typeof Switch> & { label: string; description?: string; divider?: boolean };

export function SwitchRow({ label, description, divider, ...control }: Props) {
  const { value, ...switchProps } = control;
  const { palette, ui } = useUI();
  return (
    <ListRow
      divider={divider}
      trailing={
        <Switch accessibilityLabel={label} value={value} trackColor={{ true: palette.accent, false: palette.outline }}
          thumbColor={value ? palette.onAccent : undefined} {...switchProps} />
      }
    >
      <Text style={ui.body}>{label}</Text>
      {!!description && <Text style={ui.caption}>{description}</Text>}
    </ListRow>
  );
}
