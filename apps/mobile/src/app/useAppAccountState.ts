import ScrollView from '../KeyboardScrollView';
import { useAppConfirmation } from '../useAppConfirmation';
import { type PushOpportunity } from '../pushInvitationRules';
import React, { useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { accountOwner } from '../api';
import { type QuickBillDraft } from '../billRoutes';
import type { PaymentReturn } from '../paymentReturn';
import type { PushTarget } from '../notifications';
import type { Group, LegacyRecovery, ActivityPage } from '../types';
import type { WindowFrame } from '../expenseNotices';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppFeedback } from './useAppFeedback';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>, 'navigationScope' | 'navigation' | 'session' | 'expired'>
  & Pick<ReturnType<typeof useAppAuthState>, 'authHeld' | 'authPending'>
  & Pick<ReturnType<typeof useAppFeedback>, 'busy'>
  & {
  launch: (action: () => Promise<unknown>) => void;
};

export function useAppAccountState({
  navigationScope, navigation, session, authHeld, expired, busy, launch, authPending,
}: Inputs) {
  const [myName, setMyName] = useState('You');
  const [quickDraft, setQuickDraft] = useState<QuickBillDraft | null>(null);
  const resumeQuickSplit = useRef('');
  const [addPersonRequest, setAddPersonRequest] = useState(0);
  const [newPersonInvite, setNewPersonInvite] = useState<{ owner: string; groupId: string; personId: string; email: string; id: string } | null>(null),
    [newPersonInviteError, setNewPersonInviteError] = useState('');
  const [foreground, setForeground] = useState(AppState.currentState === 'active' && (Platform.OS !== 'web' || document.visibilityState === 'visible'));
  const homeGroupOffset = useRef({ owner: '', y: 0 });
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null), suppressPush = useRef<(data: unknown) => boolean>(() => false);
  const [viewport, setViewport] = useState<WindowFrame | null>(null), [scrollEpoch, setScrollEpoch] = useState(0);
  const { confirm, confirmation, alertOpen } = useAppConfirmation(
    `${navigationScope}|${navigation.route.key}`, !!session && !authHeld && !expired, busy, action => launch(action),
  );
  const [vpa, setVpa] = useState(''), [upiSetup, setUpiSetup] = useState(false), [upiAfterSplit, setUpiAfterSplit] = useState(false);
  const upiPrompts = useRef(new Set<string>());
  const profileRevision = useRef(0);
  const [returnAttemptId, setReturnAttemptId] = useState<string | null>(null);
  const [returns, setReturns] = useState<PaymentReturn[]>([]);
  const [activity, setActivity] = useState<(ActivityPage & { firstPage: boolean }) | null>(null), [activityError, setActivityError] = useState('');
  const activityOwner = useRef(''), groupVersions = useRef('');
  const [legacy, setLegacy] = useState<Group[]>([]), [recoveries, setRecoveries] = useState<LegacyRecovery[]>([]), [unavailable,
    setUnavailable] = useState<Group[]>([]);
  const [legacySelf, setLegacySelf] = useState<Record<string, string>>({});
  const scopeGeneration = useRef(0);
  const owner = session ? accountOwner(session) : '', ownerRef = useRef(owner); ownerRef.current = owner;
  const deferredSync = useRef(false);
  const lock = useRef(false), draftWrites = useRef(Promise.resolve()), activeSessionRef = useRef(session); activeSessionRef.current = authPending
    ? null : session;
  const [pushOpportunity, setPushOpportunity] = useState<PushOpportunity | null>(null);
  const [pushInvitationOpen, setPushInvitationOpen] = useState(false);
  const [pushTarget, setPushTarget] = useState<{ token: string; target: PushTarget | null } | null>(null);
  return {
    myName, setMyName, quickDraft, setQuickDraft, resumeQuickSplit, addPersonRequest, setAddPersonRequest, newPersonInvite, setNewPersonInvite,
    newPersonInviteError, setNewPersonInviteError, foreground, setForeground, homeGroupOffset, scroll, suppressPush, viewport, setViewport,
    scrollEpoch, setScrollEpoch, confirm, confirmation, alertOpen, vpa, setVpa, upiSetup, setUpiSetup, upiAfterSplit, setUpiAfterSplit, upiPrompts,
    profileRevision, returnAttemptId, setReturnAttemptId, returns, setReturns, activity, setActivity, activityError, setActivityError,
    activityOwner, groupVersions, legacy, setLegacy, recoveries, setRecoveries, unavailable, setUnavailable, legacySelf, setLegacySelf,
    scopeGeneration, owner, ownerRef, deferredSync, lock, draftWrites, activeSessionRef, pushOpportunity, setPushOpportunity, pushInvitationOpen,
    setPushInvitationOpen, pushTarget, setPushTarget,
  };
}
