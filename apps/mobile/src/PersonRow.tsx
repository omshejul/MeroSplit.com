import React from 'react';
import { Text } from 'react-native-paper';
import type { ProfilePhoto } from './types';
import { Avatar, AmountText, useUI } from './ui';
import ListRow, { standardRowHeight } from './ListRow';
import { SelectionIndicator } from './SelectionIndicator';

type Props = React.ComponentProps<typeof ListRow> & {
  name: string;
  photo?: ProfilePhoto | null;
  title?: string;
  avatar?: boolean;
  avatarRadius?: number;
  titleLines?: number;
  titleContent?: React.ReactNode;
  titleStyle?: React.ComponentProps<typeof Text>['style'];
  selection?: { role: 'checkbox' | 'radio'; checked: boolean };
};
export default function PersonRow({
  name, photo, title = name, avatar = true, avatarRadius, titleLines, titleStyle, titleContent, children, selection, style, trailing, ...props
}: Props) {
  const { ui } = useUI();
  const rowHeight = avatar && { minHeight: standardRowHeight };
  const rowStyle: Props['style'] = typeof style === 'function' ? (state) => [rowHeight, style(state)] : [rowHeight, style];
  const accessibilityState = selection
    ? { ...props.accessibilityState, checked: selection.checked, disabled: props.disabled }
    : props.accessibilityState;
  return (
    <ListRow
      leading={avatar ? <Avatar name={name} photo={photo} size={40} radius={avatarRadius} /> : undefined}
      {...props}
      style={rowStyle}
      accessibilityRole={selection?.role ?? props.accessibilityRole}
      accessibilityState={accessibilityState}
      trailing={selection ? <>{trailing}<SelectionIndicator checked={selection.checked} role={selection.role} /></> : trailing}
    >
      {titleContent ?? <Text accessibilityLabel={title} numberOfLines={titleLines} style={[ui.rowTitle, titleStyle]}>{title}</Text>}
      {children}
    </ListRow>
  );
}
export function PersonAmountRow({ amount, amountLabel, amountStyle, ...props }: Props & ({ amount: string; amountLabel?: never } | { amount?: never;
  amountLabel: string }) & { amountStyle?: React.ComponentProps<typeof Text>['style'] }) {
  const { ui } = useUI();
  return <PersonRow {...props} trailing={amountLabel !== undefined ? <Text style={[ui.amount, amountStyle]}>{amountLabel}</Text> : <AmountText amount={amount}
    style={amountStyle} />} />;
}
