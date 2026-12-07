import React from 'react';
import { Text } from 'react-native-paper';
import EditableName from './EditableName';
import PersonRow from './PersonRow';
import { concentricRadius, radii } from './theme';
import { Button, IconAction, useUI } from './ui';
import type { Group, Participant } from './types';
import type { MemberSettingsProps } from './memberSettingsTypes';

export default function MemberRow({
  group,
  person,
  selfId,
  canManage,
  disabled,
  onInvite,
  onAction,
  canEditNickname,
}: {
  group: Group;
  person: Participant;
  selfId: string;
  canManage: boolean;
  disabled: boolean;
  onInvite: () => void;
  canEditNickname: boolean;
  onAction: MemberSettingsProps['onAction'];
}) {
  const { ui } = useUI();
  const self = person.id === selfId,
    joined = person.user_id != null;
  const isOwner = joined && person.user_id === group.owner_id;
  const title = `${person.name}${self && person.name.toLowerCase() !== 'you' ? ' (you)' : ''}`;
  const editable = !group.is_direct && canEditNickname && !person.removed;
  const subtitle = joined && !person.removed ? person.account_email : !joined && !isOwner ? 'Not joined' : undefined;
  const details = [isOwner && 'Organizer', subtitle].filter(Boolean).join(' · ');
  return (
    <PersonRow
      name={person.name}
      title={title}
      titleLines={1}
      photo={person.profile_photo}
      avatarRadius={concentricRadius(radii.surface, 12)}
      style={{ paddingLeft: 0, paddingRight: 8 }}
      titleContent={
        editable ? (
          <EditableName
            name={person.name}
            displayName={title}
            title="Group nickname"
            label={`Edit nickname for ${person.name}`}
            path={`/participants/${person.id}/nickname`}
            version={group.version}
            busy={disabled}
            editable
            onAction={onAction}
            allowEmpty
            inline
          />
        ) : undefined
      }
      trailing={
        canManage &&
        !self &&
        !isOwner &&
        (joined ? (
          <IconAction name="more" label={`Manage ${person.name}`} disabled={disabled} onPress={onInvite} />
        ) : (
          <Button
            title="Invite"
            icon="mail"
            accessibilityLabel={`Invite ${person.name}`}
            disabled={disabled || !!group.archived}
            onPress={onInvite}
          />
        ))
      }
    >
      {!!details && <Text numberOfLines={1} ellipsizeMode="tail" accessibilityLabel={details} style={ui.rowSub}>{details}</Text>}
    </PersonRow>
  );
}
