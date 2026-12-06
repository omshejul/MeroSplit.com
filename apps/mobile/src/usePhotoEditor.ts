import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import { accountOwner, request, cachedRead } from './api';
import { clearPickedMedia, pickMedia, uploadMedia } from './media';
import type { AvatarResult, MediaMetadata, PickedMedia } from './media';
import type { ProfilePhoto as ProfilePhotoValue } from './types';
import type { PhotoEditorProps } from './PhotoEditor';

type PhotoResult = Partial<AvatarResult> & { group_photo?: MediaMetadata | null };

export function usePhotoEditor({ session, busy, onChanged, group, editable }: Pick<PhotoEditorProps, 'session' | 'busy' | 'onChanged' | 'group' | 'editable'>) {
  const readPath = group ? `/groups/${group.id}/photo` : '/me',
    uploadPath = group ? readPath : '/me/avatar';
  const photoOf = (result: PhotoResult) => (group ? result.group_photo : result.avatar) ?? null;
  const subject = group ? 'group photo' : 'profile photo';
  const cachedProfile = group ? { avatar: group.group_photo ?? null } : session ? cachedRead<AvatarResult>(session, '/me') : undefined;
  const
    [fallback, setFallback] = useState<ProfilePhotoValue | null>(cachedProfile?.profile_photo ?? null),
    [avatar, setAvatar] = useState<MediaMetadata | null>(cachedProfile?.avatar ?? null),
    [loading, setLoading] = useState(!cachedProfile),
    [working, setWorking] = useState(false),
    [error, setError] = useState('');
  const [preview, setPreview] = useState<{ file: PickedMedia; id: string } | null>(null),
    [phase, setPhase] = useState<'idle' | 'uploading' | 'saved' | 'failed'>('idle');
  const [cropFile, setCropFile] = useState<PickedMedia | null>(null),
    cropResult = useRef<((file: PickedMedia | null) => void) | null>(null),
    revision = useRef(0),
    uploadingFile = useRef<PickedMedia | null>(null);
  useEffect(
    () => () => {
      if (preview && preview.file.uri !== uploadingFile.current?.uri) void clearPickedMedia(preview.file);
    },
    [preview?.file.uri],
  );
  useEffect(
    () => () => {
      cropResult.current?.(null);
    },
    [],
  );
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const lock = useRef(false),
    mounted = useRef(true),
    owner = session ? accountOwner(session) : '';
  const identity = `${owner}|${session?.token ?? ''}|${group?.id ?? ''}`,
    ownerRef = useRef(identity);
  ownerRef.current = identity;
  const current = () => mounted.current && ownerRef.current === identity;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const cached = group ? { avatar: group.group_photo ?? null } : session ? cachedRead<AvatarResult>(session, '/me') : undefined;
    const version = revision.current;
    let active = true;
    setAvatar(cached?.avatar ?? null);
    setFallback(cached?.profile_photo ?? null);
    setOptionsOpen(false);
    setConfirmRemove(false);
    setPreview(null);
    setPhase('idle');
    setError('');
    setLoading(!cached);
    if (!session) {
      setLoading(false);
      return;
    }
    void request<PhotoResult>(session, readPath)
      .then((result) => {
        if (active && version === revision.current) {
          setAvatar(photoOf(result));
          setFallback(result.profile_photo ?? null);
        }
      })
      .catch(() => {
        if (active && version === revision.current) setError(`Could not load the ${subject}. Refresh when online.`);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [owner, session?.token, group?.id, group?.group_photo?.id]);
  async function load() {
    if (!session) return;
    const result = await request<PhotoResult>(session, readPath);
    if (current()) {
      setAvatar(photoOf(result));
      setFallback(result.profile_photo ?? null);
    }
    return result;
  }
  async function run(action: () => Promise<void>) {
    if (lock.current || busy || !session || !editable) return;
    lock.current = true;
    revision.current++;
    setWorking(true);
    setLoading(false);
    setError('');
    try {
      await action();
    } catch (cause) {
      if (current()) setError(cause instanceof Error ? cause.message : `Could not update the ${subject}. Refresh and try again.`);
    } finally {
      lock.current = false;
      if (current()) setWorking(false);
    }
  }
  async function upload(value: { file: PickedMedia; id: string }) {
    if (!session) return;
    uploadingFile.current = value.file;
    setPhase('uploading');
    try {
      let result: PhotoResult;
      try {
        result = await uploadMedia<PhotoResult>(session, uploadPath, value.file, value.id, undefined, undefined, current);
      } catch (cause) {
        const latest = await load().catch(() => undefined);
        if (!latest || photoOf(latest)?.id !== value.id) throw cause;
        result = latest;
      }
      if (photoOf(result)?.id !== value.id) throw new Error('Could not confirm the photo. Refresh and try again.');
      if (current()) {
        setAvatar(photoOf(result));
        setFallback(result.profile_photo ?? null);
        setPhase('saved');
        void Promise.resolve()
          .then(() => onChanged?.())
          .catch(() => {});
      }
    } catch (cause) {
      if (current()) setPhase('failed');
      throw cause;
    } finally {
      uploadingFile.current = null;
      if (!current()) await clearPickedMedia(value.file);
    }
  }
  async function choose() {
    if (!session) return;
    const original = await pickMedia(true, true);
    if (!original) return;
    if (!current()) {
      await clearPickedMedia(original);
      return;
    }
    let file: PickedMedia | null = original;
    if (Platform.OS === 'web') {
      try {
        file = await new Promise((resolve) => {
          cropResult.current = resolve;
          setCropFile(original);
        });
      } finally {
        await clearPickedMedia(original);
      }
    }
    if (!file) return;
    if (!current()) {
      await clearPickedMedia(file);
      return;
    }
    const value = { file, id: Crypto.randomUUID() };
    setPreview(value);
    await upload(value);
  }
  function finishCrop(file: PickedMedia | null) {
    const resolve = cropResult.current;
    cropResult.current = null;
    setCropFile(null);
    resolve?.(file);
  }
  function remove() {
    if (!avatar || !session) return;
    const path = group ? `${uploadPath}/${avatar.id}` : uploadPath;
    void run(async () => {
      await request(session, path, 'DELETE');
      await load();
      if (current()) {
        setPreview(null);
        setPhase('idle');
        void Promise.resolve()
          .then(() => onChanged?.())
          .catch(() => {});
      }
    });
  }
  return {
    optionsOpen, setOptionsOpen, confirmRemove, setConfirmRemove, subject, fallback, avatar, loading, working, error,
    preview, phase, cropFile, choose, finishCrop, load, run, upload, remove,
  };
}
