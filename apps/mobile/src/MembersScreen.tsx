import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import PreviousMembersDialog from './PreviousMembersDialog';
import RowGroup from './RowGroup';
import GroupIdentity from './GroupIdentity';
import ExpenseDefaultsSettings from './ExpenseDefaultsSettings';
import { StatusSlot } from './UIStates';
import { DialogError } from './KeyboardDialog';
import PersonInviteDialog from './PersonInviteDialog';
import SendInviteDialog from './SendInviteDialog';
import { GroupMembershipActions } from './GroupMembershipActions';
import { Button, SettingsRow } from './ui';
import { SwitchRow } from './SwitchRow';
import { ConfirmDialog } from './ConfirmDialog';
import { Alert } from './alerts';
import MemberRow from './MemberRow';
import AddPersonDialog from './AddPersonDialog';
import EditNameDialog from './EditNameDialog';
import PersonEmailDialog from './PersonEmailDialog';
import ContactEmailDialog from './ContactEmailDialog';
import PreviousBalances from './PreviousBalances';
import { useMemberActions } from './useMemberActions';
import type { MemberSettingsProps } from './memberSettingsTypes';

export default function MembersScreen(props: MemberSettingsProps) {
  return <MemberSettings key={`${props.group.id}|${props.selfId}`} {...props} />;
}

