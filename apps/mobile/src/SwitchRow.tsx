import React from 'react';
import { Platform, Switch, View } from 'react-native';
import { Text } from 'react-native-paper';
import ListRow from './ListRow';
import { useCardRow } from './cardRows';
import { cardLayout, cardTileRadius, switchThumb } from './theme';
import { Button, IconBadge, type IconName, useUI } from './ui';

type Props = React.ComponentProps<typeof Switch> & {
  label: string;
  description?: string;
  divider?: boolean;
  leading?: React.ReactNode;
  icon?: IconName;
  onLabelPress?: () => void;
  rowStyle?: React.ComponentProps<typeof ListRow>['style'];
};

export function SwitchRow({ label, description, divider, leading, icon, onLabelPress, rowStyle, ...control }: Props) {
  const { value, ...switchProps } = control;
  const { palette, ui } = useUI();
  const inset = useCardRow(!!(leading || icon));
  const accessory = leading ?? (icon && <IconBadge name={icon} radius={inset ? cardTileRadius : undefined} />);
  const labelContent = (
    <>
      <Text numberOfLines={1} ellipsizeMode="tail" style={ui.body}>{label}</Text>
      {!!description && <Text numberOfLines={1} ellipsizeMode="tail" style={ui.caption}>{description}</Text>}
    </>
  );
  return (
    <ListRow
      divider={divider}
      style={rowStyle}
      leading={onLabelPress ? undefined : accessory}
      leadingInBody={!!(onLabelPress && accessory)}
      trailing={
        <Switch
          accessibilityLabel={label}
          accessibilityHint={description}
          value={value}
          trackColor={{ true: palette.accent, false: palette.outline }}
          thumbColor={switchThumb}
          {...(Platform.OS === 'web' && { activeThumbColor: switchThumb })}
          {...switchProps}
        />
      }
    >
      {onLabelPress ? (
        <Button
          layout="bare"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
          tabIndex={-1}
          disabled={control.disabled}
          onPress={onLabelPress}
          style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: cardLayout.rowGap, minHeight: 44 }}
        >
          {accessory}
          <View style={ui.rowBody}>{labelContent}</View>
        </Button>
      ) : (
        labelContent
      )}
    </ListRow>
  );
}
