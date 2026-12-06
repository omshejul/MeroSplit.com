import React, { useMemo, useRef, useState } from 'react';
import { Animated, FlatList, Keyboard, ScrollView, StyleSheet, View, type ScrollViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from 'react-native-paper';
import * as Crypto from 'expo-crypto';
import { formatMoney } from './accounting';
import { billPersonKey, billTargets, namedMatch, shortPersonName, type BillTarget, type PersonBillTarget } from './billTargets';
import BottomSafeArea from './BottomSafeArea';
import { usePickerTransition } from './usePickerTransition';
import FieldDialog from './FieldDialog';
import { PersonDetailsFields } from './FormFields';
import KeyboardInput from './KeyboardInput';
import { animateLayout } from './layoutTransition';
import ListRow from './ListRow';
import { pageWidthStyle } from './pageLayout';
import type { CachedGroup } from './types';
import { Avatar, balanceColor, Button, Icon, radii, SectionHeading, useUI } from './ui';

type Props = {
  groups: CachedGroup[]; userId: string; disabled: boolean;
  onClose: () => void; onSelect: (row: CachedGroup) => void; onQuickSplit: (people: PersonBillTarget[]) => void;
  initialQuery?: string; initiallySelected?: string[]; listRef?: React.Ref<FlatList<BillTarget>>;
};

function TargetAvatar({ target, size }: { target: BillTarget; size: number }) {
  const { palette } = useUI();
  if (target.kind !== 'group' || (!target.row.group.quick_split && target.photo)) {
    return <Avatar name={target.name} photo={target.photo} size={size} />;
  }
  return <View style={[styles.groupAvatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: palette.soft }]}>
    <Icon name={target.row.group.quick_split ? 'bill' : 'groups'} size={Math.round(size * 0.51)} color={palette.accent} />
  </View>;
}

function SelectionCircle({ checked, badge = false }: { checked: boolean; badge?: boolean }) {
  const { palette, dark } = useUI();
  return <View accessible={false} aria-hidden style={[styles.check, badge && styles.badge, {
    borderColor: badge ? palette.background : checked ? palette.accent : palette.outline,
    backgroundColor: checked ? palette.accent : 'transparent',
  }]}>
    {checked && <Icon name="tick" size={badge ? 12 : 15} color={dark ? '#161616' : '#FFFFFF'} />}
  </View>;
}

function balanceLabel(balance: bigint, currency: string) {
  if (balance === 0n) return 'Settled up';
  const amount = formatMoney((balance > 0n ? balance : -balance).toString(), currency);
  return balance > 0n ? `You are owed ${amount}` : `You owe ${amount}`;
}

function renderPickerScroll(props: ScrollViewProps) {
  // FlatList skips its header when anchoring. Keep Recent in place while the card changes the header height.
  return <ScrollView {...props} maintainVisibleContentPosition={props.maintainVisibleContentPosition && { minIndexForVisible: 0 }} />;
}

