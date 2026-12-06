import React from 'react';
import { StyleSheet, View } from 'react-native';
import AppLogo from './AppLogo';
import { Chip } from './Chip';
import { pageGutter, pageWidthStyle } from './pageLayout';
import { IconAction, IconButton, SectionHeading } from './ui';

type Props = React.PropsWithChildren<{
  title: string;
  context?: string;
  centered?: boolean;
  showTitle?: boolean;
  titleLines?: number;
  brand?: boolean;
  busy?: boolean;
  onBack?: () => void;
  onProfile?: () => void;
  onFeedback?: () => void;
  status?: React.ReactNode;
}>;

export function ScreenHeader({
  title,
  context,
  centered = false,
  showTitle = true,
  titleLines = 1,
  brand = false,
  busy,
  onBack,
  onProfile,
  onFeedback,
  children,
  status,
}: Props) {
  const back = onBack && <IconAction name="back" label="Back" onPress={onBack} />;
  const heading = showTitle && (
    <SectionHeading level={1} numberOfLines={titleLines || undefined} accessibilityLabel={title} style={centered ? styles.centeredTitle : styles.title}>
      {title}
    </SectionHeading>
  );
  if (centered)
    return (
      <View role="banner" accessibilityState={{ busy }} style={[styles.header, styles.centered]}>
        <View style={styles.titleRow}>
          <View style={styles.headerSide}>{back}</View>
          <View style={styles.titleArea}>{heading}</View>
          <View style={styles.headerSide}>{status}</View>
        </View>
        {!!context && <Chip label={context} style={styles.context} />}
      </View>
    );

  return (
    <View role="banner" accessibilityState={{ busy }} style={styles.header}>
      {brand && <AppLogo />}
      {back}
      <View style={styles.titleArea}>{heading}</View>
      {status}
      {children}
      {onFeedback && <IconAction name="feedback" label="Feedback" onPress={onFeedback} />}
      {onProfile && <IconButton icon="me" accessibilityLabel="Profile" onPress={onProfile} />}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    ...pageWidthStyle,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 56,
    paddingHorizontal: pageGutter,
    paddingTop: 4,
    paddingBottom: 8,
  },
  centered: { flexDirection: 'column', alignItems: 'stretch', gap: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerSide: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  titleArea: { flex: 1, minWidth: 0, overflow: 'hidden', justifyContent: 'center' },
  title: { fontSize: 24, lineHeight: 30 },
  centeredTitle: { textAlign: 'center' },
  context: { alignSelf: 'center', marginHorizontal: 52 },
});
