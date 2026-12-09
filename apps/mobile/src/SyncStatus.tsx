import React, { useState } from 'react';
import { I18nManager, useWindowDimensions, View } from 'react-native';
import { Text } from 'react-native-paper';
import { PopoverMenu } from './PopoverMenu';
import { pageGutter } from './pageLayout';
import type { Command } from './types';
import { syncStatus } from './syncState';
import { Button, Icon, useUI } from './ui';

const syncMenuWidth = 288;

export default function SyncStatus(props: { commands: Command[]; pendingFiles: number; confirmedAt: string | null; durable: boolean; syncing: boolean;
  problem: boolean; online?: boolean; reviewRequired?: boolean; updatesAvailable?: boolean; onShowUpdates?: () => void; onRetry?: () => void;
  onPress: () => void }) {
  const { ui, palette } = useUI(), status = syncStatus(props), [open, setOpen] = useState(false);
  const { width } = useWindowDimensions();
  const updates = props.updatesAvailable && ['Synced', 'Online'].includes(status.label);
  const label = updates ? 'Updates available' : status.label;
  const color = updates ? palette.accent : ['Synced', 'Online'].includes(status.label) ? palette.positive : status.label === 'Needs attention' ?
    palette.warning : palette.muted;
  const icon = updates ? 'info' : ['Synced', 'Online'].includes(status.label) ? 'check' : status.label === 'Needs attention' ? 'info' :
    status.label === 'Offline' ? 'offline' : 'history';
  const buttonSize = { width: 44, height: 44 } as const;
  const show = props.updatesAvailable || !['Synced', 'Online', 'Syncing'].includes(status.label);
  if (!show) return <View aria-hidden style={buttonSize} />;
  // The home header can have two more actions to the right of the anchor.
  const narrow = width < syncMenuWidth + pageGutter * 2 + buttonSize.width * 2;
  return <PopoverMenu dismissLabel="Done" visible={open} onDismiss={() => setOpen(false)} width={Math.min(syncMenuWidth, width - pageGutter * 2)}
    style={narrow ? { [I18nManager.getConstants().isRTL ? 'right' : 'left']: pageGutter } : undefined} anchor={
    <Button
        layout="bare"
        accessibilityRole="button"
        accessibilityLabel={`Sync status: ${label}`}
        accessibilityHint="Show sync details"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(value => !value)}
        style={{ ...buttonSize, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={22} color={color} />
    </Button>
  }>
    <View accessibilityLabel="Sync details" style={{ gap: 8, padding: 12 }}>
      <Text accessibilityRole="header" aria-level={2} style={ui.rowTitle}>{label}</Text>
      <Text style={ui.body}>{updates ? 'New changes are available.' : status.detail}</Text>
      {props.updatesAvailable && <Button title="Show updates" kind="tonal" onPress={() => { setOpen(false); props.onShowUpdates?.(); }} />}
      {props.commands.length > 0 && <Button title="View saved changes" kind="tonal" onPress={() => { setOpen(false); props.onPress(); }} />}
      {!!props.pendingFiles && props.onRetry && <Button title="Retry uploads" kind="tonal" disabled={props.syncing || props.online === false}
        onPress={() => { setOpen(false); props.onRetry?.(); }} />}
    </View>
  </PopoverMenu>;
}
