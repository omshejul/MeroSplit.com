import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import ListRow from './ListRow';
import { animateLayout } from './layoutTransition';
import type { Group } from './types';
import { AmountText, Icon, SectionHeading, useUI } from './ui';

export default function GroupBalances({ group, transfers }: { group: Group; transfers: Group['transfers'] }) {
  const { palette, ui, motion } = useUI();
  const [expanded, setExpanded] = useState(false);
  const name = (id: string) => group.participants.find((person) => person.id === id)?.name ?? 'Former member';
  return (
    <View>
      <ListRow
        divider={false}
        accessibilityLabel="Group balances"
        accessibilityState={{ expanded }}
        onPress={() => {
          animateLayout(motion.enabled);
          setExpanded((value) => !value);
        }}
        trailing={
          <View aria-hidden style={!expanded && s.closedChevron}>
            <Icon name="down" size={16} color={palette.muted} />
          </View>
        }
      >
        <SectionHeading>Group balances</SectionHeading>
      </ListRow>
      {expanded &&
        transfers.map(({ sender, recipient, amount }) => (
          <View key={`${sender}:${recipient}`} style={s.groupBalanceRow}>
            <Text style={[ui.body, s.flex]}>
              {name(sender)} owes {name(recipient)}
            </Text>
            <AmountText amount={amount} style={[ui.body, s.groupBalanceAmount]} />
          </View>
        ))}
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  closedChevron: { transform: [{ rotate: '270deg' }] },
  groupBalanceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingVertical: 6 },
  groupBalanceAmount: { flexShrink: 0, textAlign: 'right', fontWeight: '600' },
});
