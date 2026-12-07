import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Avatar, Icon, useUI } from './ui';
import type { Group } from './types';

export default function SettlePeople({ group, sender, recipient, label }: {
  group: Group; sender: string; recipient: string; label: (id: string) => string;
}) {
  const { palette, ui } = useUI();
  const from = label(sender), to = label(recipient);
  return (
    <View style={styles.people}>
      <View style={styles.person}>
        <Avatar size={72} name={from} photo={group.participants.find(person => person.id === sender)?.profile_photo} />
        <Text numberOfLines={1} style={[ui.rowTitle, styles.name]}>From {from}</Text>
      </View>
      <View style={styles.arrow}><Icon name="direction" size={32} color={palette.muted} /></View>
      <View style={styles.person}>
        <Avatar size={72} name={to} photo={group.participants.find(person => person.id === recipient)?.profile_photo} />
        <Text numberOfLines={1} style={[ui.rowTitle, styles.name]}>To {to}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  people: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 16, paddingVertical: 20 },
  person: { flex: 1, maxWidth: 160, minWidth: 0, alignItems: 'center', gap: 12 },
  name: { textAlign: 'center', flexShrink: 1 },
  arrow: { height: 72, justifyContent: 'center' },
});
