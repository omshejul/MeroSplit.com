import React, { useRef } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import AttachmentPicker from './AttachmentPicker';
import AttachmentGallery from './AttachmentGallery';
import AttachmentTile, { attachmentDiameter } from './AttachmentTile';
import BottomSheet from './BottomSheet';
import { ConfirmDialog } from './ConfirmDialog';
import LocalAttachment from './LocalAttachment';
import { openPrivateMedia } from './media';
import PrivateMediaImage from './PrivateMediaImage';
import type { Session } from './types';
import { Button, IconButton, useUI } from './ui';
import { ErrorState, LoadingState, NoticeBanner } from './UIStates';
import { useBillAttachments } from './useBillAttachments';

export type BillAttachmentsProps = {
  session: Session | null;
  groupId: string;
  expenseId: string;
  revision?: number;
  billTitle?: string;
  readOnly?: boolean;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onChanged?: () => Promise<void>;
};
export default function BillAttachments(props: BillAttachmentsProps) {
  const { session, billTitle = '', readOnly = false, busy } = props;
  const { ui } = useUI();
  const { height } = useWindowDimensions();
  const trigger = useRef<React.ComponentRef<typeof View>>(null);
  const {
    items,
    pending,
    loading,
    working,
    disabled,
    editable,
    error,
    setError,
    open,
    setOpen,
    sourceOpen,
    setSourceOpen,
    removeTarget,
    setRemoveTarget,
    selectedId,
    setSelectedId,
    add,
    run,
    remove,
    removePending,
    refresh,
    finishUpload,
  } = useBillAttachments(props);

  function close() {
    if (busy || working) return;
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }
  const selected = items.find((item) => item.id === selectedId) ?? items[0];
  const selectedLabel = selected
    ? `${selected.content_type === 'application/pdf' ? 'PDF' : 'Photo'} ${items.indexOf(selected) + 1} of ${items.length}`
    : '';
  const preview =
    session && items[0] ? (
      <PrivateMediaImage session={session} media={items[0]} label="Attachment preview" size={attachmentDiameter} interactive={false} />
    ) : pending ? (
      <LocalAttachment
        file={pending.file}
        disabled={disabled}
        onError={setError}
        title="Pending attachment"
        thumbnailOnly
        size={attachmentDiameter}
      />
    ) : undefined;
  const needsAttention = !!(pending || error),
    hasFiles = !!(items.length || pending);
  return (
    <>
      <AttachmentPicker
        visible={sourceOpen}
        disabled={disabled}
        onDismiss={() => setSourceOpen(false)}
        onPick={(source) => void run(() => add(source))}
        anchor={
          <AttachmentTile
            triggerRef={trigger}
            thumbnail={preview}
            count={items.length}
            loading={loading || working}
            warning={needsAttention}
            canAdd={editable && !hasFiles}
            disabled={disabled}
            label={
              loading
                ? 'Loading attachments…'
                : working
                  ? 'Processing file…'
                  : needsAttention
                    ? `Attachments, ${items.length} saved ${items.length === 1 ? 'file' : 'files'}, needs attention`
                    : hasFiles
                      ? `Attachments, ${items.length} ${items.length === 1 ? 'file' : 'files'}`
                      : editable
                        ? 'Add attachment'
                        : 'View attachments'
            }
            onPress={() => {
              if (disabled) return;
              if (!hasFiles && editable && !error) setSourceOpen(true);
              else setOpen(true);
            }}
          />
        }
      />
      <BottomSheet
        visible={open}
        title="Photos & documents"
        icon="attachment"
        closeIconOnly
        doneAccessibilityLabel="Close attachments"
        disabled={busy || working}
        maxHeight={height}
        gap={10}
        onDismiss={close}
      >
        {!session ? (
          <Text style={ui.caption}>Sign in to view attachments.</Text>
        ) : (
          <>
            {loading && <LoadingState label="Loading attachments…" />}
            {working && <LoadingState label="Processing file…" />}
            {!!billTitle && <Text style={ui.caption}>{billTitle}</Text>}
            <AttachmentGallery
              session={session}
              items={items}
              selectedId={selected?.id ?? null}
              disabled={disabled}
              onSelect={setSelectedId}
              onOpen={(item) => void run(() => openPrivateMedia(session, item))}
              onAdd={
                editable && !pending && items.length < 10
                  ? () => {
                      setOpen(false);
                      setSourceOpen(true);
                    }
                  : undefined
              }
              options={
                selected &&
                editable && (
                  <IconButton
                    icon="more"
                    accessibilityLabel={`Options for ${selectedLabel}`}
                    disabled={disabled || !!pending}
                    onPress={() => setRemoveTarget(selected)}
                  />
                )
              }
            />
            {pending && (
              <>
                <LocalAttachment
                  file={pending.file}
                  title={`${pending.file.type === 'application/pdf' ? 'PDF' : 'Photo'} waiting to upload`}
                  subtitle="Saved on this device"
                  disabled={disabled}
                  onError={setError}
                />
                {!working && (
                  <NoticeBanner tone={pending.rejection ? 'error' : 'warning'}>
                    {pending.rejection
                      ? `File not uploaded. ${pending.rejection} Your file is saved on this device. Remove it to choose another file.`
                      : 'Upload not confirmed. Your file is saved on this device. Retry when online.'}
                  </NoticeBanner>
                )}
                {!pending.rejection && (
                  <Button title="Retry upload" icon="refresh" disabled={disabled || readOnly} onPress={() => void run(finishUpload)} />
                )}
                <Button
                  title="Remove file"
                  icon="remove"
                  kind="destructive"
                  disabled={disabled || readOnly}
                  onPress={() => void run(removePending)}
                />
              </>
            )}
            {!loading && readOnly && <Text style={ui.caption}>Read-only while archived or waiting to sync.</Text>}
            {items.length >= 10 && <Text style={ui.caption}>This bill has the maximum of 10 attachments.</Text>}
            {!!error && error !== pending?.rejection && (
              <ErrorState
                error={error}
                retryLabel="Refresh attachments"
                disabled={busy || working || loading}
                onRetry={!pending ? () => void refresh() : undefined}
              />
            )}
          </>
        )}
        <ConfirmDialog
          visible={!!removeTarget}
          title="Remove this attachment?"
          message={removeTarget ? `Remove this ${removeTarget.content_type === 'application/pdf' ? 'PDF' : 'photo'} from the bill?` : undefined}
          action="Remove attachment"
          disabled={disabled || !editable || !!pending}
          onCancel={() => setRemoveTarget(null)}
          onConfirm={() => {
            if (!removeTarget || disabled || !editable || pending) return;
            setRemoveTarget(null);
            void run(() => remove(removeTarget));
          }}
        />
      </BottomSheet>
    </>
  );
}
