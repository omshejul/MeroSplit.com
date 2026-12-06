import React from 'react';
import { StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { Card } from './Card';
import { IconButton } from './IconButton';
import ListRow from './ListRow';
import { IconBadge, useUI } from './ui';

export default function HomeNotice({
  children,
  onDismiss,
}: {
  children: React.ReactNode;
  onDismiss?: () => void;
}) {
  const { ui } = useUI();
  return (
    <Card insetSurface={{ innerRadius: 22, inset: 10 }} style={styles.invitation}>
      <ListRow
        style={styles.row}
        leading={<IconBadge name="mail" size={22} diameter={36} radius={18} />}
        trailing={onDismiss && <IconButton icon="close" accessibilityLabel="Dismiss invitation notice" onPress={onDismiss} />}
      >
        <Text style={ui.rowSub} accessibilityLiveRegion="polite">
          {children}
        </Text>
      </ListRow>
    </Card>
  );
}

const styles = StyleSheet.create({ invitation: { marginBottom: 12, paddingLeft: 14 }, row: { paddingHorizontal: 0, minHeight: 44 } });
