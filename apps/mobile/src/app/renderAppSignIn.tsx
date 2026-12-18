import React from 'react';
import { Linking, Platform } from 'react-native';
import { saveGroupInvite } from '../groupInviteStore';
import { forgetGroupInvite } from '../groupInvite';
import { EmailSignIn, CodeSignIn } from '../SignInForms';
import SignInLayout from '../SignInLayout';
import GoogleSignInButton from '../GoogleSignInButton';
import AppleSignInButton from '../AppleSignInButton';
import { APP_ORIGIN } from '../appLinks';
import { EmailLinkSent } from '../EmailLinkScreens';
import { Button } from '../ui';
import { Text } from 'react-native-paper';
import { API_URL } from './appConfig';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppBackNavigation } from './useAppBackNavigation';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppRequests } from './useAppRequests';
import type { createAppSignInActions } from './createAppSignInActions';
import type { useAppInteractions } from './useAppInteractions';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>, 'session' | 'expired' | 'ui'>
  & Pick<ReturnType<typeof useAppBackNavigation>, 'back'>
  & Pick<ReturnType<typeof useAppAuthState>,
  | 'appLink' | 'emailRequested' | 'retryAt' | 'clock' | 'setEmailRequested' | 'setChallenge' | 'setCode' | 'challenge' | 'email'
  | 'setEmail' | 'code' | 'setAppLink'
>
  & Pick<ReturnType<typeof useAppRequests>, 'launch'>
  & Pick<ReturnType<typeof createAppSignInActions>, 'sendSignInLink' | 'sendSignInCode' | 'finishGoogleSignIn' | 'finishSignIn'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate'>
  & {
  busy: boolean;
};

export function renderAppSignIn({
  busy, session, expired, back, ui, appLink, emailRequested, retryAt, clock, launch, sendSignInLink, setEmailRequested, setChallenge, setCode,
  challenge, email, setEmail, sendSignInCode, finishGoogleSignIn, code, finishSignIn, setAppLink, navigate,
}: Inputs) {
  return (<SignInLayout busy={busy} onBack={session && !expired ? back : undefined}>
        {expired && <Text style={ui.body}>Sign in again to continue. Your saved changes are safe.</Text>}
        {appLink && 'groupInviteToken' in appLink && <Text style={ui.body}>Sign in to continue to your invitation. You'll review before joining.</Text>}
        {emailRequested ? <EmailLinkSent busy={busy} resendSeconds={Math.max(0, Math.ceil((retryAt - clock) / 1000))} onResend={() => launch(sendSignInLink)}
          onCode={() => setEmailRequested(false)} onChangeEmail={() => { setEmailRequested(false); setChallenge(null); setCode(''); }} />
          : !challenge ? <EmailSignIn email={email} busy={busy} onEmail={setEmail}
            sendLabel={Platform.OS === 'web' ? 'Email me a sign-in link' : undefined}
            onSend={() => launch(Platform.OS === 'web' ? sendSignInLink : sendSignInCode)}
          secondary={Platform.OS === 'web' && <Button title="Use a code instead" kind="text"
              disabled={busy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())}
              onPress={() => { if (!busy && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) launch(sendSignInCode); }} />}>
            <AppleSignInButton baseUrl={API_URL} process="login" busy={busy}
              onAuthenticate={authenticate => launch(() => finishGoogleSignIn('login', authenticate, 'Apple'))} />
            <GoogleSignInButton baseUrl={API_URL} process="login" busy={busy}
              onAuthenticate={authenticate => launch(() => finishGoogleSignIn('login', authenticate))} />
          </EmailSignIn>
          : <CodeSignIn email={email} code={code} busy={busy} resendSeconds={Math.max(0, Math.ceil((retryAt - clock) / 1000))} onCode={setCode}
            onConfirm={() => launch(finishSignIn)} onResend={() => launch(sendSignInCode)} onChangeEmail={() => { setChallenge(null); setCode(''); }} />}
        {appLink && 'groupInviteToken' in appLink && <Button title="Cancel invitation" kind="tonal" disabled={busy} onPress={() => {
          forgetGroupInvite(); void saveGroupInvite(null).catch(() => {}); setAppLink(null); navigate(session ? 'home' : 'login');
        }} />}
        <Button title="Need help signing in?" kind={Platform.OS === 'web' ? 'text' : 'tonal'}
          labelStyle={Platform.OS === 'web' && { color: ui.caption.color }} onPress={() => launch(() => Linking.openURL(`${APP_ORIGIN}/support`))} />
  </SignInLayout>);
}
