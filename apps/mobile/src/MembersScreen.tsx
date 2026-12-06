import { useLoading } from './LoadingOverlay';
import RowGroup from './RowGroup';
import GroupIdentity from './GroupIdentity';
import ExpenseDefaultsSettings from './ExpenseDefaultsSettings';
import EditableName from './EditableName';
import { NoticeBanner, StatusSlot } from './UIStates';
import { CloseDialogActions } from './DialogParts';
import FieldDialog from './FieldDialog';
import { PersonDetailsFields } from './FormFields';
import PersonRow, { PersonAmountRow } from './PersonRow';
import PersonInviteDialog from './PersonInviteDialog';
import { useToast } from './Toast';
import DetailDialog from './DetailDialog';
import { Dialog } from './DialogParts';
import { confirmedGroupInvite, publicAppUrl } from './appLinks';
import { copyText } from './clipboard';
import { DialogScrollBody, CancelDialogActions } from './DialogParts';
import KeyboardDialog from './KeyboardDialog';
import SendInviteDialog from './SendInviteDialog';
import { GroupMembershipActions } from './GroupMembershipActions';
import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, ScrollView, Share, StyleSheet, Switch, View, useWindowDimensions } from 'react-native';
import type { TextInputProps } from 'react-native';
import { Text } from 'react-native-paper';
import * as Crypto from 'expo-crypto';
import { Alert } from './alerts';
import { formatMoney } from './accounting';
import type { Group, Participant, Session } from './types';
import { addPerson, currentEmailInvite, emailInvitationRequest, PersonInputError, personRequest, saveContact, sendInvitation } from './members';
import type { AddPersonRequest, EmailInviteRequest } from './members';
import { EmailField, TextField } from './FormFields';
import { Button, Icon, IconAction, SettingsRow, useUI } from './ui';

type Props = {
  group: Group;
  owner?: string;
  session?: Session | null;
  onPhotoChanged?: () => void | Promise<void>;
  selfId: string;
  busy: boolean;
  addPersonRequest?: number;
  onMembership: (action: 'leave' | 'restore') => void;
  onAction: (suffix: string, body: Record<string, unknown>) => Promise<Record<string, unknown>>;
};
type Feedback = { section: string; text: string; error: boolean; field?: PersonInputError['field'] } | null;
type Invite = NonNullable<Group['invites']>[number];
type InviteLink = { participantId: string; name: string; url: string };

function Field({ label, value, onChange, disabled, maxLength = 120, keyboardType = 'default', placeholder, autoFocus = false, autoCapitalize = 'none' }: {
  label: string; value: string; onChange: (value: string) => void; disabled: boolean; maxLength?: number; keyboardType?: TextInputProps['keyboardType']; placeholder?: string; autoFocus?: boolean; autoCapitalize?: TextInputProps['autoCapitalize'];
}) {
  return <TextField label={label} value={value} onChangeText={onChange} containerStyle={s.field}
    autoFocus={autoFocus} editable={!disabled} accessibilityState={{ disabled }} keyboardType={keyboardType} autoCapitalize={autoCapitalize} autoCorrect={false} maxLength={maxLength} placeholder={placeholder} />;
}

function balanceDescription(amount: string) {
  const value = BigInt(amount);
  return value === 0n ? 'Settled' : `${value < 0n ? 'Owes' : 'Is owed'} ${formatMoney((value < 0n ? -value : value).toString())}`;
}

function FeedbackNote({ section, feedback }: { section: string; feedback: Feedback }) {
  const { ui } = useUI();
  return feedback?.section === section && feedback.error && !!feedback.text
    ? <Text style={feedback.error ? ui.error : ui.caption} accessibilityLiveRegion="polite" accessibilityRole={feedback.error ? 'alert' : undefined}>{feedback.text}</Text>
    : null;
}

