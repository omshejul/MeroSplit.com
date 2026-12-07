import React, { useEffect, useState } from 'react';
import App from '../App';
import { accountOwner } from '../src/api';
import { getDatabase } from '../src/native';
import { enqueue, saveGroup } from '../src/storage';
import { account, groups, needsReviewCommand, summary } from './fixture-api';

const needsReview = new URLSearchParams(window.location.search).get('review_fixture') === 'conflict';
let preparation: Promise<void> | undefined;

async function prepare() {
  const db = await getDatabase();
  const owner = accountOwner({
    baseUrl: window.location.origin, userId: String(account.id), token: '', email: account.email,
  });
  for (const group of groups) await saveGroup(db, owner, summary(group), 'shared');
  await enqueue(db, owner, needsReviewCommand());
}

export default function WebReviewApp() {
  const [ready, setReady] = useState(!needsReview);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!needsReview) return;
    preparation ??= prepare();
    void preparation.then(() => setReady(true), cause => setError(String(cause)));
  }, []);
  if (error) return <div role="alert">{error}</div>;
  return ready ? <App /> : null;
}
