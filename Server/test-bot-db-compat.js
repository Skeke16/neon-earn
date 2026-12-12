import assert from 'node:assert/strict';
import { dbOne, dbMany, ensureTelegramUser, acknowledgeMenuCallback, BOT_BRAND, PUBLIC_COMMANDS, dashboardKeyboard, renderBotAvatar, configureBotIdentity, welcomeText, helpText } from './bot.js';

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

const registrationCalls = [];
const registeredUser = {
  id: 21, telegram_id: '123456789', username: 'neon_user',
  first_name: 'Neon', referral_code: '123456abcdef', referred_by: null
};
const registrationDb = {
  async query(sql, values) {
    registrationCalls.push({ sql, values });
    const normalized = sql.trimStart();
    if (normalized.startsWith('INSERT INTO users')) return { rows: [registeredUser] };
    if (sql.startsWith('SELECT id FROM users WHERE referral_code')) return { rows: [{ id: 7 }] };
    if (sql.startsWith('UPDATE users SET referred_by')) return { rows: [{ ...registeredUser, referred_by: 7 }] };
    throw new Error('Unexpected registration query: ' + sql);
  }
};
const ensured = await ensureTelegramUser(registrationDb,
  { id: 123456789, username: 'neon_user', first_name: 'Neon' },
  'abcdef123456'
);
assert.equal(ensured.id, 21);
assert.equal(ensured.referred_by, 7);
assert.equal(registrationCalls.length, 3);
assert.ok(registrationCalls[0].sql.includes('ON CONFLICT(telegram_id) DO UPDATE'));
assert.equal(registrationCalls[0].values[0], '123456789');
assert.equal(registrationCalls[1].sql, 'SELECT id FROM users WHERE referral_code=$1');
assert.deepEqual(registrationCalls[1].values, ['abcdef123456']);
assert.equal(registrationCalls[2].sql, 'UPDATE users SET referred_by=$1 WHERE id=$2 AND referred_by IS NULL RETURNING *');
assert.deepEqual(registrationCalls[2].values, [7, 21]);

console.log('Telegram bot database compatibility and /start registration tests passed.');

 // Telegram callback acknowledgement: never retry expired requests, and never
 // silently swallow unrelated failures.
let answers = 0;
assert.equal(await acknowledgeMenuCallback({ async answerCallbackQuery() { answers++; } }), true);
assert.equal(answers, 1);
for (const description of ['Bad Request: query is too old and response timeout expired', 'Bad Request: query ID is invalid']) {
  const error = Object.assign(new Error(description), { error_code: 400, description });
  assert.equal(await acknowledgeMenuCallback({ async answerCallbackQuery() { throw error; } }), false);
}
const unexpected = Object.assign(new Error('Bad Request: CHAT_ID_INVALID'), { error_code: 400, description: 'CHAT_ID_INVALID' });
await assert.rejects(acknowledgeMenuCallback({ async answerCallbackQuery() { throw unexpected; } }), error => error === unexpected);
const networkError = new Error('network unavailable');
await assert.rejects(acknowledgeMenuCallback({ async answerCallbackQuery() { throw networkError; } }), error => error === networkError);
const options = { text: 'Private chat only', show_alert: true };
assert.equal(await acknowledgeMenuCallback({ async answerCallbackQuery(received) { assert.deepEqual(received, options); } }, options), true);
console.log('Telegram menu callback acknowledgement tests passed.');

const avatar=await renderBotAvatar();
assert.equal(avatar[0],255);assert.equal(avatar[1],216);
assert.ok(avatar.length>1000);
const keyboard=dashboardKeyboard('abcdef123456').inline_keyboard;
assert.equal(keyboard.flat().length,6);
assert.equal(keyboard.flat().filter(x=>x.text.includes('рекламу')).length,1);
assert.ok(keyboard.flat().every(x=>x.web_app.url.includes('ref=abcdef123456')));
assert.ok(keyboard.flat().some(x=>x.web_app.url.endsWith('#advertiser-section')));
assert.ok(keyboard.flat().some(x=>x.web_app.url.endsWith('#menu')));
assert.ok(!PUBLIC_COMMANDS.some(x=>x.command==='channelpost'));
let description='old',name='',short='',uploads=0;
const fakeApi={
 async getMyDescription(){return {description}},
 async getMyName(){return {name}},
 async getMyShortDescription(){return {short_description:short}},
 async setMyName(v){name=v},
 async setMyShortDescription(v){short=v},
 async setMyDescription(v){description=v}
};
await configureBotIdentity(fakeApi,async()=>{uploads++});
assert.equal(name,BOT_BRAND.name);
assert.equal(description,BOT_BRAND.description);
await configureBotIdentity(fakeApi,async()=>{uploads++});
assert.equal(uploads,1,'do not upload the same avatar at each startup');
description='previous';
await assert.rejects(configureBotIdentity(fakeApi,async()=>{throw Error('upload failed')}),/upload failed/);
assert.equal(description,'previous','failed avatar must leave branding marker unset');
console.log('EARNVILO bot branding, menu, JPEG avatar and safe retry tests passed.');

assert.match(welcomeText('Женя'),/Привет, Женя!/);
assert.match(welcomeText('A\nB'),/Привет, A B!/);
assert.ok(welcomeText('X'.repeat(200)).length<1024);
assert.match(helpText(),/от \$5/);
assert.match(helpText(),/15%/);
assert.match(helpText(),/XP не является деньгами/);
assert.ok(!helpText().includes('/admin'));
assert.ok(helpText(true).includes('/admin'));
console.log('Personalized welcome and consistent help text passed.');
