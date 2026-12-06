import React from 'react';
import { Text } from 'react-native-paper';
import ListRow from './ListRow';
import { concentricRadius, radii } from './theme';
import { Icon, IconBadge, type IconName, useUI } from './ui';

const cornerInset = 12;
const iconSize = 36;
const cornerRadius = concentricRadius(radii.surface, cornerInset);

type Props = React.ComponentPropsWithRef<typeof ListRow> & { icon: IconName; label: string; value?: string };

export function PickerRow({ icon, label, value, style, ...props }: Props) {
  const { ui, palette } = useUI();
  return (
    <ListRow
      {...props}
      accessibilityLabel={value ? `${label}. ${value}` : label}
      style={state => [{ minHeight: iconSize + 2 * cornerInset, paddingHorizontal: 0 }, typeof style === 'function' ? style(state) : style]}
      leading={<IconBadge name={icon} size={20} radius={cornerRadius} />}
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
