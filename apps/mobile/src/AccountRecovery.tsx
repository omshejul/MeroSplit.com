import { countLabel } from './countLabel';
import RowGroup from './RowGroup';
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
  onDiscard,
  openInFooter = false,
}: {
  command: Command;
  group?: CachedGroup;
  openInFooter?: boolean;
  busy: boolean;
  onOpen: (group: CachedGroup) => void;
  onReview: (command: Command) => void;
  onDiscard: (command: Command) => void;
}) {
  const { ui } = useUI();
  return (
    <ListRow bodyStyle={{ gap: 6 }}>
      <Text style={ui.rowTitle}>{String(command.body.description ?? group?.group.name ?? 'Saved change')}</Text>
      <Text style={ui.caption}>{command.error ?? (command.state === 'pending' ? 'Pending sync' : 'Needs review')}</Text>
      {group ? (
        command.state !== 'pending' ? (
          <Button title="Review" kind="text" disabled={busy} onPress={() => onReview(command)} />
        ) : !openInFooter && (
          <Button title="Open" kind="text" disabled={busy} onPress={() => onOpen(group)} />
        )
      ) : (
        <Button title="Discard saved change" kind="destructive" disabled={busy} onPress={() => onDiscard(command)} />
      )}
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
  const pendingGroupIds = new Set(commands.map(command => command.group_id));
  const footerGroup = !needsReview && pendingGroupIds.size === 1 ? groups.find(group => pendingGroupIds.has(group.group.id)) : undefined;
  return (
    <>
      <DetailDialog
        busy={busy} title={needsReview ? 'Needs review' : 'Pending sync'} initialOpen={expanded || needsReview}
        actions={close => (
          <Dialog.Actions>
            <Button title="Done" kind="text" disabled={busy} onPress={close} />
            {!expired && <Button title="Try again" kind="tonal" disabled={busy} onPress={onRetry} />}
            {footerGroup && <Button title="Open" kind="primary" disabled={busy} onPress={() => onOpen(footerGroup)} />}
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
        <RowGroup>
          {commands.map((command) => (
            <SavedCommandRow
              key={command.command_id}
              command={command}
              group={groups.find((group) => group.group.id === command.group_id)}
              busy={busy}
              openInFooter={!!footerGroup}
              onOpen={onOpen}
              onReview={onReview}
              onDiscard={setDiscarding}
            />
          ))}
        </RowGroup>
      </DetailDialog>
    </>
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
    </DetailDialog>
  );
}
