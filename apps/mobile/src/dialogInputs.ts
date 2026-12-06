import { createContext, useContext, useLayoutEffect, type RefObject } from 'react';

export const DialogInputs = createContext<Set<() => void> | null>(null);

export function useDialogInput(ref: RefObject<{ focus: () => void } | null>, editable: boolean | undefined, autoFocus: boolean | undefined) {
  const inputs = useContext(DialogInputs);
  useLayoutEffect(() => {
    if (!inputs || editable === false) return;
    const focus = () => ref.current?.focus();
    inputs.add(focus);
    return () => { inputs.delete(focus); };
  }, [inputs, ref, editable]);
  return !inputs && autoFocus;
}
