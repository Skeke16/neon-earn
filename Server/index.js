import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import rateLimit from 'express-rate-limit';
import { startTelegramBot, notifyAdmin, notifyUser, stopTelegramBot, getBotUsername } from './bot.js';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '..', 'public');
const databasePath = process.env.DATABASE_PATH || (process.env.RENDER ? '/tmp/neon-earn.sqlite' : path.join(__dirname, 'neon-earn.sqlite'));
const PORT = Number(process.env.PORT || 3001);
const DEMO_MODE = process.env.DEMO_MODE === 'true';
const allowedOrigins = (process.env.WEB_ORIGIN || '').split(',').map((value) => value.trim()).filter(Boolean);
const webAppUrl = process.env.WEB_APP_URL || (process.env.RENDER_EXTERNAL_HOSTNAME ? `https://${process.env.RENDER_EXTERNAL_HOSTNAME}` : '');

if (!DEMO_MODE) {
  if (!process.env.BOT_TOKEN) throw new Error('Для работы в рабочем режиме требуется токен Telegram-бота.');
  if (!process.env.ADMIN_KEY || process.env.ADMIN_KEY.length < 32) throw new Error('Секретный ключ администратора должен содержать не менее 32 символов.');
  if (!webAppUrl) throw new Error('Не указан адрес мини-приложения.');
  if (!process.env.DATABASE_PATH) throw new Error('Не указан путь к базе данных.');
}

app.set('trust proxy', 1);
app.use(cors({
  origin(origin, callback) {
    let appOrigin = '';
    try { appOrigin = webAppUrl ? new URL(webAppUrl).origin : ''; } catch {}
    if (!origin || allowedOrigins.includes(origin) || origin === appOrigin) return callback(null, true);
    return callback(new Error('Запрос с этого адреса запрещён.'));
  }
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.static(publicDir, { extensions: ['html'] }));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  // Render calls this endpoint for health checks; never rate-limit infrastructure probes.
  skip: (req) => req.path === '/health',
  message: { error: 'Слишком много запросов. Попробуй позже.' }
});
const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Слишком много запросов к панели администратора. Попробуй позже.' }
});
app.use('/api', apiLimiter);
app.use('/api/admin', adminLimiter);

