import KeyboardDialog, { CancelDialogActions, DialogScrollBody, Dialog } from './KeyboardDialog';
import { StatusSlot } from './UIStates';

import PaginationFooter from './PaginationFooter';
import ChatLoadingState from './ChatLoadingState';
import BottomSafeArea from './BottomSafeArea';
import { APP_ORIGIN } from './appLinks';
import React, { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Linking, Platform, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ChatMessage } from './billChat';
import ChatControls from './ChatControls';
import ListRow from './ListRow';
import { ConfirmDialog } from './ConfirmDialog';
import { pageGutter, pageWidthStyle } from './pageLayout';
import { ChatComposer } from './ChatComposer';
import { ChatEmptyState } from './ChatEmptyState';
import { ChatMessageRow } from './ChatMessageRow';
import { Button, Icon, IconAction, useUI } from './ui';

import { request } from './api';
import { editRejectedChat } from './billChat';
import { getDatabase } from './native';
import { useBillChat, type BillChatProps } from './useBillChat';

export default function BillChatScreen(props: BillChatProps) {
  const { session, active, online, billTitle, billAmount, onOpenBill } = props;
  const { ui, palette, motion } = useUI();
  const insets = useSafeAreaInsets();
  const [blockTarget, setBlockTarget] = useState<ChatMessage | null>(null);
  const {
    path,
    page,
    work,
    error,
    setError,
    ready,
    sending,
    policy,
    setPolicy,
    working,
    report,
    setReport,
    settings,
    setSettings,
    newMessages,
    setNewMessages,
    denied,
    list,
    viewability,
    onViewable,
    follow,
    forceFollow,
    incoming,
    laidOutMessages,
    draft,
    enabled,
    durable,
    temporaryUnsent,
    messages,
    newestFirst,
    paging,
    current,
    typed,
    retry,
    send,
    control,
    block,
    showNew,
    setPage,
    setWork,
  } = useBillChat(props);
  const Viewport = Platform.OS === 'android' ? KeyboardAvoidingView : View;
  return (
    <Viewport
      role="main"
      {...(Platform.OS === 'android' ? { behavior: 'height' as const, keyboardVerticalOffset: insets.top } : {})}
      style={[pageWidthStyle, { flex: 1 }]}
    >
      <View style={{
        width: '100%',
        flexDirection: 'row',
        paddingHorizontal: pageGutter,
        alignItems: 'center',
        borderBottomColor: palette.line,
        borderBottomWidth: StyleSheet.hairlineWidth,
      }}>
        <ListRow
          divider={false}
          accessibilityLabel={`View bill, ${billTitle ?? 'Bill'}${billAmount ? `, ${billAmount}` : ''}`}
          disabled={!onOpenBill}
          onPress={onOpenBill}
          style={{ flex: 1, minWidth: 0, paddingLeft: 0 }}
          leading={<Icon name="bill" color={palette.muted} />}
          trailing={
            <>
              {billAmount && <Text style={ui.caption}>{billAmount}</Text>}
              {onOpenBill && <Icon name="next" color={palette.muted} />}
            </>
          }
        >
          <Text numberOfLines={2} ellipsizeMode="tail" style={ui.rowTitle}>
            {billTitle ?? 'Bill'}
          </Text>
        </ListRow>
        <IconAction name="settings" label="Chat settings" disabled={!active} onPress={() => setSettings(true)} />
      </View>
      <View style={{ flex: 1 }}>
        <FlatList
          ref={list}
          inverted={newestFirst.length > 0}
          data={newestFirst}
          keyExtractor={(row) => (row.sender_id === session.userId ? `own:${row.client_id}` : row.id)}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: pageGutter, paddingBottom: 12, ...(!newestFirst.length ? { flexGrow: 1 } : {}) }}
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onViewableItemsChanged={onViewable.current}
          viewabilityConfig={viewability.current}
          onScrollBeginDrag={() => {
            forceFollow.current = false;
            follow.current = false;
          }}
          onScroll={(event) => {
            const { contentOffset } = event.nativeEvent;
            const atBottom = contentOffset.y < 80;
            if (atBottom) {
              forceFollow.current = false;
              follow.current = true;
              setNewMessages(false);
              if (incoming.current.length) showNew();
            } else if (!forceFollow.current) follow.current = false;
          }}
          scrollEventThrottle={100}
          onContentSizeChange={(width, height) => {
            if ((follow.current || forceFollow.current) && !paging.loading) {
              forceFollow.current = true;
              list.current?.scrollToOffset({ offset: 0, animated: motion.enabled && laidOutMessages.current });
            }
            if (newestFirst.length) laidOutMessages.current = true;
          }}
          ListFooterComponent={
            messages.length ? <PaginationFooter paging={paging} actionKind="tonal" loadingLabel="Loading…" error="" disabled={!enabled} /> : undefined
          }
          ListEmptyComponent={
            <View style={{ flex: 1 }}>
              {!page && !error && enabled ? (
                <ChatLoadingState />
              ) : (
                page && (
                  <ChatEmptyState disabled={!ready || !active || denied || !page.can_send} showSuggestions={!work.draft} onSuggest={typed} />
                )
              )}
            </View>
          }
          renderItem={({ item, index }) => (
            <ChatMessageRow
              message={item}
              own={item.sender_id === session.userId}
              active={item.pending?.rejected ? active : enabled}
              showDate={
                index === newestFirst.length - 1 ||
                new Date(newestFirst[index + 1].created_at).toDateString() !== new Date(item.created_at).toDateString()
              }
              onReport={(kind) => setReport({ message: item, kind })}
              onBlock={() => setBlockTarget(item)}
              sending={sending === item.client_id}
              online={online}
              onRetry={() => {
                if (item.pending?.rejected)
                  void getDatabase()
                    .then((db) => editRejectedChat(db, session, path, item.client_id))
                    .then((value) => {
                      if (current()) {
                        draft.current = value.draft;
                        setWork(value);
                      }
                    })
                    .catch((cause) => setError(cause.message));
                else void retry(item.client_id);
              }}
            />
          )}
        />
        {newMessages && (
          <Button
            title="New messages"
            kind="tonal"
            onPress={showNew}
            style={{ position: 'absolute', bottom: 8, alignSelf: 'center', backgroundColor: palette.surface }}
          />
        )}
      </View>
      <BottomSafeArea style={{ paddingHorizontal: pageGutter, paddingTop: 8, paddingBottom: 8 }}>
        <StatusSlot reserve
          lines={1}
          error={!!error && !work.pending.some((row) => row.error === error)}
          message={
            error && !work.pending.some((row) => row.error === error)
              ? error
              : denied
                ? 'This conversation is unavailable. Your unsent text is saved.'
                : page && !page.can_send
                  ? 'This conversation is read-only.'
                  : temporaryUnsent
                    ? 'Unsent text lasts only in this tab.'
                    : !online
                      ? durable
                        ? 'Offline. Your draft stays here.'
                        : 'Offline. Retry when connected.'
                      : undefined
          }
        />
        <ChatComposer
          text={work.draft}
          disabled={!ready || !active || denied || page?.can_send === false}
          sendDisabled={!page?.can_send || !!sending}
          onChange={typed}
          onSend={() => void send()}
        />
      </BottomSafeArea>
      <KeyboardDialog visible={policy} onDismiss={() => setPolicy(false)} dismissable={!working}>
        <Dialog.Title aria-level={2}>Before your first message</Dialog.Title>
        <DialogScrollBody>
          <Text style={ui.body}>
            Group members can read this chat. Only people included in this bill get notifications. Keep chat respectful. No harassment, threats,
            illegal or sexual content. You can report messages and block chat users. Agree to send this message.
          </Text>
          <Button title="Read chat policy" kind="tonal" onPress={() => void Linking.openURL(APP_ORIGIN + '/chat-policy')} />
        </DialogScrollBody>
        <CancelDialogActions disabled={working} onCancel={() => setPolicy(false)}>
          <Button
            title="Agree"
            kind="primary"
            disabled={working || !online}
            onPress={() =>
              void control(async () => {
                await request(session, '/me/chat-policy', 'PUT', { version: page?.policy_version ?? 1 });
                if (!current()) return;
                setPage((previous) => (previous ? { ...previous, policy_accepted: true } : previous));
                setPolicy(false);
                await send(true);
              })
            }
          />
        </CancelDialogActions>
      </KeyboardDialog>
      <ChatControls
        key={report?.message.id ?? 'settings'}
        report={report}
        blocked={settings ? (page?.blocked_users ?? []) : null}
        policyUrl={APP_ORIGIN + '/chat-policy'}
        busy={working}
        error={error}
        onClose={() => {
          setReport(null);
          setSettings(false);
        }}
        onReport={(reason) =>
          void control(async () => {
            if (!report) return;
            await request(session, path + '/report', 'POST', { message_id: report.message.id, kind: report.kind, reason });
            if (current()) setReport(null);
          })
        }
        onUnblock={(id) => void control(() => block(id, false))}
      />
      <ConfirmDialog
        visible={!!blockTarget}
        title={`Block ${blockTarget?.sender ?? 'chat user'}?`}
        message="Their messages will be hidden in this chat."
        action="Block chat user"
        disabled={working}
        onCancel={() => setBlockTarget(null)}
        onConfirm={() => {
          if (!blockTarget || !enabled || working) return;
          setBlockTarget(null);
          void control(() => block(blockTarget.sender_id, true));
        }}
      />
    </Viewport>
  );
}
