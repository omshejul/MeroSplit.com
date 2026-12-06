import React from 'react';
import KeyboardDialog, { CloseDialogActions, Dialog, DialogScrollBody } from './KeyboardDialog';
import PersonRow from './PersonRow';
import RowGroup from './RowGroup';
import type { Participant } from './types';

export default function PreviousMembersDialog({
  visible,
  people,
  onClose,
}: {
  visible: boolean;
  people: Participant[];
  onClose: () => void;
}) {
  return (
    <KeyboardDialog visible={visible} onDismiss={onClose}>
      <Dialog.Title icon="people" aria-level={2}>Previous members</Dialog.Title>
      <DialogScrollBody longList gap={0}>
        <RowGroup>
          {people
            .filter((person) => person.removed)
            .map((person) => (
              <PersonRow key={person.id} name={person.name} photo={person.profile_photo} />
            ))}
        </RowGroup>
      </DialogScrollBody>
      <CloseDialogActions onClose={onClose} />
    </KeyboardDialog>
  );
}
