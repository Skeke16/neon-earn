// VILO AI Free: local, deterministic analytics without external AI or billing.
import rateLimit from 'express-rate-limit';
const sections=new Set(['home','tasks','ads','wallet','menu','profile','support','history','referrals','bonuses','achievements','ranking','games','withdraw']);
const kinds=new Set(['visit','view','heartbeat']);
const DAY=86400;
export function registerViloAnalytics(app,{auth,admin,one,many,run,dialect}){
 const timestamp=()=>Math.floor(Date.now()/1000);
 let lastCleanup=0;
 const cleanup=async now=>{
  if(now-lastCleanup<3600)return;
  lastCleanup=now;
  try{await run('DELETE FROM vilo_activity WHERE seen_at < ?',[now-30*DAY]);}
  catch{lastCleanup=0;console.warn('VILO analytics retention cleanup failed');}
 };
 const limiter=rateLimit({windowMs:60000,limit:120,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Слишком много событий аналитики.'}});
 app.post('/api/activity',limiter,auth,async(req,res)=>{
  const {kind,section}=req.body||{};
  if(!kinds.has(kind)||!sections.has(section))return res.status(400).json({error:'Недопустимое событие.'});
  const now=timestamp(),interval=kind==='heartbeat'?120:60;
  await run('INSERT INTO vilo_activity(user_id,kind,section,bucket,seen_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id,kind,section,bucket) DO UPDATE SET seen_at=excluded.seen_at',[req.user.id,kind,kind==='heartbeat'?'home':section,Math.floor(now/interval),now]);
  await cleanup(now);
  res.json({ok:true});
 });
 app.get('/api/admin/vilo-ai',admin,async(req,res)=>{
  const days=[1,7,30].includes(Number(req.query.days))?Number(req.query.days):7;
  const now=timestamp(),since=now-days*DAY;
  await cleanup(now);
  const cutoff=new Date(since*1000).toISOString(),date=dialect==='sqlite'?cutoff.slice(0,19).replace('T',' '):cutoff;
  const [users,activity,pages,recent,actions,queues,finance,risk,support,inventory]=await Promise.all([
   one('SELECT COUNT(*) AS total,COALESCE(SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END),0) AS new_users FROM users',[date]),
   one("SELECT COUNT(DISTINCT CASE WHEN seen_at>=? THEN user_id END) AS online,COUNT(DISTINCT CASE WHEN seen_at>=? THEN user_id END) AS daily,COUNT(DISTINCT CASE WHEN seen_at>=? THEN user_id END) AS weekly,COUNT(DISTINCT CASE WHEN seen_at>=? THEN user_id END) AS monthly,COUNT(DISTINCT CASE WHEN seen_at>=? THEN user_id END) AS active,COALESCE(SUM(CASE WHEN kind='visit' AND seen_at>=? THEN 1 ELSE 0 END),0) AS visits FROM vilo_activity",[now-300,now-DAY,now-7*DAY,now-30*DAY,since,since]),
   many("SELECT section,COUNT(*) AS views,COUNT(DISTINCT user_id) AS people FROM vilo_activity WHERE kind='view' AND seen_at>=? GROUP BY section ORDER BY COUNT(*) DESC,section",[since]),
   many("SELECT user_id,kind,section,seen_at FROM vilo_activity WHERE kind IN ('view','visit') AND seen_at>=? ORDER BY seen_at DESC,user_id DESC LIMIT 40",[since]),
   one("SELECT (SELECT COUNT(*) FROM submissions WHERE created_at>=?) AS submissions,(SELECT COUNT(*) FROM submissions WHERE created_at>=? AND status='approved') AS approved,(SELECT COUNT(*) FROM withdrawals WHERE created_at>=?) AS withdrawals,(SELECT COUNT(*) FROM crypto_deposits WHERE created_at>=?) AS deposits,(SELECT COUNT(*) FROM advertiser_campaigns WHERE created_at>=?) AS campaigns,(SELECT COUNT(*) FROM support_tickets WHERE created_at>=?) AS tickets",[date,date,date,date,date,date]),
   one("SELECT (SELECT COUNT(*) FROM submissions WHERE status='pending') AS submissions,(SELECT COUNT(*) FROM withdrawals WHERE status IN ('pending','approved')) AS withdrawals,(SELECT COUNT(*) FROM crypto_deposits WHERE status='pending') AS deposits,(SELECT COUNT(*) FROM advertiser_topups WHERE status='pending') AS topups,(SELECT COUNT(*) FROM advertiser_campaigns WHERE status='pending') AS campaigns,(SELECT COUNT(*) FROM support_tickets WHERE status='open') AS tickets"),
   one("SELECT (SELECT COALESCE(SUM(balance),0) FROM users) AS balances,(SELECT COALESCE(SUM(advertiser_balance),0) FROM users) AS ad_balances,(SELECT COALESCE(SUM(amount),0) FROM crypto_deposits WHERE status='approved' AND created_at>=?) AS deposits,(SELECT COALESCE(SUM(amount),0) FROM advertiser_topups WHERE status='approved' AND created_at>=?) AS topups,(SELECT COALESCE(SUM(net_amount),0) FROM withdrawals WHERE status='paid' AND reviewed_at>=?) AS paid,(SELECT COALESCE(SUM(fee),0) FROM withdrawals WHERE status='paid' AND reviewed_at>=?) AS withdrawal_fees,(SELECT COALESCE(SUM(amount),0) FROM referral_commissions WHERE created_at>=?) + (SELECT COALESCE(SUM(amount),0) FROM ledger WHERE kind='referral_task' AND created_at>=?) AS referral_costs",[date,date,date,date,date,date]),
   many("SELECT user_id,COUNT(*) AS rejected FROM submissions WHERE status='rejected' AND created_at>=? GROUP BY user_id HAVING COUNT(*)>=3 ORDER BY COUNT(*) DESC,user_id LIMIT 30",[date]),
   one("SELECT COUNT(*) AS total,COALESCE(SUM(CASE WHEN status='open' THEN 1 ELSE 0 END),0) AS open,COALESCE(SUM(CASE WHEN status='open' AND created_at<? THEN 1 ELSE 0 END),0) AS older_day FROM support_tickets",[dialect==='sqlite'?new Date((now-DAY)*1000).toISOString().slice(0,19).replace('T',' '):new Date((now-DAY)*1000).toISOString()]),
   one("SELECT (SELECT COUNT(*) FROM tasks WHERE active=1) AS active_tasks,(SELECT COUNT(*) FROM users WHERE balance<0 OR advertiser_balance<0) AS invalid_balances,(SELECT COUNT(*) FROM users WHERE referred_by=id) AS self_referrals")
  ]);
  const num=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,Number(v)||0]));
  const totals={...num(users),...num(activity)},pending=num(queues),business=num(actions),advice=[];
  if(!totals.active)advice.push('Пока нет событий посещаемости за период. Сбор начинается после установки обновления.');
  if(pending.tickets)advice.push('Ответь на открытые обращения: '+pending.tickets+'.');
  if(pending.submissions)advice.push('Проверь задания, ожидающие модерации: '+pending.submissions+'.');
  if(pending.withdrawals)advice.push('Проверь заявки на вывод: '+pending.withdrawals+'. Не отмечай выплату без фактического перевода.');
  if(pending.deposits+pending.topups)advice.push('Проверь заявки на пополнение по блокчейну: '+(pending.deposits+pending.topups)+'.');
  if(pending.campaigns)advice.push('Проверь рекламные кампании: '+pending.campaigns+'.');
  if(!advice.length)advice.push('Очереди модерации пусты. Продолжай следить за посещаемостью.');
  const diagnostics={database:true,telegramConfigured:Boolean(process.env.BOT_TOKEN),adminConfigured:Boolean(process.env.ADMIN_TELEGRAM_ID||process.env.ADMIN_KEY?.length>=32),...num(inventory)};
  const risks=risk.map(x=>({userId:String(x.user_id),rejected:Number(x.rejected),reason:'Повторные отклонения заданий — требуется ручная проверка'}));
  const development=[];
  if(!diagnostics.active_tasks)development.push('Добавь доступные задания: сейчас активных нет.');
  if(totals.active&&pages.length)development.push('Самый посещаемый раздел: '+pages[0].section+'. Сравни спрос и доступность заданий.');
  if(Number(support.older_day))development.push('Сократи время ответа: есть обращения старше суток.');
  if(!development.length)development.push('Накопи больше статистики, прежде чем делать выводы о росте.');
  res.json({diagnostics,finance:num(finance),risks,support:num(support),development,mode:'rules-free',days,generatedAt:now,totals,pending,business,pages:pages.map(x=>({section:x.section,views:Number(x.views),people:Number(x.people)})),recent:recent.map(x=>({userId:String(x.user_id),kind:x.kind,section:x.section,seenAt:Number(x.seen_at)})),advice});
 });
}

