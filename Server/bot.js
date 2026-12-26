import crypto from 'node:crypto';
import { Bot, InputFile, webhookCallback } from 'grammy';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { retryWithBackoff } from './retry.js';

const token = process.env.BOT_TOKEN || '';
const appUrl = process.env.WEB_APP_URL || (process.env.RENDER_EXTERNAL_HOSTNAME ? `https://${process.env.RENDER_EXTERNAL_HOSTNAME}` : '');
const adminTelegramId = process.env.ADMIN_TELEGRAM_ID || '';
const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET || '';

function safeTelegramError(error) {
  const message = error instanceof Error ? error.message : String(error);
  return token ? message.replaceAll(token, '[REDACTED]') : message;
}

// Acknowledge the callback before database/network work. Telegram rejects old or
// already-invalid callback IDs; do not process those stale menu requests.
export async function acknowledgeMenuCallback(ctx, options) {
  try {
    if (options) await ctx.answerCallbackQuery(options);
    else await ctx.answerCallbackQuery();
    return true;
  } catch (error) {
    if (error?.error_code === 400 &&
        /query is too old|query id is invalid/i.test(String(error.description || error.message || ''))) {
      return false;
    }
    throw error;
  }
}

// Telegram startup calls (bot username, commands, Mini App menu button) occasionally fail with a
// transient network error right after a cold start on Render. Retry them in the background so the
// bot ends up fully configured without delaying the server start.
function runStartupTask(description, operation) {
  retryWithBackoff(operation, {
    onRetry: (error, attempt, delayMs) => console.warn(
      'Could not ' + description + ' (attempt ' + attempt + '): ' + safeTelegramError(error) +
      '. Retrying in ' + Math.round(delayMs / 1000) + ' seconds.'
    )
  }).then(
    () => console.log('Telegram startup step completed: ' + description + '.'),
    (error) => console.error('Telegram startup step failed (' + description + '):', safeTelegramError(error))
  );
}

let bot;
let botUsername = process.env.BOT_USERNAME || '';

export function getBotUsername() { return botUsername; }

export function appLink(section = '', referralCode = '') {
  // Telegram owns the URL fragment (tgWebAppData, tgWebAppVersion, etc.).
  // Keep the requested destination in the query string instead.
  const base=appUrl.replace(/\/$/,'');
  const params=new URLSearchParams();
  if(section)params.set('section',section);
  if(referralCode)params.set('ref',referralCode);
  return base+'/'+(params.size?'?'+params.toString():'');
}

