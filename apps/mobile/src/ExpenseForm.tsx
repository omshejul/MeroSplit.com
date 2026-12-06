import { useLoading } from './LoadingOverlay';
import RowGroup from './RowGroup';
import PersonChoice from './PersonChoice';
import PersonRow from './PersonRow';
import { NoticeBanner } from './UIStates';
import { animateLayout } from './layoutTransition';
import { currencySymbol } from './currency';
import Form from './Form';
import { ScreenDraftDiscard, useScreenRemovalLock } from './screenRemoval';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Switch, View, useWindowDimensions, type TextInput } from 'react-native';
import { Text } from 'react-native-paper';
import * as Crypto from 'expo-crypto';
import { adjustmentToPaise, formatMoney, integer, rupeesToPaise, validateExpense } from './accounting';
import type { Split } from './accounting';
import type { Expense, Group } from './types';
import { Button, DateField, ErrorText, Icon, SettingsRow, useUI } from './ui';
import { AmountField, TextField } from './FormFields';
import DraftAttachment from './DraftAttachment';
import NotesField from './NotesField';
import type { PendingMediaUpload } from './media';
import { clearStagedMedia } from './media';
import BillPeople from './BillPeople';
import SplitPersonRow from './SplitPersonRow';
import { expenseDraftStore, type QuickSplitDraftContext } from './expenseDraft';
import { defaultExpenseChoices, defaultPayerAmounts } from './expenseDefaults';
import { shortPersonName } from './billTargets';
import type { ExpenseDefaults } from './expenseDefaults';
import { getDatabase } from './native';
import { useFoldRegions } from './FoldRegions';
import { usableFoldRegion } from './foldGeometry';

export type ExpenseFormDraft = {
  schemaVersion: 1; groupId: string; expenseId: string | null; id: string; expenseVersion: number;
  description: string; amount: string; date: string; time?: string | null; notes: string;
  payerIds: string[]; payerAmounts: Record<string, string>; multiplePayers?: boolean; equalDefaultPayers?: boolean; mode: Split['mode'];
  attachment?: PendingMediaUpload; startNew?: boolean; participantIds: string[]; splitValues: Record<string, string>;
};
type Props = {
  group: Group; groupName?: string; expense?: Expense; selfId: string; busy: boolean; autoFocusAmount?: boolean; quickSplit?: boolean; reusableSplit?: boolean;
  owner: string; writes: { current: Promise<void> };
  quickSplitContext?: QuickSplitDraftContext; onDiscard?: () => void;
  onSave: (expense: Expense, attachment?: PendingMediaUpload, onQueued?: () => void, startNew?: boolean) => Promise<void>;
};

const today = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
const rupees = (value: string) => { const signed = integer(value, true), amount = signed < 0n ? -signed : signed; return `${signed < 0n ? '-' : ''}${amount / 100n}.${(amount % 100n).toString().padStart(2, '0')}`; };
const paise = (value: string) => ['0', '0.0', '0.00'].includes(value) ? '0' : rupeesToPaise(value);
const descriptionError = 'Enter a description of up to 200 characters.';

const usesPayerAmounts = (draft: ExpenseFormDraft) => draft.multiplePayers === true || draft.payerIds.length > 1;
function payerDifference(draft: ExpenseFormDraft): bigint | null {
  if (!usesPayerAmounts(draft)) return null;
  try {
    return integer(rupeesToPaise(draft.amount)) - draft.payerIds.reduce((sum, id) => sum + integer(paise(draft.payerAmounts[id] || '0')), 0n);
  } catch { return null; }
}

