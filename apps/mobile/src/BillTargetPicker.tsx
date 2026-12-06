import React, { useMemo, useRef, useState } from 'react';
import { Animated, FlatList, Keyboard, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from 'react-native-paper';
import { billPersonKey, billTargets, namedMatch, shortPersonName, type BillTarget, type PersonBillTarget } from './billTargets';
import { usePickerTransition } from './usePickerTransition';
import { AddBillPersonDialog } from './AddBillPersonDialog';
import { BillPickerActions } from './BillPickerActions';
import { BillTargetRow } from './BillTargetRow';
import { BillTargetRecent } from './BillTargetRecent';
import { BillTargetSuggestion } from './BillTargetSuggestion';
import { SearchField } from './SearchField';
import { ScreenHeader } from './ScreenHeader';
import { useBillSuggestions, topListPadding } from './useBillSuggestions';
import { pageWidthStyle } from './pageLayout';
import type { CachedGroup, Participant } from './types';
import { IconButton, SectionHeading, useUI } from './ui';

type Props = {
  groups: CachedGroup[];
  userId: string;
  disabled: boolean;
  onClose: () => void;
  onSelect: (row: CachedGroup, participantIds?: string[]) => void;
  onQuickSplit: (people: PersonBillTarget[]) => void;
  initialQuery?: string;
  initiallySelected?: string[];
  listRef?: React.Ref<FlatList<BillTarget>>;
};

const searchInset = 20;

export default function BillTargetPicker({
  groups,
  userId,
  disabled,
  onClose,
  onSelect,
  onQuickSplit,
  initialQuery = '',
  initiallySelected,
  listRef,
}: Props) {
  const { ui, motion } = useUI();
  const { bottom } = useSafeAreaInsets();
  const targets = useMemo(() => billTargets(groups, userId), [groups, userId]);
  const [query, setQuery] = useState(initialQuery);
  const [selected, setSelected] = useState<PersonBillTarget[]>(() =>
    targets.filter((target): target is PersonBillTarget => target.kind === 'person' && !!initiallySelected?.includes(target.key)),
  );
  const [added, setAdded] = useState<PersonBillTarget[]>([]);
  const [panelHeight, setPanelHeight] = useState(0);
  const [adding, setAdding] = useState(false);
  const hasSelection = selected.length > 0;
  const searching = query.length > 0;
  const normalized = query.trim().toLowerCase();
  const visible = [...targets, ...added].filter((target) => target.name.toLowerCase().includes(normalized));
  const recent = searching ? [] : targets.filter((target) => target.activity > 0).slice(0, 8);
  const suggestion = searching ? undefined : namedMatch(targets, selected, userId);
  const { card, cardHeight, cardTop, fadeIn, hasSuggestion, onScroll, pinOffset, scrollY, setCardFrame, slide } = useBillSuggestions(
    suggestion,
    selected,
    searching,
    motion.enabled,
  );
  const continueTitle = selected.length === 1 ? `Continue with ${shortPersonName(selected[0].name)}` : `Continue with ${selected.length}`;
  const panel = usePickerTransition(hasSelection, motion.enabled);
  const panelContent = useRef({ people: selected, title: continueTitle });
  if (hasSelection) panelContent.current = { people: selected, title: continueTitle };
  // Keep clearance after removal so a list already scrolled to the end never clamps upward.
  const listPadding = Math.max(bottom, panelHeight) + 12;

  function toggle(target: PersonBillTarget) {
    if (selected.some((person) => person.key === target.key)) setSelected(selected.filter((person) => person.key !== target.key));
    else if (selected.length < 99) setSelected([...selected, target]);
  }
  function openGroup(row: CachedGroup, participantIds?: string[]) {
    Keyboard.dismiss();
    onSelect(row, participantIds);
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
  function addPerson(person: Participant) {
    const contact = person.email;
    const key = billPersonKey(person);
    const existing = [...targets, ...added].find(
      (target): target is PersonBillTarget =>
        target.kind === 'person' && (target.key === key || (!!contact && target.person.account_email?.toLowerCase() === contact)),
    );
    const target: PersonBillTarget = existing ?? { key, kind: 'person', name: person.name, person, added: true, activity: 0, balance: 0n };
    if (!existing) setAdded((previous) => [...previous, target]);
    if (!selected.some((value) => value.key === target.key) && selected.length < 99) setSelected([...selected, target]);
    setAdding(false);
  }

  function isSelected(target: BillTarget) {
    return target.kind === 'person' && selected.some((person) => person.key === target.key);
  }
  function targetAccessibility(target: BillTarget, checked: boolean, groupLabel = target.name) {
    if (target.kind === 'group') return { accessibilityLabel: groupLabel };
    const firstName = shortPersonName(target.name);
    const label = [...added, ...targets].some(
      (other) => other.kind === 'person' && other.key !== target.key && shortPersonName(other.name) === firstName,
    )
      ? target.name
      : firstName;
    return {
      accessibilityLabel: `${label}, ${checked ? 'selected' : 'not selected'}`,
      accessibilityHint: checked ? `Removes ${label} from this bill` : `Adds ${label} to this bill`,
      accessibilityState: { selected: checked },
    };
  }

  const searchLabel = 'Search groups and people';

  return (
    <View style={[pageWidthStyle, styles.page]}>
      <View style={styles.top}>
        <ScreenHeader title="New bill">
          <IconButton icon="personAdd" accessibilityLabel="Add person" disabled={disabled || selected.length >= 99} onPress={() => setAdding(true)} />
          <IconButton
            icon="close"
            accessibilityLabel="Dismiss New bill"
            onPress={() => {
              Keyboard.dismiss();
              setSelected([]);
              onClose();
            }}
          />
        </ScreenHeader>
        <SearchField
          label={searchLabel}
          placeholder={searchLabel}
          editable={!disabled}
          value={query}
          onChangeText={setQuery}
          onClear={query ? () => setQuery('') : undefined}
        />
      </View>
      <View style={styles.listViewport}>
        <Animated.FlatList
          ref={listRef}
          data={visible}
          maintainVisibleContentPosition={searching ? undefined : { minIndexForVisible: 1 }}
          style={styles.list}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          keyExtractor={(target) => target.key}
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={styles.listContent}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustsScrollIndicatorInsets={false}
          scrollIndicatorInsets={{ top: topListPadding, bottom: listPadding }}
          ListFooterComponent={<View style={{ height: listPadding }} />}
          ListHeaderComponent={
            <>
              <BillTargetRecent
                recent={recent}
                suggestionVisible={!!card}
                hasSuggestion={hasSuggestion}
                fadeIn={fadeIn}
                disabled={disabled}
                onOpen={open}
                isSelected={isSelected}
                targetAccessibility={targetAccessibility}
                setCardFrame={setCardFrame}
              />
              <SectionHeading style={[styles.all, styles.sectionMargin]}>All</SectionHeading>
            </>
          }
          ListEmptyComponent={
            <Text accessibilityLiveRegion="polite" style={[ui.caption, styles.empty]}>
              {normalized ? 'No matching groups or people.' : 'Add a person to get started.'}
            </Text>
          }
          renderItem={({ item, index }) => (
            <BillTargetRow
              target={item}
              checked={isSelected(item)}
              disabled={disabled}
              divider={index < visible.length - 1 && !isSelected(visible[index + 1])}
              targetAccessibility={targetAccessibility}
              onOpen={open}
            />
          )}
        />
        <BillTargetSuggestion
          card={card}
          cardHeight={cardHeight}
          cardTop={cardTop}
          fadeIn={fadeIn}
          hasSuggestion={hasSuggestion}
          pinOffset={pinOffset}
          scrollY={scrollY}
          slide={slide}
          disabled={disabled}
          onOpen={openGroup}
        />
        <BillPickerActions
          panel={panel}
          hasSelection={hasSelection}
          people={panelContent.current.people}
          title={panelContent.current.title}
          disabled={disabled}
          onRemove={toggle}
          onContinue={continueWithPeople}
          onHeight={(height) => setPanelHeight((previous) => Math.max(previous, height))}
        />
      </View>
      <AddBillPersonDialog visible={adding} disabled={disabled} onCancel={() => setAdding(false)} onAdd={addPerson} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  top: { paddingHorizontal: searchInset, gap: 8 },
  sectionMargin: { marginHorizontal: 20 },
  all: { marginTop: 4, marginBottom: 4 },
  list: { flex: 1 },
  listContent: { paddingTop: topListPadding },
  listViewport: { flex: 1, overflow: 'hidden' },
  empty: { paddingHorizontal: 20, paddingVertical: 18 },
});
