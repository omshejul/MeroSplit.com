import KeyboardDialog, { CloseDialogActions, Dialog, DialogScrollBody, CancelDialogActions } from './KeyboardDialog';

import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import QRCode from 'react-native-qrcode-svg';
import { formatMoney } from './accounting';
import type { UPIApp, UPILaunchQuote } from './upi';
import { Button, useUI } from './ui';
import { copyText } from './clipboard';
import UPIAppIcon from './UPIAppIcon';
import { useToast } from './Toast';

// QR scanners need a white quiet zone in both colour modes.
const qrWhite = '#FFFFFF';

export function PaymentAddress({ name, vpa }: { name: string; vpa: string }) {
  const { ui } = useUI();
  const notify = useToast();
  async function copy() {
    try { await copyText(vpa); notify('Copied UPI ID.'); }
    catch { notify('Could not copy. Select the UPI ID to copy it.', true); }
  }
  return <View style={{ gap: 4 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={ui.caption}>{name}'s UPI ID</Text>
        <Text selectable style={ui.body}>{vpa}</Text>
      </View>
      <Button title="Copy" kind="text" accessibilityLabel={`Copy ${name}'s UPI ID`} onPress={() => void copy()} />
    </View>
  </View>;
}

export function WebPaymentQuote({ quote, url, disabled, onCopy, onOpen, onReview }: {
  quote: UPILaunchQuote; url: string; disabled: boolean;
  onCopy: (text: string) => void; onOpen: () => void; onReview: () => void;
}) {
  const { ui } = useUI();
  return <View style={{ gap: 7 }}>
    <Text style={ui.rowTitle}>{quote.recipient} · {formatMoney(quote.amount, quote.currency)}</Text>
    <View accessibilityRole="image" accessibilityLabel="Scan this UPI payment QR with your payment app"
      style={{ alignSelf: 'center', padding: 12, backgroundColor: qrWhite }}>
      <QRCode value={url} size={200} quietZone={12} />
    </View>
    <PaymentAddress name={quote.recipient} vpa={quote.vpa} />
    <Button title="Copy payment link" kind="text" disabled={disabled} onPress={() => onCopy(url)} />
    <Button title="Open UPI app on this device" disabled={disabled} onPress={onOpen} />
    <Button title="Review payment" kind="primary" disabled={disabled} onPress={onReview} />
  </View>;
}

export function UPIAppChooser({ apps, recipient, disabled, onChoose, onDismiss }: {
  apps: UPIApp[] | null; recipient?: { name: string; vpa: string } | null; disabled: boolean; onChoose: (app: UPIApp) => void; onDismiss: () => void;
}) {
  const [help, setHelp] = useState(false);
  useEffect(() => { if (!apps) setHelp(false); }, [apps]);
  return <KeyboardDialog visible={apps !== null} onDismiss={onDismiss} dismissable={!disabled}>
    <Dialog.Title aria-level={2} icon="pay">Pay with UPI</Dialog.Title>
    <DialogScrollBody paddingVertical={8} paddingHorizontal={8} gap={8}>
      {apps?.map(app => {
        const choose = (
          <Button key={app.id} title={app.name} accessibilityLabel={app.name} icon={() => <UPIAppIcon app={app.id} />}
            disabled={disabled} onPress={() => onChoose(app)} />
        );
        return app.id === 'google-pay' ? (
          <View key={app.id} style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
            {choose}
            <Button kind="text" title="Might fail" icon="info" accessibilityLabel="Why Google Pay might fail"
              disabled={disabled} onPress={() => setHelp(true)} />
          </View>
        ) : choose;
      })}
    </DialogScrollBody>
    <CancelDialogActions disabled={disabled} onCancel={onDismiss} />
    {recipient && <PaymentHelpDialog kind="google-pay" visible={help && apps !== null} name={recipient.name} vpa={recipient.vpa} onClose={() => setHelp(false)} />}
  </KeyboardDialog>;
}

export function PaymentHelpDialog({ kind = 'failed', visible, name, vpa, onClose }: { kind?: 'failed' | 'google-pay'; visible: boolean; name: string; vpa: string; onClose: () => void }) {
  const { ui } = useUI();
  return <KeyboardDialog visible={visible} onDismiss={onClose}>

      <Dialog.Title aria-level={2}>{kind === 'failed' ? 'Payment failed' : 'Google Pay might fail'}</Dialog.Title>
      <DialogScrollBody gap={12}>
        <Text style={ui.body}>{kind === 'google-pay' ? 'Google Pay may reject payment links to personal UPI IDs. If that happens, copy the UPI ID and pay inside Google Pay.' : 'Bank or network issues, payment limits, or the recipient’s UPI ID can stop a payment. Some app-to-app payments may also be rejected.'}</Text>
        {kind === 'failed' && <Text style={ui.body}>If the payment failed and no money was debited, copy this UPI ID and try paying inside your UPI app. If it is pending or money was debited, check that payment before trying again.</Text>}
        <PaymentAddress name={name} vpa={vpa} />
      </DialogScrollBody>
      <CloseDialogActions kind="text" onClose={onClose} />

  </KeyboardDialog>;
}
