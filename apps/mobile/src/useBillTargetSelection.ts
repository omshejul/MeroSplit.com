import { useState } from 'react';
import { Keyboard } from 'react-native';
import { billPersonKey, shortPersonName, type BillTarget, type PersonBillTarget } from './billTargets';
import type { CachedGroup, Participant } from './types';

export function useBillTargetSelection({
  targets,
  initiallySelected,
  onClose,
  onSelect,
  onQuickSplit,
}: {
  targets: BillTarget[];
  initiallySelected?: string[];
  onClose: () => void;
  onSelect: (row: CachedGroup, participantIds?: string[]) => void;
  onQuickSplit: (people: PersonBillTarget[]) => void;
}) {
  const [selected, setSelected] = useState<PersonBillTarget[]>(() =>
    targets.filter(
      (target): target is PersonBillTarget => target.kind === 'person' && !!initiallySelected?.includes(target.key),
    ),
  );
  const [added, setAdded] = useState<PersonBillTarget[]>([]);
  const [adding, setAdding] = useState(false);
  function toggle(target: PersonBillTarget) {
    if (selected.some((person) => person.key === target.key))
      setSelected(selected.filter((person) => person.key !== target.key));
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
        target.kind === 'person' &&
        (target.key === key || (!!contact && target.person.account_email?.toLowerCase() === contact)),
    );
    const target: PersonBillTarget = existing ?? {
      key,
      kind: 'person',
      name: person.name,
      person,
      added: true,
      activity: 0,
      balance: 0n,
    };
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

  function dismiss() {
    Keyboard.dismiss();
    setSelected([]);
    onClose();
  }
  return {
    selected,
    added,
    adding,
    setAdding,
    toggle,
    openGroup,
    open,
    continueWithPeople,
    addPerson,
    isSelected,
    targetAccessibility,
    dismiss,
  };
}