function MemberRow({ group, person, selfId, canManage, disabled, onInvite, onAction, canEditNickname }: {
  group: Group; person: Participant; selfId: string; canManage: boolean; disabled: boolean;
  onInvite: () => void; canEditNickname: boolean; onAction: Props["onAction"];
}) {
  const { ui } = useUI();
  const self = person.id === selfId, joined = person.user_id != null;
  const isOwner = person.user_id === group.owner_id;
  const { fontScale } = useWindowDimensions();
  // Match EditableName inset while keeping its full tap area inside the header.
  const titleInset = Math.max(0, 44 - 23 * fontScale);
  const title = `${person.name}${self && person.name.toLowerCase() !== 'you' ? ' (you)' : ''}`;
  return <PersonRow name={person.name} title={title} photo={person.profile_photo} titleContent={<View style={{ flexDirection: 'row', alignItems: 'flex-end', flexWrap: 'wrap', columnGap: 8, zIndex: 1, paddingBottom: titleInset, marginBottom: -titleInset }}>{!group.is_direct ? <EditableName name={person.name} displayName={title} title="Group nickname" label={`Edit nickname for ${person.name}`} path={`/participants/${person.id}/nickname`} version={group.version} busy={disabled} editable={canEditNickname && !person.removed} onAction={onAction} allowEmpty /> : <Text numberOfLines={1} style={ui.rowTitle}>{title}</Text>}{isOwner && <Text style={[ui.rowSub, { fontSize: ui.rowTitle.fontSize, lineHeight: ui.rowTitle.lineHeight }]}>Organizer</Text>}</View>} trailing={canManage && !self && !isOwner && (joined ? <IconAction name="more" label={`Manage ${person.name}`} disabled={disabled} onPress={onInvite} />
      : <Button title="Invite" icon="mail" compact accessibilityLabel={`Invite ${person.name}`} disabled={disabled || !!group.archived} onPress={onInvite} />)}>
      <View style={{ height: Math.ceil(40 * fontScale) }}>
        <ScrollView nestedScrollEnabled>
          {person.account_email && joined && !person.removed && <Text accessibilityLabel={person.account_email} style={ui.rowSub}>{person.account_email}</Text>}
          {!joined && !isOwner && <Text style={ui.rowSub}>Not joined</Text>}
        </ScrollView>
      </View>
  </PersonRow>;
}

function PreviousMembersDialog({ people, onClose }: { people: Participant[]; onClose: () => void }) {
  const { ui } = useUI();
  return <KeyboardDialog visible onDismiss={onClose} maxHeight={480}>
    <Dialog.Title aria-level={2}>Previous members</Dialog.Title>
    <DialogScrollBody maxHeight={300} gap={0}>
      <RowGroup>{people.filter(person => person.removed).map(person => <PersonRow key={person.id} name={person.name} photo={person.profile_photo} />)}</RowGroup>
    </DialogScrollBody>
    <CancelDialogActions cancelTitle="Close previous members" disabled={false} onCancel={onClose} />
  </KeyboardDialog>;
}

function AddPersonDialog({ visible, disabled, working, archived, name, email, onName, onEmail, onClose, onDismissed, onSave, onLink, feedback }: {
  visible: boolean; disabled: boolean; working: boolean; archived: boolean; name: string; email: string;
  onName: (value: string) => void; onEmail: (value: string) => void; onClose: () => void; onDismissed?: () => void; onSave: () => void; onLink: () => void; feedback: Feedback;
}) {
  const error = feedback?.section === 'add-person' && feedback.error ? feedback : null;
  const copied = feedback?.section === 'group-link' && !feedback.error;
  return <FieldDialog visible={visible} title="Add person" icon="personAdd" disabled={disabled} canSave={!!name.trim() && !archived}
    saveLabel="Add person" workingLabel={working ? 'Adding…' : 'Add person'} onClose={onClose} onDismissed={onDismissed} onSave={onSave}
    error={error?.field ? undefined : error?.text}>
    <PersonDetailsFields name={{ label: 'Name', value: name, onChangeText: onName, editable: !disabled, maxLength: 120, error: error?.field === 'name' ? error.text : undefined }}
      email={{ label: 'Email (optional)', value: email, onChangeText: onEmail, editable: !disabled, maxLength: 254, error: error?.field === 'email' ? error.text : undefined }} />
    <Button title={copied ? 'Copied' : 'Copy link'} icon={copied ? 'check' : 'copy'} kind="text" disabled={disabled || archived} onPress={onLink} />
  </FieldDialog>;
}

