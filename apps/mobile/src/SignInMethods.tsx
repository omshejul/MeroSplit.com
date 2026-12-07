import { useLoading } from './LoadingOverlay';
import React, { useState } from 'react';
import { Image, Platform, View } from 'react-native';
import { Text } from 'react-native-paper';
import ProviderEmail from './ProviderEmail';
import AppleSignInButton from './AppleSignInButton';
import GoogleSignInButton from './GoogleSignInButton';
import { ProviderSignInError, type GoogleAuthenticate } from './googleSignIn';
import type { Session } from './types';
import type { ProviderConnections } from './useLinkedProviders';
import type { ConnectedProvider } from './linkedProviders';
import { ConfirmDialog } from './ConfirmDialog';
import ListRow from './ListRow';
import { Card } from './Card';
import { SwitchRow } from './SwitchRow';
import { cardTileRadius, sectionSpacing } from './theme';
import { ErrorState, NoticeBanner } from './UIStates';
import { Button, IconBadge, useUI } from './ui';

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
      trailing={
        <Button
          title="Disconnect"
          accessibilityLabel={`Disconnect ${name}: ${account.email || account.uid}`}
          kind="destructive"
          size="small"
          disabled={disabled || !account.can_disconnect}
          onPress={onDisconnect}
        />
      }
    >
      <Text style={ui.body}>{name}</Text>
      <ProviderEmail value={account.email || `${name} ID: ${account.uid}`} />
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
  function changeAutoLink(value: boolean) {
    if (disabled || !linked || value === linked.autoLink) return;
    void connections.setAutoLink(value);
  }
  return (
    <View style={{ gap: sectionSpacing.above }}>
      <Card list={true}>
        {linked && (
          <SwitchRow
            leading={<IconBadge name="key" diameter={40} radius={cardTileRadius} />}
            label="Auto-link accounts"
            description="Link sign-ins with the same verified email."
            value={linked.autoLink}
            disabled={disabled}
            onValueChange={changeAutoLink}
            onLabelPress={() => changeAutoLink(!linked.autoLink)}
          />
        )}
        <ListRow leading={<IconBadge name="mail" diameter={40} radius={cardTileRadius} />}>
          <Text style={ui.body}>Email</Text>
          <ProviderEmail value={session.email} />
        </ListRow>
        {linked?.accounts.map((account) => (
          <ConnectedProviderRow
            key={account.id}
            account={account}
            disabled={disabled}
            onDisconnect={() => setDisconnecting(account)}
            leading={
              account.provider === 'google' ? (
                <View style={[ui.iconBadge, { width: 40, height: 40, borderRadius: cardTileRadius }]}>
                  <Image
                    accessible={false}
                    importantForAccessibility="no"
                    source={
                      dark ? require('../assets/oauth/google-g-dark.png') : require('../assets/oauth/google-g-light.png')
                    }
                    resizeMode="contain"
                    style={{ width: 26, height: 26 }}
                  />
                </View>
              ) : (
                <IconBadge name="apple" size={26} diameter={40} radius={cardTileRadius} />
              )
            }
          />
        ))}
      </Card>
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
