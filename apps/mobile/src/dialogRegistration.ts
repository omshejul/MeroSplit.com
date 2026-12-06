import { useLayoutEffect } from 'react';

let openDialogs = 0;
const dialogListeners = new Set<() => void>();
export function hasOpenDialogs() { return openDialogs > 0; }
export function subscribeDialogs(listener: () => void) { dialogListeners.add(listener); return () => { dialogListeners.delete(listener); }; }
// Share restart safety with primitives that already own browser focus.
export function useDialogRegistration(active: boolean, modal = true) {
  useLayoutEffect(() => {
    if (!active || !modal) return;
    openDialogs++; dialogListeners.forEach(listener => listener());
    return () => { openDialogs--; dialogListeners.forEach(listener => listener()); };
  }, [active, modal]);
}
