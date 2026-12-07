import React, { useState } from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { EmailField, PersonDetailsFields, TextField } from './FormFields';
import Form from './Form';
import { Card } from './Card';
import { SwitchRow } from './SwitchRow';
import { animateLayout } from './layoutTransition';
import { Button, useUI } from './ui';

export type NewGroupValues = { name: string; people: string[]; email: string; emails?: string[]; simplify_debts?: boolean };

export default function CreateGroupForm({
  direct,
  busy,
  onCreate,
}: {
  direct: boolean;
  busy: boolean;
  onCreate: (values: NewGroupValues) => void;
}) {
  const { ui, motion } = useUI();
  const [name, setName] = useState('');
  const [people, setPeople] = useState<string[]>(direct ? [''] : []);
  const [emails, setEmails] = useState<string[]>(direct ? [''] : []);
  const [email, setEmail] = useState('');
  const [simplify, setSimplify] = useState(true);
  const validEmail = (value: string) => !value.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
  const valid = people.every((value) => !!value.trim()) && (direct ? validEmail(email) : !!name.trim() && emails.every(validEmail));
  const submit = () => {
    if (!busy && valid) onCreate({ name, people, email, emails, simplify_debts: direct || simplify });
  };

  function add() {
    animateLayout(motion.enabled, 150);
    setPeople((rows) => [...rows, '']);
    setEmails((rows) => [...rows, '']);
  }
  function remove(index: number) {
    animateLayout(motion.enabled, 150);
    setPeople((rows) => rows.filter((_, at) => at !== index));
    setEmails((rows) => rows.filter((_, at) => at !== index));
  }

  return (
    <Form label={direct ? 'Add person' : 'New group'} onSubmit={submit}>
      {!direct && (
        <>
          <TextField label="Group name" value={name} onChangeText={setName} editable={!busy} autoCorrect={false} autoCapitalize="words" />
          <Text style={ui.caption}>Start with just you, then share a link. Adding people now is optional.</Text>
        </>
      )}
      {people.map((person, index) => {
        const changeName = (value: string) => setPeople((rows) => rows.map((row, at) => (at === index ? value : row)));
        const changeEmail = (value: string) => setEmails((rows) => rows.map((row, at) => (at === index ? value : row)));
        return (
          <View key={index} style={{ gap: 8 }}>
            {direct ? (
              <TextField
                label="Their name"
                value={person}
                onChangeText={changeName}
                editable={!busy}
                autoCorrect={false}
                autoCapitalize="words"
              />
            ) : (
              <>
                <PersonDetailsFields
                  name={{ label: `Person ${index + 1}`, value: person, onChangeText: changeName, editable: !busy }}
                  email={{ label: 'Email (optional)', value: emails[index] ?? '', onChangeText: changeEmail, editable: !busy }}
                />
                <Button title={`Remove person ${index + 1}`} kind="tonal" disabled={busy} onPress={() => remove(index)} />
              </>
            )}
          </View>
        );
      })}
      {!direct && (
        <>
          {!!people.length && (
            <Text style={ui.caption}>Existing accounts are added to the group. For other emails, send an invite from group settings.</Text>
          )}
          <Card list>
            <SwitchRow
              label="Simplify debts"
              icon="simplify"
              value={simplify}
              disabled={busy}
              onValueChange={setSimplify}
              description="Reduces payments using everyone’s net balance."
            />
          </Card>
        </>
      )}
      {direct && <EmailField label="Email (optional)" value={email} onChangeText={setEmail} editable={!busy} />}
      <Button
        title={busy ? (direct ? 'Adding…' : 'Creating…') : direct ? 'Add person' : 'Create group'}
        kind="primary"
        size="large"
        disabled={busy || !valid}
        onPress={submit}
      />
      {!direct && (
        <>
          <Button title={people.length ? 'Add another person' : 'Add person (optional)'} kind="tonal" icon="add" disabled={busy} onPress={add} />
          <Text style={ui.caption}>You will be the organizer.</Text>
        </>
      )}
    </Form>
  );
}
