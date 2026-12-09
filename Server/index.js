import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import path from 'node:path';

const app = express();
const PORT = Number(process.env.PORT || 3001);
const DEMO_MODE = process.env.DEMO_MODE === 'true';
const DB_PATH = process.env.DB_PATH || path.resolve('neon-earn.sqlite');

// On Render, attach a Persistent Disk and set DB_PATH=/var/data/neon-earn.sqlite
// so user balances, tasks and withdrawals survive service restarts/redeploys.
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

const allowedOrigins = process.env.WEB_ORIGIN
  ? process.env.WEB_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean)
  : true;

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

// Database schema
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

// Seed example tasks only when the tasks table is empty.
const taskCount = db.prepare('SELECT COUNT(*) AS n FROM tasks').get().n;
if (taskCount === 0) {
  const addTask = db.prepare(
    'INSERT INTO tasks (title, description, reward, url) VALUES (?, ?, ?, ?)'
  );
  addTask.run(
    'Visit advertiser website',
    'Open the advertiser website, review the landing page and submit a short confirmation.',
    0.5,
    'https://example.com'
  );
  addTask.run(
    'Try a product demo',
    'Explore the demo provided by the advertiser and describe one feature you found.',
    1.25,
    'https://example.com'
  );
  addTask.run(
    'Share campaign feedback',
    'Read the campaign brief and submit useful feedback. Do not post spam or misleading reviews.',
    0.75,
    'https://example.com'
  );
}

function safeEqual(a, b) {
  const aa = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}

function validateTelegramInitData(initData) {
  if (!process.env.BOT_TOKEN) {
    throw new Error('BOT_TOKEN is not configured on the server');
  }
  if (!initData) throw new Error('Telegram init data is missing');

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) throw new Error('Missing Telegram signature');

  params.delete('hash');
  const authDate = Number(params.get('auth_date') || 0);
  const now = Math.floor(Date.now() / 1000);
  if (!authDate || Math.abs(now - authDate) > 86400) {
    throw new Error('Telegram login data expired');
  }

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(process.env.BOT_TOKEN)
    .digest();
  const expectedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  if (!safeEqual(expectedHash, hash)) {
    throw new Error('Invalid Telegram signature');
  }

  let user;
  try {
    user = JSON.parse(params.get('user') || '{}');
  } catch {
    throw new Error('Invalid Telegram user data');
  }
  if (!user.id) throw new Error('Telegram user is missing');
  return user;
}

function auth(req, res, next) {
  try {
    let telegramUser;
    if (DEMO_MODE && req.get('x-demo-user') === 'local-preview') {
      telegramUser = {
        id: 900000001,
        username: 'demo_user',
        first_name: 'Demo'
      };
    } else {
      telegramUser = validateTelegramInitData(req.get('x-telegram-init-data') || '');
    }

    const upsertUser = db.prepare(`
      INSERT INTO users (telegram_id, username, first_name)
      VALUES (?, ?, ?)
      ON CONFLICT(telegram_id) DO UPDATE SET
        username = excluded.username,
        first_name = excluded.first_name
    `);
    upsertUser.run(
      String(telegramUser.id),
      telegramUser.username || null,
      telegramUser.first_name || 'Telegram user'
    );

    req.user = db
      .prepare('SELECT * FROM users WHERE telegram_id = ?')
      .get(String(telegramUser.id));
    next();
  } catch (error) {
    res.status(401).json({ error: error.message || 'Unauthorized' });
  }
}

function admin(req, res, next) {
  const suppliedKey = req.get('x-admin-key') || '';
  if (!process.env.ADMIN_KEY || !safeEqual(suppliedKey, process.env.ADMIN_KEY)) {
    return res.status(401).json({ error: 'Admin authorization required' });
  }
  next();
}

