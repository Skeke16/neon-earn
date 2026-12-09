import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import rateLimit from 'express-rate-limit';
import { startTelegramBot, notifyAdmin, notifyUser, stopTelegramBot } from './bot.js';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '..', 'public');
const databasePath = process.env.DATABASE_PATH || path.join(__dirname, 'neon-earn.sqlite');
const db = new Database(databasePath);
const PORT = Number(process.env.PORT || 3001);
const DEMO_MODE = process.env.DEMO_MODE === 'true';
const allowedOrigins = (process.env.WEB_ORIGIN || '').split(',').map((value) => value.trim()).filter(Boolean);

if (!DEMO_MODE) {
  if (!process.env.BOT_TOKEN) throw new Error('BOT_TOKEN is required in production.');
  if (!process.env.ADMIN_KEY || process.env.ADMIN_KEY.length < 32) throw new Error('ADMIN_KEY must contain at least 32 characters in production.');
  if (!process.env.WEB_APP_URL) throw new Error('WEB_APP_URL is required in production.');
}

app.set('trust proxy', 1);
app.use(cors({ origin(origin, callback) {
  if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
  return callback(new Error('Origin is not allowed by CORS.'));
} }));
app.use(express.json({ limit: '1mb' }));
app.use(express.static(publicDir, { extensions: ['html'] }));

const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } });
const adminLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many admin requests. Please try again later.' } });
app.use('/api', apiLimiter);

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

const taskCount = db.prepare('SELECT COUNT(*) AS n FROM tasks').get().n;
if (!taskCount && DEMO_MODE) {
  const add = db.prepare('INSERT INTO tasks (title, description, reward, url) VALUES (?, ?, ?, ?)');
  add.run('Explore the campaign', 'Review the campaign details and submit a short, honest summary of what you learned.', 0.50, null);
  add.run('Review a product feature', 'Read the task instructions and describe one useful product feature in your own words.', 1.25, null);
  add.run('Share campaign feedback', 'Read the campaign brief and submit useful, honest feedback. Do not post spam or misleading reviews.', 0.75, null);
}

function safeEqual(a, b) {
  const aa = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}

function validateTelegramInitData(initData) {
  if (!process.env.BOT_TOKEN) throw new Error('BOT_TOKEN is not configured');
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) throw new Error('Missing Telegram signature');
  params.delete('hash');
  const authDate = Number(params.get('auth_date') || 0);
  const now = Math.floor(Date.now() / 1000);
  if (!authDate || authDate > now + 60 || now - authDate > 3600) throw new Error('Telegram login data expired');
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(process.env.BOT_TOKEN).digest();
  const expected = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  if (!safeEqual(expected, hash)) throw new Error('Invalid Telegram signature');
  const user = JSON.parse(params.get('user') || '{}');
  if (!user.id) throw new Error('Telegram user is missing');
  return user;
}

function auth(req, res, next) {
  try {
    const initData = req.get('x-telegram-init-data') || '';
    let tgUser;
    if (DEMO_MODE && req.get('x-demo-user') === 'local-preview') {
      tgUser = { id: 900000001, username: 'demo_user', first_name: 'Demo' };
    } else {
      tgUser = validateTelegramInitData(initData);
    }
    const upsert = db.prepare(`
      INSERT INTO users (telegram_id, username, first_name) VALUES (?, ?, ?)
      ON CONFLICT(telegram_id) DO UPDATE SET username=excluded.username, first_name=excluded.first_name
    `);
    upsert.run(String(tgUser.id), tgUser.username || null, tgUser.first_name || 'Telegram user');
    req.user = db.prepare('SELECT * FROM users WHERE telegram_id=?').get(String(tgUser.id));
    next();
  } catch (e) {
    res.status(401).json({ error: e.message || 'Unauthorized' });
  }
}

app.use('/api/admin', adminLimiter);

function admin(req, res, next) {
  const key = req.get('x-admin-key') || '';
  if (!process.env.ADMIN_KEY || !safeEqual(key, process.env.ADMIN_KEY)) {
    return res.status(401).json({ error: 'Admin authorization required' });
  }
  next();
}

