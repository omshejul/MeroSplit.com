import React, { useId, useState } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';
import { ErrorText } from './ErrorText';
import FieldLabel from './FieldLabel';
import KeyboardInput from './KeyboardInput';
import { radii, useUI } from './ui';

const notesMinHeight = 104;

export type TextFieldProps = React.ComponentPropsWithRef<typeof KeyboardInput> & {
  label: string;
  error?: string;
  helper?: string;
  frameStyle?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  left?: React.ReactNode;
  right?: React.ReactNode;
  hideLabel?: boolean;
  centerPlaceholder?: boolean;
  compactMultiline?: boolean;
  size?: 'standard' | 'compact';
};

export type FieldInput = React.ComponentRef<typeof KeyboardInput>;

export function TextField({
  label,
  error,
  helper,
  style,
  containerStyle,
  frameStyle,
  left,
  right,
  hideLabel,
  centerPlaceholder,
  placeholderTextColor,
  multiline,
  compactMultiline,
  size = 'standard',
  keyboardType = 'default',
  onFocus,
  onBlur,
  ...input
}: TextFieldProps) {
  const { palette, ui, inputColors } = useUI();
  const [focused, setFocused] = useState(false);
  const id = useId(),
    nativeID = input.nativeID ?? id,
    feedbackId = `${nativeID}-feedback`;
  const feedback = error || helper;
  const hasAccessories = right !== undefined || left !== undefined;
  const fullMultiline = multiline && !compactMultiline;
  const compact = !multiline && size === 'compact';
  // UIKit can keep a stale placeholder position after the neighboring Amount field autofocuses.
  const centeredPlaceholder = centerPlaceholder && Platform.OS === 'ios' && !multiline && !hasAccessories && !!input.placeholder;
  const placeholderColor = placeholderTextColor ?? palette.muted;
  const { paddingHorizontal: fieldHorizontalPadding, paddingVertical: _vertical, ...filledField } = ui.field;
  const frame = [
    fullMultiline ? [filledField, styles.multiline] : ui.field,
    compact && styles.compact,
    { borderColor: error ? palette.negative : focused ? palette.accent : 'transparent' },
  ];
  const field = (
    <KeyboardInput
      {...inputColors}
      accessibilityLabel={label}
      placeholderTextColor={centeredPlaceholder ? 'transparent' : placeholderColor}
      keyboardType={keyboardType}
      {...input}
      nativeID={nativeID}
      multiline={multiline}
      aria-invalid={error ? true : undefined}
      aria-describedby={feedback ? feedbackId : undefined}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      style={[
        hasAccessories ? [ui.field, styles.inner, compact && styles.compactInner] : frame,
        !fullMultiline && styles.singleLine,
        Platform.OS === 'web' && styles.web,
        style,
      ]}
    />
  );

  return (
    <View style={containerStyle}>
      {!hideLabel && (
        <FieldLabel nativeID={nativeID}>
          {label}
        </FieldLabel>
      )}
      {hasAccessories ? (
        <View {...(Platform.OS === 'web' ? { dataSet: { focusOnFrame: '' } } : {})} style={[frame, styles.row, frameStyle]}>
          {left}
          {field}
          {right}
        </View>
      ) : centeredPlaceholder ? (
        <View>
          {field}
          {input.value === '' && (
            <View
              pointerEvents="none"
              aria-hidden
              style={[StyleSheet.absoluteFill, styles.placeholder, { paddingHorizontal: fieldHorizontalPadding + ui.field.borderWidth }]}
            >
              <Text
                numberOfLines={1}
                style={{ fontFamily: ui.field.fontFamily, fontSize: ui.field.fontSize, color: placeholderColor }}
              >
                {input.placeholder}
              </Text>
            </View>
          )}
        </View>
      ) : field}
      <ErrorText live nativeID={error ? feedbackId : undefined} style={styles.feedback}>
        {error}
      </ErrorText>
      {!error && !!helper && (
        <Text nativeID={feedbackId} style={[ui.caption, styles.feedback]}>
          {helper}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  singleLine: { textAlignVertical: 'center' },
  multiline: { minHeight: notesMinHeight, borderRadius: radii.multiline, padding: 16, textAlignVertical: 'top' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 },
  inner: { flex: 1, minWidth: 0, minHeight: 48, borderWidth: 0, paddingHorizontal: 6, backgroundColor: 'transparent' },
  compact: { height: 44, minHeight: 44, paddingHorizontal: 12 },
  compactInner: { height: 40, minHeight: 40, paddingHorizontal: 0 },
  placeholder: { justifyContent: 'center' },
  web: { outlineWidth: 0 },
  feedback: { marginTop: 4 },
});
