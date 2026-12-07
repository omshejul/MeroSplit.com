import MarkdownNotes from './MarkdownNotes';
import { groupSettingReview } from './groupSettingReview';
import BillSummary from './BillSummary';
import { PersonAmountRow } from './PersonRow';
import { NoticeBanner } from './UIStates';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { validateExpense } from './accounting';
import { Text } from 'react-native-paper';
import type { Amounts, Split } from './accounting';
import type { Command, Expense, Group } from './types';
import { SectionHeading, Button, radii, useUI } from './ui';
import type { Palette } from './ui';

type Props = {
  command: Command; group: Group; busy: boolean;
  onDiscard: () => void; onEditSaved: (expense: Expense) => void; onApplySetting: () => void;
};

function SavedBillSummary({ expense, participants }: { expense: Expense; participants: Group['participants'] }) {
  const { palette, ui } = useUI();
  const s = useMemo(() => makeStyles(palette), [palette]);
  const heading = <Text numberOfLines={2} ellipsizeMode="tail" style={ui.rowTitle}>{expense.description}</Text>;
  return <BillSummary title={expense.description} heading={heading} amount={expense.total} style={s.bill}>
    <Text style={ui.caption}>{new Date(`${expense.date}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
    {expense.deleted && <NoticeBanner tone="warning">Deleted. This bill is not included in balances.</NoticeBanner>}
    <Text style={ui.label}>Who paid?</Text>
    {participants.filter(person => (expense.paid[person.id] ?? '0') !== '0').map(person => (
      <PersonAmountRow key={person.id} name={person.name} amount={expense.paid[person.id]} divider={false} avatar={false}
        style={s.person} titleStyle={[ui.body, s.name]} amountStyle={[ui.body, s.amount]} />
    ))}
    <Text style={ui.label}>Split between</Text>
    {participants.filter(person => Object.hasOwn(expense.split.values, person.id)).map(person => (
      <PersonAmountRow key={person.id} name={person.name} amount={expense.shares[person.id] ?? '0'} divider={false} avatar={false}
        style={s.person} titleStyle={[ui.body, s.name]} amountStyle={[ui.body, s.amount]} />
    ))}
    {!!expense.notes && <MarkdownNotes source={expense.notes} />}
  </BillSummary>;
}

export default function SavedChangeScreen({ command, group, busy, onDiscard, onEditSaved, onApplySetting }: Props) {
  const { palette: colors, ui } = useUI();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const body = command.body;
  const setting = groupSettingReview(command, group);
  const current = group.expenses.find(expense => expense.id === body.id) ?? (group.focused_expense?.id === body.id ? group.focused_expense : undefined);
  const path = `/groups/${group.id}/expenses`;
  const creating = command.method === 'POST' && command.path === path;
  const updating = command.method === 'PUT' && command.path === `${path}/${body.id}`;
  const expenseCommand = command.group_id === group.id && (creating || updating);
  let saved: Expense | undefined;
  let issue = 'This action cannot be edited here. Your saved change is retained.';
  if (expenseCommand) {
    try {
      if (typeof body.id !== 'string' || !body.id || typeof body.description !== 'string'
        || !body.description.trim() || body.description.length > 200 || typeof body.date !== 'string'
        || !/^\d{4}-\d{2}-\d{2}$/.test(body.date) || Number.isNaN(Date.parse(body.date))
        || new Date(body.date).toISOString().slice(0, 10) !== body.date) throw new Error('Incomplete bill');
      const vectors = validateExpense(body.total as string, body.paid as Amounts, body.split as Split,
        group.participants.map(person => person.id));
      saved = {
        id: body.id, description: body.description, total: body.total as string, date: body.date,
        ...vectors, split: body.split as Split, version: current?.version ?? 0, deleted: false,
        category: typeof body.category === 'string' ? body.category : 'other',
        notes: typeof body.notes === 'string' ? body.notes : '',
      };
      issue = '';
    } catch {
      issue = 'Incomplete people, amounts or date. Your saved change is retained.';
    }
  }
  const canEdit = !!saved && (creating ? !current : updating && !!current && !current.deleted);

  function editSaved() {
    if (busy || !canEdit || !saved) return;
    onEditSaved(saved);
  }

  return <View style={s.content}>
    <Text style={ui.caption}>{group.name}</Text>
    {!expenseCommand && <NoticeBanner tone="warning">{setting ? 'This setting change has not synced. Later bills are waiting for it.' :
      'This change has not synced.'}</NoticeBanner>}
    <View style={s.section}>
      <SectionHeading>Your change</SectionHeading>
      {setting ? <><Text style={ui.rowTitle}>{setting.label}</Text><Text style={ui.body}>Your saved setting: {setting.saved}</Text><Text
        style={ui.body}>Current setting: {setting.current}</Text></> : saved ? <SavedBillSummary expense={saved} participants={group.participants} /> : <Text
        accessibilityRole="alert" style={ui.body}>{issue}</Text>}
    </View>
    {expenseCommand && <>
      <View style={s.section}>
        <SectionHeading>Latest</SectionHeading>
        {current ? <SavedBillSummary expense={current} participants={group.participants} /> : <Text
          style={ui.body}>This bill is not in the group's latest records.</Text>}
      </View>
      {creating && current && <NoticeBanner tone="warning">This bill already exists. Your saved change will not overwrite it.</NoticeBanner>}
      {updating && current?.deleted && <NoticeBanner tone="warning">Restore the latest bill before editing it.</NoticeBanner>}
      {updating && !current && <NoticeBanner tone="warning">This bill is unavailable. Your saved change will not recreate it.</NoticeBanner>}
    </>}
    <View style={s.section}>
      {canEdit && <Button title="Edit your change" kind="primary" disabled={busy} onPress={editSaved} />}
      {setting?.canApply && <Button title="Apply saved setting" icon="check" kind="primary" disabled={busy} onPress={onApplySetting} />}
      {setting && !setting.canApply && <Text
        style={ui.caption}>This setting cannot be applied right now. Keep the current setting to continue syncing your bills.</Text>}
      <Button title={setting ? 'Keep current setting' : 'Discard saved change'} kind={setting ? 'tonal' : 'destructive'} disabled={busy} onPress={onDiscard} />
    </View>
  </View>;
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  content: { gap: 14 },
  section: { gap: 12 },
  bill: { backgroundColor: colors.surface, borderRadius: radii.surface, padding: 12, gap: 10 },
  person: { minHeight: 0, paddingVertical: 0, borderBottomWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  name: { flex: 1, minWidth: 0 },
  amount: { fontWeight: '500', textAlign: 'right', flexShrink: 0, fontVariant: ['tabular-nums'] },
});
