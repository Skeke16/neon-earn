import rateLimit from 'express-rate-limit';

export function registerGrowthRoutes(app, db, auth) {
  const kyivDateParts = (date = new Date()) => {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone:'Europe/Kyiv', year:'numeric', month:'2-digit', day:'2-digit' }).formatToParts(date);
    return Object.fromEntries(parts.map(part => [part.type, part.value]));
  };
  const kyivDate = (date = new Date()) => {
    const values = kyivDateParts(date);
    return values.year + '-' + values.month + '-' + values.day;
  };
  // Subtract a calendar day in the Kyiv timezone, not 24 elapsed hours:
  // a DST transition can make the local day 23 or 25 hours long.
  const previousKyivDate = (date = new Date()) => {
    const today = kyivDateParts(date);
    return new Date(Date.UTC(Number(today.year), Number(today.month) - 1, Number(today.day) - 1))
      .toISOString().slice(0, 10);
  };
  const userColumns = db.prepare('PRAGMA table_info(users)').all().map(row => row.name);
  if (!userColumns.includes('xp')) db.exec('ALTER TABLE users ADD COLUMN xp INTEGER NOT NULL DEFAULT 0');

  db.exec(`
    CREATE TABLE IF NOT EXISTS daily_claims (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      claim_date TEXT NOT NULL,
      streak INTEGER NOT NULL,
      xp_awarded INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, claim_date)
    );
    CREATE TABLE IF NOT EXISTS user_achievements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      achievement_key TEXT NOT NULL,
      xp_awarded INTEGER NOT NULL,
      unlocked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, achievement_key)
    );
    CREATE TABLE IF NOT EXISTS referral_xp_awards (
      referred_user_id INTEGER PRIMARY KEY REFERENCES users(id),
      referrer_id INTEGER NOT NULL REFERENCES users(id),
      xp_awarded INTEGER NOT NULL DEFAULT 25,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TRIGGER IF NOT EXISTS growth_submission_insert
    AFTER INSERT ON submissions WHEN NEW.status='approved'
    BEGIN
      UPDATE users SET xp=xp+10 WHERE id=NEW.user_id;
      INSERT OR IGNORE INTO referral_xp_awards (referred_user_id,referrer_id)
        SELECT id,referred_by FROM users WHERE id=NEW.user_id AND referred_by IS NOT NULL;
      UPDATE users SET xp=xp+25 WHERE id=(SELECT referrer_id FROM referral_xp_awards WHERE referred_user_id=NEW.user_id) AND changes()=1;
    END;
    CREATE TRIGGER IF NOT EXISTS growth_submission_approve
    AFTER UPDATE OF status ON submissions
    WHEN NEW.status='approved' AND OLD.status<>'approved'
    BEGIN
      UPDATE users SET xp=xp+10 WHERE id=NEW.user_id;
      INSERT OR IGNORE INTO referral_xp_awards (referred_user_id,referrer_id)
        SELECT id,referred_by FROM users WHERE id=NEW.user_id AND referred_by IS NOT NULL;
      UPDATE users SET xp=xp+25 WHERE id=(SELECT referrer_id FROM referral_xp_awards WHERE referred_user_id=NEW.user_id) AND changes()=1;
    END;
  `);

  const actionLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 15,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Слишком много попыток. Подожди 10 минут и попробуй снова.' }
  });

  const levelFor = xp => Math.floor(Math.max(0, Number(xp) || 0) / 100) + 1;
  const levelName = level => level >= 10 ? 'Киберлегенда' : level >= 5 ? 'Хакер' : level >= 3 ? 'Боец' : 'Новичок';
  const achievements = [
    { key: 'first_task', title: 'Первый шаг', description: 'Выполни первое задание', xp: 15, test: s => s.completed >= 1 },
    { key: 'tasks_10', title: 'Десятка', description: 'Выполни 10 заданий', xp: 25, test: s => s.completed >= 10 },
    { key: 'tasks_50', title: 'Машина заданий', description: 'Выполни 50 заданий', xp: 50, test: s => s.completed >= 50 },
    { key: 'referral_1', title: 'Своя команда', description: 'Пригласи первого друга', xp: 20, test: s => s.invited >= 1 },
    { key: 'referral_5', title: 'Лидер команды', description: 'Пригласи 5 друзей', xp: 50, test: s => s.invited >= 5 },
    { key: 'streak_7', title: 'Неделя в деле', description: 'Собери серию из 7 ежедневных входов', xp: 75, test: s => s.bestStreak >= 7 }
  ];

  app.get('/api/growth', auth, (req, res) => {
    const user = db.prepare('SELECT xp FROM users WHERE id=?').get(req.user.id);
    const completed = db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE user_id=? AND status='approved'").get(req.user.id).n;
    const invited = db.prepare('SELECT COUNT(*) AS n FROM users WHERE referred_by=?').get(req.user.id).n;
    const bestStreak = db.prepare('SELECT COALESCE(MAX(streak),0) AS n FROM daily_claims WHERE user_id=?').get(req.user.id).n;
    const stats = { completed, invited, bestStreak };
    const unlock = db.transaction(() => {
      for (const item of achievements) {
        if (item.test(stats)) {
          const inserted = db.prepare('INSERT OR IGNORE INTO user_achievements (user_id,achievement_key,xp_awarded) VALUES (?,?,?)').run(req.user.id, item.key, item.xp);
          if (inserted.changes) db.prepare('UPDATE users SET xp=xp+? WHERE id=?').run(item.xp, req.user.id);
        }
      }
    });
    unlock();
    const xp = db.prepare('SELECT xp FROM users WHERE id=?').get(req.user.id).xp;
    const level = levelFor(xp);
    const last = db.prepare('SELECT claim_date,streak,xp_awarded FROM daily_claims WHERE user_id=? ORDER BY claim_date DESC LIMIT 1').get(req.user.id);
    const today = kyivDate();
    const achievementRows = db.prepare('SELECT achievement_key,unlocked_at FROM user_achievements WHERE user_id=? ORDER BY id').all(req.user.id);
    const referralRows = db.prepare(`
      SELECT u.first_name AS firstName,u.username,u.created_at AS joinedAt,
        (SELECT COUNT(*) FROM submissions s WHERE s.user_id=u.id AND s.status='approved') AS completed,
        EXISTS(SELECT 1 FROM referral_xp_awards r WHERE r.referred_user_id=u.id) AS active
      FROM users u WHERE u.referred_by=? ORDER BY u.id DESC LIMIT 50
    `).all(req.user.id);
    res.json({
      xp, level, levelName: levelName(level), levelProgress: xp % 100, xpToNext: 100 - (xp % 100),
      daily: { claimedToday: last?.claim_date === today, streak: last?.streak || 0, lastClaim: last?.claim_date || null },
      achievements: achievements.map(a => ({ key:a.key,title:a.title,description:a.description,xp:a.xp,unlocked:achievementRows.some(x => x.achievement_key === a.key),unlockedAt:achievementRows.find(x => x.achievement_key === a.key)?.unlocked_at || null })),
      referrals: referralRows
    });
  });

  app.post('/api/daily-bonus', auth, actionLimiter, (req, res) => {
    const today = kyivDate();
    const yesterday = previousKyivDate();
    try {
      const result = db.transaction(() => {
        const existing = db.prepare('SELECT id FROM daily_claims WHERE user_id=? AND claim_date=?').get(req.user.id, today);
        if (existing) throw new Error('Ежедневный бонус уже получен. Возвращайся завтра!');
        const previous = db.prepare('SELECT streak FROM daily_claims WHERE user_id=? ORDER BY claim_date DESC LIMIT 1').get(req.user.id);
        const previousDate = db.prepare('SELECT claim_date FROM daily_claims WHERE user_id=? ORDER BY claim_date DESC LIMIT 1').get(req.user.id);
        const streak = previousDate?.claim_date === yesterday ? Math.min((previous?.streak || 0) + 1, 7) : 1;
        const xp = 5 + (streak - 1) * 2;
        db.prepare('INSERT INTO daily_claims (user_id,claim_date,streak,xp_awarded) VALUES (?,?,?,?)').run(req.user.id,today,streak,xp);
        db.prepare('UPDATE users SET xp=xp+? WHERE id=?').run(xp,req.user.id);
        return { streak, xp };
      })();
      res.json({ ok:true, ...result, message:'Получено '+result.xp+' XP! Серия: '+result.streak+' дн.' });
    } catch (error) { res.status(409).json({ error:error.message }); }
  });

  app.get('/api/leaderboard', auth, (_req, res) => {
    const rows = db.prepare(`
      SELECT first_name AS firstName,username,xp,
        (SELECT COUNT(*) FROM submissions s WHERE s.user_id=users.id AND s.status='approved') AS completed
      FROM users ORDER BY xp DESC,completed DESC,id ASC LIMIT 10
    `).all();
    res.json(rows.map((row,index)=>({rank:index+1,name:row.firstName || (row.username ? '@'+row.username : 'Участник NEON EARN'),xp:row.xp,level:levelFor(row.xp),completed:row.completed})));
  });

  app.get('/api/advertiser/analytics', auth, (req,res) => {
    const campaigns = db.prepare(`
      SELECT c.id,c.title,c.status,c.quantity,c.paid_count AS paidCount,c.reward,c.total_budget AS totalBudget,
        (SELECT COUNT(*) FROM submissions s WHERE s.task_id=c.task_id AND s.status='pending') AS pending,
        (SELECT COUNT(*) FROM submissions s WHERE s.task_id=c.task_id AND s.status='rejected') AS rejected
      FROM advertiser_campaigns c WHERE c.user_id=? ORDER BY c.id DESC LIMIT 50
    `).all(req.user.id);
    res.json({ campaigns, totals: {
      campaigns:campaigns.length,
      completed:campaigns.reduce((n,c)=>n+c.paidCount,0),
      pending:campaigns.reduce((n,c)=>n+c.pending,0),
      budget:campaigns.reduce((n,c)=>n+c.totalBudget,0)
    }});
  });
  return actionLimiter;
}