function EditNameDialog({ person, name, disabled, working, unavailable, onName, onClose, onSave, feedback }: { person?: Participant; name: string; disabled: boolean; working: boolean; unavailable: boolean; onName: (value: string) => void; onClose: () => void; onSave: () => void; feedback: Feedback }) {
  return <FieldDialog visible={!!person} title="Edit name" disabled={disabled} canSave={!unavailable && !!name.trim() && name.trim() !== person?.name} saveLabel={working ? 'Saving name…' : 'Save name'} onClose={onClose} onSave={onSave} maxHeight={200}
    error={feedback?.section === 'person-name' && feedback.error ? feedback.text : undefined}>
    <Field label="Name" value={name} onChange={onName} disabled={disabled || unavailable} autoFocus autoCapitalize="words" />
  </FieldDialog>;
}

function PersonEmailDialog({ person, email, disabled, working, unavailable, onEmail, onClose, onDismissed, onSave, feedback }: { person?: Participant; email: string; disabled: boolean; working: boolean; unavailable: boolean; onEmail: (value: string) => void; onClose: () => void; onDismissed?: () => void; onSave: () => void; feedback: Feedback }) {
  const error = feedback?.section === `email-invite:${person?.id}` && feedback.error ? feedback : null;
  return <FieldDialog visible={!!person} title={`Add email for ${person?.name}`} disabled={disabled} canSave={!unavailable && !!email.trim()} saveLabel={working ? 'Saving email…' : 'Save email'} onClose={onClose} onDismissed={onDismissed} onSave={onSave}
    error={error?.field ? undefined : error?.text}>
    <EmailField label="Email" value={email} onChangeText={onEmail} editable={!disabled && !unavailable} maxLength={254} autoFocus error={error?.field ? error.text : undefined} />
  </FieldDialog>;
}

function PreviousBalanceRow({ person, selfId, balance, agreed }: { person: Participant; selfId: string; balance: string; agreed: boolean }) {
  const { palette: colors, ui } = useUI();
  return <PersonAmountRow name={person.name} title={`${person.name}${person.id === selfId && person.name.toLowerCase() !== 'you' ? ' (you)' : ''}`} avatar={false} amountLabel={balanceDescription(balance)} amountStyle={[s.amount, { color: colors.text }]}>
    {agreed && <Text style={ui.rowSub}>Agreed</Text>}
  </PersonAmountRow>;
}

export default function MembersScreen(props: Props) {
  return <MemberSettings key={`${props.group.id}|${props.selfId}`} {...props} />;
}

