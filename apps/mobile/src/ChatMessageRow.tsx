import { chatBubble } from './theme';
import React, { useRef } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from 'react-native-paper';
import type { ChatDisplayMessage } from './billChat';
import { ChatMenu } from './ChatControls';
import MotionReveal from './MotionReveal';
import { buttonHeights } from './Button';
import { Avatar, Button, Icon, useUI } from './ui';

function ChatMessageArrival({
  pending,
  children,
  style,
}: {
  pending: boolean;
  children: React.ReactNode;
  style: import('react-native').StyleProp<import('react-native').ViewStyle>;
}) {
  const animate = useRef(pending).current,
    Surface = animate ? MotionReveal : View;
  return <Surface style={style}>{children}</Surface>;
}
export function ChatMessageRow({
  message,
  own,
  showDate,
  active,
  onReport,
  onBlock,
  sending = false,
  online = true,
  onRetry,
}: {
  message: ChatDisplayMessage;
  own: boolean;
  showDate: boolean;
  active: boolean;
  sending?: boolean;
  online?: boolean;
  onRetry?: () => void;
  onReport: (kind: 'message' | 'user') => void;
  onBlock: () => void;
}) {
  const { ui, palette } = useUI(),
    date = new Date(message.created_at),
    pending = message.pending;
  const failed = !!pending?.error && !sending && (online || !!pending.rejected),
    waiting = !!pending && !sending;
  const status = !pending
    ? 'Sent'
    : sending
      ? 'Sending…'
      : pending.rejected
        ? 'Not sent'
        : !online
          ? 'Waiting for connection'
          : failed
            ? 'Not confirmed'
            : 'Waiting to send';
  return (
    <ChatMessageArrival pending={!!pending} style={{ gap: 4, paddingVertical: 8 }}>
      {showDate && Number.isFinite(date.getTime()) && (
        <Text style={[ui.caption, { textAlign: 'center', paddingVertical: 12 }]}>
          {date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
        </Text>
      )}
      <View
        style={{
          flexDirection: 'row',
          justifyContent: own ? 'flex-end' : 'flex-start',
          alignItems: 'flex-end',
          gap: 6,
        }}
      >
        {!own && <Avatar name={message.sender} size={32} />}
        <View style={{ maxWidth: '78%', flexShrink: 1, gap: 5 }}>
          {!own && <Text style={ui.caption}>{message.sender}</Text>}
          <View
            style={{
              alignSelf: own ? 'flex-end' : 'flex-start',
              maxWidth: '100%',
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: chatBubble.radius,
              borderBottomRightRadius: own ? chatBubble.tailRadius : chatBubble.radius,
              borderBottomLeftRadius: own ? chatBubble.radius : chatBubble.tailRadius,
              backgroundColor: own ? palette.accent : palette.soft,
            }}
          >
            <Text selectable style={[ui.body, own && { color: palette.onAccent }]}>
              {message.text}
            </Text>
          </View>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: own ? 'flex-end' : 'flex-start',
              alignItems: 'center',
              flexWrap: 'nowrap',
              gap: 5,
              minHeight: own ? buttonHeights.small : ui.micro?.lineHeight,
            }}
          >
            {Number.isFinite(date.getTime()) && (
              <Text style={ui.micro}>
                {date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
              </Text>
            )}
            {own && (
              <View
                accessible
                accessibilityLabel={status}
                accessibilityHint={failed ? pending?.error : undefined}
                accessibilityLiveRegion="polite"
              >
                <Icon
                  name={pending ? (failed ? 'info' : 'history') : 'check'}
                  size={14}
                  color={failed ? palette.error : palette.muted}
                />
              </View>
            )}
            {failed && pending?.rejected && pending.error ? (
              <ScrollView horizontal nestedScrollEnabled style={{ flexShrink: 1, flexGrow: 0 }} showsHorizontalScrollIndicator={false}>
                <Text accessibilityRole="alert" numberOfLines={1} style={[ui.micro, { color: palette.error }]}>{pending.error}</Text>
              </ScrollView>
            ) : pending && (failed || waiting) && (
              <Text style={[ui.micro, { flexShrink: 1, color: failed ? palette.error : palette.muted }]} numberOfLines={1}>
                {status}
              </Text>
            )}
            {pending && !sending && failed && (
              <Button
                title={pending.rejected ? 'Edit message' : 'Retry'}
                kind="tonal"
                disabled={!active || (!pending.rejected && !online)}
                onPress={onRetry}
                hitSlop={6}
                size="small"
                numberOfLines={1}
              />
            )}
          </View>
        </View>
        {!own && <ChatMenu own={own} disabled={!active} onReport={onReport} onBlock={onBlock} />}
      </View>
    </ChatMessageArrival>
  );
}
