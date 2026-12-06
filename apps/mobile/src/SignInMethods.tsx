import { useLoading } from './LoadingOverlay';
import React, { useState } from 'react';
import { Image, Platform, View } from 'react-native';
import { Text } from 'react-native-paper';
import AppleSignInButton from './AppleSignInButton';
import GoogleSignInButton from './GoogleSignInButton';
import { ProviderSignInError, type GoogleAuthenticate } from './googleSignIn';
import type { Session } from './types';
import type { ProviderConnections } from './useLinkedProviders';
import type { ConnectedProvider } from './linkedProviders';
import { ConfirmDialog } from './ConfirmDialog';
import ListRow from './ListRow';
import RowGroup from './RowGroup';
import NotificationSwitch from './NotificationSwitch';
import { ErrorState, NoticeBanner } from './UIStates';
import { Button, Icon, useUI } from './ui';

function emailDisplay(value: string) {
  if (Platform.OS !== 'web') return value;
  // React Native Web only truncates at the end. Keep the suffix visible beside a shrinking prefix.
  const characters = Array.from(value);
  const middle = Math.ceil(characters.length / 2);
  return (
    <span style={{ display: 'inline-flex', maxWidth: '100%', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{characters.slice(0, middle).join('')}</span>
      <span style={{ display: 'flex', flexShrink: 0, justifyContent: 'flex-end', maxWidth: '50%', overflow: 'hidden' }}>
        {characters.slice(middle).join('')}
      </span>
    </span>
  );
}

function ConnectedProviderRow({
  account,
  leading,
  disabled,
  onDisconnect,
}: {
  account: ConnectedProvider;
  leading: React.ReactNode;
  disabled: boolean;
  onDisconnect: () => void;
}) {
  const { ui } = useUI(),
    name = account.provider === 'google' ? 'Google' : 'Apple';
  return (
    <ListRow
      leading={leading}
      style={{ flexWrap: 'wrap' }}
      bodyStyle={{ flexBasis: 160 }}
      trailing={
        <Button
          title="Disconnect"
          accessibilityLabel={`Disconnect ${name}: ${account.email || account.uid}`}
          kind="text"
          disabled={disabled || !account.can_disconnect}
          onPress={onDisconnect}
        />
      }
    >
      <Text style={ui.body}>{name}</Text>
      <Text selectable numberOfLines={1} ellipsizeMode="middle" style={ui.caption}>
        {emailDisplay(account.email || `${name} ID: ${account.uid}`)}
      </Text>
      {account.email.endsWith('@privaterelay.appleid.com') && <Text style={ui.caption}>Apple private email</Text>}
      {!account.can_disconnect && <Text style={ui.caption}>Verify your email before disconnecting.</Text>}
    </ListRow>
  );
}
export default function SignInMethods({
  session,
  busy,
  connections,
  onGoogle,
  onApple,
}: {
  session: Session;
  busy: boolean;
  connections: ProviderConnections;
  onGoogle: (authenticate: GoogleAuthenticate) => void;
  onApple: (authenticate: GoogleAuthenticate) => void;
}) {
  const { ui, dark } = useUI(),
    linked = connections.connected;
  const [appleError, setAppleError] = useState<Error | null>(null);
  const disabled = busy || connections.working || connections.status !== 'ready';
  useLoading(connections.working || (!connections.connected && connections.status === 'loading'));
  const [disconnecting, setDisconnecting] = useState<ConnectedProvider | null>(null);
  const providerName = disconnecting?.provider === 'google' ? 'Google' : 'Apple';
  return (
    <View style={{ gap: 20 }}>
      {linked && (
        <NotificationSwitch
          immediate={false}
          icon="key"
          label="Auto-link accounts"
          description="Link sign-ins with the same verified email."
          checked={linked.autoLink}
          disabled={disabled}
          onChange={(value) => {
            void connections.setAutoLink(value);
          }}
        />
      )}
      <RowGroup>
        <ListRow leading={<Icon name="mail" />}>
          <Text style={ui.body}>Email</Text>
          <Text selectable numberOfLines={1} ellipsizeMode="middle" style={ui.caption}>
            {emailDisplay(session.email)}
          </Text>
        </ListRow>
        {linked?.accounts.map((account) => (
          <ConnectedProviderRow
            key={account.id}
            account={account}
            disabled={disabled}
            onDisconnect={() => setDisconnecting(account)}
            leading={
              account.provider === 'google' ? (
                <Image
                  accessible={false}
                  importantForAccessibility="no"
                  source={
                    dark ? require('../assets/oauth/google-g-dark.png') : require('../assets/oauth/google-g-light.png')
                  }
                  resizeMode="contain"
                  style={{ width: 26, height: 26 }}
                />
              ) : (
                <Icon name="apple" size={26} />
              )
            }
          />
        ))}
      </RowGroup>
      {linked ? (
        <>
          {!linked.google && (
            <View style={{ gap: 12 }}>
              <Text style={ui.caption}>Add Google as another way to sign in.</Text>
              <GoogleSignInButton
                baseUrl={session.baseUrl}
                process="connect"
                current={session}
                busy={disabled}
                onAuthenticate={onGoogle}
              />
            </View>
          )}
          {!linked.apple && Platform.OS === 'ios' && (
            <View style={{ gap: 12 }}>
              {appleError && (
                <NoticeBanner tone="error">
                  {appleError instanceof ProviderSignInError && appleError.code === 'apple_already_connected' && (
                    <Text style={{ fontWeight: '600' }}>Apple ID already connected{'\n'}</Text>
                  )}
                  {appleError.message}
                </NoticeBanner>
              )}
              <AppleSignInButton
                baseUrl={session.baseUrl}
                process="connect"
                current={session}
                busy={disabled}
                onAuthenticate={(authenticate) => {
                  setAppleError(null);
                  onApple(async (stillCurrent) => {
                    try {
                      return await authenticate(stillCurrent);
                    } catch (error) {
                      if (stillCurrent())
                        setAppleError(
                          error instanceof ProviderSignInError
                            ? error
                            : new Error("Couldn't connect Apple. Please try again."),
                        );
                      return null;
                    }
                  });
                }}
              />
            </View>
          )}
        </>
      ) : (
        <Text accessibilityLiveRegion="polite" style={ui.caption}>
          {connections.status === 'loading'
            ? 'Checking sign-in methods…'
            : 'Connect to the internet to check sign-in methods.'}
        </Text>
      )}
      {!!connections.error && (
        <ErrorState
          error={connections.error}
          retryKind="tonal"
          disabled={busy || connections.working}
          onRetry={connections.status === 'error' ? connections.refresh : undefined}
        />
      )}
      {disconnecting && (
        <ConfirmDialog
          visible
          title={`Disconnect ${providerName}?`}
          action="Disconnect"
          disabled={disabled}
          message={`Remove ${disconnecting.email || disconnecting.uid} as a sign-in method. You can use your other sign-in methods.`}
          onCancel={() => setDisconnecting(null)}
          onConfirm={() => {
            setDisconnecting(null);
            void connections.disconnect(disconnecting.id);
          }}
        />
      )}
      {connections.status === 'unknown' && (
        <Button title="Try again" kind="tonal" disabled={busy} onPress={connections.refresh} />
      )}
    </View>
  );
}
