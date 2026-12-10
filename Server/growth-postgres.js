import rateLimit from 'express-rate-limit';
import { one, many, transaction } from './db-postgres.js';

export function registerPostgresGrowthRoutes(app, auth) {
  const kyivDateParts = (date = new Date()) => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(date);
    return Object.fromEntries(parts.map(part => [part.type, part.value]));
  };
  const kyivDate = (date = new Date()) => {
    const p = kyivDateParts(date);
    return p.year + '-' + p.month + '-' + p.day;
  };
  const previousKyivDate = (date = new Date()) => {
    const p = kyivDateParts(date);
    return new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) - 1)).toISOString().slice(0, 10);
  };
  const databaseDate = value => value instanceof Date
    ? value.toISOString().slice(0, 10)
    : String(value || '').slice(0, 10);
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

  app.get('/api/growth', auth, async (req, res) => {
    try {
      const stats = await one(`
        SELECT
          (SELECT COUNT(*)::int FROM submissions WHERE user_id=$1 AND status='approved') AS completed,
          (SELECT COUNT(*)::int FROM users WHERE referred_by=$1) AS invited,
          (SELECT COALESCE(MAX(streak),0)::int FROM daily_claims WHERE user_id=$1) AS "bestStreak"
      `, [req.user.id]);
      await transaction(async tx => {
        for (const item of achievements) {
          if (!item.test(stats)) continue;
          const inserted = await tx.one(
            'INSERT INTO user_achievements (user_id,achievement_key,xp_awarded) VALUES ($1,$2,$3) ON CONFLICT (user_id,achievement_key) DO NOTHING RETURNING id',
            [req.user.id, item.key, item.xp]
          );
          if (inserted) await tx.query('UPDATE users SET xp=xp+$1 WHERE id=$2', [item.xp, req.user.id]);
        }
      });
      const user = await one('SELECT xp FROM users WHERE id=$1', [req.user.id]);
      const last = await one('SELECT claim_date,streak,xp_awarded FROM daily_claims WHERE user_id=$1 ORDER BY claim_date DESC LIMIT 1', [req.user.id]);
      const achievementRows = await many('SELECT achievement_key,unlocked_at FROM user_achievements WHERE user_id=$1 ORDER BY id', [req.user.id]);
      const referralRows = await many(`
        SELECT u.first_name AS "firstName",u.username,u.created_at AS "joinedAt",
          (SELECT COUNT(*)::int FROM submissions s WHERE s.user_id=u.id AND s.status='approved') AS completed,
          EXISTS(SELECT 1 FROM referral_xp_awards r WHERE r.referred_user_id=u.id) AS active
        FROM users u WHERE u.referred_by=$1 ORDER BY u.id DESC LIMIT 50
      `, [req.user.id]);
      const xp = Number(user?.xp || 0);
      const level = levelFor(xp);
      const today = kyivDate();
      const lastClaimDate = databaseDate(last?.claim_date);
      res.json({
        xp, level, levelName: levelName(level), levelProgress: xp % 100, xpToNext: 100 - (xp % 100),
        daily: { claimedToday: lastClaimDate === today, streak: last?.streak || 0, lastClaim: lastClaimDate || null },
        achievements: achievements.map(a => {
          const row = achievementRows.find(x => x.achievement_key === a.key);
          return { key:a.key,title:a.title,description:a.description,xp:a.xp,unlocked:Boolean(row),unlockedAt:row?.unlocked_at || null };
        }),
        referrals: referralRows
      });
    } catch (error) {
      console.error('Growth summary failed:', error.message);
      res.status(500).json({ error: 'Не удалось загрузить прогресс.' });
    }
  });

  app.post('/api/daily-bonus', auth, actionLimiter, async (req, res) => {
    const today = kyivDate();
    const yesterday = previousKyivDate();
    try {
      const result = await transaction(async tx => {
        const previous = await tx.one('SELECT claim_date,streak FROM daily_claims WHERE user_id=$1 ORDER BY claim_date DESC LIMIT 1 FOR UPDATE', [req.user.id]);
        if (previous?.claim_date === today) throw new Error('Ежедневный бонус уже получен. Возвращайся завтра!');
        const streak = databaseDate(previous?.claim_date) === yesterday ? Math.min(Number(previous.streak || 0) + 1, 7) : 1;
        const xp = 5 + (streak - 1) * 2;
        const inserted = await tx.one(
          'INSERT INTO daily_claims (user_id,claim_date,streak,xp_awarded) VALUES ($1,$2,$3,$4) ON CONFLICT (user_id,claim_date) DO NOTHING RETURNING id',
          [req.user.id, today, streak, xp]
        );
        if (!inserted) throw new Error('Ежедневный бонус уже получен. Возвращайся завтра!');
        await tx.query('UPDATE users SET xp=xp+$1 WHERE id=$2', [xp, req.user.id]);
        return { streak, xp };
      });
      res.json({ ok:true, ...result, message:'Получено '+result.xp+' XP! Серия: '+result.streak+' дн.' });
    } catch (error) {
      res.status(409).json({ error: error.message || 'Ежедневный бонус уже получен.' });
    }
  });

  app.get('/api/leaderboard', auth, async (_req, res) => {
    try {
      const rows = await many(`
        SELECT first_name AS "firstName",username,xp,
          (SELECT COUNT(*)::int FROM submissions s WHERE s.user_id=users.id AND s.status='approved') AS completed
        FROM users ORDER BY xp DESC,completed DESC,id ASC LIMIT 10
      `);
      res.json(rows.map((row,index)=>({rank:index+1,name:row.firstName || (row.username ? '@'+row.username : 'Участник NEON EARN'),xp:Number(row.xp),level:levelFor(row.xp),completed:row.completed})));
    } catch (error) {
      res.status(500).json({ error: 'Не удалось загрузить рейтинг.' });
    }
  });

  app.get('/api/advertiser/analytics', auth, async (req,res) => {
    try {
      const campaigns = await many(`
        SELECT c.id,c.title,c.status,c.quantity,c.paid_count AS "paidCount",c.reward,c.total_budget AS "totalBudget",
          (SELECT COUNT(*)::int FROM submissions s WHERE s.task_id=c.task_id AND s.status='pending') AS pending,
          (SELECT COUNT(*)::int FROM submissions s WHERE s.task_id=c.task_id AND s.status='rejected') AS rejected
        FROM advertiser_campaigns c WHERE c.user_id=$1 ORDER BY c.id DESC LIMIT 50
      `, [req.user.id]);
      res.json({ campaigns, totals: {
        campaigns:campaigns.length,
        completed:campaigns.reduce((n,c)=>n+Number(c.paidCount),0),
        pending:campaigns.reduce((n,c)=>n+Number(c.pending),0),
        budget:campaigns.reduce((n,c)=>n+Number(c.totalBudget),0)
      }});
    } catch (error) {
      res.status(500).json({ error: 'Не удалось загрузить аналитику рекламных кампаний.' });
    }
  });

  return actionLimiter;
}
