import { Bot, webhookCallback } from 'grammy';

const token = process.env.BOT_TOKEN || '';
const appUrl = process.env.WEB_APP_URL || (process.env.RENDER_EXTERNAL_HOSTNAME ? `https://${process.env.RENDER_EXTERNAL_HOSTNAME}` : '');
const adminTelegramId = process.env.ADMIN_TELEGRAM_ID || '';
const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET || '';

function safeTelegramError(error) {
  const message = error instanceof Error ? error.message : String(error);
  return token ? message.replaceAll(token, '[REDACTED]') : message;
}

let bot;
let botUsername = process.env.BOT_USERNAME || '';

export function getBotUsername() { return botUsername; }

function appLink(section = '', referralCode = '') {
  const base = appUrl.replace(/\/$/, '');
  const query = referralCode ? '?ref=' + encodeURIComponent(referralCode) : '';
  return base + query + (section ? (query ? '#' : '/#') + section : (query ? '' : '/'));
}

function dashboardKeyboard(referralCode = '') {
  return {
    inline_keyboard: [
      [{ text: '🚀 Открыть приложение', web_app: { url: appLink('', referralCode) } }],
      [
        { text: '💰 Мой баланс', callback_data: 'menu:balance' },
        { text: '📊 Моя статистика', callback_data: 'menu:stats' }
      ],
      [{ text: '🎯 Доступные задания', callback_data: 'menu:tasks' }],
      [
        { text: '👥 Пригласить друга', callback_data: 'menu:referrals' },
        { text: '📣 Рекламодателям', callback_data: 'menu:advertiser' }
      ],
      [
        { text: '💸 Вывод средств', callback_data: 'menu:withdraw' },
        { text: '🆘 Поддержка', callback_data: 'menu:support' }
      ],
      [{ text: 'ℹ️ Помощь и команды', callback_data: 'menu:help' }]
    ]
  };
}

