import React from 'react';
import { StyleSheet } from 'react-native';
import { SectionHeading } from './SectionHeading';

export default function DateHeader({ children }: { children: string }) {
  return <SectionHeading style={styles.date}>{children}</SectionHeading>;
}

const styles = StyleSheet.create({
  date: { paddingTop: 12, paddingBottom: 4 },
});
