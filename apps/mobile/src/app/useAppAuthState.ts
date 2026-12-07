import { useSentryUser } from '../sentry';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import type { EmailCodeChallenge } from '../api';
import { readAppLink, type AppLink } from '../browserLinks';
import { captureEmailLink } from '../emailLink';
import { type EmailEntry } from './appConfig';
import type { useAppNavigationState } from './useAppNavigationState';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>, 'ready' | 'expired' | 'session'>;

export function useAppAuthState({
  ready, expired, session,
}: Inputs) {
  const [email, setEmail] = useState(''), [code, setCode] = useState(''), [challenge, setChallenge] = useState<EmailCodeChallenge | null>(null), [retryAt,
    setRetryAt] = useState(0), [clock, setClock] = useState(Date.now());
  const [appLink, setAppLink] = useState<(AppLink & { routeKey?: string; settlementId?: string }) | null>(readAppLink);
  const [missingGroupInvite, setMissingGroupInvite] = useState(() => Platform.OS === 'web' && /^\/app\/invite\/join\/?$/.test(window.location.pathname)
    && !appLink);
  const resolvedRoute = useRef('');
  const initialEmailLink = useRef(Platform.OS === 'web' ? captureEmailLink() : null), emailProof = useRef(initialEmailLink.current);
  const [emailEntry, setEmailEntry] = useState<EmailEntry | null>(() => initialEmailLink.current ? { id: initialEmailLink.current.id, phase: 'opening',
    error: '', sent: false } : null);
  const emailEntryRef = useRef(emailEntry); emailEntryRef.current = emailEntry;
  const [emailRequested, setEmailRequested] = useState(false), [checkingCookie, setCheckingCookie] = useState(false);
  const [nativeLinksReady, setNativeLinksReady] = useState(Platform.OS === 'web');
  const authEpoch = useRef(0), cookieCheck = useRef(false), validatedBrowserSession = useRef('');
  const authHeld = !nativeLinksReady || !!emailEntry || checkingCookie, authHeldRef = useRef(authHeld); authHeldRef.current = authHeld;
  useSentryUser(ready && !authHeld && !expired ? session?.userId ?? null : null);
  const protectedContent = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS === 'web' && protectedContent.current) (protectedContent.current as unknown as HTMLElement).inert = authHeld;
  }, [authHeld, !!session]);
  const authPending = !nativeLinksReady || checkingCookie || emailEntry?.phase === 'opening' || emailEntry?.phase === 'switch' || emailEntry?.phase === 'error';
  return {
    email, setEmail, code, setCode, challenge, setChallenge, retryAt, setRetryAt, clock, setClock, appLink, setAppLink, missingGroupInvite,
    setMissingGroupInvite, resolvedRoute, initialEmailLink, emailProof, emailEntry, setEmailEntry, emailEntryRef, emailRequested,
    setEmailRequested, checkingCookie, setCheckingCookie, nativeLinksReady, setNativeLinksReady, authEpoch, cookieCheck, validatedBrowserSession,
    authHeld, authHeldRef, protectedContent, authPending,
  };
}
