import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import AppLogo from './AppLogo';
import { fitWebLabel } from './fitWebLabel';
import { Chip } from './Chip';
import { pageGutter, pageWidthStyle } from './pageLayout';
import { mobileText } from './theme';
import { IconAction, IconButton, SectionHeading } from './ui';

type Props = React.PropsWithChildren<{
  title: string;
  context?: string;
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
  const fitTitle = (element: unknown) => {
    if (Platform.OS === 'web' && titleLines === 1) {
      fitWebLabel((element as HTMLElement | null)?.firstElementChild, mobileText.screenTitle.fontSize);
    }
  };
  const heading = showTitle && (
    <SectionHeading
      level={1}
      spacing="none"
      ellipsizeMode="tail"
      numberOfLines={titleLines || undefined}
      accessibilityLabel={title}
      adjustsFontSizeToFit={titleLines === 1}
      minimumFontScale={0.85}
      style={styles.title}
    >
      {title}
    </SectionHeading>
  );
  const row = (
    <View
      role={context ? undefined : 'banner'}
      accessibilityState={context ? undefined : { busy }}
      style={[!context && styles.banner, styles.header]}
    >
      {brand && <AppLogo />}
      {back}
      <View
        ref={fitTitle}
        onLayout={({ nativeEvent }) => fitTitle('target' in nativeEvent ? nativeEvent.target : null)}
        style={[styles.titleArea, onBack && styles.backTitle]}
      >
        {heading}
      </View>
      {status}
      {children}
      {onFeedback && <IconAction name="feedback" label="Feedback" onPress={onFeedback} />}
      {onProfile && <IconButton icon="me" accessibilityLabel="Profile" onPress={onProfile} />}
    </View>
  );
  if (context) return (
    <View role="banner" accessibilityState={{ busy }} style={styles.banner}>
      {row}
      <Chip label={context} style={[styles.context, onBack && styles.backContext]} />
    </View>
  );
  return row;
}

const styles = StyleSheet.create({
  banner: pageWidthStyle,
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 56,
    paddingHorizontal: pageGutter,
    paddingTop: 4,
    paddingBottom: 8,
  },
  titleArea: { flex: 1, minWidth: 0, overflow: 'hidden', justifyContent: 'center' },
  backTitle: { marginLeft: 4 },
  title: { ...mobileText.screenTitle, textAlign: 'left' },
  context: { alignSelf: 'flex-start', marginLeft: pageGutter, marginRight: pageGutter, marginBottom: 8 },
  backContext: { marginLeft: pageGutter + 56 },
});