app.get('/api/health', (_req, res) => res.json({ ok: true, demoMode: DEMO_MODE, telegramBotEnabled: Boolean(process.env.BOT_TOKEN), miniAppUrlConfigured: Boolean(process.env.WEB_APP_URL) }));

app.get('/api/me', auth, (req, res) => {
  const u = req.user;
  const completed = db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE user_id=? AND status='approved'").get(u.id).n;
  const pending = db.prepare("SELECT COALESCE(SUM(amount),0) AS n FROM withdrawals WHERE user_id=? AND status='pending'").get(u.id).n;
  const availableBalance = Math.max(0, Number((u.balance - pending).toFixed(2)));
  res.json({ id: u.telegram_id, username: u.username, firstName: u.first_name, balance: availableBalance, completed });
});

app.get('/api/tasks', auth, (req, res) => {
  const tasks = db.prepare(`
    SELECT t.id,t.title,t.description,t.reward,t.url,
      COALESCE(s.status,'available') AS user_status
    FROM tasks t LEFT JOIN submissions s ON s.task_id=t.id AND s.user_id=?
    WHERE t.active=1 ORDER BY t.id DESC
  `).all(req.user.id);
  res.json(tasks);
});

app.post('/api/tasks/:id/submit', auth, (req, res) => {
  const task = db.prepare('SELECT id FROM tasks WHERE id=? AND active=1').get(req.params.id);
  const proof = String(req.body?.proof || '').trim();
  if (!task) return res.status(404).json({ error: 'Task not found' });
  if (proof.length < 4 || proof.length > 1000) return res.status(400).json({ error: 'Add proof between 4 and 1000 characters' });
  try {
    const existing = db.prepare('SELECT id,status FROM submissions WHERE user_id=? AND task_id=?').get(req.user.id, task.id);
    if (existing && existing.status !== 'rejected') {
      return res.status(409).json({ error: 'You have already submitted this task' });
    }
    if (existing) {
      db.prepare("UPDATE submissions SET proof=?,status='pending',created_at=CURRENT_TIMESTAMP,reviewed_at=NULL WHERE id=?").run(proof, existing.id);
    } else {
      db.prepare('INSERT INTO submissions (user_id,task_id,proof) VALUES (?,?,?)').run(req.user.id, task.id, proof);
    }
    res.json({ ok: true, message: 'Proof submitted for review' });
    notifyAdmin('NEON EARN: новое подтверждение задания. Telegram ID: ' + req.user.telegram_id + '. Задание: ' + task.id + '. Проверь его в панели администратора.');
  } catch (error) {
    console.error('Task submission failed:', error);
    res.status(500).json({ error: 'Could not submit proof. Please try again.' });
  }
});

app.get('/api/ledger', auth, (req, res) => {
  res.json(db.prepare('SELECT id,amount,kind,description,created_at AS createdAt FROM ledger WHERE user_id=? ORDER BY id DESC LIMIT 50').all(req.user.id));
});

