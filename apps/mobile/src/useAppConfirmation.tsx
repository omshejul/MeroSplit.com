import React, { useEffect, useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog';

type Action = () => Promise<unknown>;
type Kind = 'primary' | 'destructive';
type Confirmation = {
  scope: string;
  title: string;
  message: string;
  label: string;
  action: Action;
  kind: Kind;
};

export function useAppConfirmation(scope: string, active: boolean, busy: boolean, launch: (action: Action) => void) {
  const [intended, setIntended] = useState<Confirmation | null>(null);
  const current = active && intended?.scope === scope ? intended : null;
  useEffect(() => {
    if (intended && !current) setIntended(null);
  }, [current, intended]);

  function confirm(title: string, message: string, action: Action, label: string, kind: Kind = 'destructive') {
    if (active && !busy) setIntended({ scope, title, message, action, label, kind });
  }

  const confirmation = current && (
    <ConfirmDialog visible title={current.title} message={current.message} action={current.label} kind={current.kind}
      disabled={busy} onCancel={() => setIntended(null)} onConfirm={() => {
        if (busy) return;
        setIntended(null);
        launch(current.action);
      }} />
  );
  return { confirm, confirmation, alertOpen: !!current };
}
