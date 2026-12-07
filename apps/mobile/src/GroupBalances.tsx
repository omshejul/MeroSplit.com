import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import ListRow from './ListRow';
import { Card } from './Card';
import { animateLayout } from './layoutTransition';
import type { Group } from './types';
import { AmountText, Icon, SectionHeading, useUI } from './ui';

export default function GroupBalances({ group, transfers }: { group: Group; transfers: Group['transfers'] }) {
  const { palette, ui, motion } = useUI();
  const [expanded, setExpanded] = useState(false);
  const name = (id: string) => group.participants.find((person) => person.id === id)?.name ?? 'Former member';
  return (
    <Card list>
      <ListRow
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
        <SectionHeading spacing="none">Group balances</SectionHeading>
      </ListRow>
      {expanded &&
        transfers.map(({ sender, recipient, amount }) => (
          <ListRow key={`${sender}:${recipient}`} trailing={<AmountText amount={amount} style={[ui.body, s.groupBalanceAmount]} />}>
            <Text numberOfLines={1} ellipsizeMode="tail" style={ui.body}>{name(sender)} owes {name(recipient)}</Text>
          </ListRow>
        ))}
    </Card>
  );
}

const s = StyleSheet.create({
  closedChevron: { transform: [{ rotate: '270deg' }] },
  groupBalanceAmount: { flexShrink: 0, textAlign: 'right', fontWeight: '600' },
});
