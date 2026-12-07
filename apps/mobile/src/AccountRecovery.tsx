import { countLabel } from './countLabel';
import { Card } from './Card';
import ListRow from './ListRow';
import PersonSelectionList from './PersonSelectionList';
import DetailDialog from './DetailDialog';
import { Dialog } from './KeyboardDialog';
import React, { useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog';
import { Text } from 'react-native-paper';

import type { CachedGroup, Command, Group } from './types';
import { Button, useUI } from './ui';

export type SavedChangesProps = {
  commands: Command[];
  groups: CachedGroup[];
  busy: boolean;
  expired: boolean;
  expanded?: boolean;
  onOpen: (group: CachedGroup) => void;
  onReview: (command: Command) => void;
  onDiscard: (command: Command) => void;
  onRetry: () => void;
};

export function SavedCommandRow({
  command,
  group,
  busy,
  onOpen,
  onReview,
  openInFooter = false,
}: {
  command: Command;
  group?: CachedGroup;
  openInFooter?: boolean;
  busy: boolean;
  onOpen: (group: CachedGroup) => void;
  onReview: (command: Command) => void;
}) {
  const { ui } = useUI();
  return (
    <ListRow bodyStyle={{ gap: 6 }}>
      <Text numberOfLines={1} ellipsizeMode="tail" style={ui.rowTitle}>{String(command.body.description ?? group?.group.name ?? 'Saved change')}</Text>
      <Text numberOfLines={1} ellipsizeMode="tail" style={ui.caption}>{command.error ?? (command.state === 'pending' ? 'Pending sync' : 'Needs review')}</Text>
      {group ? (
        command.state !== 'pending' ? (
          <Button title="Review" kind="tonal" disabled={busy} onPress={() => onReview(command)} />
        ) : !openInFooter && (
          <Button title="Open" kind="tonal" disabled={busy} onPress={() => onOpen(group)} />
        )
      ) : null}
    </ListRow>
  );
}

export function SavedChanges({
  commands,
  groups,
  busy,
  expired,
  expanded = false,
  onOpen,
  onReview,
  onDiscard,
  onRetry,
}: SavedChangesProps) {
  const [discarding, setDiscarding] = useState<Command | null>(null);
  const needsReview = commands.some((command) => command.state !== 'pending');
  if (!commands.length) return null;
  const changes = commands.map(command => ({ command, group: groups.find(row => row.group.id === command.group_id) }));
  const availableGroups = [...new Set(changes.flatMap(({ group }) => group ? [group] : []))];
  const footerGroup = availableGroups.length === 1 ? availableGroups[0] : undefined;
  const discardable = changes.filter(({ group }) => !group);
  return (
    <Card>
      <DetailDialog
        busy={busy} title={needsReview ? 'Needs review' : 'Pending sync'} initialOpen={expanded || needsReview}
        actions={close => (
          <Dialog.Actions>
            <Button title="Done" kind="text" disabled={busy} onPress={close} />
            <Button title="Try again" kind="tonal" disabled={busy || expired} onPress={onRetry} />
            <Button title="Open" kind="primary" disabled={busy || !footerGroup} onPress={() => { if (footerGroup) onOpen(footerGroup); }} />
          </Dialog.Actions>
        )}
        replacement={discarding ? {
          title: 'Discard saved change?',
          onDismiss: () => setDiscarding(null),
          children: <ConfirmDialog
            visible
            embedded
            title="Discard saved change?"
            action="Discard change"
            disabled={busy}
            message="Export first if needed. This removes only your unsent change. A request already accepted by the server is kept there."
            onCancel={() => setDiscarding(null)}
            onConfirm={() => {
              setDiscarding(null);
              onDiscard(discarding);
            }}
          />,
        } : undefined}
      >
        <Card>
          {changes.map(({ command, group }) => (
            <SavedCommandRow
              key={command.command_id}
              command={command}
              group={group}
              busy={busy}
              openInFooter={!!footerGroup}
              onOpen={onOpen}
              onReview={onReview}
            />
          ))}
        </Card>
        {discardable.map(({ command }, index) => (
          <Button
            key={command.command_id}
            title="Discard saved change"
            accessibilityLabel={discardable.length > 1
              ? `Discard saved change ${String(command.body.description ?? index + 1)}` : undefined}
            kind="destructive"
            disabled={busy}
            onPress={() => setDiscarding(command)}
          />
        ))}
      </DetailDialog>
    </Card>
  );
}

export type LegacyRecoveryProps = {
  groups: Group[];
  email: string;
  selected: Record<string, string>;
  busy: boolean;
  onSelect: (groupId: string, personId: string) => void;
  onRecover: (group: Group) => void;
};

export function LegacyGroupRecovery({
  group,
  email,
  selected,
  busy,
  onSelect,
  onRecover,
}: {
  group: Group;
  email: string;
  selected?: string;
  busy: boolean;
  onSelect: (personId: string) => void;
  onRecover: () => void;
}) {
  const { ui } = useUI();
  const [confirming, setConfirming] = useState(false);
  return (
    <DetailDialog busy={busy} icon="groups" title={group.name}>
      <Text style={ui.caption}>{countLabel(group.expenses.length, 'bill')} · Who are you?</Text>
      <PersonSelectionList people={group.participants} selected={selected} disabled={busy} onSelect={onSelect} />
      <Button title="Recover these records" kind="primary" disabled={busy || !selected} onPress={() => setConfirming(true)} />
      <ConfirmDialog
        visible={confirming}
        title="Recover to this account?"
        message={`${group.name} will be linked to ${email}. Original history is kept in recovery records.`}
        action="Recover records"
        kind="primary"
        disabled={busy}
        confirmDisabled={!selected}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          if (busy || !selected) return;
          setConfirming(false);
          onRecover();
        }}
      />
    </DetailDialog>
  );
}

export function LegacyRecovery({ groups, email, selected, busy, onSelect, onRecover }: LegacyRecoveryProps) {
  const { ui } = useUI();
  if (!groups.length) return null;
  return (
    <DetailDialog busy={busy} icon="phone" title="Earlier phone records">
      <Text style={ui.caption}>
        Choose only records that belong to you. Recovery links them to {email}. No invitations are sent.
      </Text>
      <Card>
        {groups.map((group) => (
          <LegacyGroupRecovery
            key={group.id}
            group={group}
            email={email}
            selected={selected[group.id]}
            busy={busy}
            onSelect={(personId) => onSelect(group.id, personId)}
            onRecover={() => onRecover(group)}
          />
        ))}
      </Card>
    </DetailDialog>
  );
}
