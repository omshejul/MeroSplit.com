import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import type { Group } from './types';
import { Button, ErrorText, SectionHeading, SettingsRow, useUI } from './ui';
import KeyboardDialog, { CancelDialogActions, Dialog, DialogScrollBody } from './KeyboardDialog';
import { ConfirmDialog } from './ConfirmDialog';
import PersonRow from './PersonRow';
import { Card } from './Card';
import { ErrorState } from './UIStates';
import { SplitFields } from './SplitFields';
import { startingDraft } from './billFormModel';
import { defaultExpenseChoices, readExpenseDefaults, saveExpenseDefaults } from './expenseDefaults';
import type { ExpenseDefaults } from './expenseDefaults';
import { getDatabase } from './native';
import { useToast } from './Toast';

function DefaultsEditor({
  group,
  selfId,
  owner,
  onClose,
}: {
  group: Group;
  selfId: string;
  owner: string;
  onClose: () => void;
}) {
  const { ui } = useUI(),
    toast = useToast();
  const [choices, setChoices] = useState<ExpenseDefaults | null>(null),
    [error, setError] = useState(''),
    [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [template] = useState(() => startingDraft(group, undefined, selfId));
  const lock = useRef(false),
    mounted = useRef(true);
  async function load() {
    setError('');
    try {
      const saved = await readExpenseDefaults(await getDatabase(), owner, group.id);
      if (mounted.current) setChoices(defaultExpenseChoices(group, selfId, saved));
    } catch {
      if (mounted.current) setError('Could not load bill defaults. Try again.');
    }
  }
  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
    };
  }, []);
  const active = group.participants.filter((person) => !person.removed);
  const label = (id: string) => {
    const person = group.participants.find((person) => person.id === id);
    const duplicates = active.filter((value) => value.name === person?.name);
    const index = duplicates.length > 1 ? ` (${duplicates.findIndex((value) => value.id === id) + 1})` : '';
    const you = id === selfId && person?.name.toLowerCase() !== 'you' ? ' (you)' : '';
    return `${person?.name ?? 'Unknown person'}${index}${you}`;
  };
  async function save(reset = false) {
    if (lock.current || !choices) return;
    lock.current = true;
    setSaving(true);
    setError('');
    try {
      if (!reset && (!choices.payerIds.length || !choices.participantIds.length))
        throw new Error('Choose at least one payer and one person to share the bill.');
      await saveExpenseDefaults(
        await getDatabase(),
        owner,
        group.id,
        reset ? null : defaultExpenseChoices(group, selfId, choices),
      );
      if (mounted.current) {
        toast(reset ? 'Defaults reset.' : 'Defaults saved.');
        onClose();
      }
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : 'Could not save bill defaults. Try again.');
    } finally {
      lock.current = false;
      if (mounted.current) setSaving(false);
    }
  }
  return (
    <KeyboardDialog
      visible
      dismissable={!saving}
      onDismiss={() => {
        if (!saving) onClose();
      }}
    >
      <Dialog.Title icon="settings">Bill defaults</Dialog.Title>
      <DialogScrollBody>
        <Text style={ui.caption}>Saved on this device for new bills. Existing bills and drafts stay as they are.</Text>
        {choices ? (
          <>
            <SectionHeading>Who paid?</SectionHeading>
            <Card flush>
              {active.map((person) => {
                const checked = choices.payerIds.includes(person.id);
                return (
                  <PersonRow
                    key={person.id}
                    name={person.name}
                    photo={person.profile_photo}
                    title={label(person.id)}
                    accessibilityLabel={label(person.id)}
                    selection={{ role: 'checkbox', checked }}
                    disabled={saving}
                    style={{ paddingHorizontal: 0 }}
                    onPress={() => {
                      setError('');
                      setChoices({
                        ...choices,
                        payerIds: checked
                          ? choices.payerIds.filter((id) => id !== person.id)
                          : [...choices.payerIds, person.id],
                      });
                    }}
                  />
                );
              })}
            </Card>
            {choices.payerIds.length > 1 && (
              <Text style={ui.caption}>
                The amount starts equally divided between payers. You can change it on each bill.
              </Text>
            )}
            <SectionHeading>Split between</SectionHeading>
            <SplitFields
              participants={active}
              draft={{ ...template, ...choices }}
              disabled={saving}
              preserveRemoved={false}
              label={label}
              status=""
              onChange={(patch) => {
                setError('');
                const participants = patch.participantIds;
                const allParticipants = participants
                  ? active.every((person) => participants.includes(person.id))
                  : choices.allParticipants;
                setChoices({ ...choices, ...patch, allParticipants });
              }}
            />
            {choices.mode === 'exact' && <Text style={ui.caption}>Exact amounts must add up to each new bill's total.</Text>}
            <Button title="Reset defaults" kind="destructive" disabled={saving} onPress={() => setConfirmReset(true)} />
          </>
        ) : !error ? (
          <Text style={ui.caption}>Loading defaults…</Text>
        ) : (
          <ErrorState error={error} onRetry={() => void load()} />
        )}
        {!!choices && <ErrorText live>{error}</ErrorText>}
      </DialogScrollBody>
      <CancelDialogActions disabled={saving} onCancel={onClose}>
        <Button
          title={saving ? 'Saving…' : 'Save defaults'}
          kind="primary"
          disabled={saving || !choices}
          onPress={() => void save()}
        />
      </CancelDialogActions>
      <ConfirmDialog
        visible={confirmReset}
        title="Reset bill defaults?"
        message="New bills will use the group's starting settings."
        action="Reset defaults"
        disabled={saving}
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          setConfirmReset(false);
          void save(true);
        }}
      />
    </KeyboardDialog>
  );
}
export default function BillDefaultsSettings({
  group,
  selfId,
  owner,
  busy,
}: {
  group: Group;
  selfId: string;
  owner: string;
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <SettingsRow icon="settings" label="Bill defaults" disabled={busy} onPress={() => setOpen(true)} />
      {open && <DefaultsEditor group={group} selfId={selfId} owner={owner} onClose={() => setOpen(false)} />}
    </View>
  );
}
