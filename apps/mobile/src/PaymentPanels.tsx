import KeyboardDialog, { CloseDialogActions, Dialog, DialogScrollBody } from './KeyboardDialog';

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
import { Chip } from './Chip';
import { ChipRow } from './ChipRow';
import { pageGutter } from './pageLayout';
import { Card } from './Card';

export function PaymentAddress({ name, vpa }: { name: string; vpa: string }) {
  const { ui } = useUI();
  const notify = useToast();
  async function copy() {
    try { await copyText(vpa); notify('Copied UPI ID.'); }
    catch { notify('Could not copy. Select the UPI ID to copy it.', true); }
  }
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
    <View style={{ flex: 1, minWidth: 0 }}>
      <Text style={ui.caption}>{name}'s UPI ID</Text>
      <Text selectable style={ui.body}>{vpa}</Text>
    </View>
    <Button title="Copy" kind="tonal" size="small" accessibilityLabel={`Copy ${name}'s UPI ID`} onPress={() => void copy()} />
  </View>;
}

export function WebPaymentQuote({ quote, url, disabled, onOpen, onAnswer }: {
  quote: UPILaunchQuote; url: string; disabled: boolean;
  onOpen?: () => void; onAnswer: (paid: boolean) => void;
}) {
  const { ui, palette } = useUI();
  return <View style={{ gap: 12 }}>
    <Text numberOfLines={1} ellipsizeMode="tail" style={ui.rowTitle}>{quote.recipient} · {formatMoney(quote.amount, quote.currency)}</Text>
    <Card accessibilityRole="image" accessibilityLabel="Scan this UPI payment QR with your payment app"
      insetSurface={{ innerRadius: 0, inset: 12 }} style={{ alignSelf: 'center', backgroundColor: palette.qrBackground }}>
      <QRCode value={url} size={200} quietZone={12} backgroundColor={palette.qrBackground} />
    </Card>
    <PaymentAddress name={quote.recipient} vpa={quote.vpa} />
    {onOpen && <Button title="Open UPI app on this device" kind="tonal" disabled={disabled} onPress={onOpen} />}
    <Text style={ui.rowTitle}>Did you pay with UPI?</Text>
    <Button title="Yes, I paid" kind="primary" disabled={disabled} onPress={() => onAnswer(true)} />
    <Button title="No" kind="tonal" disabled={disabled} onPress={() => onAnswer(false)} />
  </View>;
}

export function UPIAppChooser({ apps, recipient, disabled, onChoose, onDismiss }: {
  apps: UPIApp[] | null; recipient?: { name: string; vpa: string } | null; disabled: boolean; onChoose: (app: UPIApp) => void; onDismiss: () => void;
}) {
  const [help, setHelp] = useState(false);
  useEffect(() => { if (!apps) setHelp(false); }, [apps]);
  return <KeyboardDialog visible={apps !== null} onDismiss={onDismiss} dismissable={!disabled}>
    <Dialog.Title aria-level={2} icon="pay">Pay with UPI</Dialog.Title>
    <DialogScrollBody edgeToEdge>
      <ChipRow inset={pageGutter}>
        {apps?.map(app => (
          <React.Fragment key={app.id}>
            <Chip label={app.name} singleLine leadingIcon={({ size }) => <UPIAppIcon app={app.id} size={size} />}
              disabled={disabled} onPress={() => onChoose(app)} />
            {app.id === 'google-pay' && recipient && (
              <Chip label="Might fail" singleLine leadingIcon="info" accessibilityLabel="Why Google Pay might fail"
                disabled={disabled} onPress={() => setHelp(true)} />
            )}
          </React.Fragment>
        ))}
      </ChipRow>
    </DialogScrollBody>
    <CloseDialogActions disabled={disabled} onClose={onDismiss} />
    {recipient && <PaymentHelpDialog kind="google-pay" visible={help && apps !== null}
      name={recipient.name} vpa={recipient.vpa} onClose={() => setHelp(false)} />}
  </KeyboardDialog>;
}

export function PaymentHelpDialog({ kind = 'failed', visible, name, vpa, onClose }: {
  kind?: 'failed' | 'google-pay'; visible: boolean; name: string; vpa: string; onClose: () => void;
}) {
  const { ui } = useUI();
  const googlePay = kind === 'google-pay';
  const message = googlePay
    ? 'Google Pay may reject payment links to personal UPI IDs. If that happens, copy the UPI ID and pay inside Google Pay.'
    : 'Bank or network issues, payment limits, or the recipient’s UPI ID can stop a payment. Some app-to-app payments may also be rejected.';
  return <KeyboardDialog visible={visible} onDismiss={onClose}>
    <Dialog.Title>{googlePay ? 'Google Pay might fail' : 'Payment failed'}</Dialog.Title>
    <DialogScrollBody>
      <Text style={ui.body}>{message}</Text>
      {!googlePay && <Text style={ui.body}>
        If the payment failed and no money was debited, copy this UPI ID and try paying inside your UPI app.
        If it is pending or money was debited, check that payment before trying again.
      </Text>}
      <PaymentAddress name={name} vpa={vpa} />
    </DialogScrollBody>
    <CloseDialogActions onClose={onClose} />
  </KeyboardDialog>;
}