export function startingDraft(group: Group, expense: Expense | undefined, selfId: string, defaults?: ExpenseDefaults | null): ExpenseFormDraft {
  const ids = group.participants.map(person => person.id);
  const choices = defaultExpenseChoices(group, selfId, defaults);
  return {
    schemaVersion: 1, groupId: group.id, expenseId: expense?.id ?? null, id: expense?.id ?? Crypto.randomUUID(), expenseVersion: expense?.version ?? 0,
    description: expense?.description ?? '', amount: expense ? rupees(expense.total) : '', date: expense?.date ?? today(), time: expense ? expense.time : null, notes: expense?.notes ?? '',
    payerIds: expense ? ids.filter(id => integer(expense.paid[id] ?? '0') > 0n) : choices.payerIds,
    payerAmounts: expense ? Object.fromEntries(ids.map(id => [id, rupees(expense.paid[id] ?? '0')])) : {},
    ...(!expense && choices.payerIds.length > 1 ? { multiplePayers: true, equalDefaultPayers: true } : {}),
    mode: expense?.split.mode ?? choices.mode, participantIds: expense ? Object.keys(expense.split.values) : choices.participantIds,
    splitValues: expense ? Object.fromEntries(Object.entries(expense.split.values).map(([id, value]) => [id, expense.split.mode === 'exact' || expense.split.mode === 'adjustment' ? rupees(value) : value])) : choices.splitValues,
  };
}

type ExpenseSelectionProps = {
  participants: Group['participants']; draft: ExpenseFormDraft; disabled: boolean; preserveRemoved: boolean;
  label: (id: string) => string; onChange: (patch: Partial<ExpenseFormDraft>) => void; status: string;
};
const splitModes = { equal: 'Equally', exact: 'Exact amounts', percent: 'Percentages', shares: 'Shares', adjustment: 'By adjustment' } as const;

function PayerAdjustment({ difference, name, onPress }: { difference: bigint; name: string; onPress: () => void }) {
  const { ui } = useUI(), adding = difference > 0n, amount = formatMoney((adding ? difference : -difference).toString());
  return <Button kind="plain" accessibilityRole="button" accessibilityLabel={`${adding ? 'Add' : 'Subtract'} ${amount} ${adding ? 'to' : 'from'} ${name}`} onPress={onPress} style={styles.adjustTouch}>
    <View style={[styles.adjustChip, { backgroundColor: adding ? '#4ADE80' : '#F87171' }]}>
      <Text style={[ui.caption, styles.adjustText, { color: adding ? '#052E16' : '#450A0A' }]}>{adding ? '+' : '−'}{amount}</Text>
    </View>
  </Button>;
}

function SelectionButton({ participants, selected, disabled, label, onChange }: {
  participants: Group['participants']; selected: string[]; disabled: boolean; label: string; onChange: (ids: string[]) => void;
}) {
  const selectable = participants.filter(person => !person.removed).map(person => person.id);
  const all = selectable.length > 0 && selectable.every(id => selected.includes(id));
  const title = all ? 'Clear All' : 'Select All';
  return <Button title={title} accessibilityLabel={`${title} ${label}`} kind="outlined" compact disabled={disabled || !selectable.length} style={{ alignSelf: 'flex-end' }} onPress={() => {
    if (disabled) return;
    const locked = selected.filter(id => participants.some(person => person.id === id && person.removed));
    onChange([...locked, ...(all ? [] : selectable)]);
  }} />;
}

