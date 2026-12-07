import React from 'react';
import { Text } from 'react-native-paper';
import { useCardRow } from './cardRows';
import { cardLayout, cardTileRadius } from './theme';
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
  titleContent?: React.ReactNode;
  titleStyle?: React.ComponentProps<typeof Text>['style'];
  selection?: { role: 'checkbox' | 'radio'; checked: boolean };
};
export default function PersonRow({
  name, photo, title = name, avatar = true, avatarRadius, titleStyle, titleContent, children, selection, style, trailing, ...props
}: Props) {
  const { ui } = useUI();
  const card = useCardRow(avatar);
  const rowHeight = avatar && { minHeight: standardRowHeight };
  const rowStyle: Props['style'] = typeof style === 'function' ? (state) => [rowHeight, style(state)] : [rowHeight, style];
  const accessibilityState = selection
    ? { ...props.accessibilityState, checked: selection.checked, disabled: props.disabled }
    : props.accessibilityState;
  return (
    <ListRow
      leading={avatar ? <Avatar name={name} photo={photo} size={cardLayout.leadingSize}
        radius={card || props.flat ? cardTileRadius : avatarRadius} /> : undefined}
      {...props}
      style={rowStyle}
      accessibilityRole={selection?.role ?? props.accessibilityRole}
      accessibilityState={accessibilityState}
      trailing={selection ? <>{trailing}<SelectionIndicator checked={selection.checked} role={selection.role} /></> : trailing}
    >
      {titleContent ?? <Text accessibilityLabel={title} numberOfLines={1} ellipsizeMode="tail" style={[ui.rowTitle, titleStyle]}>{title}</Text>}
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
