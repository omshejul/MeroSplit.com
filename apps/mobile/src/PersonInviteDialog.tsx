import KeyboardDialog, { DialogError, CloseDialogActions, Dialog, DialogScrollBody } from './KeyboardDialog';
import React from 'react';
import { Text } from 'react-native-paper';
import ListRow from './ListRow';
import type { Group, Participant } from './types';
import { Button, SettingsRow, useUI } from './ui';

type Invite = NonNullable<Group['invites']>[number];
export default function PersonInviteDialog({
  person,
  invites,
  busy,
  canInvite,
  canEditContact,
  canRename,
  canRemove,
  removeReason,
  error,
  onClose,
  onEmail,
  onContact,
  onShare,
  onRename,
  onRemove,
  onRevoke,
  children,
}: {
  person?: Participant;
  invites: Invite[];
  busy: boolean;
  canInvite: boolean;
  canEditContact: boolean;
  canRename: boolean;
  canRemove: boolean;
  removeReason?: string;
  error?: string;
  onClose: () => void;
  onEmail: () => void;
  onContact: () => void;
  onShare: () => void;
  onRename: () => void;
  onRemove: () => void;
  onRevoke: (invite: Invite) => void;
  children?: React.ReactNode;
}) {
  const { ui } = useUI();
  const joined = person?.user_id != null;
  return (
    <KeyboardDialog
      visible={!!person}
      dismissable={!busy}
      onDismiss={() => {
        if (!busy) onClose();
      }}
    >
      <Dialog.Title icon="personAdd">{person ? `${joined ? 'Manage' : 'Invite'} ${person.name}` : 'Invite person'}</Dialog.Title>
      <DialogScrollBody longList>
        {joined ? (
          <Text style={ui.caption}>{person?.account_email ?? 'Joined this group'}</Text>
        ) : (
          <>
            <SettingsRow
              icon="mail"
              label="Send email invite"
              description={person?.email || 'Add email'}
              disabled={busy || !canInvite}
              onPress={onEmail}
            />
            <SettingsRow icon="external" label="Share invite link" disabled={busy || !canInvite} onPress={onShare} />
            {person?.email && canEditContact && (
              <SettingsRow icon="edit" label="Edit contact email" disabled={busy} onPress={onContact} />
            )}
          </>
        )}
        {canRename && <SettingsRow icon="edit" label="Edit name" disabled={busy} onPress={onRename} />}
        {invites
          .filter((invite) => !invite.approved)
          .map((invite) => (
            <ListRow
              key={invite.id}
              trailing={
                <Button
                  title="Revoke invite"
                  icon="close"
                  kind="destructive"
                  size="small"
                  disabled={busy}
                  onPress={() => onRevoke(invite)}
                />
              }
            >
              <Text style={ui.caption}>{invite.intended_email ? 'Email invite created' : 'Invite link active'}</Text>
            </ListRow>
          ))}
        {!joined && (
          <Text style={ui.caption}>
            Shared links let someone join directly. Email invites require the invited email to be verified.
          </Text>
        )}
        {canRemove && (
          <Button icon="remove" title="Remove person" kind="destructive" disabled={busy || !!removeReason} onPress={onRemove} />
        )}
        {!!removeReason && <Text style={ui.caption}>{removeReason}</Text>}
        {!!error && <DialogError message={error} />}
      </DialogScrollBody>
      <CloseDialogActions disabled={busy} onClose={onClose} />
      {children}
    </KeyboardDialog>
  );
}
