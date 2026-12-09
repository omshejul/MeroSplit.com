import { StyleSheet } from 'react-native';
import { useRowDivider } from './rowDividers';
import { useCardRow } from './cardRows';
import React from 'react';
import { cardLayout, cardTextStart, cardTileRadius } from './theme';
import { pageGutter } from './pageLayout';
import { View } from 'react-native';
import { Button, useUI } from './ui';

export const standardRowHeight = cardLayout.rowHeight;

type Props = React.ComponentProps<typeof Button> & {
  ref?: React.Ref<React.ComponentRef<typeof View>>;
  divider?: boolean;
  flat?: boolean;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  leadingInBody?: boolean;
  tileLeading?: boolean;
  bodyStyle?: React.ComponentProps<typeof View>['style'];
};
export default function ListRow({
  leading, trailing, bodyStyle, children, style, onPress, divider, flat, leadingInBody, tileLeading, ref, focusRingInset, ...props
}: Props) {
  const { ui, palette } = useUI();
  const hasLeading = !!leading || !!leadingInBody;
  const card = useCardRow(hasLeading);
  const inset = card?.style, listed = card?.listed;
  const listStyle = (listed || flat) && { minHeight: standardRowHeight, paddingVertical: 0, gap: cardLayout.rowGap };
  const separated = useRowDivider(divider);
  const border = { borderBottomWidth: !flat && !inset && separated ? StyleSheet.hairlineWidth : 0 };
  const flatStyle = flat && { marginHorizontal: -pageGutter, paddingHorizontal: pageGutter };
  const content = (
    <>
      {listed && tileLeading && leading ? (
        <View style={[ui.iconBadge, { width: cardLayout.leadingSize, height: cardLayout.leadingSize, borderRadius: cardTileRadius }]}>
          {leading}
        </View>
      ) : leading}
      <View style={[ui.rowBody, bodyStyle]}>{children}</View>
      {trailing}
      {flat && separated ? <View pointerEvents="none" style={{
        position: 'absolute', bottom: 0, left: pageGutter + (hasLeading ? cardLayout.leadingSize + cardLayout.rowGap : 0),
        right: pageGutter, height: StyleSheet.hairlineWidth, backgroundColor: palette.line,
      }} /> : !flat && inset && separated && <View pointerEvents="none" style={{
        position: 'absolute', bottom: 0, left: listed && hasLeading ? cardTextStart : inset.paddingLeft,
        right: listed ? 0 : inset.paddingRight,
        height: StyleSheet.hairlineWidth, backgroundColor: listed ? palette.line : ui.row.borderBottomColor,
      }} />}
    </>
  );
  return onPress ? (
    <Button
      {...props}
      ref={ref}
      layout="bare"
      onPress={onPress}
      focusRingInset={focusRingInset ?? (listed || flat)}
      style={(state) => [
        ui.row, typeof style === 'function' ? style(state) : style, inset, border, listStyle, flatStyle,
        listed && !props.disabled && { opacity: 1, backgroundColor: state.pressed ? palette.softPressed : undefined },
        flat && state.pressed && !props.disabled && { opacity: 1, backgroundColor: palette.softPressed },
      ]}
    >
      {content}
    </Button>
  ) : (
    <View {...props} ref={ref} style={[ui.row, typeof style !== 'function' && style, inset, border, listStyle, flatStyle]}>
      {content}
    </View>
  );
}
