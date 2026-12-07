import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { cardLayout, cardTileRadius } from './theme';
import { useCardRow } from './cardRows';
import { useRowDivider } from './rowDividers';
import { Button, Icon, IconBadge, useUI, type IconName } from './ui';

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
  const { ui, palette } = useUI(),
    separated = useRowDivider(divider);
  const inset = useCardRow(true);
  return (
    <Button
      ref={rowRef}
      layout="bare"
      accessibilityLabel={[label, description, value].filter(Boolean).join(', ')}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: iconTile ? 52 : 48,
        paddingVertical: iconTile ? 7 : 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: cardLayout.rowGap,
        ...inset,
        borderBottomWidth: !inset && separated ? StyleSheet.hairlineWidth : 0,
        borderBottomColor: palette.line,
      }}
    >
      {iconTile ? <IconBadge name={icon} size={20} radius={inset ? cardTileRadius : undefined} /> : <Icon name={icon} size={20} color={palette.muted} />}
      <View
        style={[
          { flex: 1, minWidth: 0, gap: 3 },
          wrapValue && { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: 12 },
        ]}
      >
        <Text numberOfLines={1} ellipsizeMode="tail" style={iconTile ? ui.rowTitle : ui.body}>{label}</Text>
        {!!description && <Text numberOfLines={1} ellipsizeMode="tail" style={ui.caption}>{description}</Text>}
        {wrapValue && value !== undefined && <Text numberOfLines={1} ellipsizeMode="tail" style={[ui.caption, { maxWidth: '100%' }]}>{value}</Text>}
      </View>
      {!wrapValue && !!value && (
        <Text numberOfLines={1} style={[ui.caption, { maxWidth: '45%' }]}>
          {value}
        </Text>
      )}
      {chevron && <Icon name={external ? 'external' : 'next'} size={16} color={palette.muted} />}
      {inset && separated && <View pointerEvents="none" style={{
        position: 'absolute', bottom: 0, left: inset.paddingLeft, right: inset.paddingRight,
        height: StyleSheet.hairlineWidth, backgroundColor: palette.line,
      }} />}
    </Button>
  );
}
