import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const { Client } = pg;
const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
await client.connect();

try {
  const schema = await readFile(new URL('./postgres-schema.sql', import.meta.url), 'utf8');
  await client.query(schema);
  // A second application must be safe and must not reset data or duplicate triggers.
  await client.query(schema);

  const tables = await client.query(`
    SELECT COUNT(*)::int AS count
    FROM information_schema.tables
    WHERE table_schema='public' AND table_type='BASE TABLE'
  `);
  assert.ok(tables.rows[0].count >= 14, 'expected all application tables');

  const suffix = Date.now().toString();
  const referrer = await client.query(
    'INSERT INTO users(telegram_id,first_name,referral_code) VALUES($1,$2,$3) RETURNING id',
    ['ci-ref-' + suffix, 'Referrer', 'ref' + suffix]
  );
  const referred = await client.query(
    'INSERT INTO users(telegram_id,first_name,referral_code,referred_by) VALUES($1,$2,$3,$4) RETURNING id',
    ['ci-user-' + suffix, 'Referred', 'usr' + suffix, referrer.rows[0].id]
  );
  const task = await client.query(
    'INSERT INTO tasks(title,description,reward) VALUES($1,$2,$3) RETURNING id',
    ['CI task', 'Schema trigger test', 1]
  );
  const submission = await client.query(
    'INSERT INTO submissions(user_id,task_id,proof,status) VALUES($1,$2,$3,$4) RETURNING id',
    [referred.rows[0].id, task.rows[0].id, 'verified proof', 'pending']
  );
  await client.query("UPDATE submissions SET status='approved' WHERE id=$1", [submission.rows[0].id]);
  await client.query("UPDATE submissions SET status='approved' WHERE id=$1", [submission.rows[0].id]);

  const xp = await client.query(
    'SELECT id,xp FROM users WHERE id = ANY($1::bigint[]) ORDER BY id',
    [[referrer.rows[0].id, referred.rows[0].id]]
  );
  assert.equal(Number(xp.rows.find(row => Number(row.id) === Number(referred.rows[0].id)).xp), 10,
    'approved submission awards 10 XP exactly once');
  assert.equal(Number(xp.rows.find(row => Number(row.id) === Number(referrer.rows[0].id)).xp), 25,
    'referrer receives one-time 25 XP bonus');
  const deposit = await client.query(
    'INSERT INTO crypto_deposits(user_id,tx_id,amount,address,status) VALUES($1,$2,$3,$4,$5) RETURNING id',
    [referred.rows[0].id, 'ci-tx-' + suffix, '12.34', 'TTestAddress', 'pending']
  );
  await client.query(
    'INSERT INTO referral_commissions(deposit_id,referrer_id,referred_user_id,amount) VALUES($1,$2,$3,$4)',
    [deposit.rows[0].id, referrer.rows[0].id, referred.rows[0].id, '0.37']
  );
  await assert.rejects(
    client.query(
      'INSERT INTO referral_commissions(deposit_id,referrer_id,referred_user_id,amount) VALUES($1,$2,$3,$4)',
      [deposit.rows[0].id, referrer.rows[0].id, referred.rows[0].id, '0.37']
    ),
    error => error.code === '23505',
    'a deposit can create at most one referral commission'
  );
  await assert.rejects(
    client.query(
      'INSERT INTO crypto_deposits(user_id,tx_id,amount,address) VALUES($1,$2,$3,$4)',
      [referred.rows[0].id, 'ci-tx-' + suffix, '12.34', 'TTestAddress']
    ),
    error => error.code === '23505',
    'a transaction ID cannot be credited twice'
  );
  await assert.rejects(
    client.query('UPDATE users SET balance=-1 WHERE id=$1', [referred.rows[0].id]),
    error => error.code === '23514',
    'user balances cannot become negative'
  );
  const advertiserTopup = await client.query(
    'INSERT INTO advertiser_topups(user_id,amount,payment_details,tx_id,address) VALUES($1,$2,$3,$4,$5) RETURNING id',
    [referred.rows[0].id, '5.00', 'USDT TRC20 · ' + 'b'.repeat(64), 'b'.repeat(64), 'TTestAddress']
  );
  await client.query(
    "INSERT INTO crypto_tx_registry(tx_id,payment_type,payment_id) VALUES($1,'advertiser_topup',$2)",
    ['b'.repeat(64), advertiserTopup.rows[0].id]
  );
  await assert.rejects(
    client.query(
      "INSERT INTO crypto_tx_registry(tx_id,payment_type,payment_id) VALUES($1,'user_deposit',$2)",
      ['b'.repeat(64), deposit.rows[0].id]
    ),
    error => error.code === '23505',
    'the same transaction cannot fund both a user deposit and advertiser balance'
  );
  await assert.rejects(
    client.query(
      'INSERT INTO advertiser_topups(user_id,amount,payment_details,tx_id,address) VALUES($1,$2,$3,$4,$5)',
      [referred.rows[0].id, '5.00', 'duplicate', 'b'.repeat(64), 'TTestAddress']
    ),
    error => error.code === '23505',
    'advertiser transaction IDs are unique'
  );
  const money = await client.query(
    'SELECT amount::text AS amount FROM crypto_deposits WHERE id=$1',
    [deposit.rows[0].id]
  );
  assert.equal(money.rows[0].amount, '12.34', 'money is stored at exact cent precision');

  console.log('PostgreSQL schema, repeatability, foreign keys, growth triggers and financial constraints passed.');
} finally {
  await client.end();
}
