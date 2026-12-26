import crypto from 'node:crypto';
import { registerViloAnalytics } from './vilo-analytics.js';
import { query as analyticsQuery } from './db-postgres.js';
import rateLimit from 'express-rate-limit';
import { one, many, transaction, closeDatabase } from './db-postgres.js';
import { registerPostgresGrowthRoutes } from './growth-postgres.js';
import { startTelegramBot, notifyAdmin, notifyUser, stopTelegramBot, getBotUsername } from './bot.js';
import { isCentAmount, percentFee, campaignRefund } from './amounts.js';
import { channelLinkError, channelUsernameFromUrl } from './telegram-channel.js';

// Check TRON mainnet prefix and Base58Check before displaying a receiving address.
function validTronAddress(address) {
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) return false;
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let value = 0n;
  for (const digit of address) value = value * 58n + BigInt(alphabet.indexOf(digit));
  const bytes = Buffer.from(value.toString(16).padStart(50, '0'), 'hex');
  if (bytes.length !== 25 || bytes[0] !== 0x41) return false;
  const hash = input => crypto.createHash('sha256').update(input).digest();
  return hash(hash(bytes.subarray(0,21))).subarray(0,4).equals(bytes.subarray(21));
}

function safeEqual(a,b) {
  const aa=Buffer.from(String(a)); const bb=Buffer.from(String(b));
  return aa.length===bb.length && crypto.timingSafeEqual(aa,bb);
}
// Telegram never refreshes initData while the Mini App stays open, so a short window logs users out
// of a perfectly valid session. 24 hours matches Telegram's own guidance for server-side checks.
const TELEGRAM_AUTH_MAX_AGE_SECONDS=Number(process.env.TELEGRAM_AUTH_MAX_AGE_SECONDS)>0?Number(process.env.TELEGRAM_AUTH_MAX_AGE_SECONDS):86400;
export function validateTelegramInitData(initData) {
  if(!process.env.BOT_TOKEN) throw new Error('Не настроен токен Telegram-бота');
  const params=new URLSearchParams(initData); const hash=params.get('hash');
  if(!hash) throw new Error('Отсутствует подпись Telegram');
  params.delete('hash');
  const authDate=Number(params.get('auth_date')||0); const now=Math.floor(Date.now()/1000);
  if(!authDate||authDate>now+60||now-authDate>TELEGRAM_AUTH_MAX_AGE_SECONDS) throw new Error('Срок действия данных входа Telegram истёк. Закрой приложение и открой его заново.');
  const check=[...params.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n');
  const secret=crypto.createHmac('sha256','WebAppData').update(process.env.BOT_TOKEN).digest();
  const expected=crypto.createHmac('sha256',secret).update(check).digest('hex');
  if(!safeEqual(expected,hash)) throw new Error('Неверная подпись Telegram');
  const user=JSON.parse(params.get('user')||'{}');
  if(!user.id||!Number.isSafeInteger(Number(user.id))) throw new Error('Данные пользователя Telegram отсутствуют или некорректны');
  user.start_param=params.get('start_param')||'';
  return user;
}
function money(value) { return Number(Number(value||0).toFixed(2)); }
function validId(value) { return /^\d{1,18}$/.test(String(value||'')); }
// Only called inside the unique transition to approved, under the task lock.
// The upsert serializes concurrent credits for the same referrer across campaigns.
async function creditTaskReferral(tx,worker,task){
  if(!task.campaign_id)return;
  const user=await tx.one('SELECT referred_by FROM users WHERE id=$1',[worker]);
  const id=user?.referred_by;
  if(!id || String(id)===String(worker))return;
  const cents=Math.round(Number(task.reward)*100);
  const row=await tx.one(`INSERT INTO referral_task_totals(referrer_id,reward_cents) VALUES($1,$2)
    ON CONFLICT(referrer_id) DO UPDATE SET reward_cents=referral_task_totals.reward_cents+EXCLUDED.reward_cents
    RETURNING reward_cents/20 - (reward_cents-$2::bigint)/20 AS due`,[id,cents]);
  const bonus=Number(row.due)/100;
  if(bonus>0){
    await tx.query('UPDATE users SET balance=balance+$1 WHERE id=$2',[bonus,id]);
    await tx.query("INSERT INTO ledger(user_id,amount,kind,description) VALUES($1,$2,'referral_task',$3)",[id,bonus,'Бонус за задания друзей · 5%']);
  }
}

// Telegram helpers handle their own failures. Once the database commits,
// a slow delivery must not hold the HTTP acknowledgement open.
export async function startPostgresServer({app,port,webAppUrl,demoMode}) {
  const auth=async(req,res,next)=>{
    try {
      let tg;
      if(demoMode&&req.get('x-demo-user')==='local-preview') tg={id:900000001,username:'demo_user',first_name:'Demo'};
      else tg=validateTelegramInitData(req.get('x-telegram-init-data')||'');
      const telegramId=String(tg.id);
      const referral=crypto.randomBytes(6).toString('hex');
      let user=await one(`
        INSERT INTO users(telegram_id,username,first_name,referral_code)
        VALUES($1,$2,$3,$4)
        ON CONFLICT(telegram_id) DO UPDATE SET username=EXCLUDED.username,first_name=EXCLUDED.first_name
        RETURNING *
      `,[telegramId,tg.username||null,tg.first_name||'Пользователь Telegram',referral]);
      if(tg.start_param&&/^ref_[a-f0-9]{12}$/i.test(tg.start_param)&&!user.referred_by){
        const referrer=await one('SELECT id FROM users WHERE referral_code=$1',[tg.start_param.slice(4).toLowerCase()]);
        if(referrer&&String(referrer.id)!==String(user.id)){
          await one('UPDATE users SET referred_by=$1 WHERE id=$2 AND referred_by IS NULL AND NOT EXISTS (SELECT 1 FROM crypto_deposits WHERE user_id=$2) RETURNING id',[referrer.id,user.id]);
          user=await one('SELECT * FROM users WHERE id=$1',[user.id]);
        }
      }
      req.user=user; next();
    } catch(error) { res.status(401).json({error:error.message||'Требуется авторизация'}); }
  };
  const admin=(req,res,next)=>{
    try {
      const init=req.get('x-telegram-init-data')||'';
      if(init){
        const tg=validateTelegramInitData(init);
        if(process.env.ADMIN_TELEGRAM_ID&&String(tg.id)===String(process.env.ADMIN_TELEGRAM_ID)){req.adminTelegramUser=tg;return next();}
      }
    } catch {}
    if(process.env.ADMIN_KEY?.length>=32&&safeEqual(req.get('x-admin-key')||'',process.env.ADMIN_KEY)) return next();
    return res.status(401).json({error:'Открой админ-панель из Telegram под аккаунтом администратора.'});
  };
  // Every route with an :id parameter expects a numeric database id; reject anything else up front
  // instead of letting PostgreSQL fail with an "invalid input syntax" error.
  app.param('id',(_req,res,next,value)=>validId(value)?next():res.status(400).json({error:'Некорректный ID.'}));
  registerViloAnalytics(app,{auth,admin,one,many,run:analyticsQuery,dialect:'postgres'});
  const growthLimiter=registerPostgresGrowthRoutes(app,auth);
  const actionLimiter=rateLimit({windowMs:10*60*1000,limit:15,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Слишком много попыток. Подожди 10 минут и попробуй снова.'}});
  const personalAddress=String(process.env.DEPOSIT_ADDRESS||'').trim();
  const configuredAdvertiserDepositAddress=String(process.env.ADVERTISER_DEPOSIT_ADDRESS||'').trim();
  const advertiserDepositAddress=validTronAddress(configuredAdvertiserDepositAddress)?configuredAdvertiserDepositAddress:'';

  if(configuredAdvertiserDepositAddress&&!advertiserDepositAddress)console.warn('Advertiser deposits disabled: invalid TRON address.');
  const sharedAddress = process.env.SHARE_ADVERTISER_DEPOSIT_ADDRESS === 'true';
  const candidate = personalAddress || (sharedAddress ? advertiserDepositAddress : '');
  const depositAddress = validTronAddress(candidate) ? candidate : '';
  if (candidate && !depositAddress) console.warn('Personal deposits disabled: invalid TRON address.');

  app.get('/api/health',async(_req,res)=>{
    try { await one('SELECT 1 AS ok'); res.json({ok:true,database:'postgres',demoMode,telegramBotEnabled:Boolean(process.env.BOT_TOKEN),miniAppUrlConfigured:Boolean(webAppUrl),depositsEnabled:Boolean(depositAddress),advertiserDepositsEnabled:Boolean(advertiserDepositAddress)}); }
    catch { res.status(503).json({ok:false,database:'unavailable'}); }
  });
  app.get('/health',async(_req,res)=>{try{await one('SELECT 1');res.json({ok:true});}catch{res.status(503).json({ok:false});}});
  app.get('/api/me',auth,async(req,res)=>{
    try{
      const [completed,pending,earned]=await Promise.all([
        one("SELECT COUNT(*)::int AS n FROM submissions WHERE user_id=$1 AND status='approved'",[req.user.id]),
        one("SELECT COALESCE(SUM(amount),0) AS n FROM withdrawals WHERE user_id=$1 AND status='pending'",[req.user.id]),
        one(`SELECT COALESCE(SUM(amount),0) AS n,
            COALESCE(SUM(amount) FILTER (WHERE (created_at AT TIME ZONE 'Europe/Kyiv')::date =
              (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Kyiv')::date),0) AS today
          FROM ledger WHERE user_id=$1 AND amount>0`,[req.user.id])
      ]);
      res.json({depositAddress,id:req.user.telegram_id,username:req.user.username,firstName:req.user.first_name,balance:Math.max(0,money(Number(req.user.balance)-Number(pending.n))),advertiserBalance:money(req.user.advertiser_balance),completed:completed.n,earned:money(earned.n),todayReceived:money(earned.today),joinedAt:req.user.created_at,xp:Number(req.user.xp||0),isAdmin:Boolean(process.env.ADMIN_TELEGRAM_ID&&String(req.user.telegram_id)===String(process.env.ADMIN_TELEGRAM_ID))});
    }catch{res.status(500).json({error:'Не удалось загрузить профиль.'});}
  });
  app.get('/api/referrals',auth,async(req,res)=>{
    const [invited,earned,taskBonus]=await Promise.all([one('SELECT COUNT(*)::int AS n FROM users WHERE referred_by=$1',[req.user.id]),one('SELECT COALESCE(SUM(amount),0) AS n FROM referral_commissions WHERE referrer_id=$1',[req.user.id]),one('SELECT reward_cents/20 AS credited,reward_cents%20 AS carry FROM referral_task_totals WHERE referrer_id=$1',[req.user.id])]);
    const taskEarned=Number(taskBonus?.credited||0)/100;
    const code=req.user.referral_code||'';const username=getBotUsername();
    res.json({code,link:username?'https://t.me/'+username+'?start=ref_'+code:'',invited:invited.n,earned:money(Number(earned.n)+taskEarned),depositEarned:money(earned.n),taskEarned,carry:Number(taskBonus?.carry||0),rate:3,taskRate:5});
  });
  app.post('/api/referrals/claim',auth,actionLimiter,async(req,res)=>{
    const code=String(req.body?.code||'').trim().toLowerCase();
    if(!/^[a-f0-9]{12}$/.test(code))return res.status(400).json({error:'Некорректная реферальная ссылка.'});
    try{
      const result=await transaction(async tx=>{
        const current=await tx.one('SELECT referred_by FROM users WHERE id=$1 FOR UPDATE',[req.user.id]);
        if(current.referred_by)return {linked:false,message:'Реферальный код уже был использован.'};
        const deposits=await tx.one('SELECT COUNT(*)::int AS n FROM crypto_deposits WHERE user_id=$1',[req.user.id]);
        if(deposits.n>0)return {linked:false,message:'После первой заявки на депозит привязать реферала нельзя.'};
        const ref=await tx.one('SELECT id FROM users WHERE referral_code=$1',[code]);
        if(!ref||String(ref.id)===String(req.user.id))return {linked:false,message:'Реферальный код недействителен.'};
        await tx.query('UPDATE users SET referred_by=$1 WHERE id=$2 AND referred_by IS NULL',[ref.id,req.user.id]);
        return {linked:true,message:'Пригласивший пользователь привязан.'};
      });res.json({ok:true,...result});
    }catch(error){res.status(400).json({error:error.message});}
  });
  app.get('/api/tasks',auth,async(req,res)=>{
    const rows=await many(`
      SELECT t.id,t.title,t.description,t.reward,t.url,COALESCE(ac.task_type,t.task_type,'other') AS task_type,COALESCE(s.status,'available') AS user_status
      FROM tasks t LEFT JOIN submissions s ON s.task_id=t.id AND s.user_id=$1
      LEFT JOIN advertiser_campaigns ac ON ac.id=t.campaign_id
      WHERE t.active=1 AND (ac.user_id IS NULL OR ac.user_id<>$1) AND (
        t.campaign_id IS NULL
        OR s.status IN ('pending','approved')
        OR (SELECT COUNT(*) FROM submissions sx WHERE sx.task_id=t.id AND sx.status IN ('pending','approved'))<ac.quantity
      )
      ORDER BY t.id DESC
    `,[req.user.id]);res.json(rows);
  });
  app.post('/api/tasks/:id/check',auth,actionLimiter,async(req,res)=>{
    if(!validId(req.params.id))return res.status(400).json({error:'Некорректное задание.'});
    const task=await one("SELECT t.id,t.title,t.reward,t.url,t.campaign_id,COALESCE(ac.task_type,t.task_type,'other') AS task_type,ac.quantity,ac.user_id AS owner_id FROM tasks t LEFT JOIN advertiser_campaigns ac ON ac.id=t.campaign_id WHERE t.id=$1 AND t.active=1",[req.params.id]);
    if(!task)return res.status(404).json({error:'Задание не найдено или уже неактивно.'});
    if(task.owner_id!==null&&task.owner_id!==undefined&&String(task.owner_id)===String(req.user.id))return res.status(403).json({error:'Нельзя выполнять задания собственной рекламной кампании.'});
    if(task.task_type!=='subscribe')return res.status(400).json({error:'Автоматическая проверка доступна только для подписки на Telegram-канал.'});
    if(!process.env.BOT_TOKEN)return res.status(503).json({error:'Проверка Telegram временно недоступна.'});
    const channel = channelUsernameFromUrl(task.url);
    if (!channel) return res.status(400).json({ error: channelLinkError });
    try{
      let response,data;
      try {
        response=await fetch('https://api.telegram.org/bot'+process.env.BOT_TOKEN+'/getChatMember?chat_id='+encodeURIComponent('@'+channel)+'&user_id='+encodeURIComponent(req.user.telegram_id),{signal:AbortSignal.timeout(8000)});
        data=await response.json();
      } catch(telegramError) {
        console.warn('Telegram membership check unavailable:',telegramError?.name||'NetworkError');
        return res.status(503).json({error:'Telegram не ответил вовремя. Попробуй проверить подписку ещё раз.'});
      }
      if(!response.ok||!data.ok)return res.status(503).json({error:'Не удалось проверить канал. Добавь бота администратором канала и попробуй снова.'});
      const member=data.result;const isMember=Boolean(member&&(['creator','administrator','member'].includes(member.status)||(member.status==='restricted'&&member.is_member===true)));
      if(!isMember)return res.status(400).json({error:'Подписка не найдена. Подпишись на канал и нажми «Проверить подписку» ещё раз.'});
      const result=await transaction(async tx=>{
        // Serialize campaign completions on the task row so simultaneous
        // subscription checks cannot exceed the advertiser-funded quantity.
        const lockedTask=await tx.one('SELECT id FROM tasks WHERE id=$1 AND active=1 FOR UPDATE',[task.id]);
        if(!lockedTask)throw Error('Задание больше недоступно.');
        const current=await tx.one('SELECT id,status FROM submissions WHERE user_id=$1 AND task_id=$2 FOR UPDATE',[req.user.id,task.id]);
        if(current?.status==='approved')return {already:true};
        if(task.campaign_id){const count=await tx.one("SELECT COUNT(*)::int AS n FROM submissions WHERE task_id=$1 AND status IN ('pending','approved')",[task.id]);if(count.n>=task.quantity&&(!current||current.status!=='pending'))throw Error('Все места в этом задании уже заняты.');}
        if(current)await tx.query("UPDATE submissions SET proof=$1,status='approved',reviewed_at=CURRENT_TIMESTAMP WHERE id=$2",['Telegram membership verified: @'+channel,current.id]);
        else await tx.query("INSERT INTO submissions(user_id,task_id,proof,status,reviewed_at) VALUES($1,$2,$3,'approved',CURRENT_TIMESTAMP)",[req.user.id,task.id,'Telegram membership verified: @'+channel]);
        await tx.query('UPDATE users SET balance=balance+$1 WHERE id=$2',[task.reward,req.user.id]);
        await tx.query("INSERT INTO ledger(user_id,amount,kind,description) VALUES($1,$2,'credit',$3)",[req.user.id,task.reward,'Вознаграждение за задание: '+task.title]);
        if(task.campaign_id)await tx.query('UPDATE advertiser_campaigns SET paid_count=paid_count+1 WHERE id=$1',[task.campaign_id]);
        await creditTaskReferral(tx,req.user.id,task);
        return {already:false};
      });
      if(result.already)return res.json({ok:true,already:true,message:'Это задание уже было засчитано.'});
      void notifyUser(req.user.telegram_id,'Подписка подтверждена автоматически! На баланс EARNVILO начислено $'+Number(task.reward).toFixed(2)+'.');
      res.json({ok:true,message:'Подписка подтверждена! Награда начислена на баланс.'});
    }catch(error){console.error('Telegram subscription verification failed:',error instanceof Error?error.message:'unknown error');res.status(400).json({error:error.message||'Не удалось подтвердить задание.'});}
  });
  app.post('/api/tasks/:id/submit',auth,actionLimiter,async(req,res)=>{
    if(!validId(req.params.id))return res.status(400).json({error:'Некорректное задание.'});
    const proof=String(req.body?.proof||'').trim();if(proof.length<4||proof.length>1000)return res.status(400).json({error:'Добавь подтверждение длиной от 4 до 1000 символов'});
    try{
      const result=await transaction(async tx=>{
        const task=await tx.one('SELECT t.id,t.title,t.campaign_id,ac.quantity,ac.user_id AS owner_id FROM tasks t LEFT JOIN advertiser_campaigns ac ON ac.id=t.campaign_id WHERE t.id=$1 AND t.active=1 FOR UPDATE OF t',[req.params.id]);
        if(!task)throw Object.assign(new Error('Задание не найдено'),{status:404});
        if(task.owner_id!==null&&task.owner_id!==undefined&&String(task.owner_id)===String(req.user.id))throw Object.assign(new Error('Нельзя выполнять задания собственной рекламной кампании.'),{status:403});
        const existing=await tx.one('SELECT id,status FROM submissions WHERE user_id=$1 AND task_id=$2 FOR UPDATE',[req.user.id,task.id]);
        if(existing&&existing.status!=='rejected')throw Object.assign(new Error('Ты уже отправил это задание на проверку'),{status:409});
        if(task.campaign_id){const count=await tx.one("SELECT COUNT(*)::int AS n FROM submissions WHERE task_id=$1 AND status IN ('pending','approved')",[task.id]);if(count.n>=task.quantity)throw Object.assign(new Error('Все места в этом задании уже заняты'),{status:409});}
        if(existing)await tx.query("UPDATE submissions SET proof=$1,status='pending',created_at=CURRENT_TIMESTAMP,reviewed_at=NULL WHERE id=$2",[proof,existing.id]);
        else await tx.query('INSERT INTO submissions(user_id,task_id,proof) VALUES($1,$2,$3)',[req.user.id,task.id,proof]);
        return task;
      });
      void notifyAdmin('EARNVILO: новое подтверждение задания. Telegram ID: '+req.user.telegram_id+'. Задание: '+result.title+'. Проверь его в панели администратора.');
      res.json({ok:true,message:'Подтверждение отправлено на проверку'});
    }catch(error){res.status(error.status||500).json({error:error.message||'Не удалось отправить подтверждение.'});}
  });
  app.get('/api/ledger',auth,async(req,res)=>res.json(await many('SELECT id,amount,kind,description,created_at AS "createdAt" FROM ledger WHERE user_id=$1 ORDER BY id DESC LIMIT 50',[req.user.id])));
  app.get('/api/withdrawals',auth,async(req,res)=>res.json(await many('SELECT id,amount,fee,net_amount AS "netAmount",method,status,note,created_at AS "createdAt" FROM withdrawals WHERE user_id=$1 ORDER BY id DESC LIMIT 30',[req.user.id])));
  app.post('/api/withdrawals',auth,actionLimiter,async(req,res)=>{
    const amount=Number(req.body?.amount),method=String(req.body?.method||'').trim(),details=String(req.body?.details||'').trim();
    if(!Number.isFinite(amount)||amount<5||amount>10000||!isCentAmount(amount))return res.status(400).json({error:'Сумма вывода должна быть от $5.00 до $10,000.00'});
    if(method.length<2||method.length>50||details.length<4||details.length>500)return res.status(400).json({error:'Укажи способ выплаты и корректные платёжные реквизиты'});
    const fee=percentFee(amount,5),netAmount=money(amount-fee);
    try{
      await transaction(async tx=>{
        const user=await tx.one('SELECT balance FROM users WHERE id=$1 FOR UPDATE',[req.user.id]);
        const pending=await tx.one("SELECT COALESCE(SUM(amount),0) AS n FROM withdrawals WHERE user_id=$1 AND status='pending'",[req.user.id]);
        // Round the difference to cents: 0.3 - 0.2 is 0.09999999999999998 in floating point and would wrongly be < 0.1.
        if(money(Number(user.balance)-Number(pending.n))<amount)throw new Error('Недостаточно средств для вывода');
        await tx.query('INSERT INTO withdrawals(user_id,amount,fee,net_amount,method,details) VALUES($1,$2,$3,$4,$5,$6)',[req.user.id,amount,fee,netAmount,method,details]);
      });
      void notifyAdmin('EARNVILO: заявка на вывод $'+amount.toFixed(2)+'. Комиссия 5%: $'+fee.toFixed(2)+'. К выплате: $'+netAmount.toFixed(2)+'. Telegram ID: '+req.user.telegram_id+'. Способ: '+method+'.');
      res.json({ok:true,fee,netAmount,message:'Заявка отправлена. Комиссия 5%: $'+fee.toFixed(2)+'. К выплате: $'+netAmount.toFixed(2)+' (до комиссии платёжной сети).'});
    }catch(error){res.status(400).json({error:error.message});}
  });
  app.get('/api/deposits',auth,async(req,res)=>{
    const rows = await many('SELECT id,amount,tx_id AS "txId",status FROM crypto_deposits WHERE user_id=$1 ORDER BY id DESC LIMIT 10',[req.user.id]);
    res.json(rows);
  });
  app.post('/api/deposits/verify',auth,actionLimiter,async(req,res)=>{
    if(!depositAddress)return res.status(503).json({error:'Личные пополнения временно недоступны.'});
    if(req.body?.address !== depositAddress) return res.status(409).json({error:'Адрес изменился. Если перевод уже отправлен, обратись в поддержку с TXID. Не переводи повторно.'});
    const amount=Number(req.body?.amount),txId=String(req.body?.txId||'').trim().toLowerCase();
    if(!Number.isFinite(amount)||amount<0.01||amount>100000||!isCentAmount(amount))return res.status(400).json({error:'Укажи корректную сумму USDT с точностью до двух знаков.'});
    if(!/^[a-f0-9]{64}$/.test(txId))return res.status(400).json({error:'TXID должен содержать 64 шестнадцатеричных символа.'});
    try{
      const result=await transaction(async tx=>{
        const row=await tx.one("INSERT INTO crypto_deposits(user_id,tx_id,amount,address,status) VALUES($1,$2,$3,$4,'pending') ON CONFLICT(tx_id) DO NOTHING RETURNING id",[req.user.id,txId,amount,depositAddress]);
        if(!row)throw Object.assign(new Error('Этот TXID уже отправляли. Повторное зачисление запрещено.'),{status:409});
        await tx.query("INSERT INTO crypto_tx_registry(tx_id,payment_type,payment_id) VALUES($1,'user_deposit',$2)",[txId,row.id]);
        return row;
      });
      void notifyAdmin('EARNVILO: новая заявка на пополнение USDT TRC20. ID: '+result.id+'. Сумма: '+amount.toFixed(2)+' USDT. Telegram ID: '+req.user.telegram_id+'. TXID: '+txId+'. Проверь поступление вручную.');
      res.json({ok:true,id:result.id,message:'Заявка отправлена. Баланс изменится только после подтверждения администратором.'});
    }catch(error){if(error.status===409||error.code==='23505')return res.status(409).json({error:'Этот TXID уже использован. Повторное зачисление запрещено.'});res.status(500).json({error:'Не удалось отправить заявку на проверку.'});}
  });
  app.get('/api/advertiser',auth,async(req,res)=>{
    const [topups,campaigns]=await Promise.all([
      many('SELECT id,amount,tx_id AS "txId",address,status,created_at AS "createdAt" FROM advertiser_topups WHERE user_id=$1 ORDER BY id DESC LIMIT 30',[req.user.id]),
      many('SELECT id,title,task_type AS "taskType",reward,quantity,total_budget AS "totalBudget",platform_fee AS "platformFee",charged_total AS "chargedTotal",status,paid_count AS "paidCount",created_at AS "createdAt" FROM advertiser_campaigns WHERE user_id=$1 ORDER BY id DESC LIMIT 30',[req.user.id])
    ]);res.json({balance:money(req.user.advertiser_balance),depositAddress:advertiserDepositAddress,topups,campaigns});
  });
  app.post('/api/advertiser/topups',auth,actionLimiter,async(req,res)=>{
    if(!advertiserDepositAddress)return res.status(503).json({error:'Пополнение рекламного баланса временно недоступно: адрес кошелька не настроен.'});
    if(req.body?.address!==advertiserDepositAddress)return res.status(409).json({error:'Адрес изменился. Если перевод уже отправлен, обратись в поддержку с TXID. Не переводи повторно.'});
    const amount=Number(req.body?.amount),txId=String(req.body?.txId||'').trim().toLowerCase();
    if(!Number.isFinite(amount)||amount<1||amount>100000||!isCentAmount(amount))return res.status(400).json({error:'Сумма должна быть от 1 до 100 000 USDT с точностью до двух знаков.'});
    if(!/^[a-f0-9]{64}$/.test(txId))return res.status(400).json({error:'TXID должен содержать 64 шестнадцатеричных символа.'});
    try{
      const row=await transaction(async tx=>{
        const topup=await tx.one("INSERT INTO advertiser_topups(user_id,amount,payment_details,tx_id,address) VALUES($1,$2,$3,$4,$5) RETURNING id",[req.user.id,amount,'USDT TRC20 · '+txId,txId,advertiserDepositAddress]);
        await tx.query("INSERT INTO crypto_tx_registry(tx_id,payment_type,payment_id) VALUES($1,'advertiser_topup',$2)",[txId,topup.id]);
        return topup;
      });
      void notifyAdmin('EARNVILO: пополнение рекламного баланса. Заявка №'+row.id+'. Сумма: '+amount.toFixed(2)+' USDT. Telegram ID: '+req.user.telegram_id+'. TXID: '+txId+'. Проверь в TronScan, что перевод USDT TRC20 поступил на '+advertiserDepositAddress+'.');
      res.json({ok:true,id:row.id,message:'TXID отправлен администратору. Рекламный баланс пополнится только после проверки поступления.'});
    }catch(error){if(error.code==='23505')return res.status(409).json({error:'Этот TXID уже использован. Повторное зачисление запрещено.'});res.status(500).json({error:'Не удалось отправить оплату на проверку.'});}
  });
  app.post('/api/advertiser/campaigns',auth,actionLimiter,async(req,res)=>{
    const title=String(req.body?.title||'').trim(),description=String(req.body?.description||'').trim(),type=String(req.body?.taskType||''),reward=Number(req.body?.reward),quantity=Number(req.body?.quantity),rawUrl=String(req.body?.url||'').trim();
    if(title.length<3||description.length<5||!['subscribe','like','repost','comment','other'].includes(type)||!Number.isFinite(reward)||reward<.01||reward>1000||!isCentAmount(reward)||!Number.isSafeInteger(quantity)||quantity<1||quantity>100000)return res.status(400).json({error:'Проверь название, описание, тип, оплату и количество'});
    let url=null;if(rawUrl){try{const u=new URL(rawUrl);if(!['http:','https:'].includes(u.protocol))throw Error();url=u.toString();}catch{return res.status(400).json({error:'Ссылка должна начинаться с HTTP или HTTPS'});}}
    if (type === 'subscribe' && !channelUsernameFromUrl(url)) return res.status(400).json({ error: channelLinkError });
    if(!url&&type!=='other')return res.status(400).json({error:'Добавь ссылку на канал или публикацию'});
    const total=money(reward*quantity),fee=percentFee(total,10),charged=money(total+fee);
    try{
      const id=await transaction(async tx=>{
        const u=await tx.one('SELECT advertiser_balance FROM users WHERE id=$1 FOR UPDATE',[req.user.id]);
        if(Number(u.advertiser_balance)<charged)throw new Error('Недостаточно средств. Общая сумма с комиссией 10%: $'+charged.toFixed(2));
        await tx.query('UPDATE users SET advertiser_balance=advertiser_balance-$1 WHERE id=$2',[charged,req.user.id]);
        const c=await tx.one('INSERT INTO advertiser_campaigns(user_id,title,description,task_type,reward,quantity,total_budget,platform_fee,charged_total,url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id',[req.user.id,title,description,type,reward,quantity,total,fee,charged,url]);
        return c.id;
      });
      void notifyAdmin('EARNVILO: новая рекламная кампания №'+id+'. '+title+'. Всего с комиссией: $'+charged.toFixed(2));
      res.json({ok:true,id,message:'Бюджет $'+total.toFixed(2)+' + комиссия 10% ($'+fee.toFixed(2)+') = $'+charged.toFixed(2)+'.'});
    }catch(error){res.status(400).json({error:error.message});}
  });
  app.get('/api/support',auth,async(req,res)=>res.json(await many('SELECT id,subject,message,status,admin_reply AS "adminReply",created_at AS "createdAt",replied_at AS "repliedAt" FROM support_tickets WHERE user_id=$1 ORDER BY id DESC LIMIT 50',[req.user.id])));
  app.post('/api/support',auth,actionLimiter,async(req,res)=>{
    const subject=String(req.body?.subject||'').trim(),message=String(req.body?.message||'').trim();
    if(subject.length<3||subject.length>120||message.length<5||message.length>2000)return res.status(400).json({error:'Укажи тему (3–120 символов) и вопрос (5–2000 символов)'});
    const row=await one('INSERT INTO support_tickets(user_id,subject,message) VALUES($1,$2,$3) RETURNING id',[req.user.id,subject,message]);
    void notifyAdmin('EARNVILO: новое обращение в поддержку №'+row.id+'. Telegram ID: '+req.user.telegram_id+'. Тема: '+subject);
    res.json({ok:true,id:row.id,message:'Обращение отправлено. Ответ появится в разделе поддержки.'});
  });

  // Admin operations use row locks and one transaction per balance-changing action.
  app.get('/api/admin/submissions',admin,async(_req,res)=>res.json(await many("SELECT s.id,s.proof,s.status,s.created_at AS \"createdAt\",u.telegram_id AS \"telegramId\",u.username,t.title,t.reward FROM submissions s JOIN users u ON u.id=s.user_id JOIN tasks t ON t.id=s.task_id ORDER BY s.id DESC LIMIT 200")));
  app.post('/api/admin/submissions/:id/review',admin,async(req,res)=>{
    if(!validId(req.params.id))return res.status(400).json({error:'Некорректный ID.'});
    const approved=req.body?.approved===true;let telegramId,closed=false;
    try{
      await transaction(async tx=>{
        // Take the task lock first, as in automatic verification and task closure.
        const task=await tx.one('SELECT id,reward,campaign_id,active FROM tasks WHERE id=(SELECT task_id FROM submissions WHERE id=$1) FOR UPDATE',[req.params.id]);
        if(!task) throw Error('Задание не найдено');
        closed=Number(task.active)===0;
        const s=await tx.one("SELECT * FROM submissions WHERE id=$1 FOR UPDATE",[req.params.id]);
        if(!s||s.status!=='pending')throw Error('Подтверждение не найдено или уже проверено');
        const user=await tx.one('SELECT telegram_id FROM users WHERE id=$1',[s.user_id]);telegramId=user.telegram_id;
        await tx.query('UPDATE submissions SET status=$1,reviewed_at=CURRENT_TIMESTAMP WHERE id=$2',[approved?'approved':'rejected',s.id]);
        if(approved){
          await tx.query('UPDATE users SET balance=balance+$1 WHERE id=$2',[task.reward,s.user_id]);
          await tx.query("INSERT INTO ledger(user_id,amount,kind,description) VALUES($1,$2,'credit','Вознаграждение за задание')",[s.user_id,task.reward]);
          if(task.campaign_id)await tx.query('UPDATE advertiser_campaigns SET paid_count=paid_count+1 WHERE id=$1',[task.campaign_id]);
          await creditTaskReferral(tx,s.user_id,task);
        }else if(task.campaign_id && closed){
          const campaign=await tx.one('SELECT user_id,quantity,paid_count,total_budget,charged_total,status FROM advertiser_campaigns WHERE id=$1 FOR UPDATE',[task.campaign_id]);
          if(campaign?.status==='closed'){
            const pending=await tx.one("SELECT COUNT(*)::int AS n FROM submissions WHERE task_id=$1 AND status='pending'",[s.task_id]);
            const refund=campaignRefund(campaign,pending.n,1);
            if(refund>0)await tx.query('UPDATE users SET advertiser_balance=advertiser_balance+$1 WHERE id=$2',[refund,campaign.user_id]);
          }
        }
      });
      void notifyUser(telegramId,approved?'Твоё задание одобрено. Вознаграждение начислено на баланс EARNVILO.':closed?'Подтверждение отклонено. Задание уже закрыто.':'Твоё задание отклонено. Исправь подтверждение и отправь его повторно.');
      res.json({ok:true});
    }catch(error){res.status(400).json({error:error.message});}
  });
  app.get('/api/admin/withdrawals',admin,async(_req,res)=>res.json(await many('SELECT w.id,w.amount,w.fee,w.net_amount AS "netAmount",w.method,w.details,w.status,w.note,w.created_at AS "createdAt",u.telegram_id AS "telegramId",u.username FROM withdrawals w JOIN users u ON u.id=w.user_id ORDER BY w.id DESC LIMIT 200')));
  app.post('/api/admin/withdrawals/:id/review',admin,async(req,res)=>{
    const approved=req.body?.approved===true,note=String(req.body?.note||'').slice(0,500);let telegramId;
    try{
      await transaction(async tx=>{
        const w=await tx.one('SELECT * FROM withdrawals WHERE id=$1 FOR UPDATE',[req.params.id]);
        if(!w||w.status!=='pending')throw Error('Заявка на вывод не найдена или уже обработана');
        const u=await tx.one('SELECT telegram_id,balance FROM users WHERE id=$1 FOR UPDATE',[w.user_id]);telegramId=u.telegram_id;
        if(approved){
          if(Number(u.balance)<Number(w.amount))throw Error('Недостаточно средств на балансе');
          await tx.query('UPDATE users SET balance=balance-$1 WHERE id=$2',[w.amount,w.user_id]);
          await tx.query("INSERT INTO ledger(user_id,amount,kind,description) VALUES($1,$2,'debit',$3)",[w.user_id,-Number(w.amount),'Вывод $'+Number(w.amount).toFixed(2)+': выплата вручную.']);
        }
        await tx.query('UPDATE withdrawals SET status=$1,note=$2,reviewed_at=CURRENT_TIMESTAMP WHERE id=$3',[approved?'approved':'rejected',note,w.id]);
      });
      void notifyUser(telegramId,approved?'Твоя заявка на вывод одобрена. Администратор должен выполнить выплату вручную.':'Заявка на вывод отклонена.'+(note?' Причина: '+note:''));
      res.json({ok:true,message:approved?'Заявка одобрена. Выполни выплату вручную.':'Заявка отклонена.'});
    }catch(error){res.status(400).json({error:error.message});}
  });
  app.post('/api/admin/withdrawals/:id/mark-paid',admin,async(req,res)=>{
    try{
      const row=await transaction(async tx=>{
        const w=await tx.one("SELECT id,user_id FROM withdrawals WHERE id=$1 AND status='approved' FOR UPDATE",[req.params.id]);
        if(!w)throw Error('Сначала одобри заявку.');
        await tx.query("UPDATE withdrawals SET status='paid',note=COALESCE(NULLIF(note,''),'Выплата выполнена администратором вручную'),reviewed_at=CURRENT_TIMESTAMP WHERE id=$1",[w.id]);
        return await tx.one('SELECT telegram_id FROM users WHERE id=$1',[w.user_id]);
      });
      void notifyUser(row.telegram_id,'Администратор отметил твою заявку на вывод как выплаченную.');
      res.json({ok:true,message:'Выплата отмечена как выполненная.'});
    }catch(error){res.status(400).json({error:error.message});}
  });
  app.get('/api/admin/deposits',admin,async(_req,res)=>res.json(await many('SELECT d.id,d.amount,d.tx_id AS "txId",d.address,d.status,d.created_at AS "createdAt",u.telegram_id AS "telegramId",u.username FROM crypto_deposits d JOIN users u ON u.id=d.user_id ORDER BY d.id DESC LIMIT 200')));
  app.post('/api/admin/deposits/:id/review',admin,async(req,res)=>{
    const approved=req.body?.approved===true;let telegramId,referrerTelegramId=null,bonus=0;
    try{
      await transaction(async tx=>{
        const d=await tx.one("SELECT * FROM crypto_deposits WHERE id=$1 FOR UPDATE",[req.params.id]);
        if(!d||d.status!=='pending')throw Error('Заявка не найдена или уже обработана.');
        const u=await tx.one('SELECT telegram_id,referred_by FROM users WHERE id=$1 FOR UPDATE',[d.user_id]);telegramId=u.telegram_id;
        if(approved){
          await tx.query('UPDATE users SET balance=balance+$1 WHERE id=$2',[d.amount,d.user_id]);
          await tx.query("INSERT INTO ledger(user_id,amount,kind,description) VALUES($1,$2,'credit',$3)",[d.user_id,d.amount,'Пополнение USDT TRC20 · '+d.tx_id.slice(0,12)+'…']);
          if(u.referred_by){
            bonus=percentFee(d.amount,3);
            if(bonus>0){
              const inserted=await tx.one('INSERT INTO referral_commissions(deposit_id,referrer_id,referred_user_id,amount) VALUES($1,$2,$3,$4) ON CONFLICT(deposit_id) DO NOTHING RETURNING id',[d.id,u.referred_by,d.user_id,bonus]);
              if(inserted){
                await tx.query('UPDATE users SET balance=balance+$1 WHERE id=$2',[bonus,u.referred_by]);
                await tx.query("INSERT INTO ledger(user_id,amount,kind,description) VALUES($1,$2,'credit',$3)",[u.referred_by,bonus,'Реферальный бонус 3% · заявка №'+d.id]);
                const ref=await tx.one('SELECT telegram_id FROM users WHERE id=$1',[u.referred_by]);referrerTelegramId=ref?.telegram_id;
              } else bonus=0;
            }
          }
        }
        await tx.query('UPDATE crypto_deposits SET status=$1 WHERE id=$2',[approved?'approved':'rejected',d.id]);
      });
      void notifyUser(telegramId,approved?'Пополнение проверено администратором и зачислено на баланс.':'Заявка на пополнение отклонена.');
      if(referrerTelegramId&&bonus>0)void notifyUser(referrerTelegramId,'Тебе начислен реферальный бонус $'+bonus.toFixed(2)+' (3%).');
      res.json({ok:true,message:approved?'Пополнение подтверждено и зачислено.':'Заявка отклонена.'});
    }catch(error){res.status(400).json({error:error.message});}
  });
  app.get('/api/admin/tasks',admin,async(_req,res)=>res.json(await many("SELECT t.id,t.title,t.description,t.reward,t.url,t.active,t.created_at AS \"createdAt\",COALESCE(ac.task_type,t.task_type,'other') AS task_type,(SELECT COUNT(*)::int FROM submissions s WHERE s.task_id=t.id AND s.status='approved') AS completed FROM tasks t LEFT JOIN advertiser_campaigns ac ON ac.task_id=t.id ORDER BY t.id DESC LIMIT 200")));
  app.post('/api/admin/tasks',admin,async(req,res)=>{
    const title=String(req.body?.title||'').trim(),description=String(req.body?.description||'').trim(),reward=Number(req.body?.reward),raw=String(req.body?.url||'').trim(),type=String(req.body?.taskType||'other');
    if(!['subscribe','like','repost','comment','other'].includes(type)||title.length<3||description.length<5||!Number.isFinite(reward)||reward<0.01||reward>1000||!isCentAmount(reward))return res.status(400).json({error:'Проверь название, описание и вознаграждение.'});
    let url=null;if(raw){try{const u=new URL(raw);if(!['http:','https:'].includes(u.protocol))throw Error();url=u.toString();}catch{return res.status(400).json({error:'Ссылка должна начинаться с HTTP или HTTPS'});}}
    if (type === 'subscribe' && !channelUsernameFromUrl(url)) return res.status(400).json({ error: channelLinkError });
    const row=await one('INSERT INTO tasks(title,description,reward,url,task_type) VALUES($1,$2,$3,$4,$5) RETURNING id',[title,description,reward,url,type]);res.json({ok:true,id:row.id});
  });
  app.delete('/api/admin/tasks/:id',admin,async(req,res)=>{
    let refund=0,advertiserTelegramId=null;
    const hidden=await transaction(async tx=>{
      // Hiding is idempotent: only the request that flips active to 0 can refund, so a repeat refunds nothing.
      const task=await tx.one('UPDATE tasks SET active=0 WHERE id=$1 AND active<>0 RETURNING id,campaign_id',[req.params.id]);
      if(!task)return false;
      if(!task.campaign_id)return true;
      // Hiding a campaign task ends the campaign. Give the advertiser back the places nobody can fill any more
      // (reward plus the platform fee charged on them). Places with a pending submission stay reserved until reviewed.
      const campaign=await tx.one('SELECT id,user_id,reward,quantity,paid_count,total_budget,charged_total,status FROM advertiser_campaigns WHERE id=$1 FOR UPDATE',[task.campaign_id]);
      if(!campaign||campaign.status!=='approved')return true;
      const pending=await tx.one("SELECT COUNT(*)::int AS n FROM submissions WHERE task_id=$1 AND status='pending'",[task.id]);
      refund=campaignRefund(campaign,pending.n);
      if(refund>0)await tx.query('UPDATE users SET advertiser_balance=advertiser_balance+$1 WHERE id=$2',[refund,campaign.user_id]);
      await tx.query("UPDATE advertiser_campaigns SET status='closed' WHERE id=$1",[campaign.id]);
      const owner=await tx.one('SELECT telegram_id FROM users WHERE id=$1',[campaign.user_id]);advertiserTelegramId=owner?.telegram_id||null;
      return true;
    });
    if(refund>0&&advertiserTelegramId)void notifyUser(advertiserTelegramId,'Рекламная кампания завершена администратором. Неиспользованный бюджет $'+refund.toFixed(2)+' возвращён на рекламный баланс.');
    res.json({ok:true,refund,message:hidden?(refund>0?'Задание скрыто. Рекламодателю возвращено $'+refund.toFixed(2)+'.':'Задание скрыто.'):'Задание уже удалено или не найдено.'});
  });
  app.get('/api/admin/advertisers',admin,async(_req,res)=>{
    const [topups,campaigns]=await Promise.all([
      many('SELECT a.id,a.amount,a.tx_id AS "txId",a.address,a.payment_details AS "paymentDetails",a.status,a.created_at AS "createdAt",u.telegram_id AS "telegramId",u.username FROM advertiser_topups a JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 200'),
      many('SELECT c.*,u.telegram_id AS "telegramId",u.username FROM advertiser_campaigns c JOIN users u ON u.id=c.user_id ORDER BY c.id DESC LIMIT 200')
    ]);res.json({topups,campaigns});
  });
  app.post('/api/admin/advertisers/topups/:id/review',admin,async(req,res)=>{
    const approved=req.body?.approved===true;let telegramId;
    try{
      await transaction(async tx=>{
        const t=await tx.one("SELECT * FROM advertiser_topups WHERE id=$1 AND status='pending' AND tx_id IS NOT NULL FOR UPDATE",[req.params.id]);if(!t)throw Error('Платёж не найден, не содержит TXID или уже обработан');
        const u=await tx.one('SELECT telegram_id FROM users WHERE id=$1',[t.user_id]);telegramId=u.telegram_id;
        if(approved)await tx.query('UPDATE users SET advertiser_balance=advertiser_balance+$1 WHERE id=$2',[t.amount,t.user_id]);
        await tx.query('UPDATE advertiser_topups SET status=$1,reviewed_at=CURRENT_TIMESTAMP WHERE id=$2',[approved?'approved':'rejected',t.id]);
      });
      void notifyUser(telegramId,approved?'Оплата USDT TRC20 проверена и зачислена на рекламный баланс.':'Оплата рекламного баланса отклонена после проверки.');res.json({ok:true});
    }catch(error){res.status(400).json({error:error.message});}
  });
  app.post('/api/admin/advertisers/campaigns/:id/review',admin,async(req,res)=>{
    const approved=req.body?.approved===true;let telegramId;
    try{
      await transaction(async tx=>{
        const c=await tx.one("SELECT * FROM advertiser_campaigns WHERE id=$1 AND status='pending' FOR UPDATE",[req.params.id]);if(!c)throw Error('Кампания не найдена или уже обработана');
        const u=await tx.one('SELECT telegram_id FROM users WHERE id=$1',[c.user_id]);telegramId=u.telegram_id;
        if(approved){
          const task=await tx.one('INSERT INTO tasks(title,description,reward,url,campaign_id,task_type) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[c.title,c.description+' Тип задания: '+({subscribe:'Подписка',like:'Лайк',repost:'Репост',comment:'Комментарий',other:'Другое'}[c.task_type])+'.',c.reward,c.url,c.id,c.task_type]);
          await tx.query("UPDATE advertiser_campaigns SET status='approved',task_id=$1,reviewed_at=CURRENT_TIMESTAMP WHERE id=$2",[task.id,c.id]);
        }else{
          await tx.query('UPDATE users SET advertiser_balance=advertiser_balance+$1 WHERE id=$2',[c.charged_total||c.total_budget,c.user_id]);
          await tx.query("UPDATE advertiser_campaigns SET status='rejected',reviewed_at=CURRENT_TIMESTAMP WHERE id=$1",[c.id]);
        }
      });
      void notifyUser(telegramId,approved?'Твоя рекламная кампания одобрена и опубликована.':'Рекламная кампания отклонена. Бюджет возвращён на рекламный баланс.');res.json({ok:true});
    }catch(error){res.status(400).json({error:error.message});}
  });
  app.get('/api/admin/support',admin,async(_req,res)=>res.json(await many("SELECT s.id,s.subject,s.message,s.status,s.admin_reply AS \"adminReply\",s.created_at AS \"createdAt\",u.telegram_id AS \"telegramId\",u.username,u.first_name AS \"firstName\" FROM support_tickets s JOIN users u ON u.id=s.user_id ORDER BY CASE WHEN s.status='open' THEN 0 ELSE 1 END,s.id DESC LIMIT 300")));
  app.post('/api/admin/support/:id/reply',admin,async(req,res)=>{
    const reply=String(req.body?.reply||'').trim();if(reply.length<2||reply.length>2000)return res.status(400).json({error:'Ответ должен содержать от 2 до 2000 символов'});
    const row=await one("UPDATE support_tickets SET admin_reply=$1,status='answered',replied_at=CURRENT_TIMESTAMP WHERE id=$2 RETURNING user_id,id",[reply,req.params.id]);if(!row)return res.status(404).json({error:'Обращение не найдено'});
    const u=await one('SELECT telegram_id FROM users WHERE id=$1',[row.user_id]);void notifyUser(u.telegram_id,'Ответ поддержки EARNVILO на обращение №'+row.id+':\n'+reply);res.json({ok:true});
  });
  // Express 5 forwards rejected async route handlers here. Keep internal errors out of client responses.
  app.use((error,_req,res,next)=>{
    if(res.headersSent)return next(error);
    console.error('Unhandled PostgreSQL API error:',error instanceof Error?error.name:'UnknownError');
    res.status(500).json({error:'Внутренняя ошибка сервера. Попробуй позже.'});
  });
  const server=app.listen(port,'0.0.0.0',()=>{console.log('NEON EARN listening on '+port+'; database: PostgreSQL');startTelegramBot(app,{query:async(sql,values=[])=>{const {query}=await import('./db-postgres.js');return query(sql.replace(/\?/g,((()=>{let i=0;return()=>'$'+(++i);})())),values);}});});
  const shutdown=signal=>{console.log(signal+' received; shutting down EARNVILO.');stopTelegramBot();server.close(async()=>{await closeDatabase();process.exit(0);});setTimeout(()=>process.exit(1),10000).unref();};
  process.once('SIGTERM',()=>shutdown('SIGTERM'));process.once('SIGINT',()=>shutdown('SIGINT'));
  return server;
}