app.post('/api/withdrawals', auth, (req, res) => {
  const amount = Number(req.body?.amount);
  const method = String(req.body?.method || '').trim();
  const details = String(req.body?.details || '').trim();
  if (!Number.isFinite(amount) || amount < 5 || amount > 10000) return res.status(400).json({ error: 'Minimum withdrawal is $5.00' });
  if (method.length < 2 || details.length < 4 || details.length > 500) return res.status(400).json({ error: 'Enter a payout method and valid payout details' });
  const tx = db.transaction(() => {
    const user = db.prepare('SELECT balance FROM users WHERE id=?').get(req.user.id);
    const pending = db.prepare("SELECT COALESCE(SUM(amount),0) AS n FROM withdrawals WHERE user_id=? AND status='pending'").get(req.user.id).n;
    if (user.balance - pending < amount) throw new Error('Insufficient available balance');
    db.prepare('INSERT INTO withdrawals (user_id,amount,method,details) VALUES (?,?,?,?)').run(req.user.id, amount, method, details);
  });
  try {
    tx();
    notifyAdmin('NEON EARN: новая заявка на вывод 
  catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/api/withdrawals', auth, (req, res) => {
  res.json(db.prepare('SELECT id,amount,method,status,note,created_at AS createdAt FROM withdrawals WHERE user_id=? ORDER BY id DESC LIMIT 30').all(req.user.id));
});

// Admin endpoints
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
    const s = db.prepare('SELECT * FROM submissions WHERE id=?').get(req.params.id);
    if (!s || s.status !== 'pending') throw new Error('Submission not found or already reviewed');
    reviewedTelegramId = db.prepare('SELECT telegram_id FROM users WHERE id=?').get(s.user_id).telegram_id;
    db.prepare("UPDATE submissions SET status=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?").run(approved ? 'approved' : 'rejected', s.id);
    if (approved) {
      const reward = db.prepare('SELECT reward FROM tasks WHERE id=?').get(s.task_id).reward;
      db.prepare('UPDATE users SET balance=balance+? WHERE id=?').run(reward, s.user_id);
      db.prepare('INSERT INTO ledger (user_id,amount,kind,description) VALUES (?,?,?,?)').run(s.user_id, reward, 'credit', 'Task reward');
    }
  });
  try {
    tx();
    notifyUser(reviewedTelegramId, approved ? 'Твоё задание одобрено. Вознаграждение начислено на баланс NEON EARN.' : 'Твоё задание отклонено. Исправь подтверждение и отправь его повторно.');
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/api/admin/withdrawals', admin, (_req, res) => {
  res.json(db.prepare(`
    SELECT w.id,w.amount,w.method,w.details,w.status,w.note,w.created_at AS createdAt,u.telegram_id AS telegramId,u.username
    FROM withdrawals w JOIN users u ON u.id=w.user_id ORDER BY w.id DESC LIMIT 200
  `).all());
});

app.post('/api/admin/withdrawals/:id/review', admin, (req, res) => {
  const approved = req.body?.approved === true;
  const note = String(req.body?.note || '').slice(0, 500);
  let reviewedTelegramId;
  const tx = db.transaction(() => {
    const w = db.prepare('SELECT * FROM withdrawals WHERE id=?').get(req.params.id);
    if (!w || w.status !== 'pending') throw new Error('Withdrawal not found or already reviewed');
    reviewedTelegramId = db.prepare('SELECT telegram_id FROM users WHERE id=?').get(w.user_id).telegram_id;
    if (approved) {
      const u = db.prepare('SELECT balance FROM users WHERE id=?').get(w.user_id);
      if (u.balance < w.amount) throw new Error('Insufficient balance');
      db.prepare('UPDATE users SET balance=balance-? WHERE id=?').run(w.amount, w.user_id);
      db.prepare('INSERT INTO ledger (user_id,amount,kind,description) VALUES (?,?,?,?)').run(w.user_id, -w.amount, 'debit', 'Withdrawal approved — manual payout');
    }
    db.prepare('UPDATE withdrawals SET status=?,note=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?').run(approved ? 'approved' : 'rejected', note, w.id);
  });
  try {
    tx();
    notifyUser(reviewedTelegramId, approved ? 'Твоя заявка на вывод одобрена. Администратор должен выполнить выплату вручную.' : 'Твоя заявка на вывод отклонена.' + (note ? ' Причина: ' + note : ''));
    res.json({ ok: true, message: approved ? 'Approved. Complete payout manually.' : 'Rejected.' });
  } catch (e) { res.status(400).json({ error: e.message }); }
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
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Invalid protocol');
      safeUrl = parsed.toString();
    } catch {
      return res.status(400).json({ error: 'Task link must be a valid HTTP or HTTPS URL' });
    }
  }
  if (title.length < 3 || description.length < 5 || !Number.isFinite(reward) || reward <= 0 || reward > 1000) {
    return res.status(400).json({ error: 'Provide a title, description and reward between $0.01 and $1000' });
  }
  const result = db.prepare('INSERT INTO tasks (title,description,reward,url) VALUES (?,?,?,?)').run(title, description, reward, safeUrl);
  res.json({ ok: true, id: result.lastInsertRowid });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`NEON EARN listening on ${PORT}; database: ${databasePath}`);
  startTelegramBot();
});

