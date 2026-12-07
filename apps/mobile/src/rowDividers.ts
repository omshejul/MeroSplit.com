import { createContext, useContext } from 'react';
import { StyleSheet } from 'react-native';
import { useUI } from './ui';
export const RowDividerContext = createContext<boolean | undefined>(undefined);
export function useRowDivider(divider?: boolean): boolean {
  const grouped = useContext(RowDividerContext);
  return divider ?? grouped ?? true;
}

export function useRowBoundary() {
  const { palette } = useUI();
  return { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.line };
}
