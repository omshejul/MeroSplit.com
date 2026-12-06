import React, { useMemo, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Token, Tokens } from 'marked';
import { Card } from './Card';
import MarkdownTable from './MarkdownTable';
import { markdownText, noteLink, parseNotes } from './markdown';
import { SelectionIndicator } from './SelectionIndicator';
import { ErrorText, SectionHeading, useUI } from './ui';

export default function MarkdownNotes({ source }: { source: string }) {
  const { ui, palette } = useUI();
  const tokens = useMemo(() => parseNotes(source), [source]);
  const [error, setError] = useState('');
  const soft = { backgroundColor: palette.soft };

  async function open(href: string) {
    setError('');
    try {
      await Linking.openURL(href);
    } catch {
      setError('Could not open this link. Try again.');
    }
  }

  function inline(values: Token[] = []): React.ReactNode {
    return values.map((token, key) => {
      const children = 'tokens' in token && token.tokens
        ? inline(token.tokens)
        : token.type === 'text' ? markdownText(token.raw) : 'text' in token ? token.text : '';
      switch (token.type) {
        case 'strong': return <Text key={key} style={styles.strong}>{children}</Text>;
        case 'em': return <Text key={key} style={styles.emphasis}>{children}</Text>;
        case 'del': return <Text key={key} style={styles.strikethrough}>{children}</Text>;
        case 'codespan': return <Text key={key} style={[styles.monospace, soft]}>{token.text}</Text>;
        case 'br': return '\n';
        case 'link': {
          const href = noteLink(token.href);
          return href ? (
            <Text key={key} accessibilityRole="link" accessibilityLabel={`${markdownText(token.text)}, ${href}`}
              onPress={() => void open(href)} style={[styles.link, { color: palette.accent }]}>
              {children}
            </Text>
          ) : <Text key={key}>{children}</Text>;
        }
        // Notes never load external images or execute embedded HTML.
        case 'html': return <Text key={key}>{token.raw}</Text>;
        case 'image': return <Text key={key}>{markdownText(token.text) || 'Image'}</Text>;
        default: return <Text key={key}>{children}</Text>;
      }
    });
  }

  function blocks(values: Token[] = []): React.ReactNode {
    return values.map((token, key) => {
      switch (token.type) {
        case 'space': case 'def': case 'checkbox': return null;
        case 'heading': return <SectionHeading key={key} selectable level={token.depth}>{inline(token.tokens)}</SectionHeading>;
        case 'paragraph': case 'text':
          return <Text key={key} selectable style={ui.body}>{token.tokens ? inline(token.tokens) : markdownText(token.raw)}</Text>;
        case 'blockquote':
          return <Card key={key} style={[styles.quote, soft]}>{blocks(token.tokens)}</Card>;
        case 'list':
          return (
            <View key={key} style={styles.list}>
              {token.items.map((item: Tokens.ListItem, index: number) => (
                <View key={index} style={styles.listRow}>
                  {item.task ? (
                    <View accessible accessibilityLabel={item.checked ? 'Completed' : 'Not completed'}>
                      <SelectionIndicator checked={!!item.checked} />
                    </View>
                  ) : (
                    <Text style={[ui.body, { color: palette.muted }]} aria-hidden>
                      {token.ordered ? `${Number(token.start) + index}.` : '•'}
                    </Text>
                  )}
                  <View style={styles.listBody}>{blocks(item.tokens)}</View>
                </View>
              ))}
            </View>
          );
        case 'table': return <MarkdownTable key={key} table={token as Tokens.Table} inline={inline} />;
        case 'code':
          return (
            <Card key={key} style={[styles.codeCard, soft]}>
              <ScrollView horizontal accessibilityLabel="Code block" contentContainerStyle={styles.code}>
                <Text selectable style={[ui.body, styles.monospace]}>{token.text}</Text>
              </ScrollView>
            </Card>
          );
        case 'hr': return <View key={key} style={[styles.divider, { backgroundColor: palette.line }]} />;
        default: return <Text key={key} selectable style={ui.body}>{token.raw}</Text>;
      }
    });
  }

  return (
    <View style={styles.notes}>
      {blocks(tokens)}
      <ErrorText live>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  notes: { gap: 12, minWidth: 0 },
  strong: { fontWeight: '600' },
  emphasis: { fontStyle: 'italic' },
  strikethrough: { textDecorationLine: 'line-through' },
  link: { textDecorationLine: 'underline' },
  monospace: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  list: { gap: 6 },
  listRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  listBody: { flex: 1, minWidth: 0, gap: 6 },
  quote: { gap: 8, paddingVertical: 12 },
  codeCard: { paddingHorizontal: 0, overflow: 'hidden' },
  code: { padding: 12 },
  divider: { height: StyleSheet.hairlineWidth },
});
