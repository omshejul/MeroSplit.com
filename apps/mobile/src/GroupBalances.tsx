import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import ListRow from './ListRow';
import RowGroup from './RowGroup';
import { animateLayout } from './layoutTransition';
import { groupParticipantDisplayName } from './groupParticipants';
import type { Group } from './types';
import { disclosureLayout, groupScreenGap } from './theme';
import { AmountText, Button, Icon, useUI } from './ui';

export default function GroupBalances({ group, transfers }: { group: Group; transfers: Group['transfers'] }) {
  const { palette, ui, motion } = useUI();
  const [expanded, setExpanded] = useState(false);
  const name = (id: string) => groupParticipantDisplayName(group.participants, id);
  return (
    <View style={s.disclosureSection}>
      <Button
        layout="bare"
        style={s.toggle}
        accessibilityRole="button"
        accessibilityLabel="Group balances"
        accessibilityState={{ expanded }}
        onPress={() => {
          animateLayout(motion.enabled);
          setExpanded((value) => !value);
        }}
      >
        <Text style={[ui.rowSub, s.toggleLabel, { color: palette.muted }]}>Group balances</Text>
        <View aria-hidden style={!expanded && s.closedChevron}>
          <Icon name="down" size={disclosureLayout.icon} color={palette.muted} />
        </View>
      </Button>
      {expanded && (
        <RowGroup>
          {transfers.map(({ sender, recipient, amount }) => (
            <ListRow flat key={`${sender}:${recipient}`} trailing={<AmountText amount={amount} style={[ui.body, s.groupBalanceAmount]} />}>
              <Text numberOfLines={1} ellipsizeMode="tail" style={ui.body}>{name(sender)} owes {name(recipient)}</Text>
            </ListRow>
          ))}
        </RowGroup>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  disclosureSection: { gap: disclosureLayout.spacing, marginVertical: disclosureLayout.spacing - groupScreenGap },
  toggle: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', minHeight: disclosureLayout.minHeight,
    paddingEnd: disclosureLayout.paddingEnd, gap: disclosureLayout.gap,
  },
  toggleLabel: { fontWeight: '500' },
  closedChevron: { transform: [{ rotate: '270deg' }] },
  groupBalanceAmount: { flexShrink: 0, textAlign: 'right', fontWeight: '600' },
});
