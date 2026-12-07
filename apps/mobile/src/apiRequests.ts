import { traceDiagnosticRequest } from './syncDiagnostics.ts';
import { readPrefetch, readScope } from './prefetch.ts';
import { recordConnection } from './connectivity.ts';
import { sessionRequest } from './transport.ts';
import type { Session } from './types';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export function cachedRead<T>(session: Session, path: string): T | undefined { return readPrefetch.peek<T>(readScope(session), path); }
export function rememberRead<T>(session: Session, path: string, value: T): void { readPrefetch.confirm(readScope(session), path, value); }
export function invalidateRead(session: Session, path: string): void { readPrefetch.invalidate(readScope(session), path); }
export function prefetchRead<T>(session: Session, path: string): Promise<T | undefined> {
  return readPrefetch.warm<T>(readScope(session), path, signal => networkRequest<T>(session, path, 'GET', undefined, 'json', signal));
}
export async function request<T>(session: Session, path: string, method = 'GET', body?: unknown, responseType: 'json' | 'text' = 'json',
  signal?: AbortSignal): Promise<T> {
  if (method === 'GET' && responseType === 'json') return readPrefetch.read<T>(readScope(session), path, shared => networkRequest<T>(session, path, method,
    body, responseType, shared), signal);
  if (method !== 'GET') readPrefetch.invalidate(readScope(session));
  try { return await networkRequest<T>(session, path, method, body, responseType, signal); }
  finally { if (method !== 'GET') readPrefetch.invalidate(readScope(session)); }
}
// A failed advisory probe must not turn off its own recovery loop.
export function readLedgerHeads(session: Session, signal?: AbortSignal): Promise<{ groups: { id: string; version: number; hidden: boolean }[] }> {
  return networkRequest<{ groups: { id: string; version: number; hidden: boolean }[] }>(session, '/me/ledger-heads', 'GET', undefined, 'json', signal,
    false).then(value => { recordConnection(true); return value; });
}
function networkRequest<T>(session: Session, path: string, method: string, body: unknown, responseType: 'json' | 'text', signal?: AbortSignal,
  connectionHint = true): Promise<T> {
  return traceDiagnosticRequest({ userId: session.userId, method, route: `/api/v1${path}` }, () => performNetworkRequest<T>(session, path, method, body,
    responseType, signal, connectionHint));
}
async function performNetworkRequest<T>(session: Session, path: string, method: string, body: unknown, responseType: 'json' | 'text', signal?: AbortSignal,
  connectionHint = true): Promise<T> {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 15_000);
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    const response = await sessionRequest(session, `/api/v1${path}`, {
      method, headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal,
    }).catch(error => { if (signal?.aborted) throw error; if (connectionHint) recordConnection(false);
      throw new Error('Could not connect. Your saved changes stay on this device.'); });
    if (connectionHint) recordConnection(true);
    if (responseType === 'text' && response.ok) return await response.text() as T;
    if (!response.headers.get('content-type')?.includes('json')) throw new ApiError(response.ok ? 502 : response.status,
      'The service is temporarily unavailable. Try again later.');
    const data = await response.json();
    if (!response.ok) throw new ApiError(response.status, String(data.detail ?? data.error ?? `Request failed (${response.status})`));
    return data as T;
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
}
