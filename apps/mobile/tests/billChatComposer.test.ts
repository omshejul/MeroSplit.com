import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { sqliteAdapter } from './sqlite.ts';
import { component, find, nodes } from './billChatComponentsFixtures.ts';

test('Compact composer keeps drafts editable while sending and rejects empty sends', () => {
  const raw = new DatabaseSync(':memory:'), app = component(sqliteAdapter(raw), async <T>() => ({}) as T);
  try {
    let tree = app.composer({ text: '   ', disabled: false, onChange: () => {}, onSend: () => {} });
    assert.equal(find(tree, 'TextInput').props.label, 'Message');
    assert.equal(tree.type, 'View');
    assert.equal(tree.props.style.alignItems, 'center');
    const inputStyle = find(tree, 'TextInput').props.style;
    assert.equal(inputStyle.height, 52);
    assert.equal(find(tree, 'TextInput').props.hideLabel, true);
    const sendButton = nodes(tree).find(node => node.props.accessibilityLabel === 'Send message')!;
    assert.equal(sendButton.type, 'IconButton');
    assert.equal(sendButton.props.diameter, 52);
    assert.equal(sendButton.props.kind, 'primary');
    const glyph = sendButton.props.icon({ color: '#000' });
    assert.equal(glyph.type, 'Icon');
    assert.equal(glyph.props.name, 'send');
    assert.equal(glyph.props.style, undefined);
    assert.equal(nodes(tree).find(node => node.props.accessibilityLabel === 'Send message')!.props.disabled, true);
    tree = app.composer({ text: 'New draft', disabled: false, sendDisabled: true, onChange: () => {}, onSend: () => {} });
    assert.equal(find(tree, 'TextInput').props.editable, true);
    assert.equal(nodes(tree).find(node => node.props.accessibilityLabel === 'Send message')!.props.disabled, true);
    assert.ok(!nodes(tree).some(node => node.props.title === 'Send'));
  } finally { raw.close(); }
});

test('Chat input grows for accessibility font sizes while the send button stays a 52pt circle', () => {
  const raw = new DatabaseSync(':memory:');
  const app = component(sqliteAdapter(raw), async <T>() => ({}) as T, { useWindowDimensions: () => ({ height: 720, fontScale: 2 }) });
  try {
    const tree = app.composer({ text: 'Draft', disabled: false, onChange() {}, onSend() {} });
    assert.equal(tree.props.style.alignItems, 'center');
    assert.equal(find(tree, 'TextInput').props.style.height, 74);
    assert.equal(find(tree, 'IconButton').props.diameter, 52);
  } finally { raw.close(); }
});

test('Empty-state suggestions only compose text, and read-only chats disable them', () => {
  const raw = new DatabaseSync(':memory:'), app = component(sqliteAdapter(raw), async <T>() => ({}) as T), drafts: string[] = [];
  try {
    let tree = app.empty({ disabled: false, showSuggestions: true, onSuggest: (text: string) => drafts.push(text) });
    const suggestion = (label: string) => nodes(tree).find(node => node.type === 'Chip' && node.props.label === label)!;
    suggestion('Check my share').props.onPress();
    suggestion('What’s included?').props.onPress();
    assert.deepEqual(drafts, ['Can you confirm my share?', 'What’s included in this bill?']);
    tree = app.empty({ disabled: true, showSuggestions: true, onSuggest: () => {} });
    assert.equal(suggestion('Check my share').props.disabled, true);
    tree = app.empty({ disabled: false, showSuggestions: false, onSuggest: () => {} });
    assert.ok(!suggestion('Check my share'));
  } finally { raw.close(); }
});
