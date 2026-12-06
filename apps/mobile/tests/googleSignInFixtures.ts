import { prepareGoogle, finishGoogle, GOOGLE_WEB_CLIENT_ID, type GoogleAttempt } from '../src/googleSignIn.ts';
import type { Session } from '../src/types.ts';

export const base = 'https://merosplit.test', nonce = 'a'.repeat(64);

export const alice: Session = { baseUrl: base, userId: '1', email: 'alice@example.invalid', token: 'session-a' };

export const attempt: GoogleAttempt = {
  session: { ...alice, userId: '', token: 'pre-auth' },
  process: 'login',
  client: 'app',
  nonce,
  expiresAt: Date.now() + 180_000,
};

export const authenticated = (id = 1) => ({ data: { user: { id, email: alice.email } }, meta: { is_authenticated: true, session_token: 'server-session' } });
