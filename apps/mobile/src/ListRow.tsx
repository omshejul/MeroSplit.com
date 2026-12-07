import { StyleSheet } from 'react-native';
import { useRowDivider } from './rowDividers';
import { useCardRow } from './cardRows';
import React from 'react';
import { View } from 'react-native';
import { Button, useUI } from './ui';

export const standardRowHeight = 64;

type Props = React.ComponentProps<typeof Button> & {
  ref?: React.Ref<React.ComponentRef<typeof View>>;
  divider?: boolean;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  leadingInBody?: boolean;
  bodyStyle?: React.ComponentProps<typeof View>['style'];
};
export default function ListRow({
  leading, trailing, bodyStyle, children, style, onPress, divider, leadingInBody, ref, ...props
}: Props) {
  const { ui } = useUI();
  const inset = useCardRow(!!leading || !!leadingInBody);
  const separated = useRowDivider(divider);
  const border = { borderBottomWidth: !inset && separated ? StyleSheet.hairlineWidth : 0 };
  const content = (
    <>
      {leading}
      <View style={[ui.rowBody, bodyStyle]}>{children}</View>
      {trailing}
      {inset && separated && <View pointerEvents="none" style={{
        position: 'absolute', bottom: 0, left: inset.paddingLeft, right: inset.paddingRight,
        height: StyleSheet.hairlineWidth, backgroundColor: ui.row.borderBottomColor,
      }} />}
    </>
  );
  return onPress ? (
    <Button
      {...props}
      ref={ref}
      layout="bare"
      onPress={onPress}
      style={(state) => [ui.row, typeof style === 'function' ? style(state) : style, inset, border]}
    >
      {content}
    </Button>
  ) : (
    <View {...props} ref={ref} style={[ui.row, typeof style !== 'function' && style, inset, border]}>
      {content}
    </View>
  );
}
