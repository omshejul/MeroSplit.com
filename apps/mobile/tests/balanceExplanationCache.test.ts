import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { loadBalanceSource } from '../src/balanceExplanationStorage.ts';
import { accountOwner, ApiError } from '../src/api.ts';
import { migrate, saveGroup, readGroup, readVisibleGroup } from '../src/storage.ts';
import { sqliteAdapter } from './sqlite.ts';
import type { Command, Expense, Group, Session } from '../src/types.ts';
import { bill, ledger } from './balanceExplanationFixtures.ts';

const session: Session = { baseUrl: 'https://example.test', token: 'test', userId: '1', email: 'test@example.test' };

test('full GET caches exact version for offline use without changing the visible summary or replaying writes', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    owner = accountOwner(session);
  try {
    await migrate(db);
    const full = ledger([bill('Dinner', { B: '501' }, { A: '501' })]);
    const summary = { ...full, read_mode: 'summary' as const, expenses: [] };
    await saveGroup(db, owner, summary, 'shared');
    const calls: unknown[] = [];
    const fresh = await loadBalanceSource(
      db,
      session,
      summary,
      () => true,
      async (...args) => {
        calls.push(args);
        return full;
      },
    );
    assert.equal(fresh.saved, false);
    assert.deepEqual(calls[0], [session, full.id, 'full']);
    assert.equal((await readGroup(db, owner, full.id))?.group.expenses.length, 1);
    assert.equal((await readVisibleGroup(db, owner, full.id))?.group.read_mode, 'summary');
    assert.equal((await readVisibleGroup(db, owner, full.id))?.group.expenses.length, 0);
    assert.equal(
      (
        await loadBalanceSource(
          db,
          session,
          summary,
          () => true,
          async () => {
            throw new Error('Offline');
          },
        )
      ).saved,
      true,
    );
    await assert.rejects(
      loadBalanceSource(
        db,
        { ...session, userId: '2' },
        summary,
        () => true,
        async () => {
          throw new Error('Offline');
        },
      ),
      /Connect/,
    );
    await assert.rejects(
      loadBalanceSource(
        db,
        session,
        { ...summary, version: 8 },
        () => true,
        async () => {
          throw new Error('Offline');
        },
      ),
      /Connect/,
    );
    for (const status of [401, 403, 404, 409])
      await assert.rejects(
        loadBalanceSource(
          db,
          session,
          summary,
          () => true,
          async () => {
            throw new ApiError(status, 'Denied');
          },
        ),
        ApiError,
      );
    await assert.rejects(
      loadBalanceSource(
        db,
        session,
        summary,
        () => true,
        async () => ({ ...full, version: 8 }),
      ),
      /changed/,
    );
    let active = true;
    await assert.rejects(
      loadBalanceSource(
        db,
        session,
        summary,
        () => active,
        async () => {
          active = false;
          return full;
        },
      ),
      /account changed/,
    );
  } finally {
    raw.close();
  }
});

test('an account change while the cache read is delayed stops before any full-group request', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw);
  try {
    await migrate(db);
    const full = ledger([bill('Dinner', { B: '501' }, { A: '501' })]);
    await saveGroup(db, accountOwner(session), full, 'shared');
    let resume!: () => void,
      entered!: () => void,
      active = true,
      fetches = 0;
    const gate = new Promise<void>((done) => {
        resume = done;
      }),
      started = new Promise<void>((done) => {
        entered = done;
      });
    const delayed = {
      ...db,
      async getFirstAsync<T>(sql: string, ...params: (string | number | null)[]) {
        entered();
        await gate;
        return db.getFirstAsync<T>(sql, ...params);
      },
    };
    const result = loadBalanceSource(
      delayed,
      session,
      full,
      () => active,
      async () => {
        fetches++;
        return full;
      },
    );
    await started;
    active = false;
    resume();
    await assert.rejects(result, /account changed/);
    assert.equal(fetches, 0);
  } finally {
    raw.close();
  }
});