function PayerFields({ participants, draft, disabled, preserveRemoved, label, onChange, status, onToggle, onAdjust, onDone }: ExpenseSelectionProps & { onToggle: (id: string) => void; onAdjust: (id: string) => void; onDone?: () => void }) {
  const { ui, motion } = useUI();
  const difference = payerDifference(draft);
  const people = participants.filter(person => !person.removed || draft.payerIds.includes(person.id));
  const locked = preserveRemoved && people.some(person => person.removed && draft.payerIds.includes(person.id));
  const singlePayer = draft.payerIds.find(id => people.some(person => person.id === id && !person.removed)) ?? people.find(person => !person.removed)?.id;
  if (!usesPayerAmounts(draft)) return <RowGroup style={styles.reveal}>
    <View accessibilityRole="radiogroup" accessibilityLabel="Choose payer">
      {people.map(person => <PersonRow key={person.id} name={person.name} photo={person.profile_photo} title={label(person.id)} accessibilityRole="radio" accessibilityLabel={label(person.id)}
        accessibilityState={{ checked: draft.payerIds.includes(person.id), disabled: disabled || locked || !!person.removed }} disabled={disabled || locked || !!person.removed}
        trailing={draft.payerIds.includes(person.id) ? <Icon name="tick" /> : undefined}
        onPress={() => { if (disabled || locked || person.removed) return; onToggle(person.id); onDone?.(); }} />)}
    </View>
    {people.length > 1 && <SettingsRow icon="people" label="Multiple people" disabled={disabled} onPress={() => onChange({ multiplePayers: true,
      payerAmounts: draft.payerIds.length === 1 ? { ...draft.payerAmounts, [draft.payerIds[0]]: draft.amount } : draft.payerAmounts })} />}
  </RowGroup>;
  return <RowGroup style={styles.reveal}>
    <SettingsRow icon="me" label="One person" disabled={disabled || locked || !singlePayer} onPress={() => { if (disabled || locked || !singlePayer) return; onChange({ multiplePayers: false, payerIds: [singlePayer] }); }} />
    {locked && <Text style={ui.caption}>Keep removed people's paid amounts unchanged.</Text>}
    <SelectionButton participants={participants} selected={draft.payerIds} disabled={disabled} label="payers" onChange={payerIds => onChange({ payerIds })} />
    {people.map(person => <SplitPersonRow key={`payer-${person.id}`} person={person} title={label(person.id)} mode="exact"
      selected={draft.payerIds.includes(person.id)} disabled={disabled || (preserveRemoved && !!person.removed)} editable={!disabled && !person.removed}
      inputLabel={`Paid by ${label(person.id)} (${currencySymbol()})`} value={draft.payerAmounts[person.id] ?? ''}
      onToggle={() => { animateLayout(!!motion?.enabled); onToggle(person.id); }}
      onChange={value => onChange({ payerAmounts: { ...draft.payerAmounts, [person.id]: value } })}
      right={draft.payerIds.includes(person.id) && !disabled && !person.removed && difference !== null && difference !== 0n && integer(paise(draft.payerAmounts[person.id] || '0')) + difference >= 0n
        ? <PayerAdjustment difference={difference} name={label(person.id)} onPress={() => onAdjust(person.id)} /> : null} />)}
    {!!status && <Text accessibilityLiveRegion="polite" style={ui.caption}>{status}</Text>}
  </RowGroup>;
}

export function SplitFields({ participants, draft, disabled, preserveRemoved, label, onChange, status, wrapMethods = false }: ExpenseSelectionProps & { wrapMethods?: boolean }) {
  const { ui, palette } = useUI();
  let shares: Record<string, string> = {}, previewError = '';
  try {
    const total = rupeesToPaise(draft.amount);
    const values = Object.fromEntries(draft.participantIds.map(id => [id, draft.mode === 'equal' ? '1' : draft.mode === 'exact' ? paise(draft.splitValues[id] ?? '') : draft.mode === 'adjustment' ? adjustmentToPaise(draft.splitValues[id] || '0') : draft.splitValues[id] ?? '']));
    shares = validateExpense(total, { [draft.participantIds[0]]: total }, { mode: draft.mode, values }, participants.map(person => person.id)).shares;
  } catch (error) { if (draft.mode === 'adjustment' && draft.amount && draft.participantIds.length) previewError = error instanceof Error ? error.message : 'Review the adjustments.'; }
  return <RowGroup style={styles.reveal}>
    <View accessibilityRole="radiogroup" accessibilityLabel="Split method" style={[styles.methods, wrapMethods && { flexWrap: 'wrap' }, { borderColor: palette.line }]}>
      {Object.entries(splitModes).map(([mode, title]) => <Button key={mode} title={title} kind="plain" accessibilityRole="radio" accessibilityState={{ checked: draft.mode === mode, disabled }} disabled={disabled}
        onPress={() => { if (draft.mode !== mode) { onChange({ mode: mode as Split['mode'], splitValues: Object.fromEntries(draft.participantIds.map(id => [id, mode === 'shares' ? '1' : ''])) }); } }}
        style={[styles.method, wrapMethods && { flexBasis: 100 }, { backgroundColor: draft.mode === mode ? palette.soft : 'transparent' }]}>
        {mode === 'exact' ? <Text accessible={false} style={[ui.body, { color: draft.mode === mode ? palette.accent : palette.text, fontSize: 23, lineHeight: 28 }]}>{currencySymbol()}</Text>
          : <Icon name={mode === 'equal' ? 'equal' : mode === 'percent' ? 'percent' : mode === 'adjustment' ? 'adjustment' : 'shares'} size={23} color={draft.mode === mode ? palette.accent : palette.text} />}
        <Text style={[ui.caption, { color: draft.mode === mode ? palette.accent : palette.text, textAlign: 'center' }]}>{mode === 'equal' ? 'Equally' : mode === 'exact' ? 'Amounts' : mode === 'percent' ? 'Percent' : mode === 'adjustment' ? 'Adjust' : 'Shares'}</Text>
      </Button>)}
    </View>
    <Text style={ui.caption}>{!draft.participantIds.length ? 'Choose who to include.' : draft.mode === 'equal' ? `Split equally between ${draft.participantIds.length} ${draft.participantIds.length === 1 ? 'person' : 'people'}.` : draft.mode === 'exact' ? 'Enter what each person owes.' : draft.mode === 'percent' ? 'Enter each person’s percentage.' : draft.mode === 'adjustment' ? 'Add or subtract an amount per person. The rest is split equally.' : 'Enter each person’s number of shares.'}</Text>
    <SelectionButton participants={participants} selected={draft.participantIds} disabled={disabled} label="people to split" onChange={participantIds => onChange({ participantIds })} />
    {participants.filter(person => !person.removed || draft.participantIds.includes(person.id)).map(person => draft.mode !== 'equal' ? <SplitPersonRow key={`share-${person.id}`} person={person} title={label(person.id)}
      selected={draft.participantIds.includes(person.id)} disabled={disabled || (preserveRemoved && !!person.removed)} editable={!disabled && !person.removed}
      amount={!draft.participantIds.includes(person.id) ? 'Not included' : shares[person.id] !== undefined ? formatMoney(shares[person.id]) : undefined}
      mode={draft.mode} value={draft.splitValues[person.id] ?? ''}
      onToggle={() => { onChange({ participantIds: draft.participantIds.includes(person.id) ? draft.participantIds.filter(id => id !== person.id) : [...draft.participantIds, person.id] }); }}
      onChange={value => onChange({ splitValues: { ...draft.splitValues, [person.id]: value } })} /> : <View key={`share-${person.id}`} style={styles.field}>
      <PersonChoice person={person} amount={!draft.participantIds.includes(person.id) ? 'Not included' : shares[person.id] !== undefined ? formatMoney(shares[person.id]) : undefined} title={label(person.id)} selected={draft.participantIds.includes(person.id)} disabled={disabled || (preserveRemoved && !!person.removed)}
        onPress={() => { onChange({ participantIds: draft.participantIds.includes(person.id) ? draft.participantIds.filter(id => id !== person.id) : [...draft.participantIds, person.id] }); }} />
    </View>)}
    {!!previewError && <ErrorText live>{previewError}</ErrorText>}
    {draft.mode !== 'equal' && !!status && <Text accessibilityLiveRegion="polite" style={ui.caption}>{status}</Text>}
  </RowGroup>;
}

export default function ExpenseForm({ group, groupName = group.name, expense, selfId, busy, autoFocusAmount, onSave, owner, writes, quickSplit = false, reusableSplit = false, quickSplitContext, onDiscard }: Props) {
  const { ui } = useUI();
  const [draft, setDraft] = useState(() => startingDraft(group, expense, selfId)), [error, setError] = useState(''), [saving, setSaving] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const [addingNote, setAddingNote] = useState(false);
  const amountInput = useRef<React.ComponentRef<typeof TextInput>>(null), didFocusAmount = useRef(false);
  const draftRef = useRef(draft), descriptionInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const handedOff = useRef(false), mounted = useRef(true), discard = useContext(ScreenDraftDiscard);
  const pendingSave = useRef<Promise<void> | null>(null);
  const [ready, setReady] = useState(false);
  const { width: windowWidth = 0, height: windowHeight = 0, fontScale = 1 } = useWindowDimensions();
  const [contentFrame, setContentFrame] = useState({ x: 0, width: 0 });
  const formFrame = useRef<React.ComponentRef<typeof View>>(null);
  const regions = useFoldRegions();
  const divisions = regions.filter(region => region.kind === 'division' && region.frame.height > region.frame.width);
  useEffect(() => { formFrame.current?.measureInWindow(x => setContentFrame(previous => previous.x === x ? previous : { ...previous, x })); }, [windowWidth, regions]);
  const panel = usableFoldRegion({ x: contentFrame.x, y: 0, width: contentFrame.width, height: windowHeight }, divisions);
  const division = divisions.find(region => region.frame.x > contentFrame.x && region.frame.x + region.frame.width < contentFrame.x + contentFrame.width);
  const foldGap = division ? Math.max(24, division.frame.width) : 24;
  const firstWidth = division ? division.frame.x - contentFrame.x - (foldGap - division.frame.width) / 2 : (contentFrame.width - 24) / 2;
  const secondWidth = contentFrame.width - firstWidth - foldGap;
  const expanded = windowHeight >= 480 && divisions.length <= 1 && (!!division || panel.width === contentFrame.width) && Math.min(firstWidth, secondWidth) >= 320 * Math.max(1, fontScale);
  const constrained = contentFrame.width > 0 && !expanded && panel.width < contentFrame.width;
  const storage = useRef<ReturnType<typeof expenseDraftStore> | null>(null);
  if (!storage.current) storage.current = expenseDraftStore(owner, group.id, expense?.id ?? null, writes, getDatabase,
    async expired => { if (expired.attachment) await clearStagedMedia(expired.attachment.file); }, Date.now, quickSplitContext);
  const store = storage.current;
  const discarded = useRef(onDiscard); discarded.current = onDiscard;
  useEffect(() => {
    mounted.current = true;
    const restored = (initial: ExpenseFormDraft | null, saved: boolean) => {
      if (!mounted.current) return;
      if (initial) { draftRef.current = initial; setDraft(initial); }
      discard.hasDraft = saved || discard.hasDraft === true;
      setReady(true);
    };
    void store.read().then(saved => {
      if (saved || expense || quickSplit) { restored(saved, !!saved); return; }
      return store.readDefaults().then(defaults => restored(startingDraft(group, undefined, selfId, defaults), false));
    }).catch(() => { if (mounted.current) setError('Could not restore this saved bill or its defaults. Your draft is still on this device.'); });
    const remove = async () => {
      if (handedOff.current) return true;
      if (lock.current) return false;
      lock.current = true;
      try {
        await store.write(null);
        if (draftRef.current.attachment) await clearStagedMedia(draftRef.current.attachment.file);
        discarded.current?.();
        return true;
      } catch { if (mounted.current) setError('Could not discard this draft. Try again.'); return false; }
      finally { lock.current = false; }
    };
    discard.current = remove;
    return () => { mounted.current = false; if (discard.current === remove) { discard.current = null; discard.hasDraft = undefined; } };
  }, [store, discard]);
  const lock = useRef(false), disabled = !ready || busy || saving || fileBusy || handedOff.current;
  useEffect(() => {
    if (!autoFocusAmount || disabled || group.archived || didFocusAmount.current || !amountInput.current) return;
    didFocusAmount.current = true;
    amountInput.current.focus();
  }, [autoFocusAmount, disabled, group.archived]);
  const focusDescription = Platform.OS !== 'ios' && !expense && !group.archived ? () => descriptionInput.current?.focus() : undefined;
  useLoading(!ready && !error || saving || fileBusy);
  useScreenRemovalLock(saving || fileBusy);
  const acceptedExpense = group.expenses.find(value => value.id === draft.id) ?? (group.focused_expense?.id === draft.id ? group.focused_expense : undefined);
  const label = (id: string) => {
    const person = group.participants.find(value => value.id === id)!;
    const matching = group.participants.filter(value => value.name === person.name);
    return `${person.name}${person.removed ? ' (removed)' : ''}${matching.length > 1 ? ` (${matching.findIndex(value => value.id === id) + 1})` : ''}${id === selfId && person.name.trim().toLowerCase() !== 'you' ? ' (you)' : ''}`;
  };
  function change(patch: Partial<ExpenseFormDraft>) {
    discard.hasDraft = true;
    if (patch.amount !== undefined && draftRef.current.equalDefaultPayers) patch = { ...patch, payerAmounts: defaultPayerAmounts(patch.amount, draftRef.current.payerIds) };
    else if (patch.payerAmounts !== undefined || patch.payerIds !== undefined) patch = { ...patch, equalDefaultPayers: false };
    const next = { ...draftRef.current, ...patch };
    draftRef.current = next; setDraft(next); setError('');
    const pending = store.write(next);
    void pending.catch(() => { if (mounted.current && draftRef.current === next) setError('Could not save this draft on the device. Try again.'); });
    return pending;
  }
  function togglePayer(id: string) {
    if (disabled || group.archived || !group.participants.some(person => person.id === id && !person.removed)) return;
    const current = draftRef.current;
    if (!usesPayerAmounts(current)) { change({ payerIds: [id] }); return; }
    const payerIds = current.payerIds.includes(id) ? current.payerIds.filter(value => value !== id) : [...current.payerIds, id];
    change({ payerIds, multiplePayers: true });
  }
  function adjustPayer(id: string) {
    const current = draftRef.current, difference = payerDifference(current);
    if (disabled || lock.current || group.archived || difference === null || difference === 0n || !current.payerIds.includes(id) || !group.participants.some(person => person.id === id && !person.removed)) return;
    const amount = integer(paise(current.payerAmounts[id] || '0')) + difference;
    if (amount >= 0n) change({ payerAmounts: { ...current.payerAmounts, [id]: rupees(amount.toString()) } });
  }
  async function save() {
    if (!ready || lock.current || busy || fileBusy || handedOff.current || group.archived) return;
    setError('');
    try {
      if (!draft.description.trim() || draft.description.trim().length > 200) { descriptionInput.current?.focus(); throw new Error(descriptionError); }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date) || Number.isNaN(Date.parse(draft.date)) || new Date(draft.date).toISOString().slice(0, 10) !== draft.date) throw new Error('Choose a valid date.');
      if (draft.notes.length > 2000) throw new Error('Notes can contain up to 2,000 characters.');
      const total = rupeesToPaise(draft.amount);
      if (!draft.payerIds.length) throw new Error('Choose someone who paid.');
      const paid = Object.fromEntries(draft.payerIds.map(id => [id, !usesPayerAmounts(draft) ? total : paise(draft.payerAmounts[id] ?? '')]));
      if (!draft.participantIds.length) throw new Error('Choose someone to share this expense.');
      const split: Split = { mode: draft.mode, values: Object.fromEntries(draft.participantIds.map(id => [id,
        draft.mode === 'equal' ? '1' : draft.mode === 'exact' ? paise(draft.splitValues[id] ?? '') : draft.mode === 'adjustment' ? adjustmentToPaise(draft.splitValues[id] || '0') : draft.splitValues[id] ?? '',
      ])) };
      const vectors = validateExpense(total, paid, split, group.participants.filter(person => acceptedExpense || !person.removed).map(person => person.id));
      if (group.participants.some(person => person.removed &&
        (BigInt(vectors.paid[person.id] ?? '0') !== BigInt(acceptedExpense?.paid[person.id] ?? '0') ||
          BigInt(vectors.shares[person.id] ?? '0') !== BigInt(acceptedExpense?.shares[person.id] ?? '0')))) {
        throw new Error('Keep removed people’s paid amounts and shares unchanged.');
      }
      lock.current = true; setSaving(true);
      pendingSave.current = Promise.resolve().then(() => onSave({ id: draft.id, version: draft.expenseVersion, description: draft.description.trim(), total, ...vectors, split,
        date: draft.date, ...(draft.time !== undefined ? {time: draft.time} : {}), notes: draft.notes, category: expense?.category ?? 'general', category_auto: expense?.category_auto ?? ['', 'general', 'other'].includes((expense?.category ?? '').trim().toLowerCase()), deleted: false }, draft.attachment, () => { handedOff.current = true; void store.write(null).catch(() => {}); }, draft.startNew));
      await pendingSave.current;
      handedOff.current = true;
      await store.write(null);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Could not save the expense. Try again.';
      setError(message);
    }
    finally { lock.current = false; setSaving(false); }
  }
  const people = draft.participantIds.map(id => quickSplit ? id === selfId ? 'You' : shortPersonName(label(id)) : label(id));
  const everyone = people.length === group.participants.filter(person => !person.removed).length && !draft.participantIds.some(id => group.participants.find(person => person.id === id)?.removed);
  const between = people.length ? `${quickSplit ? people.join(', ') : everyone ? 'Everyone' : `${people.length} people`} · ${splitModes[draft.mode].toLowerCase()}` : 'Choose people';
  let splitStatus = '', payerStatus = '';
  try {
    if (draft.mode === 'exact' || draft.mode === 'percent') {
      const sum = draft.participantIds.reduce((value, id) => value + integer(paise(draft.splitValues[id] || '0')), 0n);
      const target = draft.mode === 'percent' ? 10_000n : integer(rupeesToPaise(draft.amount));
      const difference = target - sum, absolute = (difference < 0n ? -difference : difference).toString();
      const display = draft.mode === 'percent' ? `${rupees(absolute)}%` : formatMoney(absolute);
      splitStatus = difference === 0n ? 'Adds up.' : `${display} ${difference > 0n ? 'left to split' : 'too much'}.`;
    }
  } catch { /* The save action keeps the existing accounting validation authoritative. */ }
  const difference = payerDifference(draft);
  if (difference !== null) payerStatus = difference === 0n ? 'Adds up to the bill.' : `${formatMoney((difference < 0n ? -difference : difference).toString())} ${difference > 0n ? 'still to add' : 'too much'}.`;
  let formattedTotal: string | undefined;
  try { formattedTotal = formatMoney(rupeesToPaise(draft.amount)); } catch { /* Keep incomplete input editable. */ }
  const compactAttachment = quickSplit && !draft.attachment;
  return <Form label="Bill" style={styles.form} onSubmit={() => { if (!disabled && !group.archived) void save(); }}>
    <View ref={formFrame} testID="bill-frame" onLayout={event => {
      const width = event.nativeEvent.layout.width;
      setContentFrame(previous => previous.width === width ? previous : { ...previous, width });
      formFrame.current?.measureInWindow(x => setContentFrame(previous => previous.x === x ? previous : { ...previous, x }));
    }}>
    <View style={[styles.form, constrained && { width: panel.width, marginLeft: panel.x - contentFrame.x }]}>
    {!quickSplit && <Text style={ui.caption}>{groupName}</Text>}
    {group.archived && <NoticeBanner>Reopen this group in settings before saving a bill.</NoticeBanner>}
    {expense && expense.version !== draft.expenseVersion && <NoticeBanner>A newer edit exists. Review it before saving this older draft.</NoticeBanner>}
    <View testID="bill-columns" style={{ flexDirection: expanded ? 'row' : 'column', alignItems: 'stretch', gap: expanded ? foldGap : 12 }}>
    <View style={[styles.column, expanded && { width: firstWidth }]}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 }}>
      <View style={{ flex: 1, minWidth: 180, gap: 12 }}>
        <AmountField ref={amountInput} autoCorrect={false} label={`Amount (${currencySymbol()})`} value={draft.amount} onChangeText={amount => change({ amount })} placeholder="0" editable={!disabled}
          returnKeyType={focusDescription ? "next" : undefined} submitBehavior={focusDescription ? "submit" : undefined} onSubmitEditing={focusDescription}
          style={[quickSplit && ui.filledInput, { fontSize: 32, lineHeight: 40, minHeight: quickSplit ? 56 : 80 }]} />
      </View>
      {!expense && <View style={[styles.attachment, compactAttachment && styles.compactAttachment]}><DraftAttachment value={draft.attachment} compact={compactAttachment} path={`/groups/${group.id}/expenses/${draft.id}/attachments`} disabled={disabled || !!group.archived} onChange={async attachment => { await change({ attachment }); }} onBusy={setFileBusy} onError={setError} /></View>}
    </View>
    <View style={styles.field}>
      <TextField ref={descriptionInput} autoCorrect={false} label="Description" value={draft.description} onChangeText={description => change({ description })} placeholder="What was it for?" maxLength={200} editable={!disabled} style={quickSplit && [ui.filledInput, styles.filledDescription]} />
      {error === descriptionError && <ErrorText live>{error}</ErrorText>}
    </View>
    </View>
    <View style={[styles.column, expanded && { width: secondWidth }]}>
    <BillPeople total={formattedTotal} count={draft.payerIds.length} icon="pay" title="Who paid?" sheetTitle={usesPayerAmounts(draft) ? 'Enter paid amounts' : 'Choose payer'} summary={draft.payerIds.length === 1 ? label(draft.payerIds[0]) : draft.payerIds.length ? `${draft.payerIds.length} people` : 'Choose who paid'}
      inline={expanded || group.participants.filter(person => !person.removed || draft.payerIds.includes(person.id)).length === 1} disabled={disabled}>
      {close => <PayerFields participants={group.participants} draft={draft} disabled={disabled || !!group.archived} preserveRemoved={!!acceptedExpense}
        label={label} onChange={change} status={payerStatus} onToggle={togglePayer} onAdjust={adjustPayer} onDone={close} />}
    </BillPeople>
    <BillPeople total={formattedTotal} count={draft.participantIds.length} icon="people" title="Split between" summary={between} inline={expanded || group.participants.filter(person => !person.removed || draft.participantIds.includes(person.id)).length === 1} disabled={disabled}>
      <SplitFields participants={group.participants} draft={draft} disabled={disabled} preserveRemoved={!!acceptedExpense}
        label={label} onChange={change} status={splitStatus} />
    </BillPeople>
    <DateField label="Date" value={draft.date} time={draft.time} onChange={(date, time) => change({ date, time })} disabled={disabled} filled={quickSplit} />
    {quickSplit && !addingNote && !draft.notes
      ? <SettingsRow icon="add" label="Add note" chevron={false} divider={false} disabled={disabled} onPress={() => setAddingNote(true)} />
      : <NotesField value={draft.notes} disabled={disabled} onChange={notes => void change({ notes })} filled={quickSplit} autoFocus={addingNote} />}
    {reusableSplit && <View style={[ui.row, { borderBottomWidth: 0 }]}>
      <Text style={[ui.caption, { flex: 1 }]}>Save as a separate quick split</Text>
      <Switch accessibilityLabel="Save as a separate quick split" value={!!draft.startNew} disabled={disabled} onValueChange={startNew => change({ startNew })} />
    </View>}
    {!!error && error !== descriptionError && <ErrorText live>{error}</ErrorText>}
    <Button title={saving ? 'Saving…' : 'Save bill'} onPress={() => void save()} disabled={disabled || group.archived} kind="primary" icon="check" />
    </View>
    </View>
    </View>
    </View>
  </Form>;
}

const styles = StyleSheet.create({
  form: { gap: 12 }, field: { gap: 7 }, column: { minWidth: 0, gap: 12 },
  filledDescription: { minHeight: 44, lineHeight: 23, textAlignVertical: 'center' },
  attachment: { alignSelf: 'flex-end' },
  compactAttachment: { marginBottom: 6 },
  methods: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  method: { flex: 1, minWidth: 0, minHeight: 64, paddingVertical: 8, paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center', gap: 4 },
  reveal: { gap: 8, paddingBottom: 4 },
  adjustTouch: { minWidth: 44, minHeight: 44, justifyContent: 'center', borderRadius: 8, flexShrink: 1 },
  adjustChip: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 5 },
  adjustText: { fontSize: 14, lineHeight: 20, fontWeight: '700', fontVariant: ['tabular-nums'], textAlign: 'center' },
});
