import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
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
  const labelInset = (disclosureLayout.minHeight - ui.rowSub.lineHeight) / 2;
  return (
    <View style={[s.disclosureSection, !expanded && { marginBottom: -labelInset }]}>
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
        <RowGroup style={{ marginBottom: groupScreenGap - disclosureLayout.spacing }}>
          {transfers.map(({ sender, recipient, amount }) => (
            <View key={`${sender}:${recipient}`} style={s.transferRow}>
              <Text numberOfLines={1} ellipsizeMode="tail" style={[ui.body, s.transferName]}>{name(sender)} owes {name(recipient)}</Text>
              <AmountText amount={amount} style={[ui.body, s.groupBalanceAmount]} />
            </View>
          ))}
        </RowGroup>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  // The 44pt toggle already supplies breathing room, so compact rows follow it directly.
  disclosureSection: { marginVertical: disclosureLayout.spacing - groupScreenGap },
  toggle: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', minHeight: disclosureLayout.minHeight,
    paddingEnd: disclosureLayout.paddingEnd, gap: disclosureLayout.gap,
  },
  toggleLabel: { fontWeight: '500' },
  closedChevron: { transform: [{ rotate: '270deg' }] },
  transferRow: { flexDirection: 'row', alignItems: 'center', minHeight: disclosureLayout.rowHeight, gap: disclosureLayout.rowGap },
  transferName: { flex: 1 },
  groupBalanceAmount: { flexShrink: 0, textAlign: 'right', fontWeight: '600' },
});
