import React from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from 'react-native-paper';
import { Card } from './Card';
import { Button, ErrorText, useUI } from './ui';
import LoadingSpinner from './LoadingSpinner';
import { balanceRow, cardLayout, dialogLayout } from './theme';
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
export function StatusSlot({ message, error = false, lines = 2, reserve = false }: {
  message?: string; error?: boolean; lines?: number; reserve?: boolean;
}) {
  const { ui } = useUI(),
    { fontScale } = useWindowDimensions();
  if (!message && !reserve) return null;
  const height = Math.ceil(ui.error.lineHeight * fontScale * lines);
  if (!message) return <View style={{ height }} />;
  return (
    <ScrollView
      style={[styles.status, reserve ? { height, flexShrink: 0 } : { maxHeight: height }]}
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
  disabled = false,
  retryAccessibilityLabel,
  style,
}: {
  error: string;
  onRetry?: () => void;
  retryLabel?: string;
  retryAccessibilityLabel?: string;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const { palette } = useUI();
  const card = (
    <Card insetSurface={{ innerRadius: balanceRow.actionRadius, inset: balanceRow.actionInset }}
      style={[styles.error, { backgroundColor: palette.negativeSoft }]}>
      <View style={[styles.errorCopy, !onRetry && styles.errorCopyBottom]}>
        <ErrorText live>{error}</ErrorText>
      </View>
      {onRetry && (
        <Button
          title={retryLabel}
          accessibilityLabel={retryAccessibilityLabel ?? retryLabel}
          kind="tonal"
          size="regular"
          disabled={disabled}
          onPress={onRetry}
        />
      )}
    </Card>
  );
  return style ? <View style={style}>{card}</View> : card;
}
export function EmptyState({ message, illustration, style, prominent }: {
  message: string; illustration?: React.ReactNode; style?: ViewStyle; prominent?: boolean;
}) {
  const { ui } = useUI();
  return (
    <View style={[styles.empty, style]}>
      {illustration}
      <Text style={prominent ? [ui.numeric, styles.prominent] : ui.caption}>{message}</Text>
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
  error: { gap: dialogLayout.actionGap },
  errorCopy: { marginHorizontal: cardLayout.textInset - balanceRow.actionInset, paddingTop: cardLayout.textInset - balanceRow.actionInset },
  errorCopyBottom: { paddingBottom: cardLayout.textInset - balanceRow.actionInset },
  empty: { gap: 10, paddingVertical: pageGutter },
  prominent: { fontWeight: '700' },
  loading: { gap: 8 },
});
