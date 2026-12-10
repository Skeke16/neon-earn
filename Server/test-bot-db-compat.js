import assert from 'node:assert/strict';
import { dbOne, dbMany } from './bot.js';

const pgCalls = [];
const postgres = {
  async query(sql, values) {
    pgCalls.push({ sql, values });
    return { rows: [{ id: 7 }, { id: 8 }] };
  }
};
assert.deepEqual(await dbOne(postgres, 'SELECT * FROM users WHERE telegram_id=? AND active=?', '123', 1), { id: 7 });
assert.deepEqual(await dbMany(postgres, 'SELECT * FROM users WHERE referred_by=? AND id>?', 7, 2), [{ id: 7 }, { id: 8 }]);
assert.equal(pgCalls[0].sql, 'SELECT * FROM users WHERE telegram_id=$1 AND active=$2');
assert.deepEqual(pgCalls[0].values, ['123', 1]);
assert.equal(pgCalls[1].sql, 'SELECT * FROM users WHERE referred_by=$1 AND id>$2');
assert.deepEqual(pgCalls[1].values, [7, 2]);

const sqliteCalls = [];
const sqlite = {
  prepare(sql) {
    return {
      get(...values) { sqliteCalls.push({ method: 'get', sql, values }); return { id: 9 }; },
      all(...values) { sqliteCalls.push({ method: 'all', sql, values }); return [{ id: 10 }]; }
    };
  }
};
assert.deepEqual(await dbOne(sqlite, 'SELECT * FROM users WHERE id=?', 9), { id: 9 });
assert.deepEqual(await dbMany(sqlite, 'SELECT * FROM users WHERE id=?', 10), [{ id: 10 }]);
assert.equal(sqliteCalls[0].sql, 'SELECT * FROM users WHERE id=?');
assert.deepEqual(sqliteCalls[1].values, [10]);
console.log('Telegram bot database compatibility tests passed.');