export const BOT_BRAND = Object.freeze({
  name:'EARNVILO',
  description:'Добро пожаловать в EARNVILO! Выполняй задания и получай вознаграждения после проверки, размещай рекламу и развивай своего персонажа в VILO HUB. Нажми «Старт», чтобы открыть меню. XP — это опыт, а не деньги.',
  shortDescription:'✦ EARNVILO — задания, реклама и твой личный VILO HUB.'
});
export const PUBLIC_COMMANDS = [
  {command:'start',description:'Открыть меню EARNVILO'},
  {command:'tasks',description:'Доступные задания'},
  {command:'advertise',description:'Разместить рекламу'},
  {command:'wallet',description:'Кошелёк и выплаты'},
  {command:'hub',description:'Мой центр VILO HUB'},
  {command:'support',description:'Техническая поддержка'},
  {command:'help',description:'Помощь и правила'}
];
export function dashboardKeyboard(referralCode = '') {
  const open=(text,section='')=>({text,web_app:{url:appLink(section,referralCode)}});
  return {inline_keyboard:[
    [open('✦ Запустить EARNVILO')],
    [open('🎯 Задания','tasks-section'),open('📣 Реклама','advertiser-section')],
    [open('💳 Кошелёк','balance-page'),open('✦ VILO HUB','menu')],
    [open('🎧 Поддержка','support')]
  ]};
}
const avatarSource=new URL('../public/earnvilo-bot-avatar.svg',import.meta.url);
const coverSource=new URL('../public/neon-earn-cover.svg',import.meta.url);
let coverPromise;
export async function renderBotAvatar(){
  return sharp(await readFile(avatarSource)).resize(512,512).flatten({background:'#0b1024'}).jpeg({quality:94,chromaSubsampling:'4:4:4'}).toBuffer();
}
async function welcomeCover(){
  if(!coverPromise)coverPromise=readFile(coverSource).then(data=>sharp(data).resize(1200,560).flatten({background:'#0b1024'}).jpeg({quality:92}).toBuffer()).catch(error=>{coverPromise=undefined;throw error;});
  return coverPromise;
}
// Telegram's native profile photo method expects a freshly uploaded JPEG.
async function uploadBotAvatar(){
  const bytes=await renderBotAvatar();
  const form=new FormData();
  form.set('photo',JSON.stringify({type:'static',photo:'attach://avatar'}));
  form.set('avatar',new Blob([bytes],{type:'image/jpeg'}),'earnvilo-avatar.jpg');
  const response=await fetch('https://api.telegram.org/bot'+token+'/setMyProfilePhoto',{method:'POST',body:form,signal:AbortSignal.timeout(20000)});
  const result=await response.json();
  if(!response.ok||result.ok!==true)throw Object.assign(
    Error('Telegram profile photo: '+(result.description||response.status)),
    {error_code:result.error_code||response.status,parameters:result.parameters}
  );
}
// The exact current description is the version marker. Only set it after the
// photo succeeds, so failed uploads are retried without adding a photo on every restart.
export async function configureBotIdentity(api,uploadPhoto){
  const current=await api.getMyDescription();
  for(const language_code of ['', 'ru']){
    const options={language_code};
    const [name,short]=await Promise.all([api.getMyName(options),api.getMyShortDescription(options)]);
    if(name.name!==BOT_BRAND.name)await api.setMyName(BOT_BRAND.name,options);
    if(short.short_description!==BOT_BRAND.shortDescription)await api.setMyShortDescription(BOT_BRAND.shortDescription,options);
  }
  if(current.description!==BOT_BRAND.description){
    await uploadPhoto();
    await api.setMyDescription(BOT_BRAND.description);
  }
  const localized=await api.getMyDescription({language_code:'ru'});
  if(localized.description!==BOT_BRAND.description)await api.setMyDescription(BOT_BRAND.description,{language_code:'ru'});
  const [name,description,short]=await Promise.all([api.getMyName(),api.getMyDescription(),api.getMyShortDescription()]);
  if(name.name!==BOT_BRAND.name||description.description!==BOT_BRAND.description||short.short_description!==BOT_BRAND.shortDescription)throw Error('Telegram branding verification mismatch');
}

export async function dbOne(db, sql, ...values) {
  if (typeof db.query === 'function') {
    const result = await db.query(sql.replace(/\?/g, (() => { let index = 0; return () => '$' + (++index); })()), values);
    return result.rows[0] || null;
  }
  return db.prepare(sql).get(...values) || null;
}
export async function dbMany(db, sql, ...values) {
  if (typeof db.query === 'function') {
    const result = await db.query(sql.replace(/\?/g, (() => { let index = 0; return () => '$' + (++index); })()), values);
    return result.rows;
  }
  return db.prepare(sql).all(...values);
}
async function userByTelegramId(db, telegramId) {
  return dbOne(db, 'SELECT * FROM users WHERE telegram_id=?', String(telegramId));
}

