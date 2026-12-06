import React, { createContext, useContext } from 'react';
import { StyleSheet, View } from 'react-native';
import ScrollView from './KeyboardScrollView';
import { Dialog as PaperDialog, Text } from 'react-native-paper';
import RowGroup from './RowGroup';
import { Button, Icon, useUI, type IconName } from './ui';

export const DialogContext = createContext<{ close?: () => void; titleId?: string }>({});

function Title({ children, icon, style, ...props }: Omit<React.ComponentProps<typeof PaperDialog.Title>, 'ref'> & { icon?: IconName }) {
  const { ui, palette } = useUI(), { close, titleId } = useContext(DialogContext);
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
    {icon && <Icon name={icon} size={20} color={palette.muted} />}
    <Text {...props} nativeID={titleId} accessibilityRole="header" style={[ui.section, { flex: 1, fontSize: 18 }, style]}>{children}</Text>
    <Button kind="text" iconOnly icon="close" accessibilityLabel="Close dialog" disabled={!close} onPress={close} style={{ width: 44, height: 44, minWidth: 44 }} />
  </View>;
}

function Actions({ style, ...props }: React.ComponentProps<typeof PaperDialog.Actions>) {
  const { palette } = useUI();
  return <PaperDialog.Actions {...props} style={[{ paddingHorizontal: 20, paddingVertical: 12, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.line }, style]} />;
}

export const Dialog = { Title, Content: PaperDialog.Content, Actions, ScrollArea: PaperDialog.ScrollArea };

export function DialogScrollBody({ maxHeight = 520, gap = 12, paddingVertical = 12, paddingHorizontal = 20, fixedHeight, children }: {
  maxHeight?: number; gap?: number; paddingVertical?: number; paddingHorizontal?: number; fixedHeight?: boolean; children: React.ReactNode;
}) {
  return <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 1, maxHeight, height: fixedHeight ? maxHeight : undefined }}
    contentContainerStyle={{ paddingVertical, paddingHorizontal }}><RowGroup style={{ gap }}>{children}</RowGroup></ScrollView>;
}

export function CancelDialogActions({ disabled, onCancel, children, cancelTitle = 'Cancel' }: {
  cancelTitle?: string; disabled: boolean; onCancel: () => void; children?: React.ReactNode;
}) {
  return <Dialog.Actions><Button title={cancelTitle} kind="text" icon="close" disabled={disabled} onPress={onCancel} />{children}</Dialog.Actions>;
}

export function CloseDialogActions({ onClose, title = 'Done', ...button }: Omit<React.ComponentProps<typeof Button>, 'onPress'> & { onClose: () => void }) {
  return <Dialog.Actions><Button title={title} {...button} onPress={onClose} /></Dialog.Actions>;
}
