import assert from 'node:assert/strict';
import { Composer, Context } from 'grammy';
import { dbOne, dbMany, ensureTelegramUser, acknowledgeMenuCallback, BOT_BRAND, PUBLIC_COMMANDS, dashboardKeyboard, renderBotAvatar, configureBotIdentity, welcomeText, helpText, registerChatCommand, configureAppMenu, appLink } from './bot.js';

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
assert.equal(registrationCalls[2].sql, 'UPDATE users SET referred_by=$1 WHERE id=$2 AND referred_by IS NULL AND NOT EXISTS (SELECT 1 FROM crypto_deposits WHERE user_id=$3) RETURNING *');
assert.deepEqual(registrationCalls[2].values, [7, 21, 21]);
const depositLockedDb={async query(sql,values){if(sql.startsWith('UPDATE users SET referred_by')){assert.match(sql,/NOT EXISTS.*crypto_deposits/);return {rows:[]};}return registrationDb.query(sql,values);}};
const existingDepositor=await ensureTelegramUser(depositLockedDb,{id:123456789,first_name:'Test'},'abcdef123456');
assert.equal(existingDepositor.referred_by,null);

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
assert.equal(keyboard.flat().filter(x=>x.text.includes('Реклама')).length,1);
assert.ok(keyboard.flat().every(x=>x.web_app.url.includes('ref=abcdef123456')));
assert.ok(keyboard.flat().some(x=>new URL(x.web_app.url,'https://test.invalid').searchParams.get('section')==='advertiser-section'));
assert.deepEqual(keyboard.flat().map(x=>new URL(x.web_app.url,'https://test.invalid').searchParams.get('section')), [null,'tasks-section','advertiser-section','balance-page','menu','support']);
assert.ok(keyboard.flat().every(x=>!new URL(x.web_app.url,'https://test.invalid').hash));
assert.equal(new URL(appLink('withdraw-section','abcdef123456'),'https://test.invalid').searchParams.get('ref'),'abcdef123456');
assert.ok(!PUBLIC_COMMANDS.some(x=>x.command==='channelpost'));
let description='old',name='',short='',uploads=0,brandingWrites=0;
const fakeApi={
 async getMyDescription(){return {description}},
 async getMyName(){return {name}},
 async getMyShortDescription(){return {short_description:short}},
 async setMyName(v){brandingWrites++;name=v},
 async setMyShortDescription(v){brandingWrites++;short=v},
 async setMyDescription(v){brandingWrites++;description=v}
};
await configureBotIdentity(fakeApi,async()=>{uploads++});
assert.equal(name,BOT_BRAND.name);
assert.equal(description,BOT_BRAND.description);
const firstBrandingWrites=brandingWrites;
await configureBotIdentity(fakeApi,async()=>{uploads++});
assert.equal(uploads,1,'do not upload the same avatar at each startup');
assert.equal(brandingWrites,firstBrandingWrites,'do not write unchanged branding on restart');
const localizedBranding={name:'old',description:'old',short_description:'old'};
const localizedWrites=[];
const localizedApi={
 async getMyName(options){return {name:options?.language_code==='ru'?localizedBranding.name:BOT_BRAND.name}},
 async getMyDescription(options){return {description:options?.language_code==='ru'?localizedBranding.description:BOT_BRAND.description}},
 async getMyShortDescription(options){return {short_description:options?.language_code==='ru'?localizedBranding.short_description:BOT_BRAND.shortDescription}},
 async setMyName(value,options){assert.equal(options.language_code,'ru');localizedWrites.push('name');localizedBranding.name=value},
 async setMyDescription(value,options){assert.equal(options.language_code,'ru');localizedWrites.push('description');localizedBranding.description=value},
 async setMyShortDescription(value,options){assert.equal(options.language_code,'ru');localizedWrites.push('short');localizedBranding.short_description=value}
};
await configureBotIdentity(localizedApi,async()=>{throw Error('unexpected avatar upload')});
assert.deepEqual(localizedWrites,['name','short','description']);
await configureBotIdentity(localizedApi,async()=>{throw Error('unexpected avatar upload')});
assert.equal(localizedWrites.length,3);
description='previous';
await assert.rejects(configureBotIdentity(fakeApi,async()=>{throw Error('upload failed')}),/upload failed/);
assert.equal(description,'previous','failed avatar must leave branding marker unset');
console.log('EARNVILO bot branding, menu, JPEG avatar and safe retry tests passed.');

