import { useEffect, useRef, useState } from 'react';
import { Platform, Share } from 'react-native';
import * as Crypto from 'expo-crypto';
import { useLoading } from './LoadingOverlay';
import { useToast } from './Toast';
import { confirmedGroupInvite, publicAppUrl } from './appLinks';
import { copyText } from './clipboard';
import { addPerson, currentEmailInvite, emailInvitationRequest, PersonInputError, personRequest, saveContact, sendInvitation } from './members';
import type { AddPersonRequest, EmailInviteRequest } from './members';
import type { Group, Participant } from './types';
import type { Feedback, MemberSettingsProps } from './memberSettingsTypes';

type Invite = NonNullable<Group['invites']>[number];
type InviteLink = { participantId: string; name: string; url: string };

export function useMemberActions(
  { group, selfId, busy, addPersonRequest = 0, onAction }: MemberSettingsProps,
  confirm: (title: string, message: string, action: () => void, label: string) => void,
) {
  const notify = useToast();
  const [managedPersonId, setManagedPersonId] = useState<string | null>(null);
  const [contactOpen, setContactOpen] = useState(false);
  const [newName, setNewName] = useState(''), [newEmail, setNewEmail] = useState(''), [addingPerson, setAddingPerson] = useState(false);
  const pendingPerson = useRef<AddPersonRequest | null>(null), lastAddRequest = useRef(addPersonRequest);
  const addTrigger = useRef<HTMLElement | null>(null);
  function closeAddPerson() { setAddingPerson(false); requestAnimationFrame(() => addTrigger.current?.focus()); }
  const [namePersonId, setNamePersonId] = useState<string | null>(null), [personName, setPersonName] = useState('');
  const nameTrigger = useRef<HTMLElement | null>(null), pendingName = useRef<{ personId: string; name: string; id: string } | null>(null);
  const namePerson = group.participants.find(person => person.id === namePersonId);
  function closeName() { setNamePersonId(null); requestAnimationFrame(() => nameTrigger.current?.focus()); }
  const [emailPersonId, setEmailPersonId] = useState<string | null>(null), [personEmail, setPersonEmail] = useState('');
  const pendingContact = useRef<{ personId: string; email: string; id: string } | null>(null);
  const emailTrigger = useRef<HTMLElement | null>(null);
  const latestGroup = useRef(group), latestAction = useRef(onAction), mounted = useRef(true);
  latestGroup.current = group; latestAction.current = onAction;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const emailPerson = group.participants.find(person => person.id === emailPersonId);
  function closePersonEmail() { setEmailPersonId(null); requestAnimationFrame(() => emailTrigger.current?.focus()); }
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
      if (Platform.OS === 'web') {
        addTrigger.current = document.querySelector<HTMLElement>('[aria-label="Add person"]')
          ?? document.activeElement as HTMLElement | null;
      }
      setAddingPerson(true); setFeedback(null);
    }
  }, [addPersonRequest, canManage, group.is_direct, group.archived, disabled]);
  useEffect(() => {
    if (!Object.values(inviteCooldowns).some(value => value > 0)) return;
    const timer = setTimeout(() => setInviteCooldowns(current =>
      Object.fromEntries(Object.entries(current).map(([id, value]) => [id, Math.max(0, value - 1)]))), 1000);
    return () => clearTimeout(timer);
  }, [inviteCooldowns]);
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


  async function deliverEmailInvite(person: Participant) {
    if (!mounted.current) return;
    const current = latestGroup.current;
    const live = current.participants.find(value => value.id === person.id);
    const actor = current.participants.find(value => value.id === selfId);
    if (current.id !== group.id || current.archived || actor?.removed || actor?.user_id == null || !live || live.removed || live.user_id != null
      || live.email && live.email.trim().toLowerCase() !== person.email?.trim().toLowerCase()) {
      throw new Error('The group or contact changed. Check it before sending.');
    }
    const saved = person.email!;
    const request = emailInvitationRequest(person.id, saved, emailRequests[person.id],
      currentEmailInvite(latestGroup.current, person.id, saved), Crypto.randomUUID);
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
      setFeedback({ section: `email-invite:${person.id}`, text: 'The group or contact changed. Tap Done and check the contact details before sending again.',
        error: true });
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
    const current = latestGroup.current;
    const person = current.participants.find(value => value.id === namePersonId);
    const actor = current.participants.find(value => value.id === selfId);
    if (current.id !== group.id || actor?.removed || actor?.user_id == null || current.archived
      || !person || person.removed || person.user_id != null || person.id === selfId) return;
    void perform('person-name', async () => {
      const name = personName.trim();
      if (!name || name.length > 120) throw new Error('Enter a name up to 120 characters.');
      const request = pendingName.current?.personId === person.id && pendingName.current.name === name
        ? pendingName.current : { personId: person.id, name, id: Crypto.randomUUID() };
      pendingName.current = request;
      const result = await latestAction.current(`/participants/${person.id}/name`, { command_id: request.id, name });
      if (result.id !== current.id || result.pending !== true && (!Number.isSafeInteger(result.version) || Number(result.version) < 1)) {
        throw new Error('Could not confirm the name. Try again.');
      }
      pendingName.current = null;
      if (mounted.current && latestGroup.current.id === current.id) closeName();
    });
  }

  function savePersonEmail() {
    const current = latestGroup.current;
    const person = current.participants.find(value => value.id === emailPersonId);
    if (!canManage || current.is_direct || current.archived
      || !person || person.removed || person.user_id != null || person.id === selfId) return;
    void perform(`email-invite:${person.id}`, async () => {
      const email = personEmail.trim().toLowerCase();
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new PersonInputError('email', 'Enter a valid email.');
      if (person.email && person.email.trim().toLowerCase() !== email) throw new Error(
        'This contact changed. Tap Done and check the contact details before sending again.');
      const request = pendingContact.current?.personId === person.id && pendingContact.current.email === email
        ? pendingContact.current : { personId: person.id, email, id: Crypto.randomUUID() };
      pendingContact.current = request;
      await saveContact(current.id, person.id, { command_id: request.id, email }, latestAction.current);
      pendingContact.current = null;
      const live = latestGroup.current;
      const target = live.participants.find(value => value.id === person.id);
      const actor = live.participants.find(value => value.id === selfId);
      if (!mounted.current || live.id !== current.id || live.archived || actor?.removed || actor?.user_id == null
        || !target || target.removed || target.user_id != null
        || target.email && target.email.trim().toLowerCase() !== email) return;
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
        const live = latestGroup.current;
        const activeMember = live.participants.some(person => person.id === selfId && person.user_id != null && !person.removed);
        if (!mounted.current || live.id !== group.id || !activeMember || live.archived) throw new Error('This invite link is unavailable.');
        return url;
      });
      // Preserve API/validation errors when the browser rejects the clipboard write.
      try { await copyText(url); } catch { await url; throw new Error('Could not copy link. Try again.'); }
    }, 'Link copied');
  }

  const managedPerson = group.participants.find(person => person.id === managedPersonId && !person.removed);
  const managedInvites = (group.invites ?? []).filter(invite => !invite.revoked && invite.participant_id === managedPersonId);
  function removeManagedPerson() {
    if (!managedPerson || disabled || !canManage || group.archived || managedPerson.id === selfId
      || managedPerson.user_id === group.owner_id || BigInt(group.balances[managedPerson.id] ?? '0') !== 0n) return;
    const person = managedPerson;
    confirm(`Remove ${person.name}?`, `${person.user_id != null ? 'They will lose access to this group. ' : ''}Existing bills and payment history remain.`,
      () => void perform('members', async () => {
        await onAction(`/participants/${person.id}/remove`, {});
        setManagedPersonId(null);
      }, 'Person removed.'), 'Remove person');
  }
  async function sharePersonInvite() {
    const person = managedPerson;
    if (!person || disabled || !canManage || group.archived || person.user_id != null) return;
    await perform('invites', async () => {
      let link = inviteLink?.participantId === person.id ? inviteLink : null;
      if (!link) {
        const result = await onAction('/invites', { participant_id: person.id });
        if (typeof result.url !== 'string' || !/^https?:\/\//.test(result.url)) throw new Error('The link is not available yet. Sync and try again.');
        const current = latestGroup.current;
        const target = current.participants.find(value => value.id === person.id);
        const actor = current.participants.find(value => value.id === selfId);
        if (!mounted.current || current.id !== group.id || current.archived || actor?.user_id == null || actor?.removed
          || !target || target.removed || target.user_id != null) return;
        link = { participantId: person.id, name: person.name, url: result.url }; setInviteLink(link);
      }
      await Share.share({ message: `Join ${group.name} as ${link.name}: ${publicAppUrl(link.url)}` });
    });
  }
  function revokeInvite(invite: Invite) {
    confirm('Revoke this invite?', `This link will stop opening ${group.name}. Someone who has already joined will keep their group membership.`,
      () => void perform('invites', async () => {
        await onAction(`/invites/${invite.id}/revoke`, {});
        if (inviteLink?.participantId === invite.participant_id) setInviteLink(null);
      }, 'Invite revoked.'), 'Revoke invite');
  }


  function saveDirectContact() {
    if (!directPerson || !emailChanged || group.archived) return;
    void perform('contact', async () => {
      await onAction(`/participants/${directPerson.id}/contact`, { email: email.trim() });
      setContactEmail(null);
      setEmailRequests(current => { const next = { ...current }; delete next[directPerson.id]; return next; });
      setInviteCooldowns(current => ({ ...current, [directPerson.id]: 0 }));
      setContactOpen(false);
    }, 'Contact saved. No invite was sent.');
  }

  return {
    self, canManage, disabled, working, perform, feedback, setFeedback,
    managedPersonId, setManagedPersonId, managedPerson, managedInvites,
    addingPerson, newName, newEmail, setNewName, setNewEmail, closeAddPerson, savePerson, createGroupLink,
    namePerson, personName, setPersonName, closeName, saveName, editName,
    emailPerson, personEmail, setPersonEmail, closePersonEmail, savePersonEmail, editPersonEmail,
    directPerson, contactOpen, setContactOpen, email, emailChanged, savedEmail, setContactEmail, saveDirectContact,
    invitePerson, setInvitePerson, showPendingInvite, sendConfirmedInvite, removeManagedPerson, sharePersonInvite, revokeInvite,
  };
}
