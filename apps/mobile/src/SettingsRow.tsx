import React from 'react';
import type { View } from 'react-native';
import ListRow from './ListRow';

import { Text } from 'react-native-paper';
import { cardLayout, cardTileRadius, selection } from './theme';
import { useCardRow } from './cardRows';
import { Icon, IconBadge, useUI, type IconName } from './ui';

export function SettingsRow({
  icon,
  label,
  value,
  description,
  wrapValue = false,
  disabled = false,
  onPress,
  rowRef,
  chevron = true,
  external = false,
  divider,
  iconTile = false,
}: {
  divider?: boolean;
  iconTile?: boolean;
  icon: IconName;
  label: string;
  value?: string;
  description?: string;
  wrapValue?: boolean;
  disabled?: boolean;
  onPress: () => void;
  rowRef?: React.Ref<React.ComponentRef<typeof View>>;
  chevron?: boolean;
  external?: boolean;
}) {
  const { ui, palette } = useUI();
  const listed = useCardRow(true)?.listed;
  const tile = iconTile || listed;
  const indicatorSize = external && listed ? selection.size : 16;
  return (
    <ListRow
      ref={rowRef}
      accessibilityLabel={[label, description, value].filter(Boolean).join(', ')}
      disabled={disabled}
      onPress={onPress}
      divider={divider}
      style={{ minHeight: tile ? 52 : 48, paddingHorizontal: 0, paddingVertical: tile ? 7 : 10, gap: cardLayout.rowGap }}
      bodyStyle={[
        { gap: 3 },
        wrapValue && { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: cardLayout.rowGap },
      ]}
      leading={tile ? <IconBadge name={icon} size={20} diameter={listed ? cardLayout.leadingSize : undefined}
        radius={listed ? cardTileRadius : undefined} /> : <Icon name={icon} size={20} color={palette.muted} />}
      trailing={
        <>
          {!wrapValue && !!value && <Text numberOfLines={1} style={[ui.caption, { maxWidth: '45%' }]}>{value}</Text>}
          {chevron && <Icon name={external ? 'external' : 'next'} size={indicatorSize} color={palette.muted} />}
        </>
      }
    >
      <Text numberOfLines={1} ellipsizeMode="tail" style={tile ? ui.rowTitle : ui.body}>{label}</Text>
      {!!description && <Text numberOfLines={1} ellipsizeMode="tail" style={ui.caption}>{description}</Text>}
      {wrapValue && value !== undefined && <Text numberOfLines={1} ellipsizeMode="tail" style={[ui.caption, { maxWidth: '100%' }]}>{value}</Text>}
    </ListRow>
  );
}
