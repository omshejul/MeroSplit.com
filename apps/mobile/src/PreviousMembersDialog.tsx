import React from 'react';
import KeyboardDialog, { CloseDialogActions, Dialog, DialogScrollBody } from './KeyboardDialog';
import PersonRow from './PersonRow';
import { Card } from './Card';
import { RaisedListSurface } from './cardRows';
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
        <RaisedListSurface.Provider value>
          <Card list>
            {people
              .filter((person) => person.removed)
              .map((person) => (
                <PersonRow key={person.id} name={person.name} />
              ))}
          </Card>
        </RaisedListSurface.Provider>
      </DialogScrollBody>
      <CloseDialogActions onClose={onClose} />
    </KeyboardDialog>
  );
}
