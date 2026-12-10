import 'dotenv/config';
import Database from 'better-sqlite3';
import pg from 'pg';

const { Client } = pg;
const sourcePath = process.env.SQLITE_SOURCE_PATH;
const connectionString = process.env.DATABASE_URL;
if (!sourcePath) throw new Error('Set SQLITE_SOURCE_PATH to a verified SQLite backup file.');
if (!connectionString) throw new Error('DATABASE_URL is required.');
if (sourcePath === ':memory:') throw new Error('An on-disk SQLite backup is required.');

const tableOrder = [
  'users',
  'tasks',
  'submissions',
  'ledger',
  'withdrawals',
  'support_tickets',
  'crypto_deposits',
  'advertiser_topups',
  'advertiser_campaigns',
  'referral_commissions',
  'daily_claims',
  'user_achievements',
  'referral_xp_awards',
  'app_migrations'
];
const quote = (identifier) => '"' + identifier.replaceAll('"', '""') + '"';
const moneyColumns = new Set([
  'balance','advertiser_balance','reward','amount','fee','net_amount',
  'total_budget','platform_fee','charged_total'
]);
const sqlite = new Database(sourcePath, { readonly: true, fileMustExist: true });
const client = new Client({ connectionString, ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false }, application_name: 'neon-earn-one-time-migration' });

try {
  await client.connect();
  await client.query('BEGIN');
  await client.query('SET CONSTRAINTS ALL DEFERRED');
  // Copying approved submissions must not replay production XP-award triggers.
  await client.query('DROP TRIGGER IF EXISTS growth_submission_insert ON submissions');
  await client.query('DROP TRIGGER IF EXISTS growth_submission_approve ON submissions');

  const targetTables = await client.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'"
  );
  const targetSet = new Set(targetTables.rows.map(row => row.table_name));
  const sourceTables = new Set(sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(row => row.name));
  const unhandledTables = [...sourceTables].filter(table => !tableOrder.includes(table));
  if (unhandledTables.length) {
    throw new Error('SQLite backup contains tables not covered by this migration: ' +
      unhandledTables.join(', ') + '. Migration stopped to prevent silent data loss.');
  }
  const before = {};

  for (const table of tableOrder) {
    if (!targetSet.has(table)) throw new Error('Target PostgreSQL schema is missing table: ' + table);
    const count = await client.query('SELECT COUNT(*)::bigint AS count FROM ' + quote(table));
    before[table] = Number(count.rows[0].count);
    if (before[table] !== 0) throw new Error('Target table is not empty (' + table + '). Refusing to merge or overwrite production data.');
  }

  const copied = {};
  const deferredUserReferrals = [];
  for (const table of tableOrder) {
    if (!sourceTables.has(table)) {
      copied[table] = 0;
      continue;
    }
    const sourceColumns = sqlite.prepare('PRAGMA table_info(' + quote(table) + ')').all().map(column => column.name);
    const targetColumnsResult = await client.query(
      'SELECT column_name,is_nullable,column_default,is_identity,is_generated FROM information_schema.columns WHERE table_schema=$1 AND table_name=$2 ORDER BY ordinal_position',
      ['public', table]
    );
    const targetColumns = new Set(targetColumnsResult.rows.map(row => row.column_name));
    const sourceColumnSet = new Set(sourceColumns);
    const missingRequired = targetColumnsResult.rows
      .filter(column => column.is_nullable === 'NO' && column.column_default === null &&
        column.is_identity !== 'YES' && column.is_generated === 'NEVER' &&
        !sourceColumnSet.has(column.column_name))
      .map(column => column.column_name);
    if (missingRequired.length) {
      throw new Error('SQLite table ' + table + ' is missing required PostgreSQL columns: ' +
        missingRequired.join(', ') + '. Migration stopped before copying this table.');
    }
    const unhandledColumns = sourceColumns.filter(column => !targetColumns.has(column));
    if (unhandledColumns.length) {
      throw new Error('SQLite table ' + table + ' contains columns absent from PostgreSQL: ' +
        unhandledColumns.join(', ') + '. Migration stopped to prevent silent data loss.');
    }
    const columns = sourceColumns.filter(column => targetColumns.has(column));
    if (!columns.length) throw new Error('No compatible columns found for table: ' + table);
    const rows = sqlite.prepare('SELECT * FROM ' + quote(table)).all();
    copied[table] = rows.length;

    for (const row of rows) {
      const values = columns.map(column => {
        if (table === 'users' && column === 'referred_by' && row.referred_by != null) {
          deferredUserReferrals.push({ id: row.id, referredBy: row.referred_by });
          return null;
        }
        const value = row[column];
        if (value === null || !moneyColumns.has(column)) return value;
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) throw new Error('Invalid monetary value in ' + table + '.' + column);
        const cents = Math.round(numeric * 100);
        if (Math.abs(numeric * 100 - cents) > 1e-6) {
          throw new Error('Value has more than two decimal places in ' + table + '.' + column + '; refusing to round a user balance or payment.');
        }
        return (cents / 100).toFixed(2);
      });
      const placeholders = values.map((_, index) => '$' + (index + 1)).join(',');
      await client.query(
        'INSERT INTO ' + quote(table) + ' (' + columns.map(quote).join(',') + ') VALUES (' + placeholders + ')',
        values
      );
    }
    if (targetColumns.has('id')) {
      await client.query(
        "SELECT setval(pg_get_serial_sequence($1,'id'), COALESCE((SELECT MAX(id) FROM " + quote(table) + '),1), EXISTS(SELECT 1 FROM ' + quote(table) + '))',
        [table]
      );
    }
  }

  for (const relation of deferredUserReferrals) {
    await client.query('UPDATE users SET referred_by=$1 WHERE id=$2', [relation.referredBy, relation.id]);
  }

  for (const table of tableOrder) {
    const result = await client.query('SELECT COUNT(*)::bigint AS count FROM ' + quote(table));
    if (Number(result.rows[0].count) !== copied[table]) {
      throw new Error('Row-count verification failed for ' + table + ': expected ' + copied[table] + ', got ' + result.rows[0].count);
    }
  }
  await client.query(`CREATE TRIGGER growth_submission_insert AFTER INSERT ON submissions
    FOR EACH ROW EXECUTE FUNCTION neon_earn_award_growth_xp()`);
  await client.query(`CREATE TRIGGER growth_submission_approve AFTER UPDATE OF status ON submissions
    FOR EACH ROW EXECUTE FUNCTION neon_earn_award_growth_xp()`);
  await client.query('COMMIT');
  console.log('SQLite backup copied and row counts verified:', JSON.stringify(copied));
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  throw error;
} finally {
  sqlite.close();
  await client.end();
}