export async function ensureTelegramUser(db, telegramUser, referralCode = '') {
  const telegramId = String(telegramUser?.id || '');
  if (!/^[0-9]{1,20}$/.test(telegramId)) throw new Error('Некорректный Telegram ID');

  const generatedCode = crypto.randomBytes(6).toString('hex');
  let user = await dbOne(db, `
    INSERT INTO users (telegram_id, username, first_name, referral_code)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(telegram_id) DO UPDATE SET
      username = excluded.username,
      first_name = excluded.first_name,
      referral_code = COALESCE(users.referral_code, excluded.referral_code)
    RETURNING *
  `, telegramId, telegramUser.username || null, telegramUser.first_name || 'Пользователь Telegram', generatedCode);

  const code = String(referralCode || '').trim().toLowerCase();
  if (/^[a-f0-9]{12}$/.test(code) && !user.referred_by) {
    const referrer = await dbOne(db, 'SELECT id FROM users WHERE referral_code=?', code);
    if (referrer && String(referrer.id) !== String(user.id)) {
      const linked = await dbOne(db,
        'UPDATE users SET referred_by=? WHERE id=? AND referred_by IS NULL AND NOT EXISTS (SELECT 1 FROM crypto_deposits WHERE user_id=?) RETURNING *',
        referrer.id, user.id, user.id
      );
      if (linked) user = linked;
    }
  }
  return user;
}
async function balanceText(db, user) {
  if (!user) return 'Сначала нажми /start, чтобы зарегистрироваться в EARNVILO.';
  const pendingRow = await dbOne(db, "SELECT COALESCE(SUM(amount),0) AS n FROM withdrawals WHERE user_id=? AND status='pending'", user.id);
  const pending = Number(pendingRow?.n || 0);
  const available = Math.max(0, Number((Number(user.balance || 0) - pending).toFixed(2)));
  const earnedRow = await dbOne(db, 'SELECT COALESCE(SUM(amount),0) AS n FROM ledger WHERE user_id=? AND amount>0', user.id);
  const earned = Number(earnedRow?.n || 0);
  return [
    '💳 EARNVILO · БАЛАНС',
    '',
    'Доступно: $' + available.toFixed(2),
    'Всего заработано: $' + earned.toFixed(2),
    'В обработке на вывод: $' + pending.toFixed(2)
  ].join('\n');
}
async function statsText(db, user) {
  if (!user) return 'Сначала нажми /start, чтобы зарегистрироваться в EARNVILO.';
  const [completedRow, pendingRow, rejectedRow, invitedRow] = await Promise.all([
    dbOne(db, "SELECT COUNT(*) AS n FROM submissions WHERE user_id=? AND status='approved'", user.id),
    dbOne(db, "SELECT COUNT(*) AS n FROM submissions WHERE user_id=? AND status='pending'", user.id),
    dbOne(db, "SELECT COUNT(*) AS n FROM submissions WHERE user_id=? AND status='rejected'", user.id),
    dbOne(db, 'SELECT COUNT(*) AS n FROM users WHERE referred_by=?', user.id)
  ]);
  return [
    '✦ EARNVILO · МОЯ СТАТИСТИКА',
    '',
    '✅ Выполнено заданий: ' + completedRow.n,
    '⏳ На проверке: ' + pendingRow.n,
    '❌ Отклонено: ' + rejectedRow.n,
    '👥 Приглашено друзей: ' + invitedRow.n
  ].join('\n');
}
async function tasksText(db, user) {
  if (!user) return 'Сначала нажми /start, чтобы зарегистрироваться в EARNVILO.';
  const tasks = await dbMany(db, `
    SELECT t.id,t.title,t.reward,t.url
    FROM tasks t
    LEFT JOIN submissions s ON s.task_id=t.id AND s.user_id=?
    LEFT JOIN advertiser_campaigns ac ON ac.id=t.campaign_id
    WHERE t.active=1 AND (s.id IS NULL OR s.status='rejected')
      AND (ac.user_id IS NULL OR ac.user_id<>?)
      AND (t.campaign_id IS NULL OR (SELECT COUNT(*) FROM submissions sx WHERE sx.task_id=t.id AND sx.status IN ('pending','approved')) < ac.quantity)
    ORDER BY t.id DESC LIMIT 8
  `, user.id, user.id);
  if (!tasks.length) return '🎯 Сейчас нет доступных заданий. Открой приложение позже — новые задания могут появиться.';
  return '🎯 EARNVILO · ЗАДАНИЯ\n\n' + tasks.map((t,i) => (i+1)+'. '+t.title+' — $'+Number(t.reward).toFixed(2)+(t.url?'\n'+t.url:'')).join('\n\n') + '\n\nЧтобы выполнить задание и отправить подтверждение, открой раздел «Задания».';
}

