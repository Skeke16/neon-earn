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
  const [users,activity,pages,recent,actions,queues]=await Promise.all([
   one('SELECT COUNT(*) AS total,COALESCE(SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END),0) AS new_users FROM users',[date]),
   one("SELECT COUNT(DISTINCT CASE WHEN seen_at>=? THEN user_id END) AS online,COUNT(DISTINCT CASE WHEN seen_at>=? THEN user_id END) AS daily,COUNT(DISTINCT CASE WHEN seen_at>=? THEN user_id END) AS weekly,COUNT(DISTINCT CASE WHEN seen_at>=? THEN user_id END) AS monthly,COUNT(DISTINCT CASE WHEN seen_at>=? THEN user_id END) AS active,COALESCE(SUM(CASE WHEN kind='visit' AND seen_at>=? THEN 1 ELSE 0 END),0) AS visits FROM vilo_activity",[now-300,now-DAY,now-7*DAY,now-30*DAY,since,since]),
   many("SELECT section,COUNT(*) AS views,COUNT(DISTINCT user_id) AS people FROM vilo_activity WHERE kind='view' AND seen_at>=? GROUP BY section ORDER BY COUNT(*) DESC,section",[since]),
   many("SELECT user_id,kind,section,seen_at FROM vilo_activity WHERE kind IN ('view','visit') AND seen_at>=? ORDER BY seen_at DESC,user_id DESC LIMIT 40",[since]),
   one("SELECT (SELECT COUNT(*) FROM submissions WHERE created_at>=?) AS submissions,(SELECT COUNT(*) FROM submissions WHERE created_at>=? AND status='approved') AS approved,(SELECT COUNT(*) FROM withdrawals WHERE created_at>=?) AS withdrawals,(SELECT COUNT(*) FROM crypto_deposits WHERE created_at>=?) AS deposits,(SELECT COUNT(*) FROM advertiser_campaigns WHERE created_at>=?) AS campaigns,(SELECT COUNT(*) FROM support_tickets WHERE created_at>=?) AS tickets",[date,date,date,date,date,date]),
   one("SELECT (SELECT COUNT(*) FROM submissions WHERE status='pending') AS submissions,(SELECT COUNT(*) FROM withdrawals WHERE status IN ('pending','approved')) AS withdrawals,(SELECT COUNT(*) FROM crypto_deposits WHERE status='pending') AS deposits,(SELECT COUNT(*) FROM advertiser_topups WHERE status='pending') AS topups,(SELECT COUNT(*) FROM advertiser_campaigns WHERE status='pending') AS campaigns,(SELECT COUNT(*) FROM support_tickets WHERE status='open') AS tickets")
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
  res.json({mode:'rules-free',days,generatedAt:now,totals,pending,business,pages:pages.map(x=>({section:x.section,views:Number(x.views),people:Number(x.people)})),recent:recent.map(x=>({userId:String(x.user_id),kind:x.kind,section:x.section,seenAt:Number(x.seen_at)})),advice});
 });
}