assert.match(welcomeText('Женя'),/Привет, Женя!/);
assert.match(welcomeText('A\nB'),/Привет, A B!/);
assert.ok(welcomeText('X'.repeat(200)).length<1024);
assert.match(helpText(),/от \$5/);
assert.match(helpText(),/Вывод:.*комиссия платформы 5%/);
assert.match(helpText(),/Реклама:.*\+ 10% комиссии/);
assert.match(helpText(),/XP не является деньгами/);
assert.ok(!helpText().includes('/admin'));
assert.ok(helpText(true).includes('/admin'));
console.log('Personalized welcome and consistent help text passed.');

const router=new Composer();
const privateRouter=router.chatType('private');
const received=[];
registerChatCommand(privateRouter,'start',ctx=>{received.push(['start',ctx.match]);});
registerChatCommand(privateRouter,'help',ctx=>{received.push(['help',ctx.match]);});
privateRouter.on('message',()=>{received.push(['fallback']);});
router.command('start',()=>{received.push(['group-start']);});
const fakeMe={id:100,is_bot:true,first_name:'EARNVILO',username:'EarnviloBot'};
const fakeUser={id:200,is_bot:false,first_name:'Test'};
let updateId=1;
async function simulate(text,entityLength,chatType='private'){
  const message={message_id:updateId,date:1700000000,chat:{id:200,type:chatType},from:fakeUser,text};
  if(entityLength)message.entities=[{type:'bot_command',offset:0,length:entityLength}];
  await router.middleware()(new Context({update_id:updateId++,message},{},fakeMe),async()=>{});
}
await simulate('/start',6);
await simulate('/start ref_abcdef123456',6);
await simulate('/start');
await simulate('/start@EarnviloBot ref_abcdef123456');
await simulate('/help');
await simulate('/start@OtherBot');
await simulate('hello');
await simulate('/start',6,'group');
assert.deepEqual(received,[['start',''],['start','ref_abcdef123456'],['start',''],['start','ref_abcdef123456'],['help',''],['fallback'],['fallback'],['group-start']]);
let configured;
const menuCalls=[];
const mockMenuApi={
 async setChatMenuButton(value){configured=value;menuCalls.push(value)},
 async getChatMenuButton(scope){assert.equal(scope.chat_id,configured.chat_id);return configured.menu_button}
};
await configureAppMenu(mockMenuApi);
await configureAppMenu(mockMenuApi,200);
assert.equal(menuCalls[0].menu_button.type,'web_app');
assert.equal(menuCalls[0].menu_button.text,'EARNVILO');
assert.equal(menuCalls[1].chat_id,200);
await assert.rejects(configureAppMenu({...mockMenuApi,async getChatMenuButton(){return {type:'commands'}}},200),/different Mini App/);
console.log('Private /start routing, entity-less commands and per-chat menu readback passed.');

// Verify canonical root URLs and real raw named-parameter API shape.
const menuRawCalls=[];
const rawApi={
 async setChatMenuButton(payload){configured=payload;menuRawCalls.push(payload);return true},
 async getChatMenuButton(payload){assert.equal(payload.chat_id,configured.chat_id);return {...configured.menu_button,web_app:{url:configured.menu_button.web_app.url}}}
};
await configureAppMenu({raw:rawApi},123);
assert.equal(menuRawCalls[0].chat_id,123);
await assert.rejects(configureAppMenu({raw:{...rawApi,async getChatMenuButton(){return {type:'commands'}}}}),/type=commands/);