export default function BillTargetPicker({ groups, userId, disabled, onClose, onSelect, onQuickSplit, initialQuery = '', initiallySelected, listRef }: Props) {
  const { palette, ui, inputColors, currency, motion, dark } = useUI();
  const { bottom } = useSafeAreaInsets();
  const targets = useMemo(() => billTargets(groups, userId), [groups, userId]);
  const [query, setQuery] = useState(initialQuery);
  const [selected, setSelected] = useState<PersonBillTarget[]>(() => targets.filter((target): target is PersonBillTarget => target.kind === 'person' && !!initiallySelected?.includes(target.key)));
  const [added, setAdded] = useState<PersonBillTarget[]>([]);
  const [panelHeight, setPanelHeight] = useState(0);
  const [adding, setAdding] = useState(false), [name, setName] = useState(''), [email, setEmail] = useState('');
  const [error, setError] = useState<{ name?: string; email?: string }>({});
  const hasSelection = selected.length > 0;
  const normalized = query.trim().toLowerCase();
  const visible = [...targets, ...added].filter(target => target.name.toLowerCase().includes(normalized));
  const recent = normalized ? [] : targets.filter(target => target.activity > 0).slice(0, 8);
  const suggested = normalized ? undefined : namedMatch(targets, selected, userId);
  const continueTitle = selected.length === 1 ? `Continue with ${shortPersonName(selected[0].name)}` : `Continue with ${selected.length}`;
  const panel = usePickerTransition(hasSelection, motion.enabled);
  const panelContent = useRef({ people: selected, title: continueTitle });
  if (hasSelection) panelContent.current = { people: selected, title: continueTitle };
  // Keep clearance after removal so a list already scrolled to the end never clamps upward.
  const listPadding = Math.max(bottom, panelHeight) + 12;

  function updateSelection(people: PersonBillTarget[]) {
    if (!normalized && !!suggested !== !!namedMatch(targets, people, userId)) {
      animateLayout(motion.enabled);
    }
    setSelected(people);
  }
  function toggle(target: PersonBillTarget) {
    if (selected.some(person => person.key === target.key)) updateSelection(selected.filter(person => person.key !== target.key));
    else if (selected.length < 99) updateSelection([...selected, target]);
  }
  function openGroup(row: CachedGroup) {
    Keyboard.dismiss();
    onSelect(row);
  }
  function open(target: BillTarget) {
    if (target.kind === 'person') toggle(target);
    else openGroup(target.row);
  }
  function continueWithPeople() {
    if (!selected.length) return;
    if (selected.length === 1 && selected[0].direct) openGroup(selected[0].direct);
    else {
      Keyboard.dismiss();
      onQuickSplit(selected);
    }
  }
  function addPerson() {
    const contact = email.trim().toLowerCase();
    if (!name.trim()) { setError({ name: 'Enter a name.' }); return; }
    if (contact && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) { setError({ email: 'Enter a valid email.' }); return; }
    const person = { id: Crypto.randomUUID(), name: name.trim(), ...(contact ? { email: contact } : {}) };
    const key = billPersonKey(person);
    const existing = [...targets, ...added].find((target): target is PersonBillTarget => target.kind === 'person'
      && (target.key === key || (!!contact && target.person.account_email?.toLowerCase() === contact)));
    const target: PersonBillTarget = existing ?? { key, kind: 'person', name: person.name, person, added: true, activity: 0, balance: 0n };
    if (!existing) setAdded(previous => [...previous, target]);
    if (!selected.some(value => value.key === target.key) && selected.length < 99) updateSelection([...selected, target]);
    Keyboard.dismiss();
    setAdding(false);
  }

  function isSelected(target: BillTarget) {
    return target.kind === 'person' && selected.some(person => person.key === target.key);
  }
  function targetAccessibility(target: BillTarget, checked: boolean, groupLabel = target.name) {
    if (target.kind === 'group') return { accessibilityLabel: groupLabel };
    const firstName = shortPersonName(target.name);
    const label = [...added, ...targets].some(other => other.kind === 'person' && other.key !== target.key && shortPersonName(other.name) === firstName) ? target.name : firstName;
    return {
      accessibilityLabel: `${label}, ${checked ? 'selected' : 'not selected'}`,
      accessibilityHint: checked ? `Removes ${label} from this bill` : `Adds ${label} to this bill`,
      accessibilityState: { selected: checked },
    };
  }

  const searchLabel = 'Search groups and people';
  const headingStyle = [styles.heading, { color: palette.muted }];
  return <View style={[pageWidthStyle, styles.page]}>
    <View style={styles.top}>
      <View style={styles.header} role="banner">
        <Text accessibilityRole="header" aria-level={1} style={[ui.section, styles.title]}>New bill</Text>
        <View style={styles.headerActions}>
          <Button kind="plain" accessibilityLabel="Add person" disabled={disabled || selected.length >= 99} style={styles.headerAction}
            onPress={() => { setName(''); setEmail(''); setError({}); setAdding(true); }}>
            <Icon name="personAdd" size={22} color={palette.accent} />
          </Button>
          <Button kind="plain" accessibilityLabel="Close new bill" style={styles.headerAction}
            onPress={() => { Keyboard.dismiss(); setSelected([]); onClose(); }}><Icon name="close" size={22} color={palette.muted} /></Button>
        </View>
      </View>
      <View style={[ui.filledInput, styles.search]}>
        <Icon name="search" size={18} color={palette.muted} />
        <KeyboardInput {...inputColors} style={[ui.body, styles.input]} accessibilityLabel={searchLabel} placeholder={searchLabel}
          placeholderTextColor={palette.muted} autoCorrect={false} autoCapitalize="none" returnKeyType="search" editable={!disabled} value={query} onChangeText={setQuery} />
        <View style={styles.clear}>
          {query.length > 0 && <Button kind="plain" accessibilityLabel="Clear search" onPress={() => setQuery('')} disabled={disabled} style={styles.clear}><Icon name="close" size={16} color={palette.muted} /></Button>}
        </View>
      </View>
    </View>
    <View style={styles.list}>
      <FlatList ref={listRef} data={visible} renderScrollComponent={renderPickerScroll} maintainVisibleContentPosition={normalized ? undefined : { minIndexForVisible: 1 }} style={styles.list} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" keyExtractor={target => target.key}
        contentInsetAdjustmentBehavior="never" automaticallyAdjustsScrollIndicatorInsets={false} scrollIndicatorInsets={{ bottom: listPadding }}
        ListFooterComponent={<View style={{ height: listPadding }} />}
        ListHeaderComponent={<>
          {recent.length > 0 && <View style={styles.recent}>
            <SectionHeading style={[headingStyle, styles.sectionMargin]}>Recent</SectionHeading>
            <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recentContent}>
              {recent.map(target => {
                const checked = isSelected(target);
                return <Button key={target.key} kind="plain" disabled={disabled} {...targetAccessibility(target, checked)}
                  onPress={() => open(target)} style={({ pressed }) => [styles.recentItem, pressed && { opacity: 0.65 }]}>
                  <View><TargetAvatar target={target} size={56} />{checked && <SelectionCircle checked badge />}</View>
                  <Text numberOfLines={1} ellipsizeMode="tail" style={[ui.caption, styles.recentLabel]}>{target.kind === 'person' ? shortPersonName(target.name) : target.name}</Text>
                </Button>;
              })}
            </ScrollView>
          </View>}
          <View collapsable={false} style={styles.suggestionSlot}>
            {suggested && <ListRow accessibilityRole="button"
              accessibilityLabel={`Use group ${suggested.name.replace(/[\p{Extended_Pictographic}\uFE0F]+$/u, '').trim() || suggested.name}`}
              disabled={disabled} divider={false}
              leading={<TargetAvatar target={suggested} size={38} />}
              trailing={<Icon name="next" size={18} color={palette.accent} />}
              style={({ pressed }) => [styles.suggestion, { backgroundColor: `${palette.accent}${pressed ? '33' : '24'}`, opacity: disabled ? 0.4 : 1 }]}
              onPress={() => openGroup(suggested.row)}>
              <Text numberOfLines={1} style={ui.rowTitle}>{`Use ${suggested.name}`}</Text>
              <Text style={ui.rowSub}>Everyone selected is in this group</Text>
            </ListRow>}
          </View>
          <SectionHeading style={[headingStyle, styles.all, styles.sectionMargin]}>All</SectionHeading>
        </>}
        ListEmptyComponent={<Text accessibilityLiveRegion="polite" style={[ui.caption, styles.empty]}>
          {normalized ? 'No matching groups or people.' : 'Add a person to get started.'}
        </Text>}
        renderItem={({ item, index }) => {
          const checked = isSelected(item), balance = balanceLabel(item.balance, currency);
          const quickSplit = item.kind === 'group' && item.row.group.quick_split;
          return <View>
            <ListRow {...targetAccessibility(item, checked, `${item.name}, ${balance}${quickSplit ? ', Quick split' : ''}`)} disabled={disabled} divider={false}
              accessibilityValue={item.kind === 'person' ? { text: balance } : undefined}
              leading={<TargetAvatar target={item} size={38} />}
              trailing={item.kind === 'person' ? <SelectionCircle checked={checked} /> : quickSplit ? <Text numberOfLines={1} style={[ui.caption, styles.rowCaption]}>Quick split</Text> : null}
              style={({ pressed }) => [styles.row, (pressed || checked) && { backgroundColor: `${palette.soft}80` }]} onPress={() => open(item)}>
              <Text numberOfLines={1} style={ui.rowTitle}>{item.name}</Text>
              <Text accessible={false} numberOfLines={1} style={[ui.rowSub, { color: balanceColor(item.balance, palette) }]}>{balance}</Text>
            </ListRow>
            {index < visible.length - 1 && !checked && !isSelected(visible[index + 1]) && <View pointerEvents="none" style={[styles.divider, { backgroundColor: palette.line }]} />}
          </View>;
        }}
      />
      {panel.present && <Animated.View pointerEvents={hasSelection ? 'box-none' : 'none'} aria-hidden={!hasSelection}
        style={[styles.overlay, { opacity: panel.opacity, transform: [{ translateY: panel.translateY }] }]}>
        <View pointerEvents="none" style={[styles.backdrop, { backgroundColor: dark ? '#00000028' : '#00000010' }]} />
        <BottomSafeArea onLayout={event => {
          const height = Math.ceil(event.nativeEvent.layout.height);
          setPanelHeight(previous => Math.max(previous, height));
        }}
          style={[styles.actionArea, { backgroundColor: palette.background, borderTopColor: palette.line }]}>
          <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}
            style={styles.chips} contentContainerStyle={styles.chipList}>
            {panelContent.current.people.map(target => <Button key={target.key} kind="plain" accessibilityLabel={`Remove ${target.name}`} disabled={disabled || !hasSelection}
              onPress={() => toggle(target)} style={[styles.chip, { backgroundColor: palette.soft }]}>
              <Text numberOfLines={1} style={[ui.body, styles.chipName]}>{shortPersonName(target.name)}</Text>
              <Icon name="close" size={14} color={palette.muted} />
            </Button>)}
          </ScrollView>
          <Button kind="primary" title={panelContent.current.title} numberOfLines={1} disabled={disabled || !hasSelection} onPress={continueWithPeople} style={styles.continue} />
        </BottomSafeArea>
      </Animated.View>}
    </View>
    <FieldDialog visible={adding} title="Add person" icon="personAdd" disabled={disabled} canSave={!!name.trim()} saveLabel="Add person" workingLabel="Adding…"
      onClose={() => setAdding(false)} onSave={addPerson}>
      <PersonDetailsFields name={{ label: 'Name', value: name, onChangeText: value => { setName(value); if (error.name) setError({}); }, maxLength: 120, error: error.name }}
        email={{ label: 'Email (optional)', value: email, onChangeText: value => { setEmail(value); if (error.email) setError({}); }, maxLength: 254, error: error.email }} />
    </FieldDialog>
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  top: { paddingHorizontal: 20, paddingBottom: 10, gap: 8 },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerActions: { flexDirection: 'row', marginRight: -10 },
  headerAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 28, lineHeight: 35 },
  search: { minHeight: 38, paddingLeft: 13, paddingRight: 0, paddingVertical: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, minWidth: 0, minHeight: 38, paddingVertical: 0, paddingRight: 8, fontSize: 15, lineHeight: 20 },
  clear: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  heading: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  sectionMargin: { marginHorizontal: 20 },
  recent: { gap: 8, marginBottom: 10 },
  recentContent: { paddingHorizontal: 12 },
  recentItem: { width: 72, minHeight: 80, alignItems: 'center', gap: 4 },
  recentLabel: { width: 62, textAlign: 'center', fontSize: 12, lineHeight: 16 },
  groupAvatar: { alignItems: 'center', justifyContent: 'center' },
  check: { width: 23, height: 23, borderWidth: 1.5, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', bottom: -1, right: -1, width: 20, height: 20 },
  chips: { flexGrow: 0 },
  chipList: { gap: 6, alignItems: 'center' },
  chip: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: radii.navigation },
  chipName: { maxWidth: 128, fontSize: 14, lineHeight: 20 },
  all: { marginTop: 4, marginBottom: 4 },
  list: { flex: 1 },
  row: { minHeight: 62, marginHorizontal: 16, paddingHorizontal: 4, borderRadius: 12, gap: 12 },
  divider: { position: 'absolute', left: 16, right: 16, bottom: 0, height: StyleSheet.hairlineWidth },
  rowCaption: { fontSize: 12, maxWidth: '34%', flexShrink: 1 },
  suggestionSlot: { overflow: 'hidden' },
  suggestion: { marginHorizontal: 20, marginBottom: 8, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 13, gap: 10 },
  empty: { paddingHorizontal: 20, paddingVertical: 18 },
  overlay: { position: 'absolute', bottom: 0, left: 0, right: 0 },
  backdrop: { position: 'absolute', top: -8, height: 8, left: 0, right: 0 },
  actionArea: { gap: 8, paddingHorizontal: 20, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
  continue: { minHeight: 48, paddingHorizontal: 20, borderRadius: radii.navigation },
});
