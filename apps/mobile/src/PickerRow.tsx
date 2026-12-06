import React from 'react';
import { Text } from 'react-native-paper';
import ListRow from './ListRow';
import { Icon, IconBadge, type IconName, useUI } from './ui';

type Props = React.ComponentPropsWithRef<typeof ListRow> & { icon: IconName; label: string; value?: string };

export function PickerRow({ icon, label, value, ...props }: Props) {
  const { ui, palette } = useUI();
  return (
    <ListRow
      {...props}
      accessibilityLabel={value ? `${label}. ${value}` : label}
      leading={<IconBadge name={icon} size={20} />}
      trailing={<Icon name="next" size={18} color={palette.muted} />}
    >
      <Text style={value ? ui.label : ui.body}>{label}</Text>
      {!!value && (
        <Text numberOfLines={1} style={ui.body}>
          {value}
        </Text>
      )}
    </ListRow>
  );
}
