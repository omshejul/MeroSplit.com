import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { cardLayout, dialogLayout } from './theme';
import { Icon, SectionHeading, useUI, type IconName } from './ui';

export const sheetHandle = { width: 36, height: 4 } as const;

export function SheetHeader({
  title,
  icon,
  total,
  count,
  summaryAction,
  webTitle,
}: {
  title: string;
  icon: IconName;
  total?: string;
  count?: number;
  summaryAction?: React.ReactNode;
  webTitle?: React.ReactNode;
}) {
  const { ui } = useUI();
  return (
    <>
      <View style={styles.heading}>
        <Icon name={icon} size={dialogLayout.titleIcon} />
        {webTitle ?? (
          <SectionHeading spacing="none" numberOfLines={1} style={styles.title}>
            {title}
          </SectionHeading>
        )}
      </View>
      {(total || count !== undefined || summaryAction) && (
        <View style={styles.summary}>
          <Text style={[ui.caption, styles.title]} numberOfLines={1}>
            {[total, count === undefined ? '' : `${count} selected`].filter(Boolean).join(' · ')}
          </Text>
          {summaryAction}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: cardLayout.rowGap, minHeight: 44 },
  title: { flex: 1, minWidth: 0 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
