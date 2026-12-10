import { useEffect, useRef, useState } from 'react';
import * as Crypto from 'expo-crypto';
import type { BillAttachmentsProps } from './BillAttachments';
import { animateLayout } from './layoutTransition';
import { useLoading } from './LoadingOverlay';
import { useScreenRemovalLock } from './screenRemoval';
import { useToast } from './Toast';
import { useUI } from './ui';
import { accountOwner, request } from './api';
import {
  clearMediaPreview,
  clearPickedMedia,
  clearStagedMedia,
  pendingMediaUpload,
  pickMedia,
  retryMediaUpload,
  removePendingMediaUpload,
  saveMediaUpload,
  stageMediaUpload,
} from './media';
import type { MediaList, MediaMetadata, PendingMediaUpload, PickedMedia, MediaSource } from './media';
import { getDatabase } from './native';

export function useBillAttachments({ session, groupId, expenseId, revision, readOnly = false, busy, onBusyChange, onChanged }: BillAttachmentsProps) {
  const notify = useToast();
  const { motion } = useUI(),
    [items, setItems] = useState<MediaMetadata[]>([]),
    [canModify, setCanModify] = useState(false),
    [loading, setLoading] = useState(true),
    [working, setWorking] = useState(false),
    [error, setError] = useState('');
  useScreenRemovalLock(working);
  const [open, setOpen] = useState(false),
    [sourceOpen, setSourceOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<MediaMetadata | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingMediaUpload | null>(null);
  const path = `/groups/${encodeURIComponent(groupId)}/expenses/${encodeURIComponent(expenseId)}/attachments`;
  const owner = session ? accountOwner(session) : '',
    identity = `${owner}|${path}`,
    identityRef = useRef(identity);
  identityRef.current = identity;
  const lock = useRef(false),
    mounted = useRef(true),
    current = () => mounted.current && identityRef.current === identity;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    setItems([]);
    setCanModify(false);
    setPending(null);
    setSelectedId(null);
    setRemoveTarget(null);
    setError('');
    setOpen(false);
    setSourceOpen(false);
  }, [identity]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    if (!session) {
      setLoading(false);
      return;
    }
    void getDatabase()
      .then((db) => pendingMediaUpload(db, session, path))
      .then((saved) => {
        if (active) setPending(saved);
        return request<MediaList>(session, path);
      })
      .then((result) => {
        if (active) {
          animateLayout(!!motion?.enabled);
          adoptItems(result.attachments);
          setCanModify(result.can_modify);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          animateLayout(!!motion?.enabled);
          setError('Could not load attachments. Refresh when online.');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [identity, session?.token, revision]);
  function adoptItems(attachments: MediaMetadata[]) {
    setItems(attachments);
    setSelectedId((id) => attachments.find((item) => item.id === id)?.id ?? attachments[0]?.id ?? null);
  }
  async function load() {
    if (!session) return;
    const saved = await pendingMediaUpload(await getDatabase(), session, path);
    if (current()) setPending(saved);
    const result = await request<MediaList>(session, path);
    if (current()) {
      animateLayout(!!motion?.enabled);
      adoptItems(result.attachments);
      setCanModify(result.can_modify);
    }
    return result;
  }
  async function run(action: () => Promise<void>) {
    if (lock.current || busy || !session) return;
    lock.current = true;
    setWorking(true);
    setError('');
    onBusyChange(true);
    try {
      await action();
    } catch (cause) {
      if (current()) {
        setError(cause instanceof Error ? cause.message : 'Could not update attachments. Refresh and try again.');
        setOpen(true);
      }
    } finally {
      lock.current = false;
      if (current()) setWorking(false);
      onBusyChange(false);
    }
  }
  async function refresh() {
    setLoading(true);
    setError('');
    try {
      await load();
      if (current()) await onChanged?.();
    } catch (cause) {
      if (current()) setError(cause instanceof Error ? cause.message : 'Could not load attachments. Try again.');
    } finally {
      if (current()) setLoading(false);
    }
  }
  function refreshAccepted(message: string) {
    if (!current()) return;
    void onChanged?.().catch(() => {
      if (current()) setError(`${message} Could not refresh the group. Refresh when online.`);
    });
  }
  async function add(photo: MediaSource) {
    if (!session || readOnly || !canModify || pending || items.length >= 10) return;
    const file = await pickMedia(photo);
    if (!file) return;
    if (current()) setOpen(true);
    if (!current()) {
      await clearPickedMedia(file);
      return;
    }
    const id = Crypto.randomUUID();
    let staged: PickedMedia | undefined,
      stored = false;
    try {
      staged = await stageMediaUpload(file, id);
      if (!current()) {
        await clearStagedMedia(staged);
        return;
      }
      const saved = { id, path, file: staged };
      await saveMediaUpload(await getDatabase(), session, saved);
      stored = true;
      if (current()) setPending(saved);
    } catch (cause) {
      if (staged && !stored) await clearStagedMedia(staged);
      throw cause;
    } finally {
      await clearPickedMedia(file);
    }
    await finishUpload();
  }
  async function finishUpload() {
    if (!session || readOnly) return;
    const db = await getDatabase();
    try {
      const accepted = await retryMediaUpload(db, session, path);
      if (current()) {
        setItems((previous) => [...previous.filter((item) => item.id !== accepted.id), accepted]);
        setPending(null);
        setSelectedId(accepted.id);
        notify('Attachment uploaded.');
      }
      refreshAccepted('Attachment saved.');
    } catch (cause) {
      try {
        const saved = await pendingMediaUpload(db, session, path);
        if (current()) setPending(saved);
      } catch {
        /* Keep the current pending upload visible. */
      }
      throw cause;
    }
  }
  async function remove(item: MediaMetadata) {
    if (!session || !current() || readOnly || !canModify || pending) return;
    await request(session, `${path}/${encodeURIComponent(item.id)}`, 'DELETE');
    if (current()) {
      const index = items.findIndex((value) => value.id === item.id);
      setSelectedId(items[index + 1]?.id ?? items[index - 1]?.id ?? null);
      setItems((previous) => previous.filter((value) => value.id !== item.id));
      if (items.length === 1) setOpen(false);
    }
    await clearMediaPreview(item);
    refreshAccepted('Attachment removed.');
  }
  const editable = !readOnly && canModify;
  const disabled = busy || loading || working;
  useLoading(working);

  async function removePending() {
    if (!session || readOnly || !pending) return;
    await removePendingMediaUpload(await getDatabase(), session, path, undefined, undefined, pending);
    if (current()) setPending(null);
    await load();
    await onChanged?.();
  }

  return {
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
  };
}
