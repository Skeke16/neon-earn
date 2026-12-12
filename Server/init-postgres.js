import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { withoutSslMode } from './pg-ssl.js';

const { Client } = pg;
const here = path.dirname(fileURLToPath(import.meta.url));

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required. Refusing to initialize an unspecified database.');
}

const client = new Client({
  connectionString: withoutSslMode(process.env.DATABASE_URL),
  // Same policy as db-postgres.js: verify the server certificate unless plaintext is explicitly allowed for local CI.
  ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: true },
  connectionTimeoutMillis: 10_000,
  query_timeout: 35_000,
  statement_timeout: 30_000,
  application_name: 'neon-earn-schema-bootstrap'
});

try {
  const schema = await readFile(path.join(here, 'postgres-schema.sql'), 'utf8');
  console.log('PostgreSQL bootstrap: connecting to the configured database.');
  await client.connect();
  console.log('PostgreSQL bootstrap: connection established; applying schema.');
  await client.query('BEGIN');
  await client.query("SET LOCAL lock_timeout = '10s'");
  await client.query(schema);
  console.log('PostgreSQL bootstrap: schema statements completed; verifying required tables.');
  const required = [
    'users', 'tasks', 'submissions', 'ledger', 'withdrawals',
    'support_tickets', 'crypto_deposits', 'advertiser_topups', 'crypto_tx_registry',
    'advertiser_campaigns', 'referral_commissions', 'daily_claims',
    'user_achievements', 'referral_xp_awards', 'app_migrations', 'vilo_activity'
  ];
  const result = await client.query(
    'SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_type = $2',
    ['public', 'BASE TABLE']
  );
  const actual = new Set(result.rows.map((row) => row.table_name));
  const missing = required.filter((name) => !actual.has(name));
  if (missing.length) throw new Error('PostgreSQL schema is incomplete: ' + missing.join(', '));
  await client.query('COMMIT');
  console.log('NEON EARN PostgreSQL schema is ready (' + required.length + ' required tables verified).');
} catch (error) {
  try { await client.query('ROLLBACK'); } catch {}
  console.error('PostgreSQL schema initialization failed:', error instanceof Error ? error.message : 'unknown error');
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
