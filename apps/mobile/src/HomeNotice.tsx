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
    <Card style={styles.invitation}>
      <ListRow
        leading={<IconBadge name="mail" size={24} />}
        trailing={onDismiss && <IconButton icon="close" accessibilityLabel="Dismiss invitation notice" onPress={onDismiss} />}
      >
        <Text style={ui.rowSub} accessibilityLiveRegion="polite">
          {children}
        </Text>
      </ListRow>
    </Card>
  );
}

const styles = StyleSheet.create({ invitation: { marginBottom: 12 } });
