import { StyleSheet } from 'react-native';
import { useRowDivider } from './rowDividers';
import React from 'react';
import { View } from 'react-native';
import { Button, useUI } from './ui';

export const standardRowHeight = 64;

type Props = React.ComponentProps<typeof Button> & {
  ref?: React.Ref<React.ComponentRef<typeof View>>;
  divider?: boolean;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  bodyStyle?: React.ComponentProps<typeof View>['style'];
};
export default function ListRow({ leading, trailing, bodyStyle, children, style, onPress, divider, ref, ...props }: Props) {
  const { ui } = useUI();
  const border = { borderBottomWidth: useRowDivider(divider) ? StyleSheet.hairlineWidth : 0 };
  const content = (
    <>
      {leading}
      <View style={[ui.rowBody, bodyStyle]}>{children}</View>
      {trailing}
    </>
  );
  return onPress ? (
    <Button
      {...props}
      ref={ref}
      layout="bare"
      onPress={onPress}
      style={(state) => [ui.row, typeof style === 'function' ? style(state) : style, border]}
    >
      {content}
    </Button>
  ) : (
    <View {...props} ref={ref} style={[ui.row, typeof style !== 'function' && style, border]}>
      {content}
    </View>
  );
}