function userByTelegramId(db, telegramId) {
  return db.prepare('SELECT * FROM users WHERE telegram_id=?').get(String(telegramId));
}
function balanceText(db, user) {
  if (!user) return 'Сначала нажми /start, чтобы зарегистрироваться в NEON EARN.';
  const pending = db.prepare("SELECT COALESCE(SUM(amount),0) AS n FROM withdrawals WHERE user_id=? AND status='pending'").get(user.id).n;
  const available = Math.max(0, Number((Number(user.balance || 0) - Number(pending || 0)).toFixed(2)));
  const earned = Number(db.prepare('SELECT COALESCE(SUM(amount),0) AS n FROM ledger WHERE user_id=? AND amount>0').get(user.id).n || 0);
  return [
    '💰 ТВОЙ БАЛАНС',
    '',
    'Доступно: $' + available.toFixed(2),
    'Всего заработано: $' + earned.toFixed(2),
    'В обработке на вывод: $' + Number(pending || 0).toFixed(2)
  ].join('\n');
}
function statsText(db, user) {
  if (!user) return 'Сначала нажми /start, чтобы зарегистрироваться в NEON EARN.';
  const completed = db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE user_id=? AND status='approved'").get(user.id).n;
  const pending = db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE user_id=? AND status='pending'").get(user.id).n;
  const rejected = db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE user_id=? AND status='rejected'").get(user.id).n;
  const invited = db.prepare('SELECT COUNT(*) AS n FROM users WHERE referred_by=?').get(user.id).n;
  return [
    '📊 ТВОЯ СТАТИСТИКА',
    '',
    '✅ Выполнено заданий: ' + completed,
    '⏳ На проверке: ' + pending,
    '❌ Отклонено: ' + rejected,
    '👥 Приглашено друзей: ' + invited
  ].join('\n');
}
function tasksText(db, user) {
  if (!user) return 'Сначала нажми /start, чтобы зарегистрироваться в NEON EARN.';
  const tasks = db.prepare(\`
    SELECT t.id,t.title,t.reward,t.url
    FROM tasks t
    LEFT JOIN submissions s ON s.task_id=t.id AND s.user_id=?
    LEFT JOIN advertiser_campaigns ac ON ac.id=t.campaign_id
    WHERE t.active=1 AND s.id IS NULL
      AND (t.campaign_id IS NULL OR (SELECT COUNT(*) FROM submissions sx WHERE sx.task_id=t.id AND sx.status IN ('pending','approved')) < ac.quantity)
    ORDER BY t.id DESC LIMIT 8
  \`).all(user.id);
  if (!tasks.length) return '🎯 Сейчас нет доступных заданий. Открой приложение позже — новые задания могут появиться.';
  return '🎯 ДОСТУПНЫЕ ЗАДАНИЯ\n\n' + tasks.map((t,i) => (i+1)+'. '+t.title+' — $'+Number(t.reward).toFixed(2)+(t.url?'\n'+t.url:'')).join('\n\n') + '\n\nЧтобы выполнить задание и отправить подтверждение, открой раздел «Задания».';
}

async function sendWelcome(ctx, referralCode = '') {
  const firstName = ctx.from.first_name || 'друг';
  const caption = `Привет, ${firstName}! 👋\n\nДобро пожаловать в NEON EARN — площадку с заданиями и вознаграждениями.\n\n🎯 Выполняй задания и отправляй подтверждения.\n📊 Следи за выполнением и своей статистикой.\n💰 Проверяй баланс и историю операций.\n\nВыбери нужный раздел ниже. Вознаграждения начисляются после проверки.`;
  const photoUrl = 'https://images.weserv.nl/?url=' + encodeURIComponent(appUrl.replace(/\/$/, '') + '/neon-earn-cover.svg') + '&w=1200&h=560&fit=cover&output=jpg';
  try {
    await ctx.replyWithPhoto(photoUrl, { caption, reply_markup: dashboardKeyboard(referralCode) });
  } catch (error) {
    console.error('Telegram welcome photo failed:', safeTelegramError(error));
    await ctx.reply(caption, { reply_markup: dashboardKeyboard(referralCode) });
  }
}

function sendSection(ctx, title, section) {
  return ctx.reply(title, { reply_markup: { inline_keyboard: [[{ text: 'Открыть раздел', web_app: { url: appLink(section) } }], [{ text: 'Главное меню', callback_data: 'menu:home' }]] } });
}

export function startTelegramBot(app, db) {
  if (!token) {
    if (process.env.DEMO_MODE === 'true') {
      console.warn('Telegram bot is disabled in demo mode: BOT_TOKEN is empty.');
      return null;
    }
    throw new Error('BOT_TOKEN is required to start the Telegram bot.');
  }

  if (!appUrl) throw new Error('WEB_APP_URL is required (the public HTTPS URL of the Mini App).');
  const parsed = new URL(appUrl);
  if (parsed.protocol !== 'https:' && process.env.DEMO_MODE !== 'true') {
    throw new Error('WEB_APP_URL must use HTTPS in production.');
  }

  bot = new Bot(token);
  bot.api.getMe().then((me) => { botUsername = me.username || botUsername; }).catch((error) => console.error('Could not read Telegram bot username:', safeTelegramError(error)));
  if (!adminTelegramId) console.warn('ADMIN_TELEGRAM_ID is not configured; admin notifications are disabled.');
  bot.catch((error) => console.error('Telegram bot error:', safeTelegramError(error)));

  bot.command('start', async (ctx) => {
    if (ctx.chat.type !== 'private') return ctx.reply('Открой NEON EARN в личном чате с ботом.');
    const match = /^ref_([a-f0-9]{12})$/i.exec(String(ctx.match || '').trim());
    await sendWelcome(ctx, match ? match[1].toLowerCase() : '');
  });

  bot.command('balance', (ctx) => ctx.reply(balanceText(db, userByTelegramId(db, ctx.from.id)), { reply_markup: dashboardKeyboard() }));
  bot.command('tasks', (ctx) => ctx.reply(tasksText(db, userByTelegramId(db, ctx.from.id)), { reply_markup: { inline_keyboard: [[{ text: 'Открыть задания', web_app: { url: appLink('tasks-section') } }], [{ text: 'Главное меню', callback_data: 'menu:home' }]] } }));
  bot.command('stats', (ctx) => ctx.reply(statsText(db, userByTelegramId(db, ctx.from.id)), { reply_markup: dashboardKeyboard() }));
  bot.command('id', (ctx) => ctx.reply('Твой Telegram ID: ' + ctx.from.id));


  bot.callbackQuery(/^menu:(.+)$/, async (ctx) => {
    const action = ctx.match[1];
    const user = userByTelegramId(db, ctx.from.id);
    await ctx.answerCallbackQuery();
    if (action === 'balance') return ctx.reply(balanceText(db, user), { reply_markup: dashboardKeyboard() });
    if (action === 'stats') return ctx.reply(statsText(db, user), { reply_markup: dashboardKeyboard() });
    if (action === 'tasks') return ctx.reply(tasksText(db, user), { reply_markup: { inline_keyboard: [[{ text: '🎯 Перейти к заданиям', web_app: { url: appLink('tasks-section') } }], [{ text: '⬅️ Главное меню', callback_data: 'menu:home' }]] } });
    if (action === 'referrals') {
      if (!user) return ctx.reply('Сначала нажми /start, чтобы зарегистрироваться.');
      const code = user.referral_code || '';
      const link = botUsername && code ? 'https://t.me/' + botUsername + '?start=ref_' + code : '';
      const invited = db.prepare('SELECT COUNT(*) AS n FROM users WHERE referred_by=?').get(user.id).n;
      return ctx.reply('👥 РЕФЕРАЛЬНАЯ ПРОГРАММА\\n\\nПриглашай друзей по своей ссылке. За подтверждённый депозит приглашённого начисляется реферальный бонус 3%.\\n\\nПриглашено: ' + invited + (link ? '\\n\\nТвоя ссылка: ' + link : '\\n\\nСсылка пока недоступна — попробуй позже.'), { reply_markup: { inline_keyboard: [[{ text: '📋 Скопировать ссылку', copy_text: { text: link || 'Ссылка пока недоступна' } }], [{ text: '⬅️ Главное меню', callback_data: 'menu:home' }]] } });
    }
    if (action === 'advertiser') return ctx.reply('📣 РАЗМЕЩЕНИЕ РЕКЛАМЫ\\n\\nВ приложении можно создать рекламную кампанию, указать тип задания, вознаграждение и количество выполнений. Кампания отправляется администратору на проверку.', { reply_markup: { inline_keyboard: [[{ text: '📣 Открыть кабинет рекламодателя', web_app: { url: appLink('advertiser-section') } }], [{ text: '⬅️ Главное меню', callback_data: 'menu:home' }]] } });
    if (action === 'withdraw') return ctx.reply('💸 ВЫВОД СРЕДСТВ\\n\\nЗдесь можно оформить заявку на вывод доступного баланса. Условия и доступные способы смотри в приложении.', { reply_markup: { inline_keyboard: [[{ text: '💸 Оформить вывод', web_app: { url: appLink('withdraw-section') } }], [{ text: '⬅️ Главное меню', callback_data: 'menu:home' }]] } });
    if (action === 'support') return ctx.reply('🆘 ПОДДЕРЖКА NEON EARN\\n\\nНапиши нам, если возникла проблема. Можно открыть форму обращения в приложении или написать администратору.', { reply_markup: { inline_keyboard: [[{ text: '📝 Написать в поддержку', web_app: { url: appLink('support-section') } }], [{ text: 'Связаться с администратором', url: 'https://t.me/AD9392' }], [{ text: '⬅️ Главное меню', callback_data: 'menu:home' }]] } });
    if (action === 'help') return ctx.reply('ℹ️ ПОМОЩЬ\\n\\n/start — главное меню\\n/balance — текущий баланс\\n/tasks — доступные задания\\n/stats — статистика\\n/id — твой Telegram ID\\n/help — помощь', { reply_markup: dashboardKeyboard() });
    if (action === 'home') return ctx.reply('Главное меню NEON EARN. Выбери нужное действие:', { reply_markup: dashboardKeyboard() });
  });

  bot.command('channelpost', async (ctx) => {
    if (!adminTelegramId || String(ctx.from.id) !== adminTelegramId) {
      return ctx.reply('Эта команда доступна только администратору.');
    }
    const channelId = process.env.PROMO_CHANNEL_ID || '@NEON_EARN';
    const message = [
      '⚡ NEON EARN — Telegram-площадка с заданиями',
      '',
      '🎯 Пользователи могут просматривать доступные задания и отправлять подтверждения выполнения.',
      '📣 Рекламодатели могут создавать кампании и размещать задания после проверки.',
      '',
      'Начать: https://t.me/NeonEarnOfficialBot',
      'Канал: https://t.me/NEON_EARN',
      '',
      'Важно: проект находится в тестовом режиме. Данные и балансы на текущем бесплатном сервере могут сбрасываться. Не отправляйте депозиты и не рассчитывайте на выплаты, пока работа постоянного хранения данных и выплат отдельно не подтверждена.'
    ].join('\\n');
    try {
      await bot.api.sendMessage(channelId, message, { disable_web_page_preview: true });
      await ctx.reply('Публикация отправлена в ' + channelId + '.');
    } catch (error) {
      console.error('Could not publish NEON EARN channel post:', safeTelegramError(error));
      await ctx.reply('Не удалось опубликовать пост. Проверь, что бот — администратор канала и PROMO_CHANNEL_ID указан верно.');
    }
  });

  bot.command('help', (ctx) => ctx.reply(
    'Команды NEON EARN:\n/start — главное меню\n/balance — мой баланс\n/tasks — задания и выполнение\n/stats — статистика\n/id — мой Telegram ID\n/help — помощь' +
    (adminTelegramId && String(ctx.from.id) === adminTelegramId ? '\n/admin — панель администратора' : ''),
    { reply_markup: dashboardKeyboard() }
  ));

  bot.command('admin', async (ctx) => {
    if (!adminTelegramId || String(ctx.from.id) !== adminTelegramId) return ctx.reply('Эта команда доступна только администратору.');
    await ctx.reply('Панель администратора NEON EARN:', { reply_markup: { inline_keyboard: [[{ text: '🔐 Открыть админ-панель', web_app: { url: appUrl.replace(/\/$/, '') + '/admin' } }]] } });
  });

  bot.api.setMyCommands([
    { command: 'start', description: 'Главное меню NEON EARN' },
    { command: 'balance', description: 'Мой баланс' },
    { command: 'tasks', description: 'Задания и выполнение' },
    { command: 'stats', description: 'Моя статистика' },
    { command: 'help', description: 'Помощь' },
    { command: 'id', description: 'Показать мой Telegram ID' },
    { command: 'channelpost', description: 'Опубликовать объявление в канале (админ)' }
  ]).catch((error) => console.error('Could not configure Telegram bot commands:', safeTelegramError(error)));

  bot.api.setChatMenuButton({
    menu_button: { type: 'web_app', text: 'Открыть приложение', web_app: { url: appUrl } }
  }).catch((error) => console.error('Could not configure Telegram Mini App menu button:', safeTelegramError(error)));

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
 + available.toFixed(2) + '\\nВсего заработано: 

async function sendWelcome(ctx, referralCode = '') {
  const firstName = ctx.from.first_name || 'друг';
  const caption = `Привет, ${firstName}! 👋\n\nДобро пожаловать в NEON EARN — площадку с заданиями и вознаграждениями.\n\n🎯 Выполняй задания и отправляй подтверждения.\n📊 Следи за выполнением и своей статистикой.\n💰 Проверяй баланс и историю операций.\n\nВыбери нужный раздел ниже. Вознаграждения начисляются после проверки.`;
  const photoUrl = 'https://images.weserv.nl/?url=' + encodeURIComponent(appUrl.replace(/\/$/, '') + '/neon-earn-cover.svg') + '&w=1200&h=560&fit=cover&output=jpg';
  try {
    await ctx.replyWithPhoto(photoUrl, { caption, reply_markup: dashboardKeyboard(referralCode) });
  } catch (error) {
    console.error('Telegram welcome photo failed:', safeTelegramError(error));
    await ctx.reply(caption, { reply_markup: dashboardKeyboard(referralCode) });
  }
}

function sendSection(ctx, title, section) {
  return ctx.reply(title, { reply_markup: { inline_keyboard: [[{ text: 'Открыть раздел', web_app: { url: appLink(section) } }], [{ text: 'Главное меню', web_app: { url: appLink() } }]] } });
}

export function startTelegramBot(app) {
  if (!token) {
    if (process.env.DEMO_MODE === 'true') {
      console.warn('Telegram bot is disabled in demo mode: BOT_TOKEN is empty.');
      return null;
    }
    throw new Error('BOT_TOKEN is required to start the Telegram bot.');
  }

  if (!appUrl) throw new Error('WEB_APP_URL is required (the public HTTPS URL of the Mini App).');
  const parsed = new URL(appUrl);
  if (parsed.protocol !== 'https:' && process.env.DEMO_MODE !== 'true') {
    throw new Error('WEB_APP_URL must use HTTPS in production.');
  }

  bot = new Bot(token);
  bot.api.getMe().then((me) => { botUsername = me.username || botUsername; }).catch((error) => console.error('Could not read Telegram bot username:', safeTelegramError(error)));
  if (!adminTelegramId) console.warn('ADMIN_TELEGRAM_ID is not configured; admin notifications are disabled.');
  bot.catch((error) => console.error('Telegram bot error:', safeTelegramError(error)));

  bot.command('start', async (ctx) => {
    if (ctx.chat.type !== 'private') return ctx.reply('Открой NEON EARN в личном чате с ботом.');
    const match = /^ref_([a-f0-9]{12})$/i.exec(String(ctx.match || '').trim());
    await sendWelcome(ctx, match ? match[1].toLowerCase() : '');
  });

  bot.command('balance', (ctx) => sendSection(ctx, '💰 Твой баланс и доступная сумма находятся в личном кабинете.', 'home'));
  bot.command('tasks', (ctx) => sendSection(ctx, '🎯 Здесь можно посмотреть задания, статусы выполнения и отправить подтверждение.', 'tasks-section'));
  bot.command('stats', (ctx) => sendSection(ctx, '📊 Здесь отображаются выполненные задания, заявки и история операций.', 'history-section'));
  bot.command('id', (ctx) => ctx.reply('Твой Telegram ID: ' + ctx.from.id));

  bot.command('channelpost', async (ctx) => {
    if (!adminTelegramId || String(ctx.from.id) !== adminTelegramId) {
      return ctx.reply('Эта команда доступна только администратору.');
    }
    const channelId = process.env.PROMO_CHANNEL_ID || '@NEON_EARN';
    const message = [
      '⚡ NEON EARN — Telegram-площадка с заданиями',
      '',
      '🎯 Пользователи могут просматривать доступные задания и отправлять подтверждения выполнения.',
      '📣 Рекламодатели могут создавать кампании и размещать задания после проверки.',
      '',
      'Начать: https://t.me/NeonEarnOfficialBot',
      'Канал: https://t.me/NEON_EARN',
      '',
      'Важно: проект находится в тестовом режиме. Данные и балансы на текущем бесплатном сервере могут сбрасываться. Не отправляйте депозиты и не рассчитывайте на выплаты, пока работа постоянного хранения данных и выплат отдельно не подтверждена.'
    ].join('\\n');
    try {
      await bot.api.sendMessage(channelId, message, { disable_web_page_preview: true });
      await ctx.reply('Публикация отправлена в ' + channelId + '.');
    } catch (error) {
      console.error('Could not publish NEON EARN channel post:', safeTelegramError(error));
      await ctx.reply('Не удалось опубликовать пост. Проверь, что бот — администратор канала и PROMO_CHANNEL_ID указан верно.');
    }
  });

  bot.command('help', (ctx) => ctx.reply(
    'Команды NEON EARN:\n/start — главное меню\n/balance — мой баланс\n/tasks — задания и выполнение\n/stats — статистика\n/id — мой Telegram ID\n/help — помощь' +
    (adminTelegramId && String(ctx.from.id) === adminTelegramId ? '\n/admin — панель администратора' : ''),
    { reply_markup: dashboardKeyboard() }
  ));

  bot.command('admin', async (ctx) => {
    if (!adminTelegramId || String(ctx.from.id) !== adminTelegramId) return ctx.reply('Эта команда доступна только администратору.');
    await ctx.reply('Панель администратора NEON EARN:', { reply_markup: { inline_keyboard: [[{ text: '🔐 Открыть админ-панель', web_app: { url: appUrl.replace(/\/$/, '') + '/admin' } }]] } });
  });

  bot.api.setMyCommands([
    { command: 'start', description: 'Главное меню NEON EARN' },
    { command: 'balance', description: 'Мой баланс' },
    { command: 'tasks', description: 'Задания и выполнение' },
    { command: 'stats', description: 'Моя статистика' },
    { command: 'help', description: 'Помощь' },
    { command: 'id', description: 'Показать мой Telegram ID' },
    { command: 'channelpost', description: 'Опубликовать объявление в канале (админ)' }
  ]).catch((error) => console.error('Could not configure Telegram bot commands:', safeTelegramError(error)));

  bot.api.setChatMenuButton({
    menu_button: { type: 'web_app', text: 'Открыть приложение', web_app: { url: appUrl } }
  }).catch((error) => console.error('Could not configure Telegram Mini App menu button:', safeTelegramError(error)));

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
 + earned.toFixed(2) + '\\nВ обработке на вывод: 

async function sendWelcome(ctx, referralCode = '') {
  const firstName = ctx.from.first_name || 'друг';
  const caption = `Привет, ${firstName}! 👋\n\nДобро пожаловать в NEON EARN — площадку с заданиями и вознаграждениями.\n\n🎯 Выполняй задания и отправляй подтверждения.\n📊 Следи за выполнением и своей статистикой.\n💰 Проверяй баланс и историю операций.\n\nВыбери нужный раздел ниже. Вознаграждения начисляются после проверки.`;
  const photoUrl = 'https://images.weserv.nl/?url=' + encodeURIComponent(appUrl.replace(/\/$/, '') + '/neon-earn-cover.svg') + '&w=1200&h=560&fit=cover&output=jpg';
  try {
    await ctx.replyWithPhoto(photoUrl, { caption, reply_markup: dashboardKeyboard(referralCode) });
  } catch (error) {
    console.error('Telegram welcome photo failed:', safeTelegramError(error));
    await ctx.reply(caption, { reply_markup: dashboardKeyboard(referralCode) });
  }
}

function sendSection(ctx, title, section) {
  return ctx.reply(title, { reply_markup: { inline_keyboard: [[{ text: 'Открыть раздел', web_app: { url: appLink(section) } }], [{ text: 'Главное меню', web_app: { url: appLink() } }]] } });
}

export function startTelegramBot(app) {
  if (!token) {
    if (process.env.DEMO_MODE === 'true') {
      console.warn('Telegram bot is disabled in demo mode: BOT_TOKEN is empty.');
      return null;
    }
    throw new Error('BOT_TOKEN is required to start the Telegram bot.');
  }

  if (!appUrl) throw new Error('WEB_APP_URL is required (the public HTTPS URL of the Mini App).');
  const parsed = new URL(appUrl);
  if (parsed.protocol !== 'https:' && process.env.DEMO_MODE !== 'true') {
    throw new Error('WEB_APP_URL must use HTTPS in production.');
  }

  bot = new Bot(token);
  bot.api.getMe().then((me) => { botUsername = me.username || botUsername; }).catch((error) => console.error('Could not read Telegram bot username:', safeTelegramError(error)));
  if (!adminTelegramId) console.warn('ADMIN_TELEGRAM_ID is not configured; admin notifications are disabled.');
  bot.catch((error) => console.error('Telegram bot error:', safeTelegramError(error)));

  bot.command('start', async (ctx) => {
    if (ctx.chat.type !== 'private') return ctx.reply('Открой NEON EARN в личном чате с ботом.');
    const match = /^ref_([a-f0-9]{12})$/i.exec(String(ctx.match || '').trim());
    await sendWelcome(ctx, match ? match[1].toLowerCase() : '');
  });

  bot.command('balance', (ctx) => sendSection(ctx, '💰 Твой баланс и доступная сумма находятся в личном кабинете.', 'home'));
  bot.command('tasks', (ctx) => sendSection(ctx, '🎯 Здесь можно посмотреть задания, статусы выполнения и отправить подтверждение.', 'tasks-section'));
  bot.command('stats', (ctx) => sendSection(ctx, '📊 Здесь отображаются выполненные задания, заявки и история операций.', 'history-section'));
  bot.command('id', (ctx) => ctx.reply('Твой Telegram ID: ' + ctx.from.id));

  bot.command('channelpost', async (ctx) => {
    if (!adminTelegramId || String(ctx.from.id) !== adminTelegramId) {
      return ctx.reply('Эта команда доступна только администратору.');
    }
    const channelId = process.env.PROMO_CHANNEL_ID || '@NEON_EARN';
    const message = [
      '⚡ NEON EARN — Telegram-площадка с заданиями',
      '',
      '🎯 Пользователи могут просматривать доступные задания и отправлять подтверждения выполнения.',
      '📣 Рекламодатели могут создавать кампании и размещать задания после проверки.',
      '',
      'Начать: https://t.me/NeonEarnOfficialBot',
      'Канал: https://t.me/NEON_EARN',
      '',
      'Важно: проект находится в тестовом режиме. Данные и балансы на текущем бесплатном сервере могут сбрасываться. Не отправляйте депозиты и не рассчитывайте на выплаты, пока работа постоянного хранения данных и выплат отдельно не подтверждена.'
    ].join('\\n');
    try {
      await bot.api.sendMessage(channelId, message, { disable_web_page_preview: true });
      await ctx.reply('Публикация отправлена в ' + channelId + '.');
    } catch (error) {
      console.error('Could not publish NEON EARN channel post:', safeTelegramError(error));
      await ctx.reply('Не удалось опубликовать пост. Проверь, что бот — администратор канала и PROMO_CHANNEL_ID указан верно.');
    }
  });

  bot.command('help', (ctx) => ctx.reply(
    'Команды NEON EARN:\n/start — главное меню\n/balance — мой баланс\n/tasks — задания и выполнение\n/stats — статистика\n/id — мой Telegram ID\n/help — помощь' +
    (adminTelegramId && String(ctx.from.id) === adminTelegramId ? '\n/admin — панель администратора' : ''),
    { reply_markup: dashboardKeyboard() }
  ));

  bot.command('admin', async (ctx) => {
    if (!adminTelegramId || String(ctx.from.id) !== adminTelegramId) return ctx.reply('Эта команда доступна только администратору.');
    await ctx.reply('Панель администратора NEON EARN:', { reply_markup: { inline_keyboard: [[{ text: '🔐 Открыть админ-панель', web_app: { url: appUrl.replace(/\/$/, '') + '/admin' } }]] } });
  });

  bot.api.setMyCommands([
    { command: 'start', description: 'Главное меню NEON EARN' },
    { command: 'balance', description: 'Мой баланс' },
    { command: 'tasks', description: 'Задания и выполнение' },
    { command: 'stats', description: 'Моя статистика' },
    { command: 'help', description: 'Помощь' },
    { command: 'id', description: 'Показать мой Telegram ID' },
    { command: 'channelpost', description: 'Опубликовать объявление в канале (админ)' }
  ]).catch((error) => console.error('Could not configure Telegram bot commands:', safeTelegramError(error)));

  bot.api.setChatMenuButton({
    menu_button: { type: 'web_app', text: 'Открыть приложение', web_app: { url: appUrl } }
  }).catch((error) => console.error('Could not configure Telegram Mini App menu button:', safeTelegramError(error)));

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
 + Number(pending || 0).toFixed(2);
}
function statsText(db, user) {
  if (!user) return 'Сначала нажми /start, чтобы зарегистрироваться в NEON EARN.';
  const completed = db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE user_id=? AND status='approved'").get(user.id).n;
  const pending = db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE user_id=? AND status='pending'").get(user.id).n;
  const rejected = db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE user_id=? AND status='rejected'").get(user.id).n;
  const invited = db.prepare('SELECT COUNT(*) AS n FROM users WHERE referred_by=?').get(user.id).n;
  return '📊 ТВОЯ СТАТИСТИКА\\n\\n✅ Выполнено заданий: ' + completed + '\\n⏳ На проверке: ' + pending + '\\n❌ Отклонено: ' + rejected + '\\n👥 Приглашено друзей: ' + invited;
}
function tasksText(db, user) {
  if (!user) return 'Сначала нажми /start, чтобы зарегистрироваться в NEON EARN.';
  const tasks = db.prepare(`
    SELECT t.id,t.title,t.reward,t.url
    FROM tasks t
    LEFT JOIN submissions s ON s.task_id=t.id AND s.user_id=?
    LEFT JOIN advertiser_campaigns ac ON ac.id=t.campaign_id
    WHERE t.active=1 AND s.id IS NULL
      AND (t.campaign_id IS NULL OR (SELECT COUNT(*) FROM submissions sx WHERE sx.task_id=t.id AND sx.status IN ('pending','approved')) < ac.quantity)
    ORDER BY t.id DESC LIMIT 8
  `).all(user.id);
  if (!tasks.length) return '🎯 Сейчас нет доступных заданий. Открой приложение позже — новые задания могут появиться.';
  return '🎯 ДОСТУПНЫЕ ЗАДАНИЯ\\n\\n' + tasks.map((t,i) => (i+1)+'. '+t.title+' — 

async function sendWelcome(ctx, referralCode = '') {
  const firstName = ctx.from.first_name || 'друг';
  const caption = `Привет, ${firstName}! 👋\n\nДобро пожаловать в NEON EARN — площадку с заданиями и вознаграждениями.\n\n🎯 Выполняй задания и отправляй подтверждения.\n📊 Следи за выполнением и своей статистикой.\n💰 Проверяй баланс и историю операций.\n\nВыбери нужный раздел ниже. Вознаграждения начисляются после проверки.`;
  const photoUrl = 'https://images.weserv.nl/?url=' + encodeURIComponent(appUrl.replace(/\/$/, '') + '/neon-earn-cover.svg') + '&w=1200&h=560&fit=cover&output=jpg';
  try {
    await ctx.replyWithPhoto(photoUrl, { caption, reply_markup: dashboardKeyboard(referralCode) });
  } catch (error) {
    console.error('Telegram welcome photo failed:', safeTelegramError(error));
    await ctx.reply(caption, { reply_markup: dashboardKeyboard(referralCode) });
  }
}

function sendSection(ctx, title, section) {
  return ctx.reply(title, { reply_markup: { inline_keyboard: [[{ text: 'Открыть раздел', web_app: { url: appLink(section) } }], [{ text: 'Главное меню', web_app: { url: appLink() } }]] } });
}

export function startTelegramBot(app) {
  if (!token) {
    if (process.env.DEMO_MODE === 'true') {
      console.warn('Telegram bot is disabled in demo mode: BOT_TOKEN is empty.');
      return null;
    }
    throw new Error('BOT_TOKEN is required to start the Telegram bot.');
  }

  if (!appUrl) throw new Error('WEB_APP_URL is required (the public HTTPS URL of the Mini App).');
  const parsed = new URL(appUrl);
  if (parsed.protocol !== 'https:' && process.env.DEMO_MODE !== 'true') {
    throw new Error('WEB_APP_URL must use HTTPS in production.');
  }

  bot = new Bot(token);
  bot.api.getMe().then((me) => { botUsername = me.username || botUsername; }).catch((error) => console.error('Could not read Telegram bot username:', safeTelegramError(error)));
  if (!adminTelegramId) console.warn('ADMIN_TELEGRAM_ID is not configured; admin notifications are disabled.');
  bot.catch((error) => console.error('Telegram bot error:', safeTelegramError(error)));

  bot.command('start', async (ctx) => {
    if (ctx.chat.type !== 'private') return ctx.reply('Открой NEON EARN в личном чате с ботом.');
    const match = /^ref_([a-f0-9]{12})$/i.exec(String(ctx.match || '').trim());
    await sendWelcome(ctx, match ? match[1].toLowerCase() : '');
  });

  bot.command('balance', (ctx) => sendSection(ctx, '💰 Твой баланс и доступная сумма находятся в личном кабинете.', 'home'));
  bot.command('tasks', (ctx) => sendSection(ctx, '🎯 Здесь можно посмотреть задания, статусы выполнения и отправить подтверждение.', 'tasks-section'));
  bot.command('stats', (ctx) => sendSection(ctx, '📊 Здесь отображаются выполненные задания, заявки и история операций.', 'history-section'));
  bot.command('id', (ctx) => ctx.reply('Твой Telegram ID: ' + ctx.from.id));

  bot.command('channelpost', async (ctx) => {
    if (!adminTelegramId || String(ctx.from.id) !== adminTelegramId) {
      return ctx.reply('Эта команда доступна только администратору.');
    }
    const channelId = process.env.PROMO_CHANNEL_ID || '@NEON_EARN';
    const message = [
      '⚡ NEON EARN — Telegram-площадка с заданиями',
      '',
      '🎯 Пользователи могут просматривать доступные задания и отправлять подтверждения выполнения.',
      '📣 Рекламодатели могут создавать кампании и размещать задания после проверки.',
      '',
      'Начать: https://t.me/NeonEarnOfficialBot',
      'Канал: https://t.me/NEON_EARN',
      '',
      'Важно: проект находится в тестовом режиме. Данные и балансы на текущем бесплатном сервере могут сбрасываться. Не отправляйте депозиты и не рассчитывайте на выплаты, пока работа постоянного хранения данных и выплат отдельно не подтверждена.'
    ].join('\\n');
    try {
      await bot.api.sendMessage(channelId, message, { disable_web_page_preview: true });
      await ctx.reply('Публикация отправлена в ' + channelId + '.');
    } catch (error) {
      console.error('Could not publish NEON EARN channel post:', safeTelegramError(error));
      await ctx.reply('Не удалось опубликовать пост. Проверь, что бот — администратор канала и PROMO_CHANNEL_ID указан верно.');
    }
  });

  bot.command('help', (ctx) => ctx.reply(
    'Команды NEON EARN:\n/start — главное меню\n/balance — мой баланс\n/tasks — задания и выполнение\n/stats — статистика\n/id — мой Telegram ID\n/help — помощь' +
    (adminTelegramId && String(ctx.from.id) === adminTelegramId ? '\n/admin — панель администратора' : ''),
    { reply_markup: dashboardKeyboard() }
  ));

  bot.command('admin', async (ctx) => {
    if (!adminTelegramId || String(ctx.from.id) !== adminTelegramId) return ctx.reply('Эта команда доступна только администратору.');
    await ctx.reply('Панель администратора NEON EARN:', { reply_markup: { inline_keyboard: [[{ text: '🔐 Открыть админ-панель', web_app: { url: appUrl.replace(/\/$/, '') + '/admin' } }]] } });
  });

  bot.api.setMyCommands([
    { command: 'start', description: 'Главное меню NEON EARN' },
    { command: 'balance', description: 'Мой баланс' },
    { command: 'tasks', description: 'Задания и выполнение' },
    { command: 'stats', description: 'Моя статистика' },
    { command: 'help', description: 'Помощь' },
    { command: 'id', description: 'Показать мой Telegram ID' },
    { command: 'channelpost', description: 'Опубликовать объявление в канале (админ)' }
  ]).catch((error) => console.error('Could not configure Telegram bot commands:', safeTelegramError(error)));

  bot.api.setChatMenuButton({
    menu_button: { type: 'web_app', text: 'Открыть приложение', web_app: { url: appUrl } }
  }).catch((error) => console.error('Could not configure Telegram Mini App menu button:', safeTelegramError(error)));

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
+Number(t.reward).toFixed(2)+(t.url?'\\n'+t.url:'')).join('\\n\\n') + '\\n\\nЧтобы выполнить задание и отправить подтверждение, открой раздел «Задания».';
}

async function sendWelcome(ctx, referralCode = '') {
  const firstName = ctx.from.first_name || 'друг';
  const caption = `Привет, ${firstName}! 👋\n\nДобро пожаловать в NEON EARN — площадку с заданиями и вознаграждениями.\n\n🎯 Выполняй задания и отправляй подтверждения.\n📊 Следи за выполнением и своей статистикой.\n💰 Проверяй баланс и историю операций.\n\nВыбери нужный раздел ниже. Вознаграждения начисляются после проверки.`;
  const photoUrl = 'https://images.weserv.nl/?url=' + encodeURIComponent(appUrl.replace(/\/$/, '') + '/neon-earn-cover.svg') + '&w=1200&h=560&fit=cover&output=jpg';
  try {
    await ctx.replyWithPhoto(photoUrl, { caption, reply_markup: dashboardKeyboard(referralCode) });
  } catch (error) {
    console.error('Telegram welcome photo failed:', safeTelegramError(error));
    await ctx.reply(caption, { reply_markup: dashboardKeyboard(referralCode) });
  }
}

function sendSection(ctx, title, section) {
  return ctx.reply(title, { reply_markup: { inline_keyboard: [[{ text: 'Открыть раздел', web_app: { url: appLink(section) } }], [{ text: 'Главное меню', web_app: { url: appLink() } }]] } });
}

export function startTelegramBot(app) {
  if (!token) {
    if (process.env.DEMO_MODE === 'true') {
      console.warn('Telegram bot is disabled in demo mode: BOT_TOKEN is empty.');
      return null;
    }
    throw new Error('BOT_TOKEN is required to start the Telegram bot.');
  }

  if (!appUrl) throw new Error('WEB_APP_URL is required (the public HTTPS URL of the Mini App).');
  const parsed = new URL(appUrl);
  if (parsed.protocol !== 'https:' && process.env.DEMO_MODE !== 'true') {
    throw new Error('WEB_APP_URL must use HTTPS in production.');
  }

  bot = new Bot(token);
  bot.api.getMe().then((me) => { botUsername = me.username || botUsername; }).catch((error) => console.error('Could not read Telegram bot username:', safeTelegramError(error)));
  if (!adminTelegramId) console.warn('ADMIN_TELEGRAM_ID is not configured; admin notifications are disabled.');
  bot.catch((error) => console.error('Telegram bot error:', safeTelegramError(error)));

  bot.command('start', async (ctx) => {
    if (ctx.chat.type !== 'private') return ctx.reply('Открой NEON EARN в личном чате с ботом.');
    const match = /^ref_([a-f0-9]{12})$/i.exec(String(ctx.match || '').trim());
    await sendWelcome(ctx, match ? match[1].toLowerCase() : '');
  });

  bot.command('balance', (ctx) => sendSection(ctx, '💰 Твой баланс и доступная сумма находятся в личном кабинете.', 'home'));
  bot.command('tasks', (ctx) => sendSection(ctx, '🎯 Здесь можно посмотреть задания, статусы выполнения и отправить подтверждение.', 'tasks-section'));
  bot.command('stats', (ctx) => sendSection(ctx, '📊 Здесь отображаются выполненные задания, заявки и история операций.', 'history-section'));
  bot.command('id', (ctx) => ctx.reply('Твой Telegram ID: ' + ctx.from.id));

  bot.command('channelpost', async (ctx) => {
    if (!adminTelegramId || String(ctx.from.id) !== adminTelegramId) {
      return ctx.reply('Эта команда доступна только администратору.');
    }
    const channelId = process.env.PROMO_CHANNEL_ID || '@NEON_EARN';
    const message = [
      '⚡ NEON EARN — Telegram-площадка с заданиями',
      '',
      '🎯 Пользователи могут просматривать доступные задания и отправлять подтверждения выполнения.',
      '📣 Рекламодатели могут создавать кампании и размещать задания после проверки.',
      '',
      'Начать: https://t.me/NeonEarnOfficialBot',
      'Канал: https://t.me/NEON_EARN',
      '',
      'Важно: проект находится в тестовом режиме. Данные и балансы на текущем бесплатном сервере могут сбрасываться. Не отправляйте депозиты и не рассчитывайте на выплаты, пока работа постоянного хранения данных и выплат отдельно не подтверждена.'
    ].join('\\n');
    try {
      await bot.api.sendMessage(channelId, message, { disable_web_page_preview: true });
      await ctx.reply('Публикация отправлена в ' + channelId + '.');
    } catch (error) {
      console.error('Could not publish NEON EARN channel post:', safeTelegramError(error));
      await ctx.reply('Не удалось опубликовать пост. Проверь, что бот — администратор канала и PROMO_CHANNEL_ID указан верно.');
    }
  });

  bot.command('help', (ctx) => ctx.reply(
    'Команды NEON EARN:\n/start — главное меню\n/balance — мой баланс\n/tasks — задания и выполнение\n/stats — статистика\n/id — мой Telegram ID\n/help — помощь' +
    (adminTelegramId && String(ctx.from.id) === adminTelegramId ? '\n/admin — панель администратора' : ''),
    { reply_markup: dashboardKeyboard() }
  ));

  bot.command('admin', async (ctx) => {
    if (!adminTelegramId || String(ctx.from.id) !== adminTelegramId) return ctx.reply('Эта команда доступна только администратору.');
    await ctx.reply('Панель администратора NEON EARN:', { reply_markup: { inline_keyboard: [[{ text: '🔐 Открыть админ-панель', web_app: { url: appUrl.replace(/\/$/, '') + '/admin' } }]] } });
  });

  bot.api.setMyCommands([
    { command: 'start', description: 'Главное меню NEON EARN' },
    { command: 'balance', description: 'Мой баланс' },
    { command: 'tasks', description: 'Задания и выполнение' },
    { command: 'stats', description: 'Моя статистика' },
    { command: 'help', description: 'Помощь' },
    { command: 'id', description: 'Показать мой Telegram ID' },
    { command: 'channelpost', description: 'Опубликовать объявление в канале (админ)' }
  ]).catch((error) => console.error('Could not configure Telegram bot commands:', safeTelegramError(error)));

  bot.api.setChatMenuButton({
    menu_button: { type: 'web_app', text: 'Открыть приложение', web_app: { url: appUrl } }
  }).catch((error) => console.error('Could not configure Telegram Mini App menu button:', safeTelegramError(error)));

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