function MemberSettings(props: MemberSettingsProps) {
  const { group, owner, session, onPhotoChanged, selfId, onAction, onMembership } = props;
  const [showPrevious, setShowPrevious] = useState(false);
  const [confirmation, setConfirmation] = useState<{ title: string; message: string; action: () => void; label: string } | null>(null);
  const confirm = (title: string, message: string, action: () => void, label: string) =>
    setConfirmation({ title, message, action, label });
  const {
    self, canManage, disabled, working, perform, feedback, setFeedback,
    managedPersonId, setManagedPersonId, managedPerson, managedInvites,
    addingPerson, newName, newEmail, setNewName, setNewEmail, closeAddPerson, savePerson, createGroupLink,
    namePerson, personName, setPersonName, closeName, saveName, editName,
    emailPerson, personEmail, setPersonEmail, closePersonEmail, savePersonEmail, editPersonEmail,
    directPerson, contactOpen, setContactOpen, email, emailChanged, savedEmail, setContactEmail, saveDirectContact,
    invitePerson, setInvitePerson, showPendingInvite, sendConfirmedInvite, removeManagedPerson, sharePersonInvite, revokeInvite,
  } = useMemberActions(props, confirm);
  const previousMembers = group.participants.filter((person) => person.removed);
  const canLeave =
    BigInt(group.balances[selfId] ?? '0') === 0n && !group.transfers.some((row) => row.sender === selfId || row.recipient === selfId);

  function changeArchive() {
    const reopen = !!group.archived;
    const save = () => void perform('archive', async () => {
      await onAction('/archive', { archived: !reopen });
    }, reopen ? 'Group reopened.' : 'Group archived.');
    if (reopen) {
      Alert.alert('Reopen this group?', 'Members can add bills again.', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Reopen group', onPress: save },
      ]);
    } else {
      confirm('Archive this group?', 'Existing records stay available. Reopen the group to add bills again.', save, 'Archive group');
    }
  }

  // Person actions are hosted by the management modal on iOS.
  const confirmationDialog = (
    <ConfirmDialog
      visible={!!confirmation}
      title={confirmation?.title ?? ''}
      message={confirmation?.message}
      action={confirmation?.label ?? ''}
      disabled={disabled}
      onCancel={() => setConfirmation(null)}
      onConfirm={() => {
        if (disabled || !confirmation) return;
        setConfirmation(null);
        confirmation.action();
      }}
    />
  );
  const inviteDialog = (
    <SendInviteDialog
      visible={!!invitePerson}
      email={invitePerson?.email ?? ''}
      busy={disabled}
      error={feedback?.error && feedback.section === `email-invite:${invitePerson?.id}` ? feedback.text : ''}
      onSend={sendConfirmedInvite}
      onCancel={() => {
        if (!disabled) {
          setInvitePerson(null);
          setFeedback(null);
        }
      }}
    />
  );

  return (
    <View style={s.content}>
      {!group.is_direct && (
        <GroupIdentity group={group} session={session ?? null} busy={disabled} editable={canManage && !group.archived} onAction={onAction}
          onPhotoChanged={onPhotoChanged} />
      )}
      {canManage && !group.is_direct && (
        <View style={s.section}>
          <Button title="Copy group link" icon="copy" kind="text" disabled={disabled || !!group.archived} onPress={() => void createGroupLink()} />
        </View>
      )}
      <RowGroup>
        {group.participants
          .filter((person) => !person.removed)
          .map((person) => (
            <MemberRow key={person.id} group={group} person={person} selfId={selfId} canManage={canManage} disabled={disabled}
              canEditNickname={canManage && !group.archived} onAction={onAction} onInvite={() => setManagedPersonId(person.id)} />
          ))}
      </RowGroup>
      {previousMembers.length > 0 && (
        <SettingsRow icon="people" label="Previous members" value={String(previousMembers.length)} onPress={() => setShowPrevious(true)} />
      )}
      <PreviousMembersDialog visible={showPrevious && previousMembers.length > 0} people={previousMembers} onClose={() => setShowPrevious(false)} />
      <PersonInviteDialog
        person={managedPerson}
        invites={managedInvites}
        busy={disabled}
        canInvite={canManage && !group.archived && managedPerson?.user_id == null}
        canEditContact={!!directPerson && directPerson.id === managedPersonId}
        canRename={canManage && !group.archived && managedPerson?.user_id == null}
        canRemove={canManage && managedPerson?.id !== selfId && managedPerson?.user_id !== group.owner_id}
        removeReason={
          managedPerson && BigInt(group.balances[managedPerson.id] ?? '0') !== 0n
            ? 'Settle their balance before removing them.'
            : group.archived
              ? 'Reopen this group to make changes.'
              : undefined
        }
        error={
          feedback?.error && ['invites', 'members', `email-invite:${managedPersonId}`].includes(feedback.section)
            ? feedback.text
            : undefined
        }
        onClose={() => setManagedPersonId(null)}
        onEmail={() => {
          if (!managedPerson) return;
          if (!managedPerson.email) {
            if (directPerson?.id === managedPerson.id) setContactOpen(true);
            else editPersonEmail(managedPerson);
          } else setInvitePerson(managedPerson);
        }}
        onContact={() => setContactOpen(true)}
        onShare={() => void sharePersonInvite()}
        onRename={() => {
          if (managedPerson) editName(managedPerson);
        }}
        onRemove={removeManagedPerson}
        onRevoke={revokeInvite}
      >
        {directPerson && (
          <ContactEmailDialog
            visible={contactOpen}
            disabled={disabled}
            working={working}
            archived={!!group.archived}
            email={email}
            changed={emailChanged}
            saved={!!savedEmail}
            onChange={(value) => {
              setContactEmail(value);
              setFeedback(null);
            }}
            onClose={() => setContactOpen(false)}
            onSave={saveDirectContact}
            error={feedback?.section === 'contact' && feedback.error ? feedback.text : undefined}
          />
        )}
        <EditNameDialog person={namePerson} name={personName} disabled={disabled} working={working}
          unavailable={!canManage || !!group.archived || !!namePerson?.removed || namePerson?.user_id != null} onName={setPersonName}
          onClose={closeName} onSave={saveName} feedback={feedback} />
        <PersonEmailDialog person={emailPerson} email={personEmail} disabled={disabled} working={working}
          unavailable={!canManage || !!group.archived || !!emailPerson?.removed || emailPerson?.user_id != null} onEmail={setPersonEmail}
          onClose={closePersonEmail} onDismissed={() => showPendingInvite('email')} onSave={savePersonEmail} feedback={feedback} />
        {!!managedPersonId && confirmationDialog}
        {!!managedPersonId && inviteDialog}
      </PersonInviteDialog>
      <AddPersonDialog visible={addingPerson} disabled={disabled} working={working} archived={!!group.archived} name={newName} email={newEmail}
        onName={setNewName} onEmail={setNewEmail} onClose={closeAddPerson} onDismissed={() => showPendingInvite('add')} onSave={savePerson}
        onLink={() => void createGroupLink()} feedback={feedback} />
      {!managedPersonId && inviteDialog}

      {!group.is_direct && (
        <View style={s.section}>
          <SwitchRow
            label="Simplify debts"
            icon="simplify"
            value={group.simplify_debts !== false}
            disabled={disabled || !canManage || !!group.archived || group.can_change_simplify !== true}
            onValueChange={(simplify_debts) =>
              void perform(
                'simplify',
                async () => {
                  await onAction('/simplify', { simplify_debts, version: group.version });
                },
                'Repayment setting saved.',
              )
            }
          />
          <StatusSlot
            message={
              group.can_change_simplify === false
                ? 'Finish pending payments and starting balances before changing this.'
                : "Reduces payments using everyone's net balance."
            }
          />
        </View>
      )}
      <PreviousBalances
        group={group}
        selfId={selfId}
        disabled={disabled}
        feedback={feedback}
        onAgree={(title, message, id) => {
          Alert.alert(title, message, [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Agree to balance',
              onPress: () =>
                void perform(
                  'opening',
                  async () => {
                    await onAction(`/opening-balances/${id}/acknowledge`, {});
                  },
                  'Your agreement was saved.',
                ),
            },
          ]);
        }}
      />
      {!!owner && <ExpenseDefaultsSettings group={group} selfId={selfId} owner={owner} busy={disabled || !self || !!self.removed} />}
      {canManage && (
        <>
          <Button icon="archive" title={group.archived ? 'Reopen group' : 'Archive group'} kind={group.archived ? 'tonal' : 'destructive'}
            disabled={disabled} onPress={changeArchive} />
          <DialogError message={feedback?.section === 'archive' && feedback.error ? feedback.text : undefined} />
        </>
      )}
      <GroupMembershipActions
        hidden={!!group.hidden}
        busy={disabled}
        canLeave={canLeave}
        blockedReason={canLeave ? undefined : 'Settle your balance before deleting this group.'}
        onLeave={() =>
          confirm(
            'Delete group?',
            'Leave this group and remove it from your list. Shared balances and history stay. Your saved drafts are kept.',
            () => onMembership('leave'),
            'Delete group',
          )
        }
        onRestore={() => onMembership('restore')}
      />
      {!managedPersonId && confirmationDialog}
    </View>
  );
}

const s = StyleSheet.create({
  content: { gap: 10 },
  section: { gap: 8, paddingVertical: 4 },
});