const db = new Database(databasePath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT UNIQUE NOT NULL,
  username TEXT,
  first_name TEXT,
  balance REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  reward REAL NOT NULL CHECK(reward > 0),
  url TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  task_id INTEGER NOT NULL REFERENCES tasks(id),
  proof TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT,
  UNIQUE(user_id, task_id)
);
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  amount REAL NOT NULL,
  kind TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS withdrawals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  amount REAL NOT NULL CHECK(amount > 0),
  method TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT
);
`);

for (const [table, column, definition] of [
  ['users','advertiser_balance','REAL NOT NULL DEFAULT 0'],
  ['users','referral_code','TEXT'],
  ['users','referred_by','INTEGER REFERENCES users(id)'],
  ['tasks','campaign_id','INTEGER'],
  ['tasks','task_type',"TEXT NOT NULL DEFAULT 'other'"]
]) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all().map(row => row.name);
  if (!columns.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
db.exec(`
CREATE TABLE IF NOT EXISTS support_tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  admin_reply TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  replied_at TEXT
);
CREATE TABLE IF NOT EXISTS crypto_deposits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  tx_id TEXT NOT NULL UNIQUE,
  amount REAL NOT NULL CHECK(amount > 0),
  address TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS advertiser_topups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  amount REAL NOT NULL CHECK(amount > 0),
  payment_details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT
);
CREATE TABLE IF NOT EXISTS advertiser_campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  task_type TEXT NOT NULL,
  reward REAL NOT NULL CHECK(reward > 0),
  quantity INTEGER NOT NULL CHECK(quantity > 0),
  total_budget REAL NOT NULL CHECK(total_budget > 0),
  status TEXT NOT NULL DEFAULT 'pending',
  task_id INTEGER REFERENCES tasks(id),
  paid_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT
);
`);
const campaignColumns = db.prepare('PRAGMA table_info(advertiser_campaigns)').all().map(row => row.name);
if (!campaignColumns.includes('url')) db.exec('ALTER TABLE advertiser_campaigns ADD COLUMN url TEXT');
for (const [table, column, definition] of [['withdrawals','fee','REAL NOT NULL DEFAULT 0'],['withdrawals','net_amount','REAL NOT NULL DEFAULT 0'],['advertiser_campaigns','platform_fee','REAL NOT NULL DEFAULT 0'],['advertiser_campaigns','charged_total','REAL NOT NULL DEFAULT 0']]) { const columns=db.prepare('PRAGMA table_info('+table+')').all().map(row=>row.name); if(!columns.includes(column)) db.exec('ALTER TABLE '+table+' ADD COLUMN '+column+' '+definition); }
db.prepare('UPDATE advertiser_campaigns SET charged_total=total_budget WHERE charged_total=0 AND platform_fee=0').run();
db.prepare('UPDATE withdrawals SET net_amount=amount WHERE net_amount=0 AND fee=0').run();
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_referral_code_unique ON users(referral_code) WHERE referral_code IS NOT NULL');
for (const user of db.prepare('SELECT id FROM users WHERE referral_code IS NULL OR referral_code=\'\'').all()) {
  let code;
  do { code = crypto.randomBytes(6).toString('hex'); } while (db.prepare('SELECT 1 FROM users WHERE referral_code=?').get(code));
  db.prepare('UPDATE users SET referral_code=? WHERE id=?').run(code, user.id);
}
db.exec(`CREATE TABLE IF NOT EXISTS referral_commissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  deposit_id INTEGER NOT NULL UNIQUE REFERENCES crypto_deposits(id),
  referrer_id INTEGER NOT NULL REFERENCES users(id),
  referred_user_id INTEGER NOT NULL REFERENCES users(id),
  amount REAL NOT NULL CHECK(amount > 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`);

// One-time cleanup: hide every task that existed before this deployment.
// Keep submissions and campaign history intact. Tasks created afterwards stay active.
db.exec('CREATE TABLE IF NOT EXISTS app_migrations (key TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)');
const cleanupKey = 'deactivate_existing_tasks_2026_12';
const cleanupApplied = db.prepare('SELECT 1 FROM app_migrations WHERE key=?').get(cleanupKey);
if (!cleanupApplied) {
  db.transaction(() => {
    db.prepare('UPDATE tasks SET active=0 WHERE active<>0').run();
    db.prepare('INSERT INTO app_migrations (key) VALUES (?)').run(cleanupKey);
  })();
}

// Sample/demo tasks are never seeded automatically.
function safeEqual(a, b) {
  const aa = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}

function validateTelegramInitData(initData) {
  if (!process.env.BOT_TOKEN) throw new Error('Не настроен токен Telegram-бота');
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) throw new Error('Отсутствует подпись Telegram');
  params.delete('hash');

  const authDate = Number(params.get('auth_date') || 0);
  const now = Math.floor(Date.now() / 1000);
  if (!authDate || authDate > now + 60 || now - authDate > 3600) {
    throw new Error('Срок действия данных входа Telegram истёк');
  }

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => key + '=' + value)
    .join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(process.env.BOT_TOKEN).digest();
  const expected = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  if (!safeEqual(expected, hash)) throw new Error('Неверная подпись Telegram');

  const user = JSON.parse(params.get('user') || '{}');
  if (!user.id || !Number.isSafeInteger(Number(user.id))) throw new Error('Данные пользователя Telegram отсутствуют или некорректны');
  user.start_param = params.get('start_param') || '';
  return user;
}

function auth(req, res, next) {
  try {
    let tgUser;
    if (DEMO_MODE && req.get('x-demo-user') === 'local-preview') {
      tgUser = { id: 900000001, username: 'demo_user', first_name: 'Demo' };
    } else {
      tgUser = validateTelegramInitData(req.get('x-telegram-init-data') || '');
    }

    const telegramId = String(tgUser.id);
    const existingUser = db.prepare('SELECT id FROM users WHERE telegram_id=?').get(telegramId);
    db.prepare(`
      INSERT INTO users (telegram_id, username, first_name, referral_code) VALUES (?, ?, ?, ?)
      ON CONFLICT(telegram_id) DO UPDATE SET username=excluded.username, first_name=excluded.first_name
    `).run(telegramId, tgUser.username || null, tgUser.first_name || 'Пользователь Telegram', crypto.randomBytes(6).toString('hex'));
    req.user = db.prepare('SELECT * FROM users WHERE telegram_id=?').get(telegramId);
    if (!existingUser && /^ref_[a-f0-9]{12}$/i.test(tgUser.start_param || '')) {
      const referrer = db.prepare('SELECT id FROM users WHERE referral_code=?').get(tgUser.start_param.slice(4).toLowerCase());
      if (referrer && referrer.id !== req.user.id) {
        db.prepare('UPDATE users SET referred_by=? WHERE id=? AND referred_by IS NULL').run(referrer.id, req.user.id);
        req.user = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
      }
    }
    next();
  } catch (error) {
    res.status(401).json({ error: error.message || 'Требуется авторизация' });
  }
}

function admin(req, res, next) {
  try {
    const initData = req.get('x-telegram-init-data') || '';
    if (initData) {
      const telegramUser = validateTelegramInitData(initData);
      if (process.env.ADMIN_TELEGRAM_ID && String(telegramUser.id) === String(process.env.ADMIN_TELEGRAM_ID)) {
        req.adminTelegramUser = telegramUser;
        return next();
      }
    }
  } catch (error) {
    // Invalid or expired Telegram Web App data must not grant admin access.
  }
  const key = req.get('x-admin-key') || '';
  if (process.env.ADMIN_KEY && safeEqual(key, process.env.ADMIN_KEY)) return next();
  return res.status(401).json({ error: 'Открой админ-панель из Telegram под аккаунтом администратора.' });
}

app.get('/api/health', (_req, res) => res.json({
  ok: true,
  demoMode: DEMO_MODE,
  telegramBotEnabled: Boolean(process.env.BOT_TOKEN),
  miniAppUrlConfigured: Boolean(webAppUrl)
}));

app.get('/api/me', auth, (req, res) => {
  const user = req.user;
  const completed = db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE user_id=? AND status='approved'").get(user.id).n;
  const pending = db.prepare("SELECT COALESCE(SUM(amount),0) AS n FROM withdrawals WHERE user_id=? AND status='pending'").get(user.id).n;
  const availableBalance = Math.max(0, Number((user.balance - pending).toFixed(2)));
  res.json({
    id: user.telegram_id,
    username: user.username,
    firstName: user.first_name,
    balance: availableBalance,
    advertiserBalance: Number(user.advertiser_balance || 0),
    completed,
    isAdmin: Boolean(process.env.ADMIN_TELEGRAM_ID && String(user.telegram_id) === String(process.env.ADMIN_TELEGRAM_ID))
  });
});

app.get('/api/referrals', auth, (_req, res) => {
  const user = db.prepare('SELECT referral_code FROM users WHERE id=?').get(_req.user.id);
  const invited = db.prepare('SELECT COUNT(*) AS n FROM users WHERE referred_by=?').get(_req.user.id).n;
  const earned = db.prepare('SELECT COALESCE(SUM(amount),0) AS n FROM referral_commissions WHERE referrer_id=?').get(_req.user.id).n;
  const username = getBotUsername();
  res.json({ code: user.referral_code, link: username ? 'https://t.me/' + username + '?start=ref_' + user.referral_code : '', invited, earned: Number(earned.toFixed(2)), rate: 3 });
});

app.post('/api/referrals/claim', auth, (req, res) => {
  const code = String(req.body?.code || '').trim().toLowerCase();
  if (!/^[a-f0-9]{12}$/.test(code)) return res.status(400).json({ error: 'Некорректная реферальная ссылка.' });
  try {
    const result = db.transaction(() => {
      const current = db.prepare('SELECT referred_by FROM users WHERE id=?').get(req.user.id);
      if (current.referred_by) return { linked: false, message: 'Реферальный код уже был использован.' };
      const deposits = db.prepare('SELECT COUNT(*) AS n FROM crypto_deposits WHERE user_id=?').get(req.user.id).n;
      if (deposits > 0) return { linked: false, message: 'После первой заявки на депозит привязать реферала нельзя.' };
      const referrer = db.prepare('SELECT id FROM users WHERE referral_code=?').get(code);
      if (!referrer || referrer.id === req.user.id) return { linked: false, message: 'Реферальный код недействителен.' };
      db.prepare('UPDATE users SET referred_by=? WHERE id=? AND referred_by IS NULL').run(referrer.id, req.user.id);
      return { linked: true, message: 'Пригласивший пользователь привязан.' };
    })();
    res.json({ ok: true, ...result });
  } catch (error) { res.status(400).json({ error: error.message }); }
});

app.get('/api/tasks', auth, (req, res) => {
  const tasks = db.prepare(`
    SELECT t.id,t.title,t.description,t.reward,t.url,COALESCE(ac.task_type,t.task_type,'other') AS task_type,
      COALESCE(s.status,'available') AS user_status
    FROM tasks t LEFT JOIN submissions s ON s.task_id=t.id AND s.user_id=?
    LEFT JOIN advertiser_campaigns ac ON ac.id=t.campaign_id
    WHERE t.active=1 AND (t.campaign_id IS NULL OR (SELECT COUNT(*) FROM submissions sx WHERE sx.task_id=t.id AND sx.status IN ('pending','approved')) < ac.quantity)
    ORDER BY t.id DESC
  `).all(req.user.id);
  res.json(tasks);
});

app.post('/api/tasks/:id/check', auth, async (req, res) => {
  const task = db.prepare(`
    SELECT t.id,t.title,t.reward,t.url,t.campaign_id,COALESCE(ac.task_type,t.task_type,'other') AS task_type,ac.quantity
    FROM tasks t LEFT JOIN advertiser_campaigns ac ON ac.id=t.campaign_id
    WHERE t.id=? AND t.active=1
  `).get(req.params.id);
  if (!task) return res.status(404).json({ error: 'Задание не найдено или уже неактивно.' });
  if (task.task_type !== 'subscribe') return res.status(400).json({ error: 'Автоматическая проверка доступна только для подписки на Telegram-канал. Для этого задания отправь подтверждение.' });
  if (!process.env.BOT_TOKEN) return res.status(503).json({ error: 'Проверка Telegram временно недоступна.' });
  let channelUsername = '';
  try {
    const channelUrl = new URL(String(task.url || ''));
    if (channelUrl.hostname.toLowerCase() === 't.me' || channelUrl.hostname.toLowerCase() === 'www.t.me') {
      channelUsername = channelUrl.pathname.split('/').filter(Boolean)[0] || '';
    }
  } catch {}
  if (!/^[A-Za-z0-9_]{5,}$/.test(channelUsername) || ['joinchat','share','addstickers'].includes(channelUsername.toLowerCase())) {
    return res.status(400).json({ error: 'Для автопроверки укажи публичную ссылку канала вида https://t.me/channel_name.' });
  }
  try {
    const chatId = '@' + channelUsername;
    const telegramResponse = await fetch('https://api.telegram.org/bot' + process.env.BOT_TOKEN + '/getChatMember?chat_id=' + encodeURIComponent(chatId) + '&user_id=' + encodeURIComponent(req.user.telegram_id));
    const telegramData = await telegramResponse.json();
    if (!telegramResponse.ok || !telegramData.ok) {
      console.warn('Telegram membership check failed:', telegramData.description || telegramResponse.status);
      return res.status(503).json({ error: 'Не удалось проверить канал. Убедись, что бот добавлен в канал администратором, и попробуй позже.' });
    }
    const member = telegramData.result;
    const isMember = Boolean(member && (
      ['creator','administrator','member'].includes(member.status) ||
      (member.status === 'restricted' && member.is_member === true)
    ));
    if (!isMember) {
      return res.status(400).json({ error: 'Подписка не найдена. Подпишись на канал и нажми «Проверить подписку» ещё раз.' });
    }
    const tx = db.transaction(() => {
      const existing = db.prepare('SELECT id,status FROM submissions WHERE user_id=? AND task_id=?').get(req.user.id, task.id);
      if (existing?.status === 'approved') return { already: true };
      const count = db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE task_id=? AND status IN ('pending','approved')").get(task.id).n;
      if (task.campaign_id && count >= task.quantity && existing?.status !== 'pending') throw new Error('Все места в этом задании уже заняты.');
      if (existing) {
        db.prepare("UPDATE submissions SET proof=?,status='approved',reviewed_at=CURRENT_TIMESTAMP WHERE id=?")
          .run('Telegram membership verified: ' + chatId, existing.id);
      } else {
        db.prepare("INSERT INTO submissions (user_id,task_id,proof,status,reviewed_at) VALUES (?,?,?,'approved',CURRENT_TIMESTAMP)")
          .run(req.user.id, task.id, 'Telegram membership verified: ' + chatId);
      }
      db.prepare('UPDATE users SET balance=balance+? WHERE id=?').run(task.reward, req.user.id);
      db.prepare('INSERT INTO ledger (user_id,amount,kind,description) VALUES (?,?,?,?)')
        .run(req.user.id, task.reward, 'credit', 'Вознаграждение за задание: ' + task.title);
      if (task.campaign_id) db.prepare('UPDATE advertiser_campaigns SET paid_count=paid_count+1 WHERE id=?').run(task.campaign_id);
      return { already: false };
    })();
    if (tx.already) return res.json({ ok: true, already: true, message: 'Это задание уже было засчитано.' });
    notifyUser(req.user.telegram_id, 'Подписка подтверждена автоматически! На баланс NEON EARN начислено 
  const task = db.prepare('SELECT t.id,t.title,t.campaign_id,ac.quantity FROM tasks t LEFT JOIN advertiser_campaigns ac ON ac.id=t.campaign_id WHERE t.id=? AND t.active=1').get(req.params.id);
  const proof = String(req.body?.proof || '').trim();
  if (!task) return res.status(404).json({ error: 'Задание не найдено' });
  if (proof.length < 4 || proof.length > 1000) {
    return res.status(400).json({ error: 'Добавь подтверждение длиной от 4 до 1000 символов' });
  }

  try {
    const existing = db.prepare('SELECT id,status FROM submissions WHERE user_id=? AND task_id=?').get(req.user.id, task.id);
    const count = db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE task_id=? AND status IN ('pending','approved')").get(task.id).n;
    if (task.campaign_id && count >= task.quantity) throw new Error('Все места в этом задании уже заняты');
    if (existing && existing.status !== 'rejected') {
      return res.status(409).json({ error: 'Ты уже отправил это задание на проверку' });
    }
    if (existing) {
      db.prepare("UPDATE submissions SET proof=?,status='pending',created_at=CURRENT_TIMESTAMP,reviewed_at=NULL WHERE id=?").run(proof, existing.id);
    } else {
      db.prepare('INSERT INTO submissions (user_id,task_id,proof) VALUES (?,?,?)').run(req.user.id, task.id, proof);
    }

    notifyAdmin('NEON EARN: новое подтверждение задания. Telegram ID: ' + req.user.telegram_id + '. Задание: ' + task.title + '. Проверь его в панели администратора.');
    res.json({ ok: true, message: 'Подтверждение отправлено на проверку' });
  } catch (error) {
    console.error('Не удалось отправить задание на проверку:', error);
    res.status(500).json({ error: 'Не удалось отправить подтверждение. Попробуй ещё раз.' });
  }
});

app.get('/api/ledger', auth, (req, res) => {
  res.json(db.prepare(
    'SELECT id,amount,kind,description,created_at AS createdAt FROM ledger WHERE user_id=? ORDER BY id DESC LIMIT 50'
  ).all(req.user.id));
});

app.post('/api/withdrawals', auth, (req, res) => {
  const amount = Number(req.body?.amount);
  const method = String(req.body?.method || '').trim();
  const details = String(req.body?.details || '').trim();

  if (!Number.isFinite(amount) || amount < 5 || amount > 10000 || Math.round(amount * 100) !== amount * 100) {
    return res.status(400).json({ error: 'Сумма вывода должна быть от $5.00 до $10,000.00, не более двух знаков после запятой' });
  }
  if (method.length < 2 || details.length < 4 || details.length > 500) {
    return res.status(400).json({ error: 'Укажи способ выплаты и корректные платёжные реквизиты' });
  }

  const tx = db.transaction(() => {
    const user = db.prepare('SELECT balance FROM users WHERE id=?').get(req.user.id);
    const pending = db.prepare("SELECT COALESCE(SUM(amount),0) AS n FROM withdrawals WHERE user_id=? AND status='pending'").get(req.user.id).n;
    if (user.balance - pending < amount) throw new Error('Недостаточно средств для вывода');
    const fee=Math.round(amount*0.10*100)/100; const netAmount=Math.round((amount-fee)*100)/100; db.prepare('INSERT INTO withdrawals (user_id,amount,fee,net_amount,method,details) VALUES (?,?,?,?,?,?)').run(req.user.id,amount,fee,netAmount,method,details);
  });

  try {
    tx();
    const fee=Math.round(amount*0.10*100)/100; const netAmount=Math.round((amount-fee)*100)/100; notifyAdmin('NEON EARN: заявка на вывод $'+amount.toFixed(2)+'. Комиссия 10%: $'+fee.toFixed(2)+'. К выплате: $'+netAmount.toFixed(2)+'. Telegram ID: '+req.user.telegram_id+'. Способ: '+method+'. Проверь реквизиты в панели администратора.'); res.json({ok:true,fee,netAmount,message:'Заявка отправлена. Комиссия 10%: $'+fee.toFixed(2)+'. К выплате: $'+netAmount.toFixed(2)+' (до комиссии платёжной сети).'});
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get('/api/withdrawals', auth, (req, res) => {
  res.json(db.prepare(
    'SELECT id,amount,fee,net_amount AS netAmount,method,status,note,created_at AS createdAt FROM withdrawals WHERE user_id=? ORDER BY id DESC LIMIT 30'
  ).all(req.user.id));
});

app.get('/api/admin/submissions', admin, (_req, res) => {
  res.json(db.prepare(`
    SELECT s.id,s.proof,s.status,s.created_at AS createdAt,u.telegram_id AS telegramId,u.username,t.title,t.reward
    FROM submissions s JOIN users u ON u.id=s.user_id JOIN tasks t ON t.id=s.task_id
    ORDER BY s.id DESC LIMIT 200
  `).all());
});

app.post('/api/admin/submissions/:id/review', admin, (req, res) => {
  const approved = req.body?.approved === true;
  let reviewedTelegramId;

  const tx = db.transaction(() => {
    const submission = db.prepare('SELECT * FROM submissions WHERE id=?').get(req.params.id);
    if (!submission || submission.status !== 'pending') throw new Error('Подтверждение не найдено или уже проверено');
    reviewedTelegramId = db.prepare('SELECT telegram_id FROM users WHERE id=?').get(submission.user_id).telegram_id;
    db.prepare("UPDATE submissions SET status=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?")
      .run(approved ? 'approved' : 'rejected', submission.id);

    if (approved) {
      const taskRow = db.prepare('SELECT reward,campaign_id FROM tasks WHERE id=?').get(submission.task_id);
      const reward = taskRow.reward;
      db.prepare('UPDATE users SET balance=balance+? WHERE id=?').run(reward, submission.user_id);
      if (taskRow.campaign_id) db.prepare('UPDATE advertiser_campaigns SET paid_count=paid_count+1 WHERE id=?').run(taskRow.campaign_id);
      db.prepare('INSERT INTO ledger (user_id,amount,kind,description) VALUES (?,?,?,?)')
        .run(submission.user_id, reward, 'credit', 'Вознаграждение за задание');
    }
  });

  try {
    tx();
    notifyUser(reviewedTelegramId, approved
      ? 'Твоё задание одобрено. Вознаграждение начислено на баланс NEON EARN.'
      : 'Твоё задание отклонено. Исправь подтверждение и отправь его повторно.');
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get('/api/admin/withdrawals', admin, (_req, res) => {
  res.json(db.prepare(`
    SELECT w.id,w.amount,w.fee,w.net_amount AS netAmount,w.method,w.details,w.status,w.note,w.created_at AS createdAt,u.telegram_id AS telegramId,u.username
    FROM withdrawals w JOIN users u ON u.id=w.user_id ORDER BY w.id DESC LIMIT 200
  `).all());
});

app.post('/api/admin/withdrawals/:id/review', admin, (req, res) => {
  const approved = req.body?.approved === true;
  const note = String(req.body?.note || '').slice(0, 500);
  let reviewedTelegramId;

  const tx = db.transaction(() => {
    const withdrawal = db.prepare('SELECT * FROM withdrawals WHERE id=?').get(req.params.id);
    if (!withdrawal || withdrawal.status !== 'pending') throw new Error('Заявка на вывод не найдена или уже обработана');
    reviewedTelegramId = db.prepare('SELECT telegram_id FROM users WHERE id=?').get(withdrawal.user_id).telegram_id;

    if (approved) {
      const user = db.prepare('SELECT balance FROM users WHERE id=?').get(withdrawal.user_id);
      if (user.balance < withdrawal.amount) throw new Error('Недостаточно средств на балансе');
      db.prepare('UPDATE users SET balance=balance-? WHERE id=?').run(withdrawal.amount, withdrawal.user_id);
      db.prepare('INSERT INTO ledger (user_id,amount,kind,description) VALUES (?,?,?,?)')
        .run(withdrawal.user_id,-withdrawal.amount,'debit','Вывод $'+Number(withdrawal.amount).toFixed(2)+': комиссия $'+Number(withdrawal.fee||0).toFixed(2)+', к выплате $'+Number(withdrawal.net_amount||withdrawal.amount).toFixed(2)+'. Выплата вручную.');
    }

    db.prepare('UPDATE withdrawals SET status=?,note=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?')
      .run(approved ? 'approved' : 'rejected', note, withdrawal.id);
  });

  try {
    tx();
    notifyUser(reviewedTelegramId, approved
      ? 'Твоя заявка на вывод одобрена. Администратор должен выполнить выплату вручную.'
      : 'Твоя заявка на вывод отклонена.' + (note ? ' Причина: ' + note : ''));
    res.json({ ok: true, message: approved ? 'Заявка одобрена. Выполни выплату вручную.' : 'Заявка отклонена.' });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/api/admin/withdrawals/:id/mark-paid', admin, (req,res) => {
  let telegramId;
  let referrerTelegramId = null;
  let referralBonus = 0;
  try {
    db.transaction(() => {
      const item=db.prepare("SELECT * FROM withdrawals WHERE id=? AND status='approved'").get(req.params.id);
      if(!item) throw Error('Сначала одобри заявку. Отметить выплаченной можно только одобренную заявку.');
      telegramId=db.prepare('SELECT telegram_id FROM users WHERE id=?').get(item.user_id).telegram_id;
      db.prepare("UPDATE withdrawals SET status='paid',note=CASE WHEN note IS NULL OR note='' THEN 'Выплата выполнена администратором вручную' ELSE note END,reviewed_at=CURRENT_TIMESTAMP WHERE id=?").run(item.id);
    })();
    notifyUser(telegramId,'Администратор отметил твою заявку на вывод как выплаченную.');
    res.json({ok:true,message:'Выплата отмечена как выполненная. Проверь, что перевод действительно отправлен.'});
  } catch(error) { res.status(400).json({error:error.message}); }
});

app.post('/api/admin/tasks', admin, (req, res) => {
  const title = String(req.body?.title || '').trim();
  const description = String(req.body?.description || '').trim();
  const reward = Number(req.body?.reward);
  const url = String(req.body?.url || '').trim();
  const taskType = String(req.body?.taskType || 'other');
  let safeUrl = null;

  if (url) {
    try {
      const parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Недопустимый протокол ссылки');
      safeUrl = parsed.toString();
    } catch {
      return res.status(400).json({ error: 'Ссылка на задание должна начинаться с HTTP или HTTPS' });
    }
  }

  if (!['subscribe','like','repost','other'].includes(taskType)) return res.status(400).json({ error: 'Выбери корректный тип задания.' });
  if (title.length < 3 || description.length < 5 || !Number.isFinite(reward) ||
      reward <= 0 || reward > 1000 || Math.round(reward * 100) !== reward * 100) {
    return res.status(400).json({ error: 'Укажи название, описание и вознаграждение от $0.01 до $1,000.00, не более двух знаков после запятой' });
  }

  const result = db.prepare('INSERT INTO tasks (title,description,reward,url,task_type) VALUES (?,?,?,?,?)')
    .run(title, description, reward, safeUrl, taskType);
  res.json({ ok: true, id: result.lastInsertRowid });
});

app.get('/api/admin/tasks', admin, (_req, res) => {
  res.json(db.prepare(`SELECT t.id,t.title,t.description,t.reward,t.url,t.active,t.created_at AS createdAt,
    COALESCE(ac.task_type,t.task_type,'other') AS task_type,
    (SELECT COUNT(*) FROM submissions s WHERE s.task_id=t.id AND s.status='approved') AS completed
    FROM tasks t LEFT JOIN advertiser_campaigns ac ON ac.task_id=t.id ORDER BY t.id DESC LIMIT 200`).all());
});

// Soft-delete: hide task from users but preserve submissions, ledger and campaign history.
app.delete('/api/admin/tasks/:id', admin, (req, res) => {
  const task = db.prepare('SELECT id,active FROM tasks WHERE id=?').get(req.params.id);
  if (!task) return res.status(404).json({ error: 'Задание не найдено.' });
  if (!task.active) return res.json({ ok: true, message: 'Задание уже удалено.' });
  db.prepare('UPDATE tasks SET active=0 WHERE id=?').run(task.id);
  res.json({ ok: true, message: 'Задание удалено из списка активных. История выполнений сохранена.' });
});


app.get('/api/support', auth, (req,res) => {
  res.json(db.prepare('SELECT id,subject,message,status,admin_reply AS adminReply,created_at AS createdAt,replied_at AS repliedAt FROM support_tickets WHERE user_id=? ORDER BY id DESC LIMIT 50').all(req.user.id));
});
app.post('/api/support', auth, (req,res) => {
  const subject=String(req.body?.subject||'').trim();
  const message=String(req.body?.message||'').trim();
  if(subject.length<3||subject.length>120||message.length<5||message.length>2000) return res.status(400).json({error:'Укажи тему (3–120 символов) и вопрос (5–2000 символов)'});
  const result=db.prepare('INSERT INTO support_tickets (user_id,subject,message) VALUES (?,?,?)').run(req.user.id,subject,message);
  notifyAdmin('NEON EARN: новое обращение в поддержку №'+result.lastInsertRowid+'. Telegram ID: '+req.user.telegram_id+'. Тема: '+subject);
  res.json({ok:true,id:result.lastInsertRowid,message:'Обращение отправлено. Ответ появится в разделе поддержки.'});
});

app.get('/api/admin/support', admin, (_req,res) => {
  res.json(db.prepare("SELECT s.id,s.subject,s.message,s.status,s.admin_reply AS adminReply,s.created_at AS createdAt,u.telegram_id AS telegramId,u.username,u.first_name AS firstName FROM support_tickets s JOIN users u ON u.id=s.user_id ORDER BY CASE WHEN s.status='open' THEN 0 ELSE 1 END,s.id DESC LIMIT 300").all());
});
app.post('/api/admin/support/:id/reply', admin, (req,res) => {
  const reply=String(req.body?.reply||'').trim();
  if(reply.length<2||reply.length>2000) return res.status(400).json({error:'Ответ должен содержать от 2 до 2000 символов'});
  const ticket=db.prepare("SELECT s.id,s.user_id,u.telegram_id FROM support_tickets s JOIN users u ON u.id=s.user_id WHERE s.id=?").get(req.params.id);
  if(!ticket) return res.status(404).json({error:'Обращение не найдено'});
  db.prepare("UPDATE support_tickets SET admin_reply=?,status='answered',replied_at=CURRENT_TIMESTAMP WHERE id=?").run(reply,ticket.id);
  notifyUser(ticket.telegram_id,'Ответ поддержки NEON EARN на обращение №'+ticket.id+':\\n'+reply);
  res.json({ok:true});
});

app.get('/api/advertiser', auth, (req,res) => {
  const topups = db.prepare('SELECT id,amount,payment_details AS paymentDetails,status,created_at AS createdAt FROM advertiser_topups WHERE user_id=? ORDER BY id DESC LIMIT 30').all(req.user.id);
  const campaigns = db.prepare('SELECT id,title,task_type AS taskType,reward,quantity,total_budget AS totalBudget,platform_fee AS platformFee,charged_total AS chargedTotal,status,paid_count AS paidCount,created_at AS createdAt FROM advertiser_campaigns WHERE user_id=? ORDER BY id DESC LIMIT 30').all(req.user.id);
  res.json({balance:Number(req.user.advertiser_balance||0),topups,campaigns});
});
app.post('/api/deposits/verify', auth, (req,res) => {
  const amount = Number(req.body?.amount);
  const txId = String(req.body?.txId || '').trim().toLowerCase();
  const depositAddress = 'TR2HurMCrVHwvHVwVSYSEQ94oA76ojrnU5';
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000 || Math.round(amount * 100) !== amount * 100) {
    return res.status(400).json({ error: 'Укажи корректную сумму USDT с точностью до двух знаков.' });
  }
  if (!/^[a-f0-9]{64}$/.test(txId)) {
    return res.status(400).json({ error: 'TXID должен содержать 64 шестнадцатеричных символа.' });
  }
  try {
    const result = db.prepare("INSERT INTO crypto_deposits (user_id,tx_id,amount,address,status) VALUES (?,?,?,?, 'pending')")
      .run(req.user.id, txId, amount, depositAddress);
    notifyAdmin('NEON EARN: новая заявка на пополнение USDT TRC20. ID заявки: ' + result.lastInsertRowid + '. Сумма: ' + amount.toFixed(2) + ' USDT. Telegram ID: ' + req.user.telegram_id + '. TXID: ' + txId + '. Проверь поступление в Bybit и обработай в админке.');
    res.json({ ok:true, message:'Заявка отправлена. Баланс изменится только после твоего подтверждения администратором.' });
  } catch(error) {
    if (String(error.message).includes('UNIQUE')) return res.status(409).json({ error:'Этот TXID уже отправляли. Повторное зачисление запрещено.' });
    console.error('Не удалось создать заявку на депозит:',error);
    res.status(500).json({ error:'Не удалось отправить заявку на проверку.' });
  }
});

app.get('/api/admin/deposits', admin, (_req,res) => {
  res.json(db.prepare(`
    SELECT d.id,d.amount,d.tx_id AS txId,d.address,d.status,d.created_at AS createdAt,
      u.telegram_id AS telegramId,u.username
    FROM crypto_deposits d JOIN users u ON u.id=d.user_id
    ORDER BY d.id DESC LIMIT 200
  `).all());
});

app.post('/api/admin/deposits/:id/review', admin, (req,res) => {
  const approved=req.body?.approved===true;
  let telegramId;
  try {
    db.transaction(() => {
      const item=db.prepare("SELECT * FROM crypto_deposits WHERE id=? AND status='pending'").get(req.params.id);
      if(!item) throw Error('Заявка не найдена или уже обработана.');
      telegramId=db.prepare('SELECT telegram_id FROM users WHERE id=?').get(item.user_id).telegram_id;
      if(approved) {
        db.prepare('UPDATE users SET balance=balance+? WHERE id=?').run(item.amount,item.user_id);
        db.prepare('INSERT INTO ledger (user_id,amount,kind,description) VALUES (?,?,?,?)')
          .run(item.user_id,item.amount,'credit','Пополнение USDT TRC20 · '+item.tx_id.slice(0,12)+'…');
        const referral = db.prepare('SELECT referred_by FROM users WHERE id=?').get(item.user_id);
        if (referral?.referred_by) {
          const commission = Math.round(item.amount * 3) / 100;
          if (commission > 0) {
            db.prepare('INSERT INTO referral_commissions (deposit_id,referrer_id,referred_user_id,amount) VALUES (?,?,?,?)')
              .run(item.id, referral.referred_by, item.user_id, commission);
            db.prepare('UPDATE users SET balance=balance+? WHERE id=?').run(commission, referral.referred_by);
            referrerTelegramId = db.prepare('SELECT telegram_id FROM users WHERE id=?').get(referral.referred_by).telegram_id;
            referralBonus = commission;
            db.prepare('INSERT INTO ledger (user_id,amount,kind,description) VALUES (?,?,?,?)')
              .run(referral.referred_by, commission, 'credit', 'Реферальный бонус 3% с депозита пользователя · заявка №' + item.id);
          }
        }
      }
      db.prepare("UPDATE crypto_deposits SET status=?,created_at=created_at WHERE id=?")
        .run(approved?'approved':'rejected',item.id);
    })();
    notifyUser(telegramId,approved?'Твоё пополнение USDT TRC20 проверено администратором и зачислено на баланс.':'Заявка на пополнение USDT TRC20 отклонена администратором.');
    if (approved && referrerTelegramId && referralBonus > 0) notifyUser(referrerTelegramId, 'Тебе начислен реферальный бонус $' + referralBonus.toFixed(2) + ' (3%) за подтверждённый депозит приглашённого пользователя.');
    res.json({ok:true,message:approved?'Пополнение подтверждено и зачислено.'+(referralBonus>0?' Реферальный бонус: $'+referralBonus.toFixed(2)+'.':''):'Заявка отклонена.'});
  } catch(error) { res.status(400).json({error:error.message}); }
});

app.post('/api/advertiser/topups', auth, (req,res) => {
  const amount = Number(req.body?.amount);
  const details = String(req.body?.paymentDetails || '').trim();
  if (!Number.isFinite(amount) || amount < 1 || amount > 100000 ||
      Math.round(amount * 100) !== amount * 100 || details.length < 4 || details.length > 1000) {
    return res.status(400).json({ error: 'Укажи сумму от $1 и информацию об оплате' });
  }
  const result = db.prepare('INSERT INTO advertiser_topups (user_id,amount,payment_details) VALUES (?,?,?)')
    .run(req.user.id, amount, details);
  notifyAdmin('NEON EARN: заявка на пополнение рекламного баланса $' + amount.toFixed(2) +
    '. Telegram ID: ' + req.user.telegram_id + '. Проверь в панели администратора.');
  res.json({ ok: true, id: result.lastInsertRowid, message: 'Заявка на пополнение отправлена администратору' });
});
app.post('/api/advertiser/campaigns', auth, (req,res) => {
  const title=String(req.body?.title||'').trim();
  const description=String(req.body?.description||'').trim();
  const type=String(req.body?.taskType||'');
  const reward=Number(req.body?.reward);
  const quantity=Number(req.body?.quantity);
  const rawUrl=String(req.body?.url||'').trim();
  if(title.length<3||description.length<5||!['subscribe','like','repost','other'].includes(type)||!Number.isFinite(reward)||reward<0.01||reward>1000||Math.round(reward*100)!==reward*100||!Number.isSafeInteger(quantity)||quantity<1||quantity>100000) return res.status(400).json({error:'Проверь название, описание, тип, оплату и количество'});
  let safeUrl=null;
  if(rawUrl){try{const parsed=new URL(rawUrl);if(!['http:','https:'].includes(parsed.protocol))throw new Error();safeUrl=parsed.toString();}catch{return res.status(400).json({error:'Ссылка должна начинаться с HTTP или HTTPS'});}}
  if(!safeUrl&&type!=='other') return res.status(400).json({error:'Добавь ссылку на канал или публикацию'});
  const total=Math.round(reward*quantity*100)/100; const platformFee=Math.round(total*0.15*100)/100; const chargedTotal=Math.round((total+platformFee)*100)/100;
  try {
    const campaignId=db.transaction(()=>{
      const user=db.prepare('SELECT advertiser_balance FROM users WHERE id=?').get(req.user.id);
      if(Number(user.advertiser_balance)<chargedTotal) throw new Error('Недостаточно средств. Бюджет: $'+total.toFixed(2)+', комиссия 15%: $'+platformFee.toFixed(2)+', всего: $'+chargedTotal.toFixed(2)+', доступно $'+Number(user.advertiser_balance).toFixed(2));
      db.prepare('UPDATE users SET advertiser_balance=advertiser_balance-? WHERE id=?').run(chargedTotal,req.user.id);
      return db.prepare('INSERT INTO advertiser_campaigns (user_id,title,description,task_type,reward,quantity,total_budget,platform_fee,charged_total,url) VALUES (?,?,?,?,?,?,?,?,?,?)').run(req.user.id,title,description,type,reward,quantity,total,platformFee,chargedTotal,safeUrl).lastInsertRowid;
    })();
    notifyAdmin('NEON EARN: новая рекламная кампания. ID: '+campaignId+'. '+title+'. Бюджет: $'+total.toFixed(2)+'. Комиссия: $'+platformFee.toFixed(2)+'. Всего: $'+chargedTotal.toFixed(2)+'.');
    res.json({ok:true,id:campaignId,message:'Бюджет $'+total.toFixed(2)+' + комиссия 15% ($'+platformFee.toFixed(2)+') = $'+chargedTotal.toFixed(2)+'.'});
  } catch(error) { res.status(400).json({error:error.message}); }
});
app.get('/api/admin/advertisers', admin, (_req,res)=>{
  res.json({
    topups:db.prepare("SELECT a.id,a.amount,a.payment_details AS paymentDetails,a.status,a.created_at AS createdAt,u.telegram_id AS telegramId,u.username FROM advertiser_topups a JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 200").all(),
    campaigns:db.prepare("SELECT c.*,u.telegram_id AS telegramId,u.username FROM advertiser_campaigns c JOIN users u ON u.id=c.user_id ORDER BY c.id DESC LIMIT 200").all()
  });
});
app.post('/api/admin/advertisers/topups/:id/review', admin, (req,res)=>{
  const approved=req.body?.approved===true; let telegramId;
  try{
    db.transaction(()=>{
      const item=db.prepare("SELECT * FROM advertiser_topups WHERE id=? AND status='pending'").get(req.params.id);
      if(!item) throw Error('Заявка не найдена или уже обработана');
      telegramId=db.prepare('SELECT telegram_id FROM users WHERE id=?').get(item.user_id).telegram_id;
      if(approved) db.prepare('UPDATE users SET advertiser_balance=advertiser_balance+? WHERE id=?').run(item.amount,item.user_id);
      db.prepare("UPDATE advertiser_topups SET status=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?").run(approved?'approved':'rejected',item.id);
    })();
    notifyUser(telegramId,approved?'Пополнение рекламного баланса NEON EARN подтверждено.':'Заявка на пополнение рекламного баланса отклонена.');
    res.json({ok:true});
  }catch(error){res.status(400).json({error:error.message});}
});
app.post('/api/admin/advertisers/campaigns/:id/review', admin, (req,res)=>{
  const approved=req.body?.approved===true; let telegramId;
  try{
    db.transaction(()=>{
      const c=db.prepare("SELECT * FROM advertiser_campaigns WHERE id=? AND status='pending'").get(req.params.id);
      if(!c) throw Error('Кампания не найдена или уже обработана');
      telegramId=db.prepare('SELECT telegram_id FROM users WHERE id=?').get(c.user_id).telegram_id;
      if(approved){
        const task=db.prepare('INSERT INTO tasks (title,description,reward,url,campaign_id) VALUES (?,?,?,?,?)').run(c.title,c.description+' Тип задания: '+({subscribe:'Подписка',like:'Лайк',repost:'Репост',other:'Другое'}[c.task_type])+'.',c.reward,c.url,c.id);
        db.prepare('UPDATE advertiser_campaigns SET status=?,task_id=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?').run('approved',task.lastInsertRowid,c.id);
      } else {
        db.prepare('UPDATE users SET advertiser_balance=advertiser_balance+? WHERE id=?').run(c.charged_total||c.total_budget,c.user_id);
        db.prepare("UPDATE advertiser_campaigns SET status='rejected',reviewed_at=CURRENT_TIMESTAMP WHERE id=?").run(c.id);
      }
    })();
    notifyUser(telegramId,approved?'Твоя рекламная кампания одобрена и опубликована.':'Рекламная кампания отклонена. Зарезервированный бюджет возвращён на рекламный баланс.');
    res.json({ok:true});
  }catch(error){res.status(400).json({error:error.message});}
});


const server = app.listen(PORT, '0.0.0.0', () => {
  console.log('NEON EARN listening on ' + PORT + '; database: ' + databasePath);
  startTelegramBot(app);
});

function shutdown(signal) {
  console.log(signal + ' received; shutting down NEON EARN.');
  stopTelegramBot();
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
 + Number(task.reward).toFixed(2) + '.');
    return res.json({ ok: true, message: 'Подписка подтверждена! Награда начислена на баланс.' });
  } catch (error) {
    console.error('Telegram task auto-check failed:', error);
    return res.status(400).json({ error: error.message || 'Не удалось подтвердить задание.' });
  }
});

app.post('/api/tasks/:id/submit', auth, (req, res) => {
  const task = db.prepare('SELECT t.id,t.title,t.campaign_id,ac.quantity FROM tasks t LEFT JOIN advertiser_campaigns ac ON ac.id=t.campaign_id WHERE t.id=? AND t.active=1').get(req.params.id);
  const proof = String(req.body?.proof || '').trim();
  if (!task) return res.status(404).json({ error: 'Задание не найдено' });
  if (proof.length < 4 || proof.length > 1000) {
    return res.status(400).json({ error: 'Добавь подтверждение длиной от 4 до 1000 символов' });
  }

  try {
    const existing = db.prepare('SELECT id,status FROM submissions WHERE user_id=? AND task_id=?').get(req.user.id, task.id);
    const count = db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE task_id=? AND status IN ('pending','approved')").get(task.id).n;
    if (task.campaign_id && count >= task.quantity) throw new Error('Все места в этом задании уже заняты');
    if (existing && existing.status !== 'rejected') {
      return res.status(409).json({ error: 'Ты уже отправил это задание на проверку' });
    }
    if (existing) {
      db.prepare("UPDATE submissions SET proof=?,status='pending',created_at=CURRENT_TIMESTAMP,reviewed_at=NULL WHERE id=?").run(proof, existing.id);
    } else {
      db.prepare('INSERT INTO submissions (user_id,task_id,proof) VALUES (?,?,?)').run(req.user.id, task.id, proof);
    }

    notifyAdmin('NEON EARN: новое подтверждение задания. Telegram ID: ' + req.user.telegram_id + '. Задание: ' + task.title + '. Проверь его в панели администратора.');
    res.json({ ok: true, message: 'Подтверждение отправлено на проверку' });
  } catch (error) {
    console.error('Не удалось отправить задание на проверку:', error);
    res.status(500).json({ error: 'Не удалось отправить подтверждение. Попробуй ещё раз.' });
  }
});

app.get('/api/ledger', auth, (req, res) => {
  res.json(db.prepare(
    'SELECT id,amount,kind,description,created_at AS createdAt FROM ledger WHERE user_id=? ORDER BY id DESC LIMIT 50'
  ).all(req.user.id));
});

app.post('/api/withdrawals', auth, (req, res) => {
  const amount = Number(req.body?.amount);
  const method = String(req.body?.method || '').trim();
  const details = String(req.body?.details || '').trim();

  if (!Number.isFinite(amount) || amount < 5 || amount > 10000 || Math.round(amount * 100) !== amount * 100) {
    return res.status(400).json({ error: 'Сумма вывода должна быть от $5.00 до $10,000.00, не более двух знаков после запятой' });
  }
  if (method.length < 2 || details.length < 4 || details.length > 500) {
    return res.status(400).json({ error: 'Укажи способ выплаты и корректные платёжные реквизиты' });
  }

  const tx = db.transaction(() => {
    const user = db.prepare('SELECT balance FROM users WHERE id=?').get(req.user.id);
    const pending = db.prepare("SELECT COALESCE(SUM(amount),0) AS n FROM withdrawals WHERE user_id=? AND status='pending'").get(req.user.id).n;
    if (user.balance - pending < amount) throw new Error('Недостаточно средств для вывода');
    const fee=Math.round(amount*0.10*100)/100; const netAmount=Math.round((amount-fee)*100)/100; db.prepare('INSERT INTO withdrawals (user_id,amount,fee,net_amount,method,details) VALUES (?,?,?,?,?,?)').run(req.user.id,amount,fee,netAmount,method,details);
  });

  try {
    tx();
    const fee=Math.round(amount*0.10*100)/100; const netAmount=Math.round((amount-fee)*100)/100; notifyAdmin('NEON EARN: заявка на вывод $'+amount.toFixed(2)+'. Комиссия 10%: $'+fee.toFixed(2)+'. К выплате: $'+netAmount.toFixed(2)+'. Telegram ID: '+req.user.telegram_id+'. Способ: '+method+'. Проверь реквизиты в панели администратора.'); res.json({ok:true,fee,netAmount,message:'Заявка отправлена. Комиссия 10%: $'+fee.toFixed(2)+'. К выплате: $'+netAmount.toFixed(2)+' (до комиссии платёжной сети).'});
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get('/api/withdrawals', auth, (req, res) => {
  res.json(db.prepare(
    'SELECT id,amount,fee,net_amount AS netAmount,method,status,note,created_at AS createdAt FROM withdrawals WHERE user_id=? ORDER BY id DESC LIMIT 30'
  ).all(req.user.id));
});

app.get('/api/admin/submissions', admin, (_req, res) => {
  res.json(db.prepare(`
    SELECT s.id,s.proof,s.status,s.created_at AS createdAt,u.telegram_id AS telegramId,u.username,t.title,t.reward
    FROM submissions s JOIN users u ON u.id=s.user_id JOIN tasks t ON t.id=s.task_id
    ORDER BY s.id DESC LIMIT 200
  `).all());
});

app.post('/api/admin/submissions/:id/review', admin, (req, res) => {
  const approved = req.body?.approved === true;
  let reviewedTelegramId;

  const tx = db.transaction(() => {
    const submission = db.prepare('SELECT * FROM submissions WHERE id=?').get(req.params.id);
    if (!submission || submission.status !== 'pending') throw new Error('Подтверждение не найдено или уже проверено');
    reviewedTelegramId = db.prepare('SELECT telegram_id FROM users WHERE id=?').get(submission.user_id).telegram_id;
    db.prepare("UPDATE submissions SET status=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?")
      .run(approved ? 'approved' : 'rejected', submission.id);

    if (approved) {
      const taskRow = db.prepare('SELECT reward,campaign_id FROM tasks WHERE id=?').get(submission.task_id);
      const reward = taskRow.reward;
      db.prepare('UPDATE users SET balance=balance+? WHERE id=?').run(reward, submission.user_id);
      if (taskRow.campaign_id) db.prepare('UPDATE advertiser_campaigns SET paid_count=paid_count+1 WHERE id=?').run(taskRow.campaign_id);
      db.prepare('INSERT INTO ledger (user_id,amount,kind,description) VALUES (?,?,?,?)')
        .run(submission.user_id, reward, 'credit', 'Вознаграждение за задание');
    }
  });

  try {
    tx();
    notifyUser(reviewedTelegramId, approved
      ? 'Твоё задание одобрено. Вознаграждение начислено на баланс NEON EARN.'
      : 'Твоё задание отклонено. Исправь подтверждение и отправь его повторно.');
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get('/api/admin/withdrawals', admin, (_req, res) => {
  res.json(db.prepare(`
    SELECT w.id,w.amount,w.fee,w.net_amount AS netAmount,w.method,w.details,w.status,w.note,w.created_at AS createdAt,u.telegram_id AS telegramId,u.username
    FROM withdrawals w JOIN users u ON u.id=w.user_id ORDER BY w.id DESC LIMIT 200
  `).all());
});

app.post('/api/admin/withdrawals/:id/review', admin, (req, res) => {
  const approved = req.body?.approved === true;
  const note = String(req.body?.note || '').slice(0, 500);
  let reviewedTelegramId;

  const tx = db.transaction(() => {
    const withdrawal = db.prepare('SELECT * FROM withdrawals WHERE id=?').get(req.params.id);
    if (!withdrawal || withdrawal.status !== 'pending') throw new Error('Заявка на вывод не найдена или уже обработана');
    reviewedTelegramId = db.prepare('SELECT telegram_id FROM users WHERE id=?').get(withdrawal.user_id).telegram_id;

    if (approved) {
      const user = db.prepare('SELECT balance FROM users WHERE id=?').get(withdrawal.user_id);
      if (user.balance < withdrawal.amount) throw new Error('Недостаточно средств на балансе');
      db.prepare('UPDATE users SET balance=balance-? WHERE id=?').run(withdrawal.amount, withdrawal.user_id);
      db.prepare('INSERT INTO ledger (user_id,amount,kind,description) VALUES (?,?,?,?)')
        .run(withdrawal.user_id,-withdrawal.amount,'debit','Вывод $'+Number(withdrawal.amount).toFixed(2)+': комиссия $'+Number(withdrawal.fee||0).toFixed(2)+', к выплате $'+Number(withdrawal.net_amount||withdrawal.amount).toFixed(2)+'. Выплата вручную.');
    }

    db.prepare('UPDATE withdrawals SET status=?,note=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?')
      .run(approved ? 'approved' : 'rejected', note, withdrawal.id);
  });

  try {
    tx();
    notifyUser(reviewedTelegramId, approved
      ? 'Твоя заявка на вывод одобрена. Администратор должен выполнить выплату вручную.'
      : 'Твоя заявка на вывод отклонена.' + (note ? ' Причина: ' + note : ''));
    res.json({ ok: true, message: approved ? 'Заявка одобрена. Выполни выплату вручную.' : 'Заявка отклонена.' });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/api/admin/withdrawals/:id/mark-paid', admin, (req,res) => {
  let telegramId;
  let referrerTelegramId = null;
  let referralBonus = 0;
  try {
    db.transaction(() => {
      const item=db.prepare("SELECT * FROM withdrawals WHERE id=? AND status='approved'").get(req.params.id);
      if(!item) throw Error('Сначала одобри заявку. Отметить выплаченной можно только одобренную заявку.');
      telegramId=db.prepare('SELECT telegram_id FROM users WHERE id=?').get(item.user_id).telegram_id;
      db.prepare("UPDATE withdrawals SET status='paid',note=CASE WHEN note IS NULL OR note='' THEN 'Выплата выполнена администратором вручную' ELSE note END,reviewed_at=CURRENT_TIMESTAMP WHERE id=?").run(item.id);
    })();
    notifyUser(telegramId,'Администратор отметил твою заявку на вывод как выплаченную.');
    res.json({ok:true,message:'Выплата отмечена как выполненная. Проверь, что перевод действительно отправлен.'});
  } catch(error) { res.status(400).json({error:error.message}); }
});

app.post('/api/admin/tasks', admin, (req, res) => {
  const title = String(req.body?.title || '').trim();
  const description = String(req.body?.description || '').trim();
  const reward = Number(req.body?.reward);
  const url = String(req.body?.url || '').trim();
  let safeUrl = null;

  if (url) {
    try {
      const parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Недопустимый протокол ссылки');
      safeUrl = parsed.toString();
    } catch {
      return res.status(400).json({ error: 'Ссылка на задание должна начинаться с HTTP или HTTPS' });
    }
  }

  if (title.length < 3 || description.length < 5 || !Number.isFinite(reward) ||
      reward <= 0 || reward > 1000 || Math.round(reward * 100) !== reward * 100) {
    return res.status(400).json({ error: 'Укажи название, описание и вознаграждение от $0.01 до $1,000.00, не более двух знаков после запятой' });
  }

  const result = db.prepare('INSERT INTO tasks (title,description,reward,url) VALUES (?,?,?,?)')
    .run(title, description, reward, safeUrl);
  res.json({ ok: true, id: result.lastInsertRowid });
});


app.get('/api/support', auth, (req,res) => {
  res.json(db.prepare('SELECT id,subject,message,status,admin_reply AS adminReply,created_at AS createdAt,replied_at AS repliedAt FROM support_tickets WHERE user_id=? ORDER BY id DESC LIMIT 50').all(req.user.id));
});
app.post('/api/support', auth, (req,res) => {
  const subject=String(req.body?.subject||'').trim();
  const message=String(req.body?.message||'').trim();
  if(subject.length<3||subject.length>120||message.length<5||message.length>2000) return res.status(400).json({error:'Укажи тему (3–120 символов) и вопрос (5–2000 символов)'});
  const result=db.prepare('INSERT INTO support_tickets (user_id,subject,message) VALUES (?,?,?)').run(req.user.id,subject,message);
  notifyAdmin('NEON EARN: новое обращение в поддержку №'+result.lastInsertRowid+'. Telegram ID: '+req.user.telegram_id+'. Тема: '+subject);
  res.json({ok:true,id:result.lastInsertRowid,message:'Обращение отправлено. Ответ появится в разделе поддержки.'});
});

app.get('/api/admin/support', admin, (_req,res) => {
  res.json(db.prepare("SELECT s.id,s.subject,s.message,s.status,s.admin_reply AS adminReply,s.created_at AS createdAt,u.telegram_id AS telegramId,u.username,u.first_name AS firstName FROM support_tickets s JOIN users u ON u.id=s.user_id ORDER BY CASE WHEN s.status='open' THEN 0 ELSE 1 END,s.id DESC LIMIT 300").all());
});
app.post('/api/admin/support/:id/reply', admin, (req,res) => {
  const reply=String(req.body?.reply||'').trim();
  if(reply.length<2||reply.length>2000) return res.status(400).json({error:'Ответ должен содержать от 2 до 2000 символов'});
  const ticket=db.prepare("SELECT s.id,s.user_id,u.telegram_id FROM support_tickets s JOIN users u ON u.id=s.user_id WHERE s.id=?").get(req.params.id);
  if(!ticket) return res.status(404).json({error:'Обращение не найдено'});
  db.prepare("UPDATE support_tickets SET admin_reply=?,status='answered',replied_at=CURRENT_TIMESTAMP WHERE id=?").run(reply,ticket.id);
  notifyUser(ticket.telegram_id,'Ответ поддержки NEON EARN на обращение №'+ticket.id+':\\n'+reply);
  res.json({ok:true});
});

app.get('/api/advertiser', auth, (req,res) => {
  const topups = db.prepare('SELECT id,amount,payment_details AS paymentDetails,status,created_at AS createdAt FROM advertiser_topups WHERE user_id=? ORDER BY id DESC LIMIT 30').all(req.user.id);
  const campaigns = db.prepare('SELECT id,title,task_type AS taskType,reward,quantity,total_budget AS totalBudget,platform_fee AS platformFee,charged_total AS chargedTotal,status,paid_count AS paidCount,created_at AS createdAt FROM advertiser_campaigns WHERE user_id=? ORDER BY id DESC LIMIT 30').all(req.user.id);
  res.json({balance:Number(req.user.advertiser_balance||0),topups,campaigns});
});
app.post('/api/deposits/verify', auth, (req,res) => {
  const amount = Number(req.body?.amount);
  const txId = String(req.body?.txId || '').trim().toLowerCase();
  const depositAddress = 'TR2HurMCrVHwvHVwVSYSEQ94oA76ojrnU5';
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000 || Math.round(amount * 100) !== amount * 100) {
    return res.status(400).json({ error: 'Укажи корректную сумму USDT с точностью до двух знаков.' });
  }
  if (!/^[a-f0-9]{64}$/.test(txId)) {
    return res.status(400).json({ error: 'TXID должен содержать 64 шестнадцатеричных символа.' });
  }
  try {
    const result = db.prepare("INSERT INTO crypto_deposits (user_id,tx_id,amount,address,status) VALUES (?,?,?,?, 'pending')")
      .run(req.user.id, txId, amount, depositAddress);
    notifyAdmin('NEON EARN: новая заявка на пополнение USDT TRC20. ID заявки: ' + result.lastInsertRowid + '. Сумма: ' + amount.toFixed(2) + ' USDT. Telegram ID: ' + req.user.telegram_id + '. TXID: ' + txId + '. Проверь поступление в Bybit и обработай в админке.');
    res.json({ ok:true, message:'Заявка отправлена. Баланс изменится только после твоего подтверждения администратором.' });
  } catch(error) {
    if (String(error.message).includes('UNIQUE')) return res.status(409).json({ error:'Этот TXID уже отправляли. Повторное зачисление запрещено.' });
    console.error('Не удалось создать заявку на депозит:',error);
    res.status(500).json({ error:'Не удалось отправить заявку на проверку.' });
  }
});

app.get('/api/admin/deposits', admin, (_req,res) => {
  res.json(db.prepare(`
    SELECT d.id,d.amount,d.tx_id AS txId,d.address,d.status,d.created_at AS createdAt,
      u.telegram_id AS telegramId,u.username
    FROM crypto_deposits d JOIN users u ON u.id=d.user_id
    ORDER BY d.id DESC LIMIT 200
  `).all());
});

app.post('/api/admin/deposits/:id/review', admin, (req,res) => {
  const approved=req.body?.approved===true;
  let telegramId;
  try {
    db.transaction(() => {
      const item=db.prepare("SELECT * FROM crypto_deposits WHERE id=? AND status='pending'").get(req.params.id);
      if(!item) throw Error('Заявка не найдена или уже обработана.');
      telegramId=db.prepare('SELECT telegram_id FROM users WHERE id=?').get(item.user_id).telegram_id;
      if(approved) {
        db.prepare('UPDATE users SET balance=balance+? WHERE id=?').run(item.amount,item.user_id);
        db.prepare('INSERT INTO ledger (user_id,amount,kind,description) VALUES (?,?,?,?)')
          .run(item.user_id,item.amount,'credit','Пополнение USDT TRC20 · '+item.tx_id.slice(0,12)+'…');
        const referral = db.prepare('SELECT referred_by FROM users WHERE id=?').get(item.user_id);
        if (referral?.referred_by) {
          const commission = Math.round(item.amount * 3) / 100;
          if (commission > 0) {
            db.prepare('INSERT INTO referral_commissions (deposit_id,referrer_id,referred_user_id,amount) VALUES (?,?,?,?)')
              .run(item.id, referral.referred_by, item.user_id, commission);
            db.prepare('UPDATE users SET balance=balance+? WHERE id=?').run(commission, referral.referred_by);
            referrerTelegramId = db.prepare('SELECT telegram_id FROM users WHERE id=?').get(referral.referred_by).telegram_id;
            referralBonus = commission;
            db.prepare('INSERT INTO ledger (user_id,amount,kind,description) VALUES (?,?,?,?)')
              .run(referral.referred_by, commission, 'credit', 'Реферальный бонус 3% с депозита пользователя · заявка №' + item.id);
          }
        }
      }
      db.prepare("UPDATE crypto_deposits SET status=?,created_at=created_at WHERE id=?")
        .run(approved?'approved':'rejected',item.id);
    })();
    notifyUser(telegramId,approved?'Твоё пополнение USDT TRC20 проверено администратором и зачислено на баланс.':'Заявка на пополнение USDT TRC20 отклонена администратором.');
    if (approved && referrerTelegramId && referralBonus > 0) notifyUser(referrerTelegramId, 'Тебе начислен реферальный бонус $' + referralBonus.toFixed(2) + ' (3%) за подтверждённый депозит приглашённого пользователя.');
    res.json({ok:true,message:approved?'Пополнение подтверждено и зачислено.'+(referralBonus>0?' Реферальный бонус: $'+referralBonus.toFixed(2)+'.':''):'Заявка отклонена.'});
  } catch(error) { res.status(400).json({error:error.message}); }
});

app.post('/api/advertiser/topups', auth, (req,res) => {
  const amount = Number(req.body?.amount);
  const details = String(req.body?.paymentDetails || '').trim();
  if (!Number.isFinite(amount) || amount < 1 || amount > 100000 ||
      Math.round(amount * 100) !== amount * 100 || details.length < 4 || details.length > 1000) {
    return res.status(400).json({ error: 'Укажи сумму от $1 и информацию об оплате' });
  }
  const result = db.prepare('INSERT INTO advertiser_topups (user_id,amount,payment_details) VALUES (?,?,?)')
    .run(req.user.id, amount, details);
  notifyAdmin('NEON EARN: заявка на пополнение рекламного баланса $' + amount.toFixed(2) +
    '. Telegram ID: ' + req.user.telegram_id + '. Проверь в панели администратора.');
  res.json({ ok: true, id: result.lastInsertRowid, message: 'Заявка на пополнение отправлена администратору' });
});
app.post('/api/advertiser/campaigns', auth, (req,res) => {
  const title=String(req.body?.title||'').trim();
  const description=String(req.body?.description||'').trim();
  const type=String(req.body?.taskType||'');
  const reward=Number(req.body?.reward);
  const quantity=Number(req.body?.quantity);
  const rawUrl=String(req.body?.url||'').trim();
  if(title.length<3||description.length<5||!['subscribe','like','repost','other'].includes(type)||!Number.isFinite(reward)||reward<0.01||reward>1000||Math.round(reward*100)!==reward*100||!Number.isSafeInteger(quantity)||quantity<1||quantity>100000) return res.status(400).json({error:'Проверь название, описание, тип, оплату и количество'});
  let safeUrl=null;
  if(rawUrl){try{const parsed=new URL(rawUrl);if(!['http:','https:'].includes(parsed.protocol))throw new Error();safeUrl=parsed.toString();}catch{return res.status(400).json({error:'Ссылка должна начинаться с HTTP или HTTPS'});}}
  if(!safeUrl&&type!=='other') return res.status(400).json({error:'Добавь ссылку на канал или публикацию'});
  const total=Math.round(reward*quantity*100)/100; const platformFee=Math.round(total*0.15*100)/100; const chargedTotal=Math.round((total+platformFee)*100)/100;
  try {
    const campaignId=db.transaction(()=>{
      const user=db.prepare('SELECT advertiser_balance FROM users WHERE id=?').get(req.user.id);
      if(Number(user.advertiser_balance)<chargedTotal) throw new Error('Недостаточно средств. Бюджет: $'+total.toFixed(2)+', комиссия 15%: $'+platformFee.toFixed(2)+', всего: $'+chargedTotal.toFixed(2)+', доступно $'+Number(user.advertiser_balance).toFixed(2));
      db.prepare('UPDATE users SET advertiser_balance=advertiser_balance-? WHERE id=?').run(chargedTotal,req.user.id);
      return db.prepare('INSERT INTO advertiser_campaigns (user_id,title,description,task_type,reward,quantity,total_budget,platform_fee,charged_total,url) VALUES (?,?,?,?,?,?,?,?,?,?)').run(req.user.id,title,description,type,reward,quantity,total,platformFee,chargedTotal,safeUrl).lastInsertRowid;
    })();
    notifyAdmin('NEON EARN: новая рекламная кампания. ID: '+campaignId+'. '+title+'. Бюджет: $'+total.toFixed(2)+'. Комиссия: $'+platformFee.toFixed(2)+'. Всего: $'+chargedTotal.toFixed(2)+'.');
    res.json({ok:true,id:campaignId,message:'Бюджет $'+total.toFixed(2)+' + комиссия 15% ($'+platformFee.toFixed(2)+') = $'+chargedTotal.toFixed(2)+'.'});
  } catch(error) { res.status(400).json({error:error.message}); }
});
app.get('/api/admin/advertisers', admin, (_req,res)=>{
  res.json({
    topups:db.prepare("SELECT a.id,a.amount,a.payment_details AS paymentDetails,a.status,a.created_at AS createdAt,u.telegram_id AS telegramId,u.username FROM advertiser_topups a JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 200").all(),
    campaigns:db.prepare("SELECT c.*,u.telegram_id AS telegramId,u.username FROM advertiser_campaigns c JOIN users u ON u.id=c.user_id ORDER BY c.id DESC LIMIT 200").all()
  });
});
app.post('/api/admin/advertisers/topups/:id/review', admin, (req,res)=>{
  const approved=req.body?.approved===true; let telegramId;
  try{
    db.transaction(()=>{
      const item=db.prepare("SELECT * FROM advertiser_topups WHERE id=? AND status='pending'").get(req.params.id);
      if(!item) throw Error('Заявка не найдена или уже обработана');
      telegramId=db.prepare('SELECT telegram_id FROM users WHERE id=?').get(item.user_id).telegram_id;
      if(approved) db.prepare('UPDATE users SET advertiser_balance=advertiser_balance+? WHERE id=?').run(item.amount,item.user_id);
      db.prepare("UPDATE advertiser_topups SET status=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?").run(approved?'approved':'rejected',item.id);
    })();
    notifyUser(telegramId,approved?'Пополнение рекламного баланса NEON EARN подтверждено.':'Заявка на пополнение рекламного баланса отклонена.');
    res.json({ok:true});
  }catch(error){res.status(400).json({error:error.message});}
});
app.post('/api/admin/advertisers/campaigns/:id/review', admin, (req,res)=>{
  const approved=req.body?.approved===true; let telegramId;
  try{
    db.transaction(()=>{
      const c=db.prepare("SELECT * FROM advertiser_campaigns WHERE id=? AND status='pending'").get(req.params.id);
      if(!c) throw Error('Кампания не найдена или уже обработана');
      telegramId=db.prepare('SELECT telegram_id FROM users WHERE id=?').get(c.user_id).telegram_id;
      if(approved){
        const task=db.prepare('INSERT INTO tasks (title,description,reward,url,campaign_id) VALUES (?,?,?,?,?)').run(c.title,c.description+' Тип задания: '+({subscribe:'Подписка',like:'Лайк',repost:'Репост',other:'Другое'}[c.task_type])+'.',c.reward,c.url,c.id);
        db.prepare('UPDATE advertiser_campaigns SET status=?,task_id=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?').run('approved',task.lastInsertRowid,c.id);
      } else {
        db.prepare('UPDATE users SET advertiser_balance=advertiser_balance+? WHERE id=?').run(c.charged_total||c.total_budget,c.user_id);
        db.prepare("UPDATE advertiser_campaigns SET status='rejected',reviewed_at=CURRENT_TIMESTAMP WHERE id=?").run(c.id);
      }
    })();
    notifyUser(telegramId,approved?'Твоя рекламная кампания одобрена и опубликована.':'Рекламная кампания отклонена. Зарезервированный бюджет возвращён на рекламный баланс.');
    res.json({ok:true});
  }catch(error){res.status(400).json({error:error.message});}
});


const server = app.listen(PORT, '0.0.0.0', () => {
  console.log('NEON EARN listening on ' + PORT + '; database: ' + databasePath);
  startTelegramBot(app);
});

function shutdown(signal) {
  console.log(signal + ' received; shutting down NEON EARN.');
  stopTelegramBot();
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
