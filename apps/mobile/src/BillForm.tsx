import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { descriptionError, usesPayerAmounts, type BillFormProps } from './billFormModel';
import BillPeople from './BillPeople';
import { Card } from './Card';
import { currencySymbol } from './currency';
import AttachmentTile from './AttachmentTile';
import DraftAttachment from './DraftAttachment';
import Form from './Form';
import { AmountField, TextField } from './FormFields';
import type { FieldInput } from './TextField';
import { animateLayout } from './layoutTransition';
import NotesField from './NotesField';
import { SelectAllButton } from './SelectAllButton';
import { PayerFields } from './PayerFields';
import { SplitFields } from './SplitFields';
import { SwitchRow } from './SwitchRow';
import { cardLayout } from './theme';
import { Button, DateField, ErrorText, useUI } from './ui';
import { useBillDraft } from './useBillDraft';
import { useBillFormLayout } from './useBillFormLayout';

export default function BillForm(props: BillFormProps & { existingAttachments?: React.ReactNode }) {
  const { group, expense, autoFocusAmount, reusableSplit, existingAttachments } = props;
  const { motion } = useUI();
  const {
    draft,
    error,
    setError,
    saving,
    setFileBusy,
    disabled,
    acceptedExpense,
    label,
    change,
    togglePayer,
    adjustPayer,
    save,
    between,
    splitStatus,
    payerStatus,
    formattedTotal,
  } = useBillDraft(props);
  const { formFrame, frameStyle, expanded, firstWidth, secondWidth, foldGap, onLayout } = useBillFormLayout();
  const [addingNote, setAddingNote] = useState(false);
  const amountInput = useRef<FieldInput>(null),
    descriptionInput = useRef<FieldInput>(null),
    didFocusAmount = useRef(false);

  useEffect(() => {
    if (!autoFocusAmount || expense || disabled || group.archived || didFocusAmount.current || !amountInput.current) return;
    didFocusAmount.current = true;
    amountInput.current.focus();
  }, [autoFocusAmount, expense, disabled, group.archived]);
  const focusDescription = Platform.OS !== 'ios' && !expense && !group.archived ? () => descriptionInput.current?.focus() : undefined;
  const formError = error !== descriptionError ? error : undefined;
  const alert = group.archived
    ? 'Reopen this group in settings before saving a bill.'
    : expense && expense.version !== draft.expenseVersion
      ? 'A newer edit exists. Review it before saving this older draft.'
      : undefined;
  const multiplePayers = usesPayerAmounts(draft);
  const payer =
    draft.payerIds.length === 1 ? label(draft.payerIds[0]) : draft.payerIds.length ? `${draft.payerIds.length} people` : 'Choose who paid';

  return (
    <Form
      label="Bill"
      style={styles.form}
      onSubmit={() => {
        if (!disabled && !group.archived) void save();
      }}
    >
      <View ref={formFrame} testID="bill-frame" onLayout={onLayout}>
        <View style={[styles.form, frameStyle]}>
          <ErrorText live>{alert}</ErrorText>
          <View testID="bill-columns" style={[styles.form, expanded && { flexDirection: 'row', gap: foldGap }]}>
            <View style={[styles.column, expanded && { width: firstWidth }]}>
              <View style={styles.amountRow}>
                <AmountField
                  ref={amountInput}
                  autoCorrect={false}
                  label={`Amount (${currencySymbol()})`}
                  value={draft.amount}
                  onChangeText={(amount) => change({ amount })}
                  placeholder="0"
                  editable={!disabled}
                  containerStyle={styles.amountField}
                  returnKeyType={focusDescription ? 'next' : undefined}
                  submitBehavior={focusDescription ? 'submit' : undefined}
                  onSubmitEditing={focusDescription}
                />
                {expense ? (
                  (existingAttachments ?? (
                    <AttachmentTile disabled label="Attachments unavailable" />
                  ))
                ) : (
                  <DraftAttachment
                    value={draft.attachment}
                    path={`/groups/${group.id}/expenses/${draft.id}/attachments`}
                    disabled={disabled || !!group.archived}
                    onChange={async (attachment) => {
                      await change({ attachment });
                    }}
                    onBusy={setFileBusy}
                    onError={setError}
                  />
                )}
              </View>
              <TextField
                ref={descriptionInput}
                autoCorrect={false}
                label="Description"
                value={draft.description}
                onChangeText={(description) => change({ description })}
                placeholder="What was it for?"
                centerPlaceholder
                maxLength={200}
                editable={!disabled}
                error={error === descriptionError ? error : undefined}
              />
            </View>
            <View style={[styles.column, expanded && { width: secondWidth }]}>
              <Card style={expanded && styles.inlinePeopleCard}>
                <BillPeople
                  total={formattedTotal}
                  count={multiplePayers ? draft.payerIds.length : undefined}
                  icon="pay"
                  title="Who paid?"
                  summary={payer}
                  sheetTitle={multiplePayers ? 'Enter paid amounts' : 'Choose payer'}
                  inline={expanded}
                  disabled={disabled}
                >
                  {(close) => (
                    <PayerFields
                      participants={group.participants}
                      draft={draft}
                      disabled={disabled || !!group.archived}
                      preserveRemoved={!!acceptedExpense}
                      label={label}
                      onChange={change}
                      status={payerStatus}
                      onToggle={togglePayer}
                      onAdjust={adjustPayer}
                      onDone={close}
                    />
                  )}
                </BillPeople>
                <BillPeople
                  total={formattedTotal}
                  count={draft.participantIds.length}
                  requireSelection
                  summaryAction={
                    <SelectAllButton participants={group.participants} selected={draft.participantIds}
                      disabled={disabled} label="people to split" onChange={(participantIds) => change({ participantIds })} />
                  }
                  icon="people"
                  title="Split between"
                  summary={between}
                  inline={expanded}
                  disabled={disabled}
                >
                  {(_, inline) => (
                    <SplitFields
                      hideBulkAction
                      inline={inline}
                      participants={group.participants}
                      draft={draft}
                      disabled={disabled}
                      preserveRemoved={!!acceptedExpense}
                      label={label}
                      onChange={change}
                      status={splitStatus}
                    />
                  )}
                </BillPeople>
              </Card>
              <DateField label="Date" value={draft.date} time={draft.time} onChange={(date, time) => change({ date, time })} disabled={disabled} />
              {addingNote || draft.notes ? (
                <NotesField value={draft.notes} disabled={disabled} onChange={(notes) => void change({ notes })} autoFocus={addingNote} />
              ) : (
                <Button
                  kind="tonal"
                  title="Add note"
                  icon="add"
                  disabled={disabled}
                  onPress={() => {
                    animateLayout(!!motion?.enabled);
                    setAddingNote(true);
                  }}
                />
              )}
              {reusableSplit && (
                <SwitchRow
                  label="Save as a separate quick split"
                  value={!!draft.startNew}
                  disabled={disabled}
                  onValueChange={(startNew) => change({ startNew })}
                />
              )}
              <ErrorText live>{formError}</ErrorText>
              <Button
                title={saving ? 'Saving…' : 'Save bill'}
                numberOfLines={1}
                onPress={() => void save()}
                disabled={disabled || group.archived}
                kind="primary"
                size="large"
              />
            </View>
          </View>
        </View>
      </View>
    </Form>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12 },
  column: { minWidth: 0, gap: 12 },
  inlinePeopleCard: { paddingVertical: cardLayout.textInset, gap: cardLayout.sectionGap },
  amountRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  amountField: { flex: 1, minWidth: 0 },
});
