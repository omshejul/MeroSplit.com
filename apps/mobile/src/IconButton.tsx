import React from 'react';
import { Tooltip } from 'react-native-paper';
import { Button, type ButtonIcon } from './Button';

type Props = Omit<React.ComponentPropsWithRef<typeof Button>, 'title' | 'children' | 'iconOnly' | 'icon' | 'size' | 'layout' | 'kind'> & {
  icon: ButtonIcon;
  accessibilityLabel: string;
  diameter?: 44 | 64;
};

export function IconButton({ diameter = 44, style, ...props }: Props) {
  return (
    <Button
      {...props}
      iconOnly
      kind="tonal"
      style={(state) => [{ width: diameter, height: diameter, minHeight: diameter }, typeof style === 'function' ? style(state) : style]}
    />
  );
}

export function IconAction({
  name,
  label,
  onPress,
  disabled = false,
  hint,
}: {
  name: ButtonIcon;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <Tooltip title={hint ?? label}>
      <IconButton icon={name} accessibilityLabel={label} accessibilityHint={hint} disabled={disabled} onPress={onPress} />
    </Tooltip>
  );
}