export function welcomeText(firstName){
  const safe=String(firstName||'друг').replace(/[\r\n\t]/g,' ').slice(0,64);
  return [
    '✦ EARNVILO',
    'Твои усилия. Твоя награда.',
    '',
    'Привет, '+safe+'! Добро пожаловать в нашу вселенную.',
    '',
    '🎯 Выполняй задания и получай вознаграждения после проверки.',
    '📣 Продвигай свои проекты в рекламном кабинете.',
    '💎 Развивай персонажа, получай XP и достижения в VILO HUB.',
    '',
    'Выбери раздел ниже. Все возможности — внутри приложения.'
  ].join('\n');
}
async function sendWelcome(ctx, referralCode = '') {
  const caption=welcomeText(ctx.from.first_name);
  const options={caption,reply_markup:dashboardKeyboard(referralCode)};
  try{
    await ctx.replyWithPhoto(new InputFile(await welcomeCover(),'earnvilo-cover.jpg'),options);
  }catch(error){
    console.error('Telegram EARNVILO welcome cover failed:',safeTelegramError(error));
    await ctx.reply(caption,{reply_markup:options.reply_markup});
  }
}
export function helpText(isAdmin=false){
  return [
    '✦ EARNVILO · ПОМОЩЬ',
    '',
    'Как начать: открой задания, выполни условия и отправь подтверждение. Вознаграждение начисляется после одобрения.',
    'Вывод: от $5, комиссия платформы 5%. Выплаты обрабатываются вручную.',
    'Реклама: бюджет кампании + 10% комиссии. Кампании проходят проверку.',
    'VILO HUB: ежедневный опыт, достижения и рейтинг. XP не является деньгами.',
    '',
    ...PUBLIC_COMMANDS.map(item=>'/'+item.command+' — '+item.description),
    '',
    '/balance — баланс в чате',
    '/stats — статистика в чате',
    '/referrals — приглашения',
    '/withdraw — заявка на вывод',
    '/id — Telegram ID',
    ...(isAdmin?['/admin — админ-панель']:[]),
    '',
    'Если возник вопрос, отправь обращение через раздел «Поддержка». Не отправляй в чат пароли и ключи.'
  ].join('\n');
}
async function sendReferrals(ctx,db,user){
  if(!user)return ctx.reply('Сначала нажми /start, чтобы зарегистрироваться.');
  const code=user.referral_code||'';
  const link=botUsername&&code?'https://t.me/'+botUsername+'?start=ref_'+code:'';
  const invited=await dbOne(db,'SELECT COUNT(*) AS n FROM users WHERE referred_by=?',user.id);
  const rows=[[{text:'👥 Открыть приглашения',web_app:{url:appLink('referral-section')}}]];
  if(link)rows.push([{text:'📋 Скопировать ссылку',copy_text:{text:link}}]);
  rows.push([{text:'← Меню EARNVILO',callback_data:'menu:home'}]);
  return ctx.reply('👥 EARNVILO · ПРИГЛАШЕНИЯ\n\nПолучай 5% от наград друзей за задания рекламодателей и 3% от их подтверждённых личных пополнений. Задания можно выполнять без пополнения. Доли цента за задания накапливаются.\n\nПриглашено: '+invited.n+(link?'\n\nТвоя ссылка: '+link:'\n\nСсылка пока недоступна. Открой раздел приглашений позже.'),{reply_markup:{inline_keyboard:rows}});
}

function sendSection(ctx, title, section) {
  return ctx.reply(title, { reply_markup: { inline_keyboard: [[{ text: '✦ Открыть в EARNVILO', web_app: { url: appLink(section) } }], [{ text: '← Меню EARNVILO', callback_data: 'menu:home' }]] } });
}

