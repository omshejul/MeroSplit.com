import { useLoading } from './LoadingOverlay';
import { EmptyState, LoadingState } from './UIStates';
import KeyboardDialog, { CloseDialogActions, Dialog, DialogScrollBody } from './KeyboardDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { assistantConnectionPadding, cardLayout } from './theme';
import { Card } from './Card';
import { APP_ORIGIN } from './appLinks';
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { request } from './api';
import { copyText } from './clipboard';
import type { Session } from './types';
import { Button, ErrorText, Icon, SectionHeading, SettingsRow, useUI } from './ui';

const connectLabel = 'Connect MCP'; // Never change this copy: the web setup pages tell people to open "Me → Connect MCP".
const copyError = 'Could not copy the prompt. Tap Done and check your clipboard.';

type Connection = { id: string; client_name: string };
export default function MCPSettings({
  session,
  busy,
  onBusyChange,
}: {
  session: Session;
  busy: boolean;
  onBusyChange: (value: boolean) => void;
}) {
  const { ui, palette } = useUI();
  const [open, setOpen] = useState(false),
    [connections, setConnections] = useState<Connection[] | null>(null),
    [error, setError] = useState('');
  const [loading, setLoading] = useState(false),
    [working, setWorking] = useState(false);
  const [disconnecting, setDisconnecting] = useState<Connection | null>(null);
  const [copied, setCopied] = useState(false);
  const row = useRef<React.ComponentRef<typeof View>>(null),
    mounted = useRef(true),
    inFlight = useRef(false),
    revision = useRef(0);
  const disabled = busy || working;
  useLoading(open && (working || (loading && connections === null)));
  const setup = `${APP_ORIGIN}/mcp/setup`;
  const prompt = `Connect MeroSplit to this client using the instructions at ${setup}, then verify with get_account_context.`;
  useEffect(() => {
    mounted.current = true;
    ++revision.current;
    setOpen(false);
    setConnections(null);
    setError('');
    setLoading(false);
    setCopied(false);
    setDisconnecting(null);
    return () => {
      mounted.current = false;
      ++revision.current;
    };
  }, [session.token, session.baseUrl]);
  async function load() {
    const current = ++revision.current;
    setLoading(true);
    setError('');
    try {
      const value = await request<{ connections: Connection[] }>(session, '/me/mcp');
      if (mounted.current && current === revision.current) setConnections(value.connections);
    } catch {
      if (mounted.current && current === revision.current)
        setError('Could not load connected assistants. Tap Done and reopen.');
    } finally {
      if (mounted.current && current === revision.current) setLoading(false);
    }
  }
  function close() {
    if (disabled || inFlight.current || disconnecting) return;
    setOpen(false);
    requestAnimationFrame(() => row.current?.focus());
  }
  async function copyPrompt() {
    if (disabled || inFlight.current) return;
    const current = revision.current;
    setCopied(false);
    if (error === copyError) setError('');
    try {
      await copyText(prompt);
      if (mounted.current && current === revision.current) setCopied(true);
    } catch {
      if (mounted.current && current === revision.current) setError(copyError);
    }
  }
  async function disconnect(id: string) {
    if (disabled || inFlight.current) return;
    inFlight.current = true;
    const current = ++revision.current;
    setWorking(true);
    setError('');
    onBusyChange(true);
    try {
      await request(session, `/me/mcp/${encodeURIComponent(id)}`, 'DELETE');
      if (mounted.current && current === revision.current) await load();
    } catch {
      if (mounted.current && current === revision.current) setError('Could not disconnect this assistant. Tap Done and check the connection.');
    } finally {
      inFlight.current = false;
      if (mounted.current) setWorking(false);
      onBusyChange(false);
    }
  }
  return (
    <>
      <SettingsRow
        rowRef={row}
        icon="link"
        label={connectLabel}
        disabled={disabled}
        onPress={() => {
          if (!disabled && !inFlight.current) {
            setCopied(false);
            setOpen(true);
            void load();
          }
        }}
      />
      <KeyboardDialog visible={open} dismissable={!disabled && !disconnecting} onDismiss={close}>
        <Dialog.Title aria-level={2}>{connectLabel}</Dialog.Title>
        <DialogScrollBody longList>
          <Text style={ui.caption}>Paste the prompt into your assistant to connect MeroSplit.</Text>
          <Button
            title={copied ? 'Copied' : 'Copy prompt'}
            icon={copied ? 'check' : 'copy'}
            kind="primary"
            size="large"
            accessibilityLiveRegion="polite"
            disabled={disabled}
            onPress={() => void copyPrompt()}
          />
          <SectionHeading level={3}>Connected assistants</SectionHeading>
          {loading && connections === null && <LoadingState label="Loading connections…" />}
          {connections?.map((value) => (
            <Card
              key={value.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: cardLayout.rowGap,
                paddingHorizontal: cardLayout.rowInset,
                paddingVertical: assistantConnectionPadding,
                backgroundColor: palette.soft,
              }}
            >
              <Icon name="software" />
              <View style={{ flex: 1, minWidth: 100, gap: 2 }}>
                <Text numberOfLines={1} ellipsizeMode="tail" style={ui.rowTitle}>{value.client_name}</Text>
                <Text style={ui.caption}>Connected</Text>
              </View>
              <Button
                title="Disconnect"
                size="small"
                accessibilityLabel={`Disconnect ${value.client_name}`}
                kind="destructive"
                disabled={disabled || loading}
                onPress={() => setDisconnecting(value)}
              />
            </Card>
          ))}
          {connections?.length === 0 && <EmptyState message="No assistants connected" />}
          {!!error && <ErrorText live>{error}</ErrorText>}
        </DialogScrollBody>
        <CloseDialogActions disabled={disabled} onClose={close} />
        {disconnecting && (
          <ConfirmDialog
            visible
            title={`Disconnect ${disconnecting.client_name}?`}
            action="Disconnect"
            disabled={disabled}
            onCancel={() => setDisconnecting(null)}
            onConfirm={() => {
              setDisconnecting(null);
              void disconnect(disconnecting.id);
            }}
          />
        )}
      </KeyboardDialog>
    </>
  );
}