function shutdown(signal) {
  console.log(signal + ' received; shutting down NEON EARN.');
  stopTelegramBot();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
 + amount.toFixed(2) + '. Telegram ID: ' + req.user.telegram_id + '. Способ: ' + method + '. Проверь реквизиты в панели администратора.');
    res.json({ ok: true, message: 'Withdrawal request sent for manual review' });
  }
  catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/api/withdrawals', auth, (req, res) => {
  res.json(db.prepare('SELECT id,amount,method,status,note,created_at AS createdAt FROM withdrawals WHERE user_id=? ORDER BY id DESC LIMIT 30').all(req.user.id));
});

// Admin endpoints
app.get('/api/admin/submissions', admin, (_req, res) => {
  res.json(db.prepare(`
    SELECT s.id,s.proof,s.status,s.created_at AS createdAt,u.telegram_id AS telegramId,u.username,t.title,t.reward
    FROM submissions s JOIN users u ON u.id=s.user_id JOIN tasks t ON t.id=s.task_id
    ORDER BY s.id DESC LIMIT 200
  `).all());
});

app.post('/api/admin/submissions/:id/review', admin, (req, res) => {
  const approved = req.body?.approved === true;
  const tx = db.transaction(() => {
    const s = db.prepare('SELECT * FROM submissions WHERE id=?').get(req.params.id);
    if (!s || s.status !== 'pending') throw new Error('Submission not found or already reviewed');
    db.prepare("UPDATE submissions SET status=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?").run(approved ? 'approved' : 'rejected', s.id);
    if (approved) {
      const reward = db.prepare('SELECT reward FROM tasks WHERE id=?').get(s.task_id).reward;
      db.prepare('UPDATE users SET balance=balance+? WHERE id=?').run(reward, s.user_id);
      db.prepare('INSERT INTO ledger (user_id,amount,kind,description) VALUES (?,?,?,?)').run(s.user_id, reward, 'credit', 'Task reward');
    }
  });
  try { tx(); res.json({ ok: true }); } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get('/api/admin/withdrawals', admin, (_req, res) => {
  res.json(db.prepare(`
    SELECT w.id,w.amount,w.method,w.details,w.status,w.note,w.created_at AS createdAt,u.telegram_id AS telegramId,u.username
    FROM withdrawals w JOIN users u ON u.id=w.user_id ORDER BY w.id DESC LIMIT 200
  `).all());
});

app.post('/api/admin/withdrawals/:id/review', admin, (req, res) => {
  const approved = req.body?.approved === true;
  const note = String(req.body?.note || '').slice(0, 500);
  const tx = db.transaction(() => {
    const w = db.prepare('SELECT * FROM withdrawals WHERE id=?').get(req.params.id);
    if (!w || w.status !== 'pending') throw new Error('Withdrawal not found or already reviewed');
    if (approved) {
      const u = db.prepare('SELECT balance FROM users WHERE id=?').get(w.user_id);
      if (u.balance < w.amount) throw new Error('Insufficient balance');
      db.prepare('UPDATE users SET balance=balance-? WHERE id=?').run(w.amount, w.user_id);
      db.prepare('INSERT INTO ledger (user_id,amount,kind,description) VALUES (?,?,?,?)').run(w.user_id, -w.amount, 'debit', 'Withdrawal approved — manual payout');
    }
    db.prepare('UPDATE withdrawals SET status=?,note=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?').run(approved ? 'approved' : 'rejected', note, w.id);
  });
  try { tx(); res.json({ ok: true, message: approved ? 'Approved. Complete payout manually.' : 'Rejected.' }); }
  catch (e) { res.status(400).json({ error: e.message }); }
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
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Invalid protocol');
      safeUrl = parsed.toString();
    } catch {
      return res.status(400).json({ error: 'Task link must be a valid HTTP or HTTPS URL' });
    }
  }
  if (title.length < 3 || description.length < 5 || !Number.isFinite(reward) || reward <= 0 || reward > 1000) {
    return res.status(400).json({ error: 'Provide a title, description and reward between $0.01 and $1000' });
  }
  const result = db.prepare('INSERT INTO tasks (title,description,reward,url) VALUES (?,?,?,?)').run(title, description, reward, safeUrl);
  res.json({ ok: true, id: result.lastInsertRowid });
});

app.listen(PORT, '0.0.0.0', () => console.log(`NEON EARN listening on ${PORT}; database: ${databasePath}`));
