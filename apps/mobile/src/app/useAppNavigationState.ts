import { useAppNavigation } from '../AppStack';
import { type Screen } from '../routes';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { isOnline } from '../native';
import { useLaunchSplash } from '../useLaunchSplash';
import type { CachedGroup, Command, Expense, Session } from '../types';
import { useUI } from '../ui';
import { type Transfer } from './appConfig';

export function useAppNavigationState() {
  const { palette: colors, ui, motion, changeAppearance, changeColorFamily, changeCurrency } = useUI();
  const [session, setSession] = useState<Session | null>(null), [ready, setReady] = useState(false), [expired, setExpired] = useState(false);
  const launchIcon = useLaunchSplash(ready);
  const [storageError, setStorageError] = useState('');
  const [verifiedEmptyOwner, setVerifiedEmptyOwner] = useState(''), [emptyChatScope, setEmptyChatScope] = useState('');
  const [online, setOnline] = useState(isOnline);
  const [lastConfirmed, setLastConfirmed] = useState<string | null>(null), [syncProblem, setSyncProblem] = useState(false), [syncing,
    setSyncing] = useState(false), [pendingFiles, setPendingFiles] = useState(0), [downloadingOwner, setDownloadingOwner] = useState('');
  const offlineDownload = useRef<Promise<void> | null>(null);
  const [groups, setGroups] = useState<CachedGroup[]>([]), [commands, setCommands] = useState<Command[]>([]);
  const [expenseClearance, setExpenseClearance] = useState(120);
  const [showArchived, setShowArchived] = useState(false), [showHidden, setShowHidden] = useState(false);
  const [needsInvitation, setNeedsInvitation] = useState(false);
  const invitationStatus = useRef<'absent' | 'shown' | 'dismissed'>('absent');
  const invitationRequest = useRef(0);
  const navigation = useAppNavigation(), { name: routeScreen, params: routeParams = {} } = navigation.route;
  const screen = expired ? 'login' : routeScreen;
  const { tab = 'Groups', groupId = null, expenseId = null, settlementId = null } = routeParams;
  const [navigationScope, setNavigationScope] = useState(0), initialScreen = useRef<Screen>('login');
  const [transfer, setTransfer] = useState<Transfer | undefined>();
  const [reviewCommand, setReviewCommand] = useState<Command | null>(null), [reviewInput, setReviewInput] = useState<Expense | undefined>();
  const methodsRow = useRef<React.ComponentRef<typeof View>>(null);
  const googleReturn = useRef(Platform.OS === 'web' ? new URLSearchParams(window.location.search).get('google_return') : null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has('google_error') && !url.searchParams.has('google_return')) return;
    url.searchParams.delete('google_error'); url.searchParams.delete('google_return');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, []);
  return {
    colors, ui, motion, changeAppearance, changeColorFamily, changeCurrency, session, setSession, ready, setReady, expired, setExpired, launchIcon,
    storageError, setStorageError, verifiedEmptyOwner, setVerifiedEmptyOwner, emptyChatScope, setEmptyChatScope, online, setOnline, lastConfirmed,
    setLastConfirmed, syncProblem, setSyncProblem, syncing, setSyncing, pendingFiles, setPendingFiles, setDownloadingOwner, offlineDownload,
    groups, setGroups, commands, setCommands, expenseClearance, setExpenseClearance, showArchived, setShowArchived, showHidden, setShowHidden,
    needsInvitation, setNeedsInvitation, invitationStatus, invitationRequest, navigation, screen, tab, groupId, expenseId, settlementId,
    navigationScope, setNavigationScope, initialScreen, transfer, setTransfer, reviewCommand, setReviewCommand, reviewInput, setReviewInput,
    methodsRow, googleReturn,
  };
}
