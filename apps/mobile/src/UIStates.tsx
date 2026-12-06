import React from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from 'react-native-paper';
import { Button, ErrorText, useUI } from './ui';
import LoadingSpinner from './LoadingSpinner';
import { pageGutter } from './pageLayout';

type ViewStyle = React.ComponentProps<typeof View>['style'];
export function NoticeBanner({ tone, style, ...props }: React.ComponentProps<typeof Text> & { tone?: 'success' | 'warning' | 'error' }) {
  const { ui } = useUI();
  return (
    <Text
      accessibilityLiveRegion="polite"
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      {...props}
      style={[ui.notice, tone && ui[tone], style]}
    />
  );
}
// Long feedback can scroll without taking over the form.
export function StatusSlot({ message, error = false, lines = 2 }: { message?: string; error?: boolean; lines?: number }) {
  const { ui } = useUI(),
    { fontScale } = useWindowDimensions();
  if (!message) return null;
  return (
    <ScrollView
      style={[styles.status, { maxHeight: Math.ceil(ui.error.lineHeight * fontScale * lines) }]}
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
    >
      {error ? (
        <ErrorText live>{message}</ErrorText>
      ) : (
        <Text style={ui.caption} accessibilityLiveRegion="polite">
          {message}
        </Text>
      )}
    </ScrollView>
  );
}
export function ErrorState({
  error,
  onRetry,
  retryLabel = 'Try again',
  retryKind = 'text',
  disabled = false,
  retryAccessibilityLabel,
  style,
}: {
  error: string;
  onRetry?: () => void;
  retryLabel?: string;
  retryKind?: 'text' | 'tonal';
  retryAccessibilityLabel?: string;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.error, style]}>
      <ErrorText live>{error}</ErrorText>
      {onRetry && (
        <Button
          title={retryLabel}
          accessibilityLabel={retryAccessibilityLabel ?? retryLabel}
          kind={retryKind}
          size="regular"
          disabled={disabled}
          onPress={onRetry}
        />
      )}
    </View>
  );
}
export function EmptyState({ message, illustration, style }: { message: string; illustration?: React.ReactNode; style?: ViewStyle }) {
  const { ui } = useUI();
  return (
    <View style={[styles.empty, style]}>
      {illustration}
      <Text style={ui.caption}>{message}</Text>
    </View>
  );
}
export function LoadingState({ label, spinner = false, style }: { label: string; spinner?: boolean; style?: ViewStyle }) {
  const { ui } = useUI();
  return (
    <View style={[styles.loading, style]}>
      {spinner && <LoadingSpinner visible label={label} />}
      <Text accessibilityLiveRegion="polite" style={ui.caption}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  status: { flexGrow: 0, flexShrink: 1 },
  error: { gap: 12 },
  empty: { gap: 10, paddingVertical: pageGutter },
  loading: { gap: 8 },
});
