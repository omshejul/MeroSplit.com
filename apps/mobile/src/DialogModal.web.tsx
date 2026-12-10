import React, { createContext, useContext } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { Modal } from 'react-native';
import './dialogModal.css';

export const SheetDialogContext = createContext(false);

type Props = Omit<React.ComponentProps<typeof Modal>, 'onRequestClose'> & { onRequestClose?: () => void };

export default function DialogModal(props: Props) {
  if (!useContext(SheetDialogContext)) return <Modal {...props} />;

  const { visible, onRequestClose, onDismiss, animationType, accessibilityLabel, 'aria-labelledby': labelledBy, children } = props;
  return (
    <Dialog.Root
      open={visible}
      disablePointerDismissal
      onOpenChange={(open, event) => {
        if (open) return;
        if (onRequestClose) onRequestClose();
        else event.cancel();
      }}
      onOpenChangeComplete={(open) => { if (!open) onDismiss?.(); }}
    >
      <Dialog.Portal>
        <Dialog.Popup className="mero-sheet-dialog" data-animation={animationType} aria-modal="true"
          aria-label={accessibilityLabel} aria-labelledby={labelledBy}>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
