import React from 'react';
import { Tooltip } from 'react-native-paper';
import { Button, type ButtonIcon } from './Button';

type Props = Omit<React.ComponentPropsWithRef<typeof Button>, 'title' | 'children' | 'iconOnly' | 'icon' | 'size' | 'layout'> & {
  icon: ButtonIcon;
  accessibilityLabel: string;
  diameter?: 32 | 44 | 52 | 64;
};

export function IconButton({ diameter = 44, kind = 'tonal', style, ...props }: Props) {
  return (
    <Button
      {...props}
      iconOnly
      size={diameter === 32 ? 'small' : 'regular'}
      kind={kind}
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
