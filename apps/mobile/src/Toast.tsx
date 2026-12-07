import React, { createContext, useCallback, useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Portal, Snackbar } from 'react-native-paper';

type Toast = { id: number; message: string; expires: number };
const ToastContext = createContext<(message: string, extended?: boolean) => void>(() => {});
const ToastDisplay = createContext<{ toast?: Toast; host?: string; dismiss: (id: number) => void; register: (id: string) => () => void }>({ dismiss() {},
  register: () => () => {} });
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<Toast>(), [hosts, setHosts] = useState<string[]>([]);
  const nextId = useRef(0);
  const notify = useCallback((message: string, extended = false) => {
    setToast({ id: ++nextId.current, message, expires: Date.now() + (extended ? 6500 : 2800) });
  }, []);
  const register = useCallback((id: string) => {
    setHosts(current => [...current, id]);
    return () => setHosts(current => current.filter(host => host !== id));
  }, []);
  const dismiss = (id: number) => setToast(current => current?.id === id ? undefined : current);
  return <ToastContext.Provider value={notify}><ToastDisplay.Provider value={{ toast, host: hosts.at(-1), dismiss, register }}>
    {children}<ToastOverlay />
  </ToastDisplay.Provider></ToastContext.Provider>;
}

export function ToastOverlay({ inline = false }: { inline?: boolean }) {
  const id = useId(), { toast, host, dismiss, register } = useContext(ToastDisplay);
  const { bottom } = useSafeAreaInsets();
  useLayoutEffect(() => inline ? register(id) : undefined, [inline, register, id]);
  if (!toast || host !== (inline ? id : undefined)) return null;
  const snackbar = <Snackbar key={toast.id} visible duration={Math.max(0, toast.expires - Date.now())} onDismiss={() => dismiss(toast.id)}
    wrapperStyle={{ bottom: bottom + 12, left: 12, right: 12, width: 'auto' }}
    style={{ borderRadius: 8, width: '100%', maxWidth: 520, marginHorizontal: 0, alignSelf: 'center' }}
      accessibilityLiveRegion="polite">{toast.message}</Snackbar>;
  return inline ? snackbar : <Portal>{snackbar}</Portal>;
}
