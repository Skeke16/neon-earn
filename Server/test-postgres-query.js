import assert from 'node:assert/strict';
import { postgresPlaceholders, postgresSslOptions, query, transaction, closeDatabase } from './db-postgres.js';

assert.deepEqual(postgresSslOptions('disable'), false);
assert.deepEqual(postgresSslOptions('verify-full'), { rejectUnauthorized: true });
const originalSslMode = process.env.PGSSLMODE;
delete process.env.PGSSLMODE;
assert.deepEqual(postgresSslOptions(), { rejectUnauthorized: true });
if (originalSslMode !== undefined) process.env.PGSSLMODE = originalSslMode;

assert.equal(
  postgresPlaceholders("SELECT ?, '?' AS literal, ? AS second, \"?\" AS identifier"),
  "SELECT $1, '?' AS literal, $2 AS second, \"?\" AS identifier"
);

try {
  const result = await query('SELECT ?::int AS first, ?::text AS second', [42, 'neon']);
  assert.deepEqual(result.rows[0], { first: 42, second: 'neon' });

  const value = await transaction(async (tx) => {
    await tx.query('CREATE TEMP TABLE adapter_test (id integer PRIMARY KEY)');
    await tx.query('INSERT INTO adapter_test(id) VALUES (?)', [7]);
    return tx.one('SELECT id FROM adapter_test WHERE id=?', [7]);
  });
  assert.equal(value.id, 7);

  await assert.rejects(() => transaction(async (tx) => {
    await tx.query('INSERT INTO app_migrations(key) VALUES (?)', ['adapter-rollback-test']);
    throw new Error('expected rollback');
  }), /expected rollback/);

  const rollbackCheck = await query('SELECT COUNT(*)::int AS count FROM app_migrations WHERE key=?', ['adapter-rollback-test']);
  assert.equal(rollbackCheck.rows[0].count, 0);
  console.log('PostgreSQL query binding and transaction tests passed.');
} finally {
  await closeDatabase();
}
