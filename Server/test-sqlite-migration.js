import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import pg from 'pg';

const { Client } = pg;
const connectionString = process.env.TEST_MIGRATION_DATABASE_URL;
if (!connectionString) throw new Error('TEST_MIGRATION_DATABASE_URL is required.');
const root = path.dirname(fileURLToPath(import.meta.url));
const client = new Client({ connectionString });
const tempDir = await mkdtemp(path.join(tmpdir(), 'neon-earn-migration-'));
const sqlitePath = path.join(tempDir, 'source.sqlite');
const sqlite = new Database(sqlitePath);

try {
  await client.connect();
  await client.query(await (await import('node:fs/promises')).readFile(path.join(root, 'postgres-schema.sql'), 'utf8'));

  sqlite.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY, telegram_id TEXT UNIQUE NOT NULL, username TEXT, first_name TEXT,
      balance REAL NOT NULL DEFAULT 0, advertiser_balance REAL NOT NULL DEFAULT 0,
      referral_code TEXT, referred_by INTEGER, xp INTEGER NOT NULL DEFAULT 0, created_at TEXT
    );
    CREATE TABLE tasks (
      id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL, reward REAL NOT NULL,
      url TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT, campaign_id INTEGER, task_type TEXT
    );
    CREATE TABLE submissions (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, task_id INTEGER NOT NULL, proof TEXT NOT NULL,
      status TEXT NOT NULL, created_at TEXT, reviewed_at TEXT
    );
    CREATE TABLE ledger (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, amount REAL NOT NULL, kind TEXT NOT NULL,
      description TEXT NOT NULL, created_at TEXT
    );
    CREATE TABLE withdrawals (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, amount REAL NOT NULL, method TEXT NOT NULL,
      details TEXT NOT NULL, status TEXT NOT NULL, note TEXT, created_at TEXT, reviewed_at TEXT,
      fee REAL NOT NULL DEFAULT 0, net_amount REAL NOT NULL DEFAULT 0
    );
    CREATE TABLE crypto_deposits (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, tx_id TEXT NOT NULL UNIQUE, amount REAL NOT NULL,
      address TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT
    );
    CREATE TABLE advertiser_campaigns (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL,
      task_type TEXT NOT NULL, reward REAL NOT NULL, quantity INTEGER NOT NULL, total_budget REAL NOT NULL,
      status TEXT NOT NULL, task_id INTEGER, paid_count INTEGER NOT NULL DEFAULT 0, created_at TEXT,
      reviewed_at TEXT, url TEXT, platform_fee REAL NOT NULL DEFAULT 0, charged_total REAL NOT NULL DEFAULT 0
    );
    CREATE TABLE referral_commissions (
      id INTEGER PRIMARY KEY, deposit_id INTEGER NOT NULL UNIQUE, referrer_id INTEGER NOT NULL,
      referred_user_id INTEGER NOT NULL, amount REAL NOT NULL, created_at TEXT
    );
    CREATE TABLE referral_xp_awards (
      referred_user_id INTEGER PRIMARY KEY, referrer_id INTEGER NOT NULL,
      xp_awarded INTEGER NOT NULL DEFAULT 25, created_at TEXT
    );
  `);

  // The referred account sorts before its referrer: migration must defer this self-reference.
  sqlite.prepare('INSERT INTO users VALUES (?,?,?,?,?,?,?,?,?,?)').run(
    10, 'tg-child', null, 'Child', 3.25, 0, 'childcode123', 20, 10, '2026-01-02 00:00:00'
  );
  sqlite.prepare('INSERT INTO users VALUES (?,?,?,?,?,?,?,?,?,?)').run(
    20, 'tg-referrer', null, 'Referrer', 0, 0, 'refcode12345', null, 25, '2026-01-01 00:00:00'
  );
  sqlite.prepare('INSERT INTO tasks VALUES (?,?,?,?,?,?,?,?,?)').run(
    3, 'Campaign task', 'Description', 1.25, null, 1, '2026-01-03 00:00:00', 4, 'other'
  );
  sqlite.prepare('INSERT INTO submissions VALUES (?,?,?,?,?,?,?)').run(
    5, 10, 3, 'already approved proof', 'approved', '2026-01-04 00:00:00', '2026-01-04 00:00:00'
  );
  sqlite.prepare('INSERT INTO ledger VALUES (?,?,?,?,?,?)').run(
    6, 10, 1.25, 'credit', 'Task reward', '2026-01-04 00:00:00'
  );
  sqlite.prepare('INSERT INTO withdrawals VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
    7, 10, 5, 'crypto', 'wallet-address', 'pending', null, '2026-01-05 00:00:00', null, 0.5, 4.5
  );
  sqlite.prepare('INSERT INTO crypto_deposits VALUES (?,?,?,?,?,?,?)').run(
    8, 10, 'migration-test-tx', 12.34, 'deposit-address', 'approved', '2026-01-06 00:00:00'
  );
  sqlite.prepare('INSERT INTO advertiser_campaigns VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
    4, 20, 'Campaign', 'Campaign description', 'other', 1.25, 10, 12.5,
    'active', 3, 1, '2026-01-03 00:00:00', null, null, 0.5, 13
  );
  sqlite.prepare('INSERT INTO referral_commissions VALUES (?,?,?,?,?,?)').run(
    9, 8, 20, 10, 0.37, '2026-01-06 00:00:00'
  );
  sqlite.prepare('INSERT INTO referral_xp_awards VALUES (?,?,?,?)').run(
    10, 20, 25, '2026-01-04 00:00:00'
  );

  const run = spawnSync(process.execPath, [path.join(root, 'migrate-sqlite-to-postgres.js')], {
    encoding: 'utf8',
    env: { ...process.env, SQLITE_SOURCE_PATH: sqlitePath, DATABASE_URL: connectionString }
  });
  assert.equal(run.status, 0, 'migration process failed: ' + run.stderr + run.stdout);

  const imported = await client.query(`
    SELECT u.id,u.balance::text AS balance,u.xp,u.referred_by,
      (SELECT COUNT(*) FROM submissions s WHERE s.user_id=u.id) AS submissions
    FROM users u WHERE u.id=10
  `);
  assert.equal(imported.rows[0].balance, '3.25');
  assert.equal(Number(imported.rows[0].xp), 10, 'historical approved submissions must not award XP again');
  assert.equal(Number(imported.rows[0].referred_by), 20, 'forward referral reference must survive migration');
  assert.equal(Number(imported.rows[0].submissions), 1);

  const referrer = await client.query('SELECT xp FROM users WHERE id=20');
  assert.equal(Number(referrer.rows[0].xp), 25, 'historical referral XP must not be awarded twice');
  const amounts = await client.query(`
    SELECT d.amount::text AS deposit_amount,rc.amount::text AS commission_amount,w.net_amount::text AS net_amount
    FROM crypto_deposits d JOIN referral_commissions rc ON rc.deposit_id=d.id
    JOIN withdrawals w ON w.id=7 WHERE d.id=8
  `);
  assert.deepEqual(amounts.rows[0], { deposit_amount: '12.34', commission_amount: '0.37', net_amount: '4.50' });

  const secondRun = spawnSync(process.execPath, [path.join(root, 'migrate-sqlite-to-postgres.js')], {
    encoding: 'utf8',
    env: { ...process.env, SQLITE_SOURCE_PATH: sqlitePath, DATABASE_URL: connectionString }
  });
  assert.notEqual(secondRun.status, 0, 'migration must refuse to import into a non-empty target');
  const count = await client.query('SELECT COUNT(*)::int AS n FROM users');
  assert.equal(count.rows[0].n, 2, 'refused second run must not change imported data');

  // Unknown source tables must stop migration rather than be silently omitted.
  sqlite.exec('CREATE TABLE legacy_rewards (id INTEGER PRIMARY KEY, payload TEXT)');
  const unknownTableRun = spawnSync(process.execPath, [path.join(root, 'migrate-sqlite-to-postgres.js')], {
    encoding: 'utf8',
    env: { ...process.env, SQLITE_SOURCE_PATH: sqlitePath, DATABASE_URL: connectionString }
  });
  assert.notEqual(unknownTableRun.status, 0, 'migration must refuse source tables without an explicit mapping');
  assert.match(unknownTableRun.stderr, /not covered by this migration/, 'unknown table refusal should explain the missing mapping');
  const unchanged = await client.query('SELECT COUNT(*)::int AS n FROM users');
  assert.equal(unchanged.rows[0].n, 2, 'unknown source table refusal must not alter imported data');

  // Unknown source columns must also stop migration rather than be dropped.
  sqlite.exec('DROP TABLE legacy_rewards; ALTER TABLE users ADD COLUMN legacy_flag TEXT');
  const unknownColumnRun = spawnSync(process.execPath, [path.join(root, 'migrate-sqlite-to-postgres.js')], {
    encoding: 'utf8',
    env: { ...process.env, SQLITE_SOURCE_PATH: sqlitePath, DATABASE_URL: connectionString }
  });
  assert.notEqual(unknownColumnRun.status, 0, 'migration must refuse source columns without an explicit mapping');
  assert.match(unknownColumnRun.stderr, /columns absent from PostgreSQL/, 'unknown column refusal should explain the missing mapping');
  const unchangedAfterColumn = await client.query('SELECT COUNT(*)::int AS n FROM users');
  assert.equal(unchangedAfterColumn.rows[0].n, 2, 'unknown source column refusal must not alter imported data');
  console.log('SQLite-to-PostgreSQL migration, referral ordering, exact cents, XP preservation, non-empty guard, unknown-table guard and unknown-column guard passed.');
} finally {
  sqlite.close();
  await client.end();
  await rm(tempDir, { recursive: true, force: true });
}
