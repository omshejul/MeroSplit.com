import { createContext, useContext } from 'react';
import { cardLayout } from './theme';

export const CardRowContext = createContext<number | undefined>(undefined);

export function useCardRow(leading: boolean) {
  const inset = useContext(CardRowContext);
  if (inset === undefined) return undefined;
  return {
    marginHorizontal: -inset,
    paddingLeft: leading ? cardLayout.rowInset : cardLayout.textInset,
    paddingRight: cardLayout.rowInset,
  };
}
