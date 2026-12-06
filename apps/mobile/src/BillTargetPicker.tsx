import React, { useMemo, useState } from 'react';
import { FlatList, Keyboard, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import * as Crypto from 'expo-crypto';
import { formatMoney } from './accounting';
import { billPersonKey, billTargets, namedMatch, type BillTarget, type PersonBillTarget } from './billTargets';
import BottomSafeArea from './BottomSafeArea';
import FieldDialog from './FieldDialog';
import { PersonDetailsFields } from './FormFields';
import KeyboardInput from './KeyboardInput';
import ListRow from './ListRow';
import { pageWidthStyle } from './pageLayout';
import type { CachedGroup } from './types';
import { Avatar, balanceColor, Button, Icon, IconAction, radii, SectionHeading, useUI } from './ui';

export type BillPickerVariant = 'inset' | 'edge' | 'rail';
type Props = {
  groups: CachedGroup[]; userId: string; disabled: boolean; notice?: React.ReactNode;
  variant?: BillPickerVariant; onClose: () => void; onSelect: (row: CachedGroup) => void; onQuickSplit: (people: PersonBillTarget[]) => void;
  initialQuery?: string; initiallySelected?: string[];
};

function TargetAvatar({ target, size, square = false }: { target: BillTarget; size: number; square?: boolean }) {
  const { palette } = useUI();
  return target.kind === 'group' && !target.photo
    ? <View style={{ width: size, height: size, borderRadius: square ? 14 : size / 2, backgroundColor: palette.soft, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={target.row.group.quick_split ? 'bill' : 'groups'} size={Math.round(size * 0.51)} color={palette.accent} />
    </View>
    : <Avatar name={target.name} photo={target.photo} size={size} />;
}

function balanceLabel(balance: bigint, currency: string) {
  if (balance === 0n) return 'Settled up';
  const amount = formatMoney((balance > 0n ? balance : -balance).toString(), currency).replace(/\.00$/, '');
  return balance > 0n ? `You are owed ${amount}` : `You owe ${amount}`;
}

export default function BillTargetPicker({ groups, userId, disabled, notice, onClose, onSelect, onQuickSplit, variant = 'inset', initialQuery = '', initiallySelected }: Props) {
  const { palette, ui, inputColors, currency } = useUI();
  const targets = useMemo(() => billTargets(groups, userId), [groups, userId]);
  const [query, setQuery] = useState(initialQuery), [selecting, setSelecting] = useState(!!initiallySelected);
  const [selected, setSelected] = useState<PersonBillTarget[]>(() => targets.filter((target): target is PersonBillTarget => target.kind === 'person' && !!initiallySelected?.includes(target.key)));
  const [added, setAdded] = useState<PersonBillTarget[]>([]);
  const [adding, setAdding] = useState(false), [name, setName] = useState(''), [email, setEmail] = useState(''), [error, setError] = useState('');
  const rail = variant === 'rail', inset = variant === 'inset', edge = variant === 'edge';
  const normalized = query.trim().toLowerCase();
  const visible = [...added, ...targets].filter(target => (!selecting || target.kind === 'person') && target.name.toLowerCase().includes(normalized));
  const recent = visible.filter(target => target.activity > 0).slice(0, 5);
  const match = selecting ? namedMatch(targets, selected, userId) : undefined;
  const suggested = match?.name.toLowerCase().includes(normalized) ? match : undefined;

  function toggle(target: PersonBillTarget) {
    setSelected(previous => previous.some(person => person.key === target.key) ? previous.filter(person => person.key !== target.key) : previous.length < 99 ? [...previous, target] : previous);
  }
  function open(target: BillTarget) {
    if (target.kind === 'group') { if (!selecting) { Keyboard.dismiss(); onSelect(target.row); } return; }
    if (selecting) { toggle(target); return; }
    Keyboard.dismiss();
    if (target.direct) onSelect(target.direct);
    else onQuickSplit([target]);
  }
  function continueWithPeople() {
    if (!selected.length) return;
    Keyboard.dismiss();
    if (selected.length === 1 && selected[0].direct) onSelect(selected[0].direct);
    else onQuickSplit(selected);
  }
  function addPerson() {
    const contact = email.trim().toLowerCase();
    if (!name.trim()) { setError('Enter a name.'); return; }
    if (contact && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) { setError('Enter a valid email or leave it empty.'); return; }
    const person = { id: Crypto.randomUUID(), name: name.trim(), ...(contact ? { email: contact } : {}) };
    const key = billPersonKey(person);
    const existing = [...targets, ...added].find((target): target is PersonBillTarget => target.kind === 'person'
      && (target.key === key || (!!contact && target.person.account_email?.toLowerCase() === contact)));
    const target: PersonBillTarget = existing ?? { key, kind: 'person', name: person.name, person, added: true, activity: 0, balance: 0n };
    if (!existing) setAdded(previous => [target, ...previous]);
    setSelecting(true);
    setSelected(previous => previous.some(value => value.key === target.key) ? previous : [...previous, target]);
    Keyboard.dismiss();
    setAdding(false);
  }
  const selectAction = <Button kind={edge ? 'text' : 'secondary'} compact icon={selecting ? 'close' : 'people'} style={[
    styles.selectAction, rail && { alignSelf: 'stretch', borderRadius: 10 }, inset && { borderRadius: radii.navigation },
  ]} title={selecting ? 'Cancel selection' : 'Select several'} disabled={disabled} onPress={() => {
    if (selecting) setSelected([]);
    setSelecting(!selecting);
  }} />;
  const addAction = <Button kind="text" icon="personAdd" title="Add person" compact style={styles.selectAction}
    disabled={disabled || selecting && selected.length >= 99} onPress={() => {
      setName(''); setEmail(''); setError(''); setAdding(true);
    }} />;
  const heading = <View style={styles.listHeading}>
    <SectionHeading level={2}>All</SectionHeading>{addAction}
  </View>;
  const recentRow = recent.length ? <View style={[styles.recent, rail && { backgroundColor: palette.surface, borderRadius: 20, paddingVertical: 12 }]}>
    <SectionHeading level={2} style={rail && { marginHorizontal: 14 }}>Recent</SectionHeading>
    <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.recentContent, rail && { paddingHorizontal: 12 }, edge && { gap: 4 }]}>
      {recent.map(target => {
        const checked = selected.some(person => person.key === target.key);
        return <Button key={target.key} kind="plain" disabled={disabled} accessibilityLabel={target.name} accessibilityState={selecting ? { selected: checked } : undefined}
          onPress={() => open(target)} style={({ pressed }) => [styles.recentItem, rail && styles.railItem, inset && { backgroundColor: palette.surface },
            checked && { backgroundColor: palette.soft }, pressed && { opacity: 0.65 }]}>
          <View style={[styles.avatarFrame, checked && { borderColor: palette.accent }]}>
            <TargetAvatar target={target} size={edge ? 56 : rail ? 48 : 43} square={rail} />
            {checked && <View style={[styles.badge, { backgroundColor: palette.surface }]}><Icon name="check" color={palette.accent} size={18} /></View>}
          </View>
          <Text numberOfLines={1} style={[ui.caption, styles.recentLabel, { color: palette.text }]}>{target.kind === 'person' ? target.name.split(/\s+/)[0] : target.name}</Text>
        </Button>;
      })}
    </ScrollView>
  </View> : null;
  const chips = selecting && selected.length > 0 ? <ScrollView horizontal keyboardShouldPersistTaps="handled"
    showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={styles.chipList}>
    {selected.map(target => <Button key={target.key} kind="plain" accessibilityLabel={`Remove ${target.name}`} disabled={disabled}
      onPress={() => toggle(target)} style={[styles.chip, { backgroundColor: rail ? 'transparent' : palette.soft, borderColor: rail ? palette.accent : palette.line, borderRadius: edge ? 8 : 20 }]}>
      {!edge && <Avatar name={target.name} photo={target.photo} size={24} />}
      <Text numberOfLines={1} style={[ui.label, styles.chipName]}>{target.name.split(/\s+/)[0]}</Text>
      <Icon name="close" size={15} color={palette.muted} />
    </Button>)}
  </ScrollView> : null;
  const searchLabel = selecting ? 'Search people' : 'Search groups and people';
  return <View style={[pageWidthStyle, styles.page]}>
    <View style={[styles.top, edge && { borderBottomColor: palette.line, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <View style={styles.header} role="banner">
        <Text accessibilityRole="header" aria-level={1} style={[ui.section, styles.title]}>New bill</Text>
        <IconAction name="close" label="Close new bill" onPress={() => { Keyboard.dismiss(); onClose(); }} />
      </View>
      {notice}
      <View style={[styles.search, { backgroundColor: edge ? palette.soft : palette.surface, borderColor: edge ? 'transparent' : palette.line, borderRadius: rail ? 22 : 12 }]}>
        <Icon name="search" size={19} color={palette.muted} />
        <KeyboardInput {...inputColors} style={[ui.body, styles.input, { color: palette.text }]} accessibilityLabel={searchLabel} placeholder={searchLabel}
          placeholderTextColor={palette.muted} autoCorrect={false} autoCapitalize="none" returnKeyType="search" editable={!disabled} value={query} onChangeText={setQuery} />
        {query.length > 0 && <IconAction name="close" label="Clear search" onPress={() => setQuery('')} disabled={disabled} />}
      </View>
      {chips}
      <View style={[styles.actions, edge && { alignItems: 'flex-start' }]}>{selectAction}</View>
    </View>
    <FlatList data={visible} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" keyExtractor={target => target.key}
      ListHeaderComponent={<View style={[styles.listHeader, edge && { paddingHorizontal: 18 }]}>{recentRow}
        {suggested && <ListRow accessibilityLabel={`Use ${suggested.name}?`} disabled={disabled}
          leading={<Icon name="groups" size={21} color={palette.accent} />} trailing={<Icon name="next" size={18} color={palette.accent} />}
          style={[styles.suggestion, { backgroundColor: palette.soft }]} onPress={() => { Keyboard.dismiss(); onSelect(suggested.row); }}>
          <Text style={[ui.rowTitle, { color: palette.accent }]}>{`Use ${suggested.name}?`}</Text>
        </ListRow>}
        {heading}
      </View>}
      ListEmptyComponent={<Text accessibilityLiveRegion="polite" style={[ui.caption, styles.empty]}>
        {normalized ? selecting ? 'No matching people.' : 'No matching groups or people.' : 'Add a person to get started.'}
      </Text>}
      contentContainerStyle={[styles.list, edge && { paddingHorizontal: 0 }]}
      renderItem={({ item, index }) => {
        const checked = selected.some(person => person.key === item.key), first = index === 0, last = index === visible.length - 1;
        const balance = balanceLabel(item.balance, currency);
        return <ListRow accessibilityLabel={`${item.name}, ${balance}`} accessibilityState={selecting ? { checked } : undefined}
          accessibilityRole={selecting ? 'checkbox' : 'button'} disabled={disabled} divider={!last && !rail}
          leading={<TargetAvatar target={item} size={rail ? 40 : 38} square={rail} />}
          trailing={selecting ? <View style={[styles.checkbox, { borderColor: checked ? palette.accent : palette.line, backgroundColor: checked ? palette.soft : 'transparent' }, edge && { borderRadius: 6 }]}>
            {checked && <Icon name="tick" size={16} color={palette.accent} />}
          </View> : <Icon name="next" size={17} color={palette.muted} />}
          style={({ pressed }) => [styles.row, inset && { borderTopLeftRadius: first ? 16 : 0, borderTopRightRadius: first ? 16 : 0, borderBottomLeftRadius: last ? 16 : 0, borderBottomRightRadius: last ? 16 : 0 },
            edge && styles.edgeRow, rail && styles.railRow,
            { backgroundColor: pressed || checked ? palette.soft : edge ? 'transparent' : palette.surface }]} onPress={() => open(item)}>
          <Text numberOfLines={1} style={ui.rowTitle}>{item.name}</Text>
          <Text style={[ui.rowSub, { color: balanceColor(item.balance, palette) }]}>{balance}</Text>
        </ListRow>;
      }}
    />
    {selecting ? <BottomSafeArea style={[styles.footer, edge && { backgroundColor: palette.surface, borderTopWidth: StyleSheet.hairlineWidth, borderColor: palette.line }]}>
      <Button kind="primary" title={rail && selected.length ? `Continue with ${selected.length}` : 'Continue'} disabled={disabled || !selected.length}
        icon="next" onPress={continueWithPeople} style={[styles.continue, inset && styles.floatingContinue, rail && { borderRadius: 12 }]} />
    </BottomSafeArea> : <BottomSafeArea />}
    <FieldDialog visible={adding} title="Add person" disabled={disabled} canSave={!!name.trim()} saveLabel="Add person"
      onClose={() => setAdding(false)} onSave={addPerson} error={error}>
      {/* A contact picker can feed the same name and email fields in a native release. */}
      <PersonDetailsFields name={{ label: 'Name', value: name, onChangeText: setName, maxLength: 120, autoFocus: true }}
        email={{ label: 'Email (optional)', value: email, onChangeText: setEmail, maxLength: 254 }} />
    </FieldDialog>
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  top: { paddingHorizontal: 18, paddingBottom: 4, gap: 8 },
  header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 28, lineHeight: 35 },
  search: { borderWidth: 1, minHeight: 48, paddingLeft: 13, flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { flex: 1, minWidth: 0, minHeight: 46, paddingRight: 8 },
  actions: { alignItems: 'flex-start', paddingTop: 2 },
  selectAction: { minHeight: 44 },
  recent: { gap: 8, marginBottom: 9 },
  recentContent: { flexGrow: 1, gap: 8 },
  recentItem: { width: 73, minHeight: 82, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 14, gap: 4 },
  railItem: { width: 73, minHeight: 78, paddingVertical: 2, justifyContent: 'flex-start' },
  avatarFrame: { position: 'relative', borderRadius: 999, padding: 2, borderWidth: 1, borderColor: 'transparent' },
  badge: { position: 'absolute', right: -1, bottom: -1, borderRadius: 12 },
  recentLabel: { maxWidth: '100%', textAlign: 'center', fontSize: 12, paddingHorizontal: 3 },
  chips: { flexGrow: 0 },
  chipList: { gap: 7, alignItems: 'center' },
  chip: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, borderWidth: StyleSheet.hairlineWidth },
  chipName: { maxWidth: 128 },
  list: { paddingHorizontal: 18, paddingBottom: 16 },
  listHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  listHeader: { paddingTop: 12 },
  row: { minHeight: 65, paddingHorizontal: 12, gap: 12 },
  edgeRow: { paddingHorizontal: 18, minHeight: 63 },
  railRow: { minHeight: 60, borderRadius: 12, marginBottom: 5 },
  checkbox: { width: 25, height: 25, borderWidth: 1.5, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  suggestion: { minHeight: 52, borderRadius: 12, paddingHorizontal: 12, gap: 10, marginTop: 4, marginBottom: 6 },
  empty: { paddingHorizontal: 18, paddingVertical: 18 },
  footer: { paddingHorizontal: 18, paddingTop: 8 },
  continue: { minHeight: 48, marginBottom: 8 },
  floatingContinue: { alignSelf: 'flex-end', minWidth: 136, borderRadius: radii.navigation },
});
