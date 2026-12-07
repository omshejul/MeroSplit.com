import { createContext, useContext } from 'react';
import { cardLayout } from './theme';

export const CardRowContext = createContext<number | undefined>(undefined);
export const ListCardContext = createContext(false);
export const RaisedListSurface = createContext(false);

export function useCardRow(leading: boolean) {
  const inset = useContext(CardRowContext);
  const listed = useContext(ListCardContext);
  if (inset === undefined && !listed) return undefined;
  const style = {
    marginHorizontal: -(inset ?? 0),
    paddingLeft: leading ? cardLayout.rowInset : cardLayout.textInset,
    paddingRight: cardLayout.rowInset,
  };
  return { listed, style };
}
