import { usePhotoEditor } from './usePhotoEditor';
import type { MediaMetadata } from './media';
import { ErrorState } from './UIStates';

import Avatar, { PhotoSession } from './Avatar';
import { avatarCorner, radii } from './theme';
import React from 'react';
import { Text, View } from 'react-native';
import { ConfirmDialog } from './ConfirmDialog';
import ListRow from './ListRow';
import KeyboardDialog, { CloseDialogActions, Dialog, DialogScrollBody } from './KeyboardDialog';
import LoadingSpinner from './LoadingSpinner';
import ProfilePhotoCrop from './ProfilePhotoCrop';
import type { PickedMedia } from './media';
import RemoveMediaMenu from './RemoveMediaMenu';
import type { Session } from './types';
import { Button, ErrorText, Icon, useUI } from './ui';

const previewDiameter = 64;
const editBadgeDiameter = 22;
const avatarRadius = previewDiameter / 2;
const editBadgeInset = avatarRadius * (1 - Math.SQRT1_2) - editBadgeDiameter / 2;
const groupBadgeInset = avatarCorner(previewDiameter) - editBadgeDiameter / 2;

export type PhotoEditorProps = {
  session: Session | null;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  compact?: boolean;
  onChanged?: () => void | Promise<void>;
  children?: React.ReactNode;
  group?: { id: string; group_photo?: MediaMetadata | null };
  editable?: boolean;
};
export default function PhotoEditor({
  session,
  busy,
  onChanged,
  compact = false,
  children,
  group,
  editable = true,
}: PhotoEditorProps) {
  const { ui, palette } = useUI();
  const {
    optionsOpen, setOptionsOpen, confirmRemove, setConfirmRemove, subject, fallback, avatar, loading, working, error,
    preview, phase, cropFile, choose, finishCrop, load, run, upload, remove,
  } = usePhotoEditor({ session, busy, onChanged, group, editable });
  const disabled = busy || loading || working || !editable;
  const retryLabel = phase === 'failed' ? 'Retry upload' : 'Refresh';
  const retryAccessibilityLabel = phase === 'failed' ? 'Retry photo upload' : 'Refresh photo';
  const photoError = error || (phase === 'failed' ? 'Photo not saved. Retry the upload.' : '');
  const retryPhoto = () =>
    void run(async () => {
      if (phase === 'failed' && preview) await upload(preview);
      else await load();
    });
  const confirmation = (
    <ConfirmDialog
      visible={confirmRemove}
      title={group ? 'Remove group photo?' : 'Remove your photo?'}
      message={group ? 'The default group icon will appear for everyone.' : 'Your account and bills will stay.'}
      action="Remove photo"
      disabled={disabled}
      onCancel={() => setConfirmRemove(false)}
      onConfirm={() => {
        setConfirmRemove(false);
        setOptionsOpen(false);
        remove();
      }}
    />
  );
  return (
    <View style={{ gap: 10 }}>
      {!session ? (
        group ? (
          <View style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Avatar photo={avatar ?? fallback} size={previewDiameter} backgroundColor={palette.soft}>
                <Icon name="groups" size={30} />
              </Avatar>
              {children}
            </View>
            <Text style={ui.caption}>Sign in to add a group photo.</Text>
          </View>
        ) : (
          <Text style={ui.caption}>Sign in to add your profile photo.</Text>
        )
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Button
              layout="bare"
              accessibilityRole="button"
              accessibilityLabel={
                working ? `Updating ${subject}` : group ? 'Edit group photo' : avatar ? 'Change profile photo' : 'Choose profile photo'
              }
              accessibilityState={{ disabled, busy: loading || working }}
              disabled={disabled}
              onPress={() => {
                if (group) setOptionsOpen(true);
                else void run(choose);
              }}
              style={{
                flex: compact ? undefined : 1,
                flexShrink: compact ? 0 : undefined,
                width: compact ? previewDiameter : undefined,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 64,
              }}
            >
              <Avatar label={phase === 'saved' ? `${subject} updated` : undefined} photo={avatar ?? fallback}
                source={preview ? { uri: preview.file.uri } : undefined} size={previewDiameter}
                radius={!group && compact ? avatarRadius : undefined} backgroundColor={palette.soft}>
                <Icon name={group ? 'groups' : 'me'} size={30} />
              </Avatar>
              {compact && editable ? (
                <View
                  style={{
                    position: 'absolute',
                    right: group ? groupBadgeInset : editBadgeInset,
                    bottom: group ? groupBadgeInset : editBadgeInset,
                    backgroundColor: palette.soft,
                    borderRadius: radii.pill,
                    borderColor: palette.background,
                    borderWidth: 2,
                    width: editBadgeDiameter,
                    height: editBadgeDiameter,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {loading || working ? (
                    <LoadingSpinner
                      visible
                      label={loading ? `Loading ${subject}` : phase === 'uploading' ? `Uploading ${subject}` : `Updating ${subject}`}
                      color={palette.accent}
                    />
                  ) : (
                    <Icon name={!group && phase === 'saved' ? 'check' : 'edit'} size={16} />
                  )}
                </View>
              ) : (
                !compact && (
                  <Text style={[ui.body, { flex: 1 }]}>
                    {phase === 'uploading'
                      ? 'Uploading photo…'
                      : working
                        ? 'Updating photo…'
                        : phase === 'saved'
                          ? 'Photo updated'
                          : loading
                            ? 'Loading photo…'
                            : avatar
                              ? 'Change photo'
                              : 'Choose photo'}
                  </Text>
                )
              )}
            </Button>
            {children}
            {avatar && !group && (
              <RemoveMediaMenu open={optionsOpen} disabled={disabled} label="Photo options" removeLabel="Remove photo"
                onOpen={() => setOptionsOpen(true)} onClose={() => setOptionsOpen(false)} onRemove={() => setConfirmRemove(true)} />
            )}
          </View>
          {!!photoError &&
            (compact ? (
              <ListRow
                divider={false}
                style={{ paddingHorizontal: 0 }}
                trailing={
                  <Button title={retryLabel} accessibilityLabel={retryAccessibilityLabel} kind="tonal"
                    size="small" disabled={disabled} onPress={retryPhoto} />
                }
              >
                <ErrorText live>{photoError}</ErrorText>
              </ListRow>
            ) : (
              <ErrorState error={photoError} retryLabel={retryLabel} retryAccessibilityLabel={retryAccessibilityLabel} disabled={disabled}
                onRetry={retryPhoto} />
            ))}
        </>
      )}
      {!group && confirmation}
      {group && (
        <KeyboardDialog label="Group photo" visible={optionsOpen} onDismiss={() => setOptionsOpen(false)}>
          <Dialog.Title icon="attachment">Group photo</Dialog.Title>
          <DialogScrollBody gap={12}>
            <PhotoSession.Provider value={session}>
              <View style={{ alignItems: 'center' }}>
                <Avatar photo={avatar} size={112} backgroundColor={palette.soft}>
                  <Icon name="groups" size={48} />
                </Avatar>
              </View>
            </PhotoSession.Provider>
            <Button
              title={avatar ? 'Change photo' : 'Choose photo'}
              icon="attachment"
              disabled={disabled}
              onPress={() => {
                setOptionsOpen(false);
                void run(choose);
              }}
            />
            {!!avatar && (
              <Button title="Remove photo" icon="remove" kind="destructive" disabled={disabled} onPress={() => setConfirmRemove(true)} />
            )}
          </DialogScrollBody>
          <CloseDialogActions onClose={() => setOptionsOpen(false)} />
          {confirmation}
        </KeyboardDialog>
      )}
      {cropFile && <ProfilePhotoCrop file={cropFile} onDone={finishCrop} />}
    </View>
  );
}
