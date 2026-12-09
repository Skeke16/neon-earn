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

function webAppKeyboard() {
  return { inline_keyboard: [[{ text: 'Открыть NEON EARN', web_app: { url: appUrl } }]] };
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
  bot.catch((error) => console.error('Telegram bot error:', safeTelegramError(error)));

  bot.command('start', async (ctx) => {
    if (ctx.chat.type !== 'private') {
      return ctx.reply('Открой NEON EARN в личном чате с ботом.');
    }
    const firstName = ctx.from.first_name || 'друг';
    await ctx.reply(
      `Привет, ${firstName}! 👋\\n\\nДобро пожаловать в NEON EARN — твою площадку с заданиями и вознаграждениями.\\n\\n✦ Выбирай задания и выполняй их.\\n✓ Отправляй подтверждения на проверку.\\n↗ Следи за балансом и заявками на вывод.\\n\\nНажми кнопку ниже, чтобы открыть приложение. Вознаграждения начисляются после проверки.`,
      { reply_markup: webAppKeyboard() }
    );
  });

  bot.command('id', (ctx) => ctx.reply('Твой Telegram ID: ' + ctx.from.id));

  bot.command('help', (ctx) => ctx.reply(
    'Команды NEON EARN:\n/start — открыть приложение\n/help — помощь' +
    (adminTelegramId && String(ctx.from.id) === adminTelegramId ? '\n/admin — открыть панель администратора' : '')
  ));

  bot.command('admin', async (ctx) => {
    if (!adminTelegramId || String(ctx.from.id) !== adminTelegramId) {
      return ctx.reply('Эта команда доступна только администратору.');
    }
    await ctx.reply('Панель администратора: ' + appUrl.replace(/\/$/, '') + '/admin');
  });

  bot.api.setMyCommands([
    { command: 'start', description: 'Открыть NEON EARN' },
    { command: 'help', description: 'Помощь' },
    { command: 'id', description: 'Показать мой Telegram ID' }
  ]).catch((error) => console.error('Could not configure Telegram bot commands:', safeTelegramError(error)));

  bot.api.setChatMenuButton({
    menu_button: {
      type: 'web_app',
      text: 'Открыть приложение',
      web_app: { url: appUrl }
    }
  }).catch((error) => console.error('Could not configure Telegram Mini App menu button:', safeTelegramError(error)));

  if (webhookSecret) {
    if (!app) throw new Error('Express app is required when Telegram webhook mode is enabled.');
    app.use('/telegram/webhook', webhookCallback(bot, 'express', { secretToken: webhookSecret }));
    const webhookUrl = appUrl.replace(/\/$/, '') + '/telegram/webhook';
    bot.api.setWebhook(webhookUrl, { secret_token: webhookSecret })
      .then(() => console.log('Telegram bot webhook configured at ' + webhookUrl))
      .catch((error) => {
        console.error('Could not configure Telegram webhook:', safeTelegramError(error));
        console.warn('Falling back to Telegram long polling.');
        bot.start({
          onStart: (info) => console.log('Telegram bot polling as @' + info.username)
        }).catch((pollError) => console.error('Telegram bot polling stopped:', safeTelegramError(pollError)));
      });
  } else {
    bot.start({
      onStart: (info) => console.log('Telegram bot polling as @' + info.username)
    }).catch((error) => console.error('Telegram bot polling stopped:', safeTelegramError(error)));
  }

  return bot;
}

export async function notifyAdmin(message) {
  if (!bot || !adminTelegramId) return;
  try {
    await bot.api.sendMessage(adminTelegramId, message, { disable_web_page_preview: true });
  } catch (error) {
    console.error('Could not notify Telegram admin:', error);
  }
}

export async function notifyUser(telegramId, message) {
  if (!bot || !telegramId) return;
  try {
    await bot.api.sendMessage(String(telegramId), message, { disable_web_page_preview: true });
  } catch (error) {
    // Users must start the bot before it can message them.
    console.warn('Could not notify Telegram user:', String(telegramId), safeTelegramError(error));
  }
}

export function stopTelegramBot() {
  if (bot) bot.stop();
}
