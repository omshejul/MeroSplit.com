import React, { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Button } from './Button';
import { useDialogScrollEdge } from './dialogScrollEdge';
import { dialogLayout } from './theme';
import { useUI } from './ui';
import { pageGutter } from './pageLayout';

type Props = React.PropsWithChildren<{ style?: StyleProp<ViewStyle> }>;
type Action = React.ReactElement<React.ComponentProps<typeof Button>>;
const gap = dialogLayout.actionGap;
const rowPaddingVertical = dialogLayout.actionGap;
const textButtonPaddingHorizontal = 12;

export default function DialogActions({ children, style }: Props) {
  const { clipped } = useDialogScrollEdge();
  const { palette } = useUI();
  const [available, setAvailable] = useState(0);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const actions = React.Children.toArray(children).filter(React.isValidElement) as Action[];
  const keys = actions.map((action, index) => `${index}:${action.props.title ?? ''}`);
  const measured = keys.every(key => widths[key] !== undefined);
  const required = keys.reduce((sum, key) => sum + (widths[key] ?? 0), Math.max(0, keys.length - 1) * gap);
  const stack = available > 0 && measured && required > available;

  function fit(action: Action, fullWidth: boolean) {
    const original = action.props.style;
    return React.cloneElement(action, {
      numberOfLines: undefined,
      style: state => {
        const { width, maxWidth: _maxWidth, ...appearance } = StyleSheet.flatten(typeof original === 'function' ? original(state) : original) ?? {};
        return [
          appearance,
          action.props.kind === 'text' && { paddingHorizontal: textButtonPaddingHorizontal },
          { flexShrink: 0, minWidth: action.props.kind === 'text' ? 0 : typeof width === 'number' ? width : appearance.minWidth,
            width: fullWidth ? '100%' : undefined },
        ];
      },
    });
  }

  return (
    <View style={[{ paddingHorizontal: pageGutter, paddingVertical: rowPaddingVertical }, style]}>
      {clipped && <View pointerEvents="none" style={[styles.divider, { backgroundColor: palette.outline }]} />}
      <View onLayout={event => setAvailable(event.nativeEvent.layout.width)}>
        {/* Measure at natural width so font scaling and translated labels use the actual button footprint. */}
        <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          pointerEvents="none" style={styles.hidden}>
          <View style={styles.measure}>
            {actions.map((action, index) => (
              <View key={keys[index]} style={{ flexShrink: 0 }} onLayout={event => {
                const key = keys[index], width = event.nativeEvent.layout.width;
                setWidths(previous => previous[key] === width ? previous : { ...previous, [key]: width });
              }}>
                {fit(React.cloneElement(action, { disabled: true, tabIndex: -1, nativeID: undefined, testID: undefined }), false)}
              </View>
            ))}
          </View>
        </View>
        <View style={{ flexDirection: stack ? 'column' : 'row', justifyContent: 'flex-end', gap }}>
          {(stack ? [...actions].reverse() : actions).map(action => fit(action, stack))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  divider: { position: 'absolute', top: 0, left: 0, right: 0, height: StyleSheet.hairlineWidth },
  hidden: { position: 'absolute', width: 0, height: 0, overflow: 'hidden' },
  measure: { width: 4096, flexDirection: 'row' },
});
