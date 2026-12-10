import React, { useState } from 'react';
import { Platform, Switch, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Button, disabledOpacity } from './Button';
import ListRow from './ListRow';
import { useCardRow } from './cardRows';
import { cardLayout, cardTileRadius, switchThumb } from './theme';
import { IconBadge, type IconName, useUI } from './ui';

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
  const { value, style: switchStyle, ...switchProps } = control;
  const { palette, ui } = useUI();
  const inset = useCardRow(!!(leading || icon));
  const [pressed, setPressed] = useState(false);
  const dimmed = onLabelPress && control.disabled ? { opacity: disabledOpacity } : undefined;
  const accessory = leading ?? (icon && <IconBadge name={icon} radius={inset ? cardTileRadius : undefined}
    diameter={inset?.listed ? cardLayout.leadingSize : undefined} />);
  const labelContent = (
    <>
      <Text numberOfLines={1} ellipsizeMode="tail" style={[ui.body, dimmed]}>{label}</Text>
      {!!description && <Text style={ui.caption}>{description}</Text>}
    </>
  );
  return (
    <ListRow
      divider={divider}
      style={[
        typeof rowStyle !== 'function' && rowStyle,
        inset?.listed && pressed && { backgroundColor: palette.softPressed },
      ]}
      leading={onLabelPress ? undefined : accessory}
      leadingInBody={!!(onLabelPress && accessory)}
      trailing={
        <Switch
          accessibilityLabel={label}
          accessibilityHint={description}
          value={value}
          trackColor={{ true: palette.accent, false: palette.outline }}
          thumbColor={switchThumb}
          style={[{ alignSelf: 'center' }, switchStyle]}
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
          onPressIn={() => { if (inset?.listed) setPressed(true); }}
          onPressOut={() => { if (inset?.listed) setPressed(false); }}
          style={[
            { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: cardLayout.rowGap, minHeight: 44 },
            (inset?.listed || control.disabled) && { opacity: 1 },
          ]}
        >
          {dimmed && accessory ? <View style={dimmed}>{accessory}</View> : accessory}
          <View style={ui.rowBody}>{labelContent}</View>
        </Button>
      ) : (
        labelContent
      )}
    </ListRow>
  );
}
