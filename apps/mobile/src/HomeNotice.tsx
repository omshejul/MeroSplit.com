import React from 'react';
import { StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { buttonHeights } from './Button';
import { concentricRadius } from './theme';
import { Card } from './Card';
import { IconButton } from './IconButton';
import ListRow from './ListRow';
import { IconBadge, useUI } from './ui';

const innerRadius = buttonHeights.regular / 2;
const actionInset = 10;
const iconInset = 14;
const iconRadius = concentricRadius(concentricRadius(innerRadius, -actionInset), iconInset);

export default function HomeNotice({
  children,
  onDismiss,
}: {
  children: React.ReactNode;
  onDismiss?: () => void;
}) {
  const { ui } = useUI();
  return (
    <Card insetSurface={{ innerRadius, inset: actionInset }} style={styles.invitation}>
      <ListRow
        style={styles.row}
        leading={<IconBadge name="mail" size={22} diameter={36} radius={iconRadius} />}
        trailing={onDismiss && <IconButton icon="close" accessibilityLabel="Dismiss invitation notice" onPress={onDismiss} />}
      >
        <Text style={ui.rowSub} accessibilityLiveRegion="polite">
          {children}
        </Text>
      </ListRow>
    </Card>
  );
}

const styles = StyleSheet.create({ invitation: { marginBottom: 12, paddingLeft: iconInset }, row: { paddingHorizontal: 0, minHeight: buttonHeights.regular } });