function MemberSettings({ group, owner, session, onPhotoChanged, selfId, busy, addPersonRequest = 0, onAction, onMembership }: Props) {
  const notify = useToast();
  const { ui } = useUI();
  const [showPrevious, setShowPrevious] = useState(false);
  const [managedPersonId, setManagedPersonId] = useState<string | null>(null);
  const [contactOpen, setContactOpen] = useState(false);
  const previousMembers = group.participants.filter(person => person.removed);
  const [newName, setNewName] = useState(''), [newEmail, setNewEmail] = useState(''), [addingPerson, setAddingPerson] = useState(false);
  const pendingPerson = useRef<AddPersonRequest | null>(null), lastAddRequest = useRef(addPersonRequest);
  const addTrigger = useRef<HTMLElement | null>(null);
  function closeAddPerson() { Keyboard.dismiss(); setAddingPerson(false); requestAnimationFrame(() => addTrigger.current?.focus()); }
  const [namePersonId, setNamePersonId] = useState<string | null>(null), [personName, setPersonName] = useState('');
  const nameTrigger = useRef<HTMLElement | null>(null), pendingName = useRef<{ personId: string; name: string; id: string } | null>(null);
  const namePerson = group.participants.find(person => person.id === namePersonId);
  function closeName() { Keyboard.dismiss(); setNamePersonId(null); requestAnimationFrame(() => nameTrigger.current?.focus()); }
  const [emailPersonId, setEmailPersonId] = useState<string | null>(null), [personEmail, setPersonEmail] = useState('');
  const pendingContact = useRef<{ personId: string; email: string; id: string } | null>(null), emailTrigger = useRef<HTMLElement | null>(null), latestGroup = useRef(group), latestAction = useRef(onAction), mounted = useRef(true);
  latestGroup.current = group; latestAction.current = onAction;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const emailPerson = group.participants.find(person => person.id === emailPersonId);
  function closePersonEmail() { Keyboard.dismiss(); setEmailPersonId(null); requestAnimationFrame(() => emailTrigger.current?.focus()); }
  const groupLinkCommand = useRef<string | null>(null);
  const [inviteLink, setInviteLink] = useState<InviteLink | null>(null);
  const [invitePerson, setInvitePerson] = useState<Participant | null>(null);
  const pendingInvite = useRef<{ after: 'add' | 'email'; person: Participant } | null>(null);
  // UIKit cannot present another modal from the same controller until dismissal finishes.
  function inviteAfterDismissal(after: 'add' | 'email', person: Participant) {
    if (Platform.OS === 'ios') pendingInvite.current = { after, person };
    else setInvitePerson(person);
  }
  function showPendingInvite(after: 'add' | 'email') {
    if (pendingInvite.current?.after !== after) return;
    const { person } = pendingInvite.current;
    pendingInvite.current = null;
    setInvitePerson(person);
  }
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [contactEmail, setContactEmail] = useState<string | null>(null);
  const [emailRequests, setEmailRequests] = useState<Record<string, EmailInviteRequest>>({});
  const [inviteCooldowns, setInviteCooldowns] = useState<Record<string, number>>({});
  const inFlight = useRef(false);
  const self = group.participants.find(person => person.id === selfId);
  const canManage = !self?.removed && self?.user_id != null;
  const directPerson = canManage && group.is_direct && group.participants.length === 2
    ? group.participants.find(person => person.id !== selfId && !person.removed && person.user_id == null) : undefined;
  const savedEmail = directPerson?.email ?? '', email = contactEmail ?? savedEmail;
  const emailChanged = email.trim().toLowerCase() !== savedEmail.trim().toLowerCase();
  const disabled = busy || working;
  useLoading(working);
  useEffect(() => {
    if (lastAddRequest.current === addPersonRequest) return;
    lastAddRequest.current = addPersonRequest;
    if (canManage && !group.is_direct && !group.archived && !disabled) {
      if (Platform.OS === 'web') addTrigger.current = document.querySelector<HTMLElement>('[aria-label="Add person"]') ?? document.activeElement as HTMLElement | null;
      setAddingPerson(true); setFeedback(null);
    }
  }, [addPersonRequest, canManage, group.is_direct, group.archived, disabled]);
  useEffect(() => {
    if (!Object.values(inviteCooldowns).some(value => value > 0)) return;
    const timer = setTimeout(() => setInviteCooldowns(current => Object.fromEntries(Object.entries(current).map(([id, value]) => [id, Math.max(0, value - 1)]))), 1000);
    return () => clearTimeout(timer);
  }, [inviteCooldowns]);
  const opening = group.opening_balance;
  const needsOpeningAgreement = !!opening && !opening.accepted && self?.user_id != null
    && (opening.balances[selfId] ?? '0') !== '0' && !Object.hasOwn(opening.acknowledgments, selfId);
  const name = (id: string) => group.participants.find(person => person.id === id)?.name ?? 'Former member';

  async function perform(section: string, work: () => Promise<void>, success?: string) {
    if (disabled || inFlight.current) return;
    inFlight.current = true;
    setWorking(true);
    setFeedback(null);
    try {
      await work();
      if (success) { setFeedback({ section, text: success, error: false }); notify(success); }
    } catch (error) {
      const text = error instanceof Error ? error.message : 'Please try again.';
      setFeedback({ section, text, error: true, field: error instanceof PersonInputError ? error.field : undefined });
      if (['group-link', 'members', 'simplify'].includes(section)) notify(text, true);
    } finally {
      inFlight.current = false;
      setWorking(false);
    }
  }

  function confirm(title: string, detail: string, action: () => void, label: string) {
    Alert.alert(title, detail, [{ text: 'Cancel', style: 'cancel' }, { text: label, onPress: action }]);
  }

  async function deliverEmailInvite(person: Participant) {
    if (!mounted.current) return;
    const current = latestGroup.current, live = current.participants.find(value => value.id === person.id), actor = current.participants.find(value => value.id === selfId);
    if (current.id !== group.id || current.archived || actor?.removed || actor?.user_id == null || !live || live.removed || live.user_id != null
      || live.email && live.email.trim().toLowerCase() !== person.email?.trim().toLowerCase()) throw new Error('The group or contact changed. Check it before sending.');
    const saved = person.email!;
    const request = emailInvitationRequest(person.id, saved, emailRequests[person.id], currentEmailInvite(latestGroup.current, person.id, saved), Crypto.randomUUID);
    setEmailRequests(current => ({ ...current, [person.id]: request }));
    setInviteCooldowns(current => ({ ...current, [person.id]: 60 }));
    const status = await sendInvitation(group.id, request, latestAction.current);
    setInviteCooldowns(current => ({ ...current, [person.id]: status.retryAfter }));
    if (status.state === 'sent' || status.state === 'linked') {
      setEmailRequests(current => { const next = { ...current }; delete next[person.id]; return next; });
      setInvitePerson(null);
    } else if (status.state === 'failed') throw new Error('Could not send the invite. Wait a minute, then press Send.');
    else throw new Error('Could not confirm the invite. Wait a minute, then press Send to check.');
  }

  function sendEmailInvite(person: Participant) {
    const saved = person.email ?? '';
    if (disabled || inviteCooldowns[person.id]) return;
    if (!canManage || person.removed || person.user_id != null || !saved || group.archived || (person.id === directPerson?.id && emailChanged)) {
      setFeedback({ section: `email-invite:${person.id}`, text: 'The group or contact changed. Close and check it before sending.', error: true });
      return;
    }
    void perform(`email-invite:${person.id}`, async () => {
      setFeedback({ section: `email-invite:${person.id}`, text: '', error: false });
      await deliverEmailInvite(person);
    });
  }

  function sendConfirmedInvite() {
    if (!invitePerson) return;
    if (inviteCooldowns[invitePerson.id]) {
      setFeedback({ section: `email-invite:${invitePerson.id}`, text: 'Wait a minute, then press Send to try again.', error: true });
      return;
    }
    sendEmailInvite(invitePerson);
  }

  function editPersonEmail(person: Participant) {
    if (disabled || !canManage || group.is_direct || group.archived || person.removed || person.user_id != null || person.id === selfId || person.email) return;
    if (Platform.OS === 'web') emailTrigger.current = document.activeElement as HTMLElement | null;
    setEmailPersonId(person.id); setPersonEmail(''); setFeedback(null);
  }

  function editName(person: Participant) {
    if (disabled || !canManage || group.archived || person.removed || person.user_id != null || person.id === selfId) return;
    if (Platform.OS === 'web') nameTrigger.current = document.activeElement as HTMLElement | null;
    setNamePersonId(person.id); setPersonName(person.name); setFeedback(null);
  }

  function saveName() {
    const current = latestGroup.current, person = current.participants.find(value => value.id === namePersonId), actor = current.participants.find(value => value.id === selfId);
    if (current.id !== group.id || actor?.removed || actor?.user_id == null || current.archived || !person || person.removed || person.user_id != null || person.id === selfId) return;
    void perform('person-name', async () => {
      const name = personName.trim();
      if (!name || name.length > 120) throw new Error('Enter a name up to 120 characters.');
      const request = pendingName.current?.personId === person.id && pendingName.current.name === name ? pendingName.current : { personId: person.id, name, id: Crypto.randomUUID() };
      pendingName.current = request;
      const result = await latestAction.current(`/participants/${person.id}/name`, { command_id: request.id, name });
      if (result.id !== current.id || result.pending !== true && (!Number.isSafeInteger(result.version) || Number(result.version) < 1)) throw new Error('Could not confirm the name. Try again.');
      pendingName.current = null;
      if (mounted.current && latestGroup.current.id === current.id) closeName();
    });
  }

  function savePersonEmail() {
    const current = latestGroup.current, person = current.participants.find(value => value.id === emailPersonId);
    if (!canManage || current.is_direct || current.archived || !person || person.removed || person.user_id != null || person.id === selfId) return;
    void perform(`email-invite:${person.id}`, async () => {
      const email = personEmail.trim().toLowerCase();
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new PersonInputError('email', 'Enter a valid email.');
      if (person.email && person.email.trim().toLowerCase() !== email) throw new Error('This contact changed. Close and check it before sending.');
      const request = pendingContact.current?.personId === person.id && pendingContact.current.email === email
        ? pendingContact.current : { personId: person.id, email, id: Crypto.randomUUID() };
      pendingContact.current = request;
      await saveContact(current.id, person.id, { command_id: request.id, email }, latestAction.current);
      pendingContact.current = null;
      const live = latestGroup.current, target = live.participants.find(value => value.id === person.id), actor = live.participants.find(value => value.id === selfId);
      if (!mounted.current || live.id !== current.id || live.archived || actor?.removed || actor?.user_id == null || !target || target.removed || target.user_id != null || target.email && target.email.trim().toLowerCase() !== email) return;
      inviteAfterDismissal('email', { ...target, email });
      closePersonEmail();
    });
  }

  function savePerson() {
    if (!canManage || group.is_direct || group.archived) return;
    void perform('add-person', async () => {
      const request = personRequest(newName, newEmail, pendingPerson.current, Crypto.randomUUID);
      pendingPerson.current = request;
      const result = await addPerson(group.id, request, onAction);
      pendingPerson.current = null;
      setNewName(''); setNewEmail('');
      if (request.email && !result.linked && !result.pending) inviteAfterDismissal('add', { id: request.id, name: request.name, email: request.email });
      closeAddPerson();
    });
  }

  async function createGroupLink() {
    if (!canManage || group.is_direct || group.archived) return;
    closeAddPerson();
    await perform('group-link', async () => {
      groupLinkCommand.current ??= Crypto.randomUUID();
      const url = onAction('/invite-link', { command_id: groupLinkCommand.current }).then(result => {
        const url = confirmedGroupInvite(group.id, result);
        if (!mounted.current || latestGroup.current.id !== group.id || !latestGroup.current.participants.some(person => person.id === selfId && person.user_id != null && !person.removed) || latestGroup.current.archived) throw new Error('This invite link is unavailable.');
        return url;
      });
      // Preserve API/validation errors when the browser rejects the clipboard write.
      try { await copyText(url); } catch { await url; throw new Error('Could not copy link. Try again.'); }
    }, 'Link copied');
  }

  const managedPerson = group.participants.find(person => person.id === managedPersonId && !person.removed);
  const managedInvites = (group.invites ?? []).filter(invite => !invite.revoked && invite.participant_id === managedPersonId);
  function removeManagedPerson() {
    if (!managedPerson || disabled || !canManage || group.archived || managedPerson.id === selfId || managedPerson.user_id === group.owner_id || BigInt(group.balances[managedPerson.id] ?? '0') !== 0n) return;
    const person = managedPerson;
    confirm(`Remove ${person.name}?`, `${person.user_id != null ? 'They will lose access to this group. ' : ''}Existing bills and payment history remain.`,
      () => void perform('members', async () => { await onAction(`/participants/${person.id}/remove`, {}); setManagedPersonId(null); }, 'Person removed.'), 'Remove person');
  }
  async function sharePersonInvite() {
    const person = managedPerson;
    if (!person || disabled || !canManage || group.archived || person.user_id != null) return;
    await perform('invites', async () => {
      let link = inviteLink?.participantId === person.id ? inviteLink : null;
      if (!link) {
        const result = await onAction('/invites', { participant_id: person.id });
        if (typeof result.url !== 'string' || !/^https?:\/\//.test(result.url)) throw new Error('The link is not available yet. Sync and try again.');
        const current = latestGroup.current, target = current.participants.find(value => value.id === person.id), actor = current.participants.find(value => value.id === selfId);
        if (!mounted.current || current.id !== group.id || current.archived || actor?.user_id == null || actor?.removed || !target || target.removed || target.user_id != null) return;
        link = { participantId: person.id, name: person.name, url: result.url }; setInviteLink(link);
      }
      await Share.share({ message: `Join ${group.name} as ${link.name}: ${publicAppUrl(link.url)}` });
    });
  }
  function revokeInvite(invite: Invite) {
    confirm('Revoke this invitation?', `This link will stop opening ${group.name}. Someone who has already joined will keep their group membership.`,
      () => void perform('invites', async () => { await onAction(`/invites/${invite.id}/revoke`, {}); if (inviteLink?.participantId === invite.participant_id) setInviteLink(null); }, 'Invitation revoked.'), 'Revoke invitation');
  }

  const inviteDialog = <SendInviteDialog visible={!!invitePerson} email={invitePerson?.email ?? ''} busy={disabled}
      error={feedback?.error && feedback.section === `email-invite:${invitePerson?.id}` ? feedback.text : ''}
      onSend={sendConfirmedInvite} onCancel={() => { if (!disabled) { setInvitePerson(null); setFeedback(null); } }} />;

  return <View style={s.content}>
    {!group.is_direct && <GroupIdentity group={group} session={session ?? null} busy={disabled} editable={!!self && !self.removed && self.user_id != null && !group.archived} onAction={onAction} onPhotoChanged={onPhotoChanged} />}
    {canManage && !group.is_direct && <View style={s.section}>
      <Button title="Copy group link" icon="copy" disabled={disabled || !!group.archived} onPress={() => void createGroupLink()} />
    </View>}
    <RowGroup>
      {group.participants.filter(person => !person.removed).map(person => <MemberRow key={person.id} group={group} person={person} selfId={selfId} canManage={canManage} disabled={disabled} canEditNickname={!!self && !self.removed && self.user_id != null && !group.archived} onAction={onAction} onInvite={() => setManagedPersonId(person.id)} />)}
    </RowGroup>
    {previousMembers.length > 0 && <SettingsRow icon="people" label="Previous members" value={String(previousMembers.length)} onPress={() => setShowPrevious(true)} />}
    {showPrevious && previousMembers.length > 0 && <PreviousMembersDialog people={previousMembers} onClose={() => setShowPrevious(false)} />}
    <PersonInviteDialog person={managedPerson} invites={managedInvites} busy={disabled}
      canInvite={canManage && !group.archived && managedPerson?.user_id == null}
      canEditContact={!!directPerson && directPerson.id === managedPersonId}
      canRename={canManage && !group.archived && managedPerson?.user_id == null}
      canRemove={canManage && managedPerson?.id !== selfId && managedPerson?.user_id !== group.owner_id}
      removeReason={managedPerson && BigInt(group.balances[managedPerson.id] ?? '0') !== 0n ? 'Settle their balance before removing them.' : group.archived ? 'Reopen this group to make changes.' : undefined}
      error={feedback?.error && ['invites', 'members', `email-invite:${managedPersonId}`].includes(feedback.section) ? feedback.text : undefined}
      onClose={() => setManagedPersonId(null)} onEmail={() => {
        if (!managedPerson) return;
        if (!managedPerson.email) { if (directPerson?.id === managedPerson.id) setContactOpen(true); else editPersonEmail(managedPerson); }
        else setInvitePerson(managedPerson);
      }} onContact={() => setContactOpen(true)} onShare={() => void sharePersonInvite()}
      onRename={() => { if (managedPerson) editName(managedPerson); }} onRemove={removeManagedPerson}
      onRevoke={revokeInvite}>
      {directPerson && <KeyboardDialog visible={contactOpen} dismissable={!disabled} onDismiss={() => { if (!disabled) setContactOpen(false); }}>
        <Dialog.Title icon="mail">Contact email</Dialog.Title><DialogScrollBody maxHeight={280} gap={12}>
        <Field label="Email (optional)" value={email} onChange={value => { setContactEmail(value); setFeedback(null); }} disabled={disabled || !!group.archived} keyboardType="email-address" maxLength={254} />
        <Button title="Save contact" disabled={!emailChanged || disabled || !!group.archived} onPress={() => void perform('contact', async () => {
          await onAction(`/participants/${directPerson.id}/contact`, { email: email.trim() });
          setContactEmail(null);
          setEmailRequests(current => { const next = { ...current }; delete next[directPerson.id]; return next; });
          setInviteCooldowns(current => ({ ...current, [directPerson.id]: 0 }));
        }, 'Contact saved. No invitation was sent.')} />
        <FeedbackNote section="contact" feedback={feedback} />
        <Text style={ui.caption}>{emailChanged ? 'Save before sending an invitation.' : savedEmail ? 'Only this email can accept the invitation.' : 'Add an email to invite them later.'}</Text>
        {!!group.archived && <Text style={ui.caption}>Reopen this group to change the email or send an invitation.</Text>}
      </DialogScrollBody><CloseDialogActions title="Close contact" disabled={disabled} onClose={() => setContactOpen(false)} /></KeyboardDialog>}
      <EditNameDialog person={namePerson} name={personName} disabled={disabled} working={working} unavailable={!canManage || !!group.archived || !!namePerson?.removed || namePerson?.user_id != null} onName={setPersonName} onClose={closeName} onSave={saveName} feedback={feedback} />
      <PersonEmailDialog person={emailPerson} email={personEmail} disabled={disabled} working={working} unavailable={!canManage || !!group.archived || !!emailPerson?.removed || emailPerson?.user_id != null} onEmail={setPersonEmail} onClose={closePersonEmail} onDismissed={() => showPendingInvite('email')} onSave={savePersonEmail} feedback={feedback} />
      {!!managedPersonId && inviteDialog}
    </PersonInviteDialog>
    <AddPersonDialog visible={addingPerson} disabled={disabled} working={working} archived={!!group.archived} name={newName} email={newEmail}
      onName={setNewName} onEmail={setNewEmail} onClose={closeAddPerson} onDismissed={() => showPendingInvite('add')} onSave={savePerson} onLink={() => void createGroupLink()} feedback={feedback} />
    {!managedPersonId && inviteDialog}

    {!group.is_direct && <View style={s.section}>
      <View style={ui.row}><Icon name="simplify" /><Text style={[ui.rowTitle, { flex: 1 }]}>Simplify debts</Text><Switch accessibilityLabel="Simplify debts" value={group.simplify_debts !== false}
        disabled={disabled || !self || !!self.removed || self.user_id == null || !!group.archived || group.can_change_simplify !== true}
        onValueChange={simplify_debts => void perform('simplify', async () => { await onAction('/simplify', { simplify_debts, version: group.version }); }, 'Repayment setting saved.')} /></View>
      <StatusSlot message={group.can_change_simplify === false
        ? 'Finish pending payments and starting balances before changing this.'
        : group.simplify_debts !== false ? "Reduces payments using everyone's net balance." : 'Each person repays the member who paid for them.'} />
    </View>}
    {opening && <DetailDialog busy={disabled} icon="payment" title="Previous balances" initialOpen={needsOpeningAgreement}>
        <NoticeBanner tone={opening.accepted ? 'success' : 'warning'}>{opening.accepted ? 'Agreed and included in balances.' : 'Waiting for agreement. Not included in balances yet.'}</NoticeBanner>
        <Text style={ui.body}>From {opening.source}</Text><Text style={ui.caption}>As of {opening.cutoff}</Text>
        <RowGroup>{group.participants.map(person => <PreviousBalanceRow key={person.id} person={person} selfId={selfId} balance={opening.balances[person.id] ?? '0'} agreed={Object.hasOwn(opening.acknowledgments, person.id)} />)}</RowGroup>
        {needsOpeningAgreement && <>
          <Button title="I agree to my previous balance" kind="primary" disabled={disabled || !!group.archived} onPress={() => confirm(
            'Agree to your previous balance?', `${balanceDescription(opening.balances[selfId])}. From ${opening.source}, as of ${opening.cutoff}. It affects balances once all required members agree.`,
            () => void perform('opening', async () => { await onAction(`/opening-balances/${opening.id}/acknowledge`, {}); }, 'Your agreement was saved.'), 'Agree to balance')} />
          {group.archived && <Text style={ui.caption}>Reopen the group before agreeing to previous balances.</Text>}
        </>}

      <FeedbackNote section="opening" feedback={feedback} />
    </DetailDialog>}

    {!!owner && <ExpenseDefaultsSettings group={group} selfId={selfId} owner={owner} busy={disabled || !self || !!self.removed} />}
      {canManage && <>
        <Button icon="archive" title={group.archived ? 'Reopen group' : 'Archive group'} kind="text" disabled={disabled} onPress={() => confirm(
          group.archived ? 'Reopen this group?' : 'Archive this group?', group.archived ? 'Members can add expenses again.' : 'Existing records stay available. Reopen the group to add expenses again.',
          () => void perform('archive', async () => { await onAction('/archive', { archived: !group.archived }); }, group.archived ? 'Group reopened.' : 'Group archived.'), group.archived ? 'Reopen group' : 'Archive group')} />
        <FeedbackNote section="archive" feedback={feedback} />
      </>}
    <GroupMembershipActions hidden={!!group.hidden} busy={disabled} canLeave={BigInt(group.balances[selfId] ?? '0') === 0n && !group.transfers.some(row => row.sender === selfId || row.recipient === selfId)}
      blockedReason={BigInt(group.balances[selfId] ?? '0') !== 0n || group.transfers.some(row => row.sender === selfId || row.recipient === selfId) ? 'Settle your balance before deleting this group.' : undefined}
      onLeave={() => onMembership('leave')} onRestore={() => onMembership('restore')} />
  </View>;
}

const s = StyleSheet.create({
  content: { gap: 10 },
  section: { gap: 8, paddingVertical: 4 },
  row: { gap: 8, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  field: { gap: 8 },
  amount: { fontSize: 17, fontWeight: '600', flexShrink: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
