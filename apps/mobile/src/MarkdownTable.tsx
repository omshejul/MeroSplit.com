import React from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { Token, Tokens } from 'marked';
import { Card } from './Card';
import { markdownTableColumn } from './theme';
import { useUI } from './ui';

export default function MarkdownTable({ table, inline }: {
  table: Tokens.Table;
  inline: (tokens: Token[]) => React.ReactNode;
}) {
  const { ui, palette } = useUI();
  const { fontScale } = useWindowDimensions();
  const rows = [table.header, ...table.rows];
  const { minWidth, maxWidth, characterWidth, horizontalPadding } = markdownTableColumn;
  const widths = table.header.map((_, column) => (
    Math.min(maxWidth, Math.max(minWidth, ...rows.map((row) => row[column].text.length * characterWidth + horizontalPadding))) * fontScale
  ));

  return (
    <ScrollView horizontal accessibilityLabel="Notes table, scroll horizontally for more columns"
      showsHorizontalScrollIndicator persistentScrollbar contentContainerStyle={styles.scroll}>
      <Card role="table" style={styles.table}>
        {rows.map((row, index) => (
          <View key={index} role="row" style={[
            styles.row,
            index === 0 ? { backgroundColor: palette.soft } : [styles.divider, { borderTopColor: palette.line }],
          ]}>
            {row.map((cell, column) => (
              <View key={column} role={index === 0 ? 'columnheader' : 'cell'} style={[styles.cell, { width: widths[column] }]}>
                <Text selectable style={[
                  index === 0 ? ui.label : ui.body,
                  { textAlign: table.align[column] ?? 'left' },
                ]}>
                  {inline(cell.tokens)}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1 },
  table: { flexGrow: 1, paddingHorizontal: 0, overflow: 'hidden' },
  row: { flexDirection: 'row' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  cell: { flexGrow: 1, paddingHorizontal: markdownTableColumn.horizontalPadding / 2, paddingVertical: 10 },
});