// Register a native command and a plain-text fallback before the generic chat
// reply. Some clients/proxies omit the bot_command entity.
export function registerChatCommand(composer,command,handler){
  composer.command(command,handler);
  composer.hears(new RegExp('^/'+command+'(?:@([a-zA-Z0-9_]+))?(?:\\s+([\\s\\S]*))?$','i'),async(ctx,next)=>{
    const [,address,args]=ctx.match;
    if(address&&address.toLowerCase()!==String(ctx.me?.username||'').toLowerCase())return next();
    ctx.match=args||'';
    return handler(ctx);
  });
}
function equivalentMenuUrl(actual,expected){
  if(actual===expected)return true;
  try{return new URL(actual).href===new URL(expected).href;}catch{return false;}
}
export async function configureAppMenu(api,chatId){
  const menu_button={type:'web_app',text:'EARNVILO',web_app:{url:appUrl}};
  const scope=chatId===undefined?{}:{chat_id:chatId};
  const signal=AbortSignal.timeout(6000);
  // The raw API takes named fields directly and preserves the optional chat scope.
  const endpoint=api.raw||api;
  const result=await endpoint.setChatMenuButton({...scope,menu_button},signal);
  if(result===false)throw Error('Telegram rejected Mini App menu update');
  const actual=await endpoint.getChatMenuButton(scope,signal);
  if(actual?.type!=='web_app'||actual.text!==menu_button.text||!equivalentMenuUrl(actual.web_app?.url,appUrl)){
    const type=['commands','default','web_app'].includes(actual?.type)?actual.type:'unknown';
    throw Error('Telegram returned a different Mini App menu button (type='+type+', textMatches='+String(actual?.text===menu_button.text)+', urlMatches='+String(equivalentMenuUrl(actual?.web_app?.url,appUrl))+')');
  }
}
export function startTelegramBot(app, db) {
  if (!token) {
    console.warn('Telegram bot is disabled: BOT_TOKEN is not configured. The API will continue running.');
    return null;
  }

  if (!appUrl) throw new Error('WEB_APP_URL is required (the public HTTPS URL of the Mini App).');
  const parsed = new URL(appUrl);
  if (parsed.protocol !== 'https:' && process.env.DEMO_MODE !== 'true') {
    throw new Error('WEB_APP_URL must use HTTPS in production.');
  }

  bot = new Bot(token);
  runStartupTask('read the bot username', async () => {
    const me = await bot.api.getMe();
    botUsername = me.username || botUsername;
    console.log('EARNVILO active Telegram bot: @'+botUsername+' (id '+me.id+').');
  });
  if (!adminTelegramId) console.warn('ADMIN_TELEGRAM_ID is not configured; admin notifications are disabled.');
  bot.catch((error) => console.error('Telegram bot error:', safeTelegramError(error)));
  // Account data and Mini App keyboards belong in a private chat only.
  const privateBot = bot.chatType('private');
  bot.callbackQuery(/^menu:(.+)$/, async (ctx, next) => {
    if (ctx.chat?.type === 'private') return next();
    await acknowledgeMenuCallback(ctx, { text: 'Открой EARNVILO в личном чате с ботом.', show_alert: true });
  });

  // All private commands must live in the private composer, ahead of its
  // catch-all reply. A parent-level /start was unreachable for private chats.
  registerChatCommand(privateBot,'start',async ctx=>{
    const match=/^ref_([a-f0-9]{12})$/i.exec(String(ctx.match||'').trim());
    const referralCode=match?match[1].toLowerCase():'';
    await ensureTelegramUser(db,ctx.from,referralCode);
    await sendWelcome(ctx,referralCode);
    runStartupTask('verify private chat Mini App menu',()=>configureAppMenu(ctx.api,ctx.chat.id));
  });
  bot.command('start',ctx=>ctx.reply('Открой EARNVILO в личном чате с ботом.'));

  registerChatCommand(privateBot,'menu',ctx=>ctx.reply('✦ EARNVILO · Главное меню',{reply_markup:dashboardKeyboard()}));
  registerChatCommand(privateBot,'advertise',ctx=>sendSection(ctx,'📣 EARNVILO · Рекламный кабинет\n\nСоздавай кампании: бюджет заданий и комиссия платформы 10%.','advertiser-section'));
  registerChatCommand(privateBot,'withdraw',ctx=>sendSection(ctx,'💳 EARNVILO · Вывод\n\nМинимальная сумма $5, комиссия 5%. Заявки проверяются вручную.','withdraw-section'));
  registerChatCommand(privateBot,'referrals',async ctx=>sendReferrals(ctx,db,await userByTelegramId(db,ctx.from.id)));
  registerChatCommand(privateBot,'wallet',ctx=>sendSection(ctx,'💳 EARNVILO · Кошелёк','balance-page'));
  registerChatCommand(privateBot,'hub',ctx=>sendSection(ctx,'✦ VILO HUB · Личный центр','menu'));
  registerChatCommand(privateBot,'support',ctx=>sendSection(ctx,'🎧 EARNVILO · Поддержка\n\nОтправь обращение и отслеживай ответ в приложении.','support'));
  registerChatCommand(privateBot,'balance', async (ctx) => ctx.reply(await balanceText(db, await userByTelegramId(db, ctx.from.id)), { reply_markup: dashboardKeyboard() }));
  registerChatCommand(privateBot,'tasks', async (ctx) => ctx.reply(await tasksText(db, await userByTelegramId(db, ctx.from.id)), { reply_markup: { inline_keyboard: [[{ text: 'Открыть задания', web_app: { url: appLink('tasks-section') } }], [{ text: '← Меню EARNVILO', callback_data: 'menu:home' }]] } }));
  registerChatCommand(privateBot,'stats', async (ctx) => ctx.reply(await statsText(db, await userByTelegramId(db, ctx.from.id)), { reply_markup: dashboardKeyboard() }));
  registerChatCommand(privateBot,'id', (ctx) => ctx.reply('Твой Telegram ID: ' + ctx.from.id));


  privateBot.callbackQuery(/^menu:(.+)$/, async (ctx) => {
    if (!await acknowledgeMenuCallback(ctx)) return;
    const action = ctx.match[1];
    const user = await userByTelegramId(db, ctx.from.id);
    if (action === 'balance') return ctx.reply(await balanceText(db, user), { reply_markup: dashboardKeyboard() });
    if (action === 'stats') return ctx.reply(await statsText(db, user), { reply_markup: dashboardKeyboard() });
    if (action === 'tasks') return ctx.reply(await tasksText(db, user), { reply_markup: { inline_keyboard: [[{ text: '🎯 Перейти к заданиям', web_app: { url: appLink('tasks-section') } }], [{ text: '← Меню EARNVILO', callback_data: 'menu:home' }]] } });
    if (action === 'referrals') return sendReferrals(ctx,db,user);
    if (action === 'advertiser') return ctx.reply('📣 EARNVILO · РЕКЛАМА\n\nВ приложении можно создать рекламную кампанию, указать тип задания, вознаграждение и количество выполнений. Кампания отправляется администратору на проверку.', { reply_markup: { inline_keyboard: [[{ text: '📣 Открыть кабинет рекламодателя', web_app: { url: appLink('advertiser-section') } }], [{ text: '← Меню EARNVILO', callback_data: 'menu:home' }]] } });
    if (action === 'withdraw') return ctx.reply('💳 EARNVILO · ВЫВОД\n\nЗдесь можно оформить заявку на вывод доступного баланса. Условия и доступные способы смотри в приложении.', { reply_markup: { inline_keyboard: [[{ text: '💸 Оформить вывод', web_app: { url: appLink('withdraw-section') } }], [{ text: '← Меню EARNVILO', callback_data: 'menu:home' }]] } });
    if (action === 'support') return ctx.reply('🎧 EARNVILO · ПОДДЕРЖКА\n\nНапиши нам, если возникла проблема. Открой форму обращения в приложении и следи за ответом.', { reply_markup: { inline_keyboard: [[{ text: '📝 Написать в поддержку', web_app: { url: appLink('support') } }], [{ text: '← Меню EARNVILO', callback_data: 'menu:home' }]] } });
    if (action === 'help') return ctx.reply(helpText(String(ctx.from.id)===adminTelegramId),{reply_markup:dashboardKeyboard()});
    if (action === 'home') return ctx.reply('Главное меню EARNVILO. Выбери нужное действие:', { reply_markup: dashboardKeyboard() });
  });

  registerChatCommand(privateBot,'channelpost', async (ctx) => {
    if (!adminTelegramId || String(ctx.from.id) !== adminTelegramId) {
      return ctx.reply('Эта команда доступна только администратору.');
    }
    const channelId = process.env.PROMO_CHANNEL_ID || '@NEON_EARN';
    const message = [
      '⚡ EARNVILO — Telegram-площадка с заданиями',
      '',
      '🎯 Пользователи могут просматривать доступные задания и отправлять подтверждения выполнения.',
      '📣 Рекламодатели могут создавать кампании и размещать задания после проверки.',
      '',
      'Начать: https://t.me/' + (botUsername || (await bot.api.getMe()).username),
      'Канал: https://t.me/' + channelId.replace(/^@/,''),
      '',
      'Вознаграждения начисляются после проверки. Рекламные пополнения и выводы обрабатываются по правилам приложения; выплаты отправляются вручную.'
    ].join('\n');
    try {
      await bot.api.sendMessage(channelId, message, { disable_web_page_preview: true });
      await ctx.reply('Публикация отправлена в ' + channelId + '.');
    } catch (error) {
      console.error('Could not publish EARNVILO channel post:', safeTelegramError(error));
      await ctx.reply('Не удалось опубликовать пост. Проверь, что бот — администратор канала и PROMO_CHANNEL_ID указан верно.');
    }
  });

  registerChatCommand(privateBot,'help',ctx=>ctx.reply(helpText(String(ctx.from.id)===adminTelegramId),{reply_markup:dashboardKeyboard()}));

  registerChatCommand(privateBot,'admin', async (ctx) => {
    if (!adminTelegramId || String(ctx.from.id) !== adminTelegramId) return ctx.reply('Эта команда доступна только администратору.');
    await ctx.reply('Панель администратора EARNVILO:', { reply_markup: { inline_keyboard: [[{ text: '🔐 Открыть админ-панель', web_app: { url: appUrl.replace(/\/$/, '') + '/admin' } }]] } });
  });

  privateBot.on('message',ctx=>ctx.reply('✦ EARNVILO\n\nЯ помогу открыть нужный раздел. Если хочешь задать вопрос администратору, создай обращение через «Поддержка».',{reply_markup:dashboardKeyboard()}));

  runStartupTask('configure EARNVILO bot identity and avatar',()=>configureBotIdentity(bot.api,uploadBotAvatar));
  runStartupTask('configure bot commands',async()=>{
    for(const language_code of ['', 'ru']){
      await bot.api.setMyCommands(PUBLIC_COMMANDS,{language_code});
      if(adminTelegramId)await bot.api.setMyCommands([...PUBLIC_COMMANDS,{command:'admin',description:'Панель администратора'},{command:'channelpost',description:'Публикация в канале'}],{language_code,scope:{type:'chat',chat_id:adminTelegramId}});
    }
  });
  runStartupTask('configure the Mini App menu button',()=>configureAppMenu(bot.api));
  if(adminTelegramId)runStartupTask('configure the administrator Mini App menu button',()=>configureAppMenu(bot.api,Number(adminTelegramId)));

  if (webhookSecret) {
    if (!app) throw new Error('Express app is required when Telegram webhook mode is enabled.');
    app.use('/telegram/webhook', webhookCallback(bot, 'express', { secretToken: webhookSecret }));
    const webhookUrl = appUrl.replace(/\/$/, '') + '/telegram/webhook';
    const configureWebhook = async (attempt = 1) => {
      try {
        await bot.api.setWebhook(webhookUrl, { secret_token: webhookSecret });
        console.log('Telegram bot webhook configured at ' + webhookUrl);
      } catch (error) {
        console.error('Could not configure Telegram webhook (attempt ' + attempt + '):', safeTelegramError(error));
        if (attempt < 6) {
          const delay = Math.min(30000, 3000 * (2 ** (attempt - 1)));
          console.warn('Retrying Telegram webhook setup in ' + Math.round(delay / 1000) + ' seconds.');
          setTimeout(() => configureWebhook(attempt + 1), delay).unref?.();
        } else {
          console.error('Telegram webhook setup failed after 6 attempts. Check BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET and outbound network access.');
        }
      }
    };
    configureWebhook();
  } else {
    bot.start({ onStart: (info) => console.log('Telegram bot polling as @' + info.username) })
      .catch((error) => console.error('Telegram bot polling stopped:', safeTelegramError(error)));
  }

  return bot;
}

export async function notifyAdmin(message) {
  if (!bot || !adminTelegramId) return;
  try { await bot.api.sendMessage(adminTelegramId, message, { disable_web_page_preview: true }); }
  catch (error) { console.error('Could not notify Telegram admin:', safeTelegramError(error)); }
}

export async function notifyUser(telegramId, message) {
  if (!bot || !telegramId) return;
  try { await bot.api.sendMessage(String(telegramId), message, { disable_web_page_preview: true }); }
  catch (error) { console.warn('Could not notify Telegram user:', String(telegramId), safeTelegramError(error)); }
}

export function stopTelegramBot() {
  if (bot) bot.stop();
}