function positiveInteger(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

// Main page: makes the Render primary URL display a useful status page.
app.get('/', (_req, res) => {
  res
    .status(200)
    .type('html')
    .send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#101014">
  <title>NEON EARN — API</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; background: #101014; color: #f5f5f7; font: 16px/1.6 Arial, sans-serif; }
    main { width: min(100%, 520px); padding: 32px; border: 1px solid #34343d; border-radius: 20px; background: #191920; box-shadow: 0 18px 60px #0008; }
    .logo { color: #a78bfa; font-size: 13px; font-weight: 700; letter-spacing: .22em; }
    h1 { margin: 8px 0; font-size: clamp(30px, 8vw, 44px); }
    p { color: #b9b9c5; }
    .status { display: inline-flex; align-items: center; gap: 9px; margin: 14px 0; padding: 8px 12px; border: 1px solid #285c43; border-radius: 999px; color: #86efac; background: #123322; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: #4ade80; }
    a { color: #c4b5fd; }
    code { color: #ddd6fe; }
    .small { margin-top: 24px; font-size: 13px; color: #858592; }
  </style>
</head>
<body>
  <main>
    <div class="logo">NEON EARN</div>
    <h1>API is online</h1>
    <div class="status"><span class="dot"></span> Server is running</div>
    <p>The NEON EARN backend has started successfully. This page confirms that the server is reachable.</p>
    <p>API health check: <a href="/api/health">/api/health</a></p>
    <p class="small">This is the backend status page, not the full application interface.</p>
  </main>
</body>
</html>`);
});

app.get('/api/health', (_req, res) => {
  try {
    db.prepare('SELECT 1').get();
    res.json({ ok: true, service: 'neon-earn-api', database: 'connected', demoMode: DEMO_MODE });
  } catch (error) {
    console.error('Health check failed:', error);
    res.status(503).json({ ok: false, error: 'Database unavailable' });
  }
});

app.get('/api/me', auth, (req, res) => {
  const user = req.user;
  const completed = db
    .prepare("SELECT COUNT(*) AS n FROM submissions WHERE user_id = ? AND status = 'approved'")
    .get(user.id).n;
  res.json({
    id: user.telegram_id,
    username: user.username,
    firstName: user.first_name,
    balance: user.balance,
    completed
  });
});

app.get('/api/tasks', auth, (req, res) => {
  const tasks = db.prepare(`
    SELECT t.id, t.title, t.description, t.reward, t.url,
      COALESCE(s.status, 'available') AS user_status
    FROM tasks t
    LEFT JOIN submissions s ON s.task_id = t.id AND s.user_id = ?
    WHERE t.active = 1
    ORDER BY t.id DESC
  `).all(req.user.id);
  res.json(tasks);
});

app.post('/api/tasks/:id/submit', auth, (req, res) => {
  const taskId = positiveInteger(req.params.id);
  if (!taskId) return res.status(400).json({ error: 'Invalid task ID' });

  const task = db
    .prepare('SELECT id FROM tasks WHERE id = ? AND active = 1')
    .get(taskId);
  const proof = String(req.body?.proof || '').trim();

  if (!task) return res.status(404).json({ error: 'Task not found' });
  if (proof.length < 4 || proof.length > 1000) {
    return res.status(400).json({ error: 'Add proof between 4 and 1000 characters' });
  }

  try {
    db.prepare('INSERT INTO submissions (user_id, task_id, proof) VALUES (?, ?, ?)')
      .run(req.user.id, task.id, proof);
    return res.json({ ok: true, message: 'Proof submitted for review' });
  } catch (error) {
    if (String(error.code || '').startsWith('SQLITE_CONSTRAINT')) {
      return res.status(409).json({ error: 'You have already submitted this task' });
    }
    throw error;
  }
});

app.get('/api/ledger', auth, (req, res) => {
  const entries = db.prepare(`
    SELECT id, amount, kind, description, created_at AS createdAt
    FROM ledger WHERE user_id = ? ORDER BY id DESC LIMIT 50
  `).all(req.user.id);
  res.json(entries);
});

app.post('/api/withdrawals', auth, (req, res) => {
  const amount = Number(req.body?.amount);
  const method = String(req.body?.method || '').trim();
  const details = String(req.body?.details || '').trim();

  if (!Number.isFinite(amount) || amount < 5 || amount > 10000) {
    return res.status(400).json({ error: 'Minimum withdrawal is $5.00; maximum is $10,000.00' });
  }
  if (method.length < 2 || method.length > 80 || details.length < 4 || details.length > 500) {
    return res.status(400).json({ error: 'Enter a payout method and valid payout details' });
  }

  const createWithdrawal = db.transaction(() => {
    const user = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
    if (!user) throw new Error('User not found');
    const pending = db.prepare(`
      SELECT COALESCE(SUM(amount), 0) AS n
      FROM withdrawals WHERE user_id = ? AND status = 'pending'
    `).get(req.user.id).n;
    if (user.balance - pending < amount) throw new Error('Insufficient available balance');
    db.prepare('INSERT INTO withdrawals (user_id, amount, method, details) VALUES (?, ?, ?, ?)')
      .run(req.user.id, amount, method, details);
  });

  try {
    createWithdrawal();
    res.json({ ok: true, message: 'Withdrawal request sent for manual review' });
  } catch (error) {
    res.status(400).json({ error: error.message || 'Could not create withdrawal request' });
  }
});

app.get('/api/withdrawals', auth, (req, res) => {
  const withdrawals = db.prepare(`
    SELECT id, amount, method, status, note, created_at AS createdAt
    FROM withdrawals WHERE user_id = ? ORDER BY id DESC LIMIT 30
  `).all(req.user.id);
  res.json(withdrawals);
});

// Admin endpoints
app.get('/api/admin/submissions', admin, (_req, res) => {
  const submissions = db.prepare(`
    SELECT s.id, s.proof, s.status, s.created_at AS createdAt,
      u.telegram_id AS telegramId, u.username, t.title, t.reward
    FROM submissions s
    JOIN users u ON u.id = s.user_id
    JOIN tasks t ON t.id = s.task_id
    ORDER BY s.id DESC LIMIT 200
  `).all();
  res.json(submissions);
});

app.post('/api/admin/submissions/:id/review', admin, (req, res) => {
  const submissionId = positiveInteger(req.params.id);
  if (!submissionId) return res.status(400).json({ error: 'Invalid submission ID' });
  if (typeof req.body?.approved !== 'boolean') {
    return res.status(400).json({ error: 'approved must be true or false' });
  }

  const reviewSubmission = db.transaction(() => {
    const submission = db.prepare('SELECT * FROM submissions WHERE id = ?').get(submissionId);
    if (!submission || submission.status !== 'pending') {
      throw new Error('Submission not found or already reviewed');
    }
    db.prepare(`UPDATE submissions SET status = ?, reviewed_at = CURRENT_TIMESTAMP WHERE id = ?`)
      .run(req.body.approved ? 'approved' : 'rejected', submission.id);

    if (req.body.approved) {
      const task = db.prepare('SELECT reward FROM tasks WHERE id = ?').get(submission.task_id);
      if (!task) throw new Error('Task not found');
      db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?')
        .run(task.reward, submission.user_id);
      db.prepare(`INSERT INTO ledger (user_id, amount, kind, description) VALUES (?, ?, ?, ?)`)
        .run(submission.user_id, task.reward, 'credit', 'Task reward');
    }
  });

  try {
    reviewSubmission();
    res.json({ ok: true, message: req.body.approved ? 'Submission approved and reward credited' : 'Submission rejected' });
  } catch (error) {
    res.status(400).json({ error: error.message || 'Could not review submission' });
  }
});

app.get('/api/admin/withdrawals', admin, (_req, res) => {
  const withdrawals = db.prepare(`
    SELECT w.id, w.amount, w.method, w.details, w.status, w.note,
      w.created_at AS createdAt, u.telegram_id AS telegramId, u.username
    FROM withdrawals w
    JOIN users u ON u.id = w.user_id
    ORDER BY w.id DESC LIMIT 200
  `).all();
  res.json(withdrawals);
});

app.post('/api/admin/withdrawals/:id/review', admin, (req, res) => {
  const withdrawalId = positiveInteger(req.params.id);
  if (!withdrawalId) return res.status(400).json({ error: 'Invalid withdrawal ID' });
  if (typeof req.body?.approved !== 'boolean') {
    return res.status(400).json({ error: 'approved must be true or false' });
  }
  const note = String(req.body?.note || '').slice(0, 500);

  const reviewWithdrawal = db.transaction(() => {
    const withdrawal = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(withdrawalId);
    if (!withdrawal || withdrawal.status !== 'pending') {
      throw new Error('Withdrawal not found or already reviewed');
    }

    if (req.body.approved) {
      const user = db.prepare('SELECT balance FROM users WHERE id = ?').get(withdrawal.user_id);
      if (!user || user.balance < withdrawal.amount) throw new Error('Insufficient balance');
      db.prepare('UPDATE users SET balance = balance - ? WHERE id = ?')
        .run(withdrawal.amount, withdrawal.user_id);
      db.prepare(`INSERT INTO ledger (user_id, amount, kind, description) VALUES (?, ?, ?, ?)`)
        .run(withdrawal.user_id, -withdrawal.amount, 'debit', 'Withdrawal approved — manual payout');
    }

    db.prepare(`
      UPDATE withdrawals
      SET status = ?, note = ?, reviewed_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(req.body.approved ? 'approved' : 'rejected', note, withdrawal.id);
  });

  try {
    reviewWithdrawal();
    res.json({
      ok: true,
      message: req.body.approved
        ? 'Approved. Complete payout manually.'
        : 'Withdrawal rejected.'
    });
  } catch (error) {
    res.status(400).json({ error: error.message || 'Could not review withdrawal' });
  }
});

app.post('/api/admin/tasks', admin, (req, res) => {
  const title = String(req.body?.title || '').trim();
  const description = String(req.body?.description || '').trim();
  const reward = Number(req.body?.reward);
  const url = String(req.body?.url || '').trim();

  if (title.length < 3 || title.length > 150 || description.length < 5 || description.length > 2000 ||
      !Number.isFinite(reward) || reward <= 0 || reward > 1000) {
    return res.status(400).json({
      error: 'Provide a title (3–150 characters), description (5–2000 characters) and reward between $0.01 and $1000'
    });
  }
  if (url) {
    try {
      const parsedUrl = new URL(url);
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error('Invalid protocol');
    } catch {
      return res.status(400).json({ error: 'Task URL must be a valid http or https URL' });
    }
  }

  const result = db.prepare(
    'INSERT INTO tasks (title, description, reward, url) VALUES (?, ?, ?, ?)'
  ).run(title, description, reward, url || null);
  res.status(201).json({ ok: true, id: result.lastInsertRowid });
});

// Unknown API routes return JSON; unknown browser routes return a clear 404 page.
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

app.use((_req, res) => {
  res.status(404).type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not found — NEON EARN</title></head><body style="margin:0;padding:40px;background:#101014;color:#f5f5f7;font:16px Arial;text-align:center"><h1>404 — Page not found</h1><p><a style="color:#c4b5fd" href="/">Back to NEON EARN status</a></p></body></html>`);
});

app.use((error, _req, res, _next) => {
  console.error('Unhandled request error:', error);
  if (res.headersSent) return;
  if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  res.status(500).json({ error: 'Internal server error' });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`NEON EARN API listening on port ${PORT}`);
  console.log(`Database: ${DB_PATH}`);
  console.log(`Demo mode: ${DEMO_MODE ? 'enabled' : 'disabled'}`);
});

function shutdown(signal) {
  console.log(`${signal} received. Shutting down NEON EARN API...`);
  server.close(() => {
    try {
      db.close();
      process.exit(0);
    } catch (error) {
      console.error('Error while closing database:', error);
      process.exit(1);
    }
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
