import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AmountText, SectionHeading, useUI } from './ui';
export default function BillSummary({
  title, heading, leading, amount, amountColor, children, style, trailing, prominent = false, showHeading = true,
}: {
  trailing?: React.ReactNode;
  prominent?: boolean;
  showHeading?: boolean;
  title: string;
  heading?: React.ReactNode;
  leading?: React.ReactNode;
  amount: string;
  amountColor?: string;
  children?: React.ReactNode;
  style?: React.ComponentProps<typeof View>['style'];
}) {
  const { ui } = useUI();
  const gap = prominent ? 2 : 4;
  const amountText = (
    <AmountText amount={amount}
      style={[ui.numeric, styles.amount, prominent && styles.prominent, amountColor && { color: amountColor }]} />
  );
  const summary = showHeading ? (
    <>
      <View style={[styles.heading, prominent && styles.prominentHeading]}>
        {leading}{heading ?? <SectionHeading spacing="none">{title}</SectionHeading>}
      </View>
      {amountText}
    </>
  ) : (
    <View style={styles.heading}>
      {leading}
      <View style={styles.value}>{amountText}</View>
    </View>
  );
  return (
    <View style={[styles.surface, { gap }, style]}>
      {trailing ? (
        <View style={styles.row}>
          <View style={[styles.content, { gap }]}>{summary}</View>
          <View style={styles.trailing}>{trailing}</View>
        </View>
      ) : summary}
      {prominent ? <View style={styles.meta}>{children}</View> : children}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  prominentHeading: { alignItems: 'flex-start', gap: 10 },
  amount: { textAlign: 'left' },
  prominent: { fontSize: 34, lineHeight: 40 },
  surface: { paddingVertical: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  content: { flex: 1, minWidth: 180 },
  value: { flexShrink: 1 },
  trailing: { marginLeft: 'auto' },
  meta: { gap: 4, marginTop: 10 },
});
