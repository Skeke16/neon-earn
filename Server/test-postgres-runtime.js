import assert from 'node:assert/strict';
import express from 'express';
import { startPostgresServer } from './postgres-server.js';
import { one, query, closeDatabase } from './db-postgres.js';

process.env.DEMO_MODE = 'true';
process.env.ADMIN_KEY = 'ci-postgres-runtime-admin-key-1234567890';
delete process.env.DEPOSIT_ADDRESS;
delete process.env.ADVERTISER_DEPOSIT_ADDRESS;
const disabledApp = express();
disabledApp.use(express.json({limit:'1mb'}));
const disabledServer = await startPostgresServer({app:disabledApp,port:0,webAppUrl:'https://example.test',demoMode:true});
const disabledAddress = await new Promise((resolve,reject)=>{
  if(disabledServer.listening) resolve(disabledServer.address());
  else { disabledServer.once('listening',()=>resolve(disabledServer.address())); disabledServer.once('error',reject); }
});
try {
  const health = await fetch('http://127.0.0.1:'+disabledAddress.port+'/api/health');
  const healthData = await health.json();
  assert.equal(healthData.depositsEnabled,false);
  assert.equal(healthData.advertiserDepositsEnabled,false);
  const disabledDeposit = await fetch('http://127.0.0.1:'+disabledAddress.port+'/api/deposits/verify',{method:'POST',headers:{'x-demo-user':'local-preview','content-type':'application/json'},body:JSON.stringify({amount:10,txId:'b'.repeat(64)})});
  assert.equal(disabledDeposit.status,503,'deposits must be disabled until a wallet is configured');
  const disabledAdvertiserTopup = await fetch('http://127.0.0.1:'+disabledAddress.port+'/api/advertiser/topups',{method:'POST',headers:{'x-demo-user':'local-preview','content-type':'application/json'},body:JSON.stringify({amount:10,txId:'c'.repeat(64)})});
  assert.equal(disabledAdvertiserTopup.status,503,'advertiser payments must be disabled until a receiving wallet is configured');
} finally { await new Promise(resolve=>disabledServer.close(resolve)); }
process.env.DEPOSIT_ADDRESS = 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb';
process.env.ADVERTISER_DEPOSIT_ADDRESS = process.env.DEPOSIT_ADDRESS;
const app = express();
app.use(express.json({limit:'1mb'}));
app.get('/__test/async-error', async () => { throw new Error('intentional CI-only async error'); });
const server = await startPostgresServer({app,port:0,webAppUrl:'https://example.test',demoMode:true});
const address = await new Promise((resolve,reject)=>{
  if(server.listening) resolve(server.address());
  else { server.once('listening',()=>resolve(server.address())); server.once('error',reject); }
});
const base = 'http://127.0.0.1:' + address.port;
let userId;

try {
  const asyncError = await fetch(base + '/__test/async-error');
  assert.equal(asyncError.status,500,'Express must forward rejected async handlers to the central error handler');
  assert.equal((await asyncError.json()).error,'Внутренняя ошибка сервера. Попробуй позже.');

  const health = await fetch(base + '/api/health');
  assert.equal(health.status,200);
  const healthData = await health.json();
  assert.equal(healthData.database,'postgres');
  assert.equal(healthData.depositsEnabled,true);
  assert.equal(healthData.advertiserDepositsEnabled,true);

  const headers = {'x-demo-user':'local-preview'};
  const me = await fetch(base + '/api/me',{headers});
  assert.equal(me.status,200);
  const profile = await me.json();
  assert.equal(profile.id,'900000001');

  assert.equal((await fetch(base+'/api/admin/vilo-ai',{headers})).status,401);
  assert.equal((await fetch(base+'/api/activity',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({kind:'view',section:'home'})})).status,401);
  const activityHeaders={...headers,'content-type':'application/json'};
  assert.equal((await fetch(base+'/api/activity',{method:'POST',headers:activityHeaders,body:JSON.stringify({kind:'view',section:'password'})})).status,400);
  for(const kind of ['visit','view','heartbeat']){
    assert.equal((await fetch(base+'/api/activity',{method:'POST',headers:activityHeaders,body:JSON.stringify({kind,section:'tasks',userId:'spoofed'})})).status,200);
  }
  const analytics=await fetch(base+'/api/admin/vilo-ai?days=7',{headers:{'x-admin-key':process.env.ADMIN_KEY}});
  assert.equal(analytics.status,200);
  const viloAnalyticsData=await analytics.json();
  assert.equal(viloAnalyticsData.mode,'rules-free');
  assert.equal(viloAnalyticsData.diagnostics.database,true);
  assert.equal(typeof viloAnalyticsData.finance.paid,'number');
  assert.ok(Array.isArray(viloAnalyticsData.risks));
  assert.equal(typeof viloAnalyticsData.support.open,'number');
  assert.ok(viloAnalyticsData.development.length>0);
  assert.ok(viloAnalyticsData.totals.online>=1);
  assert.ok(viloAnalyticsData.pages.some(x=>x.section==='tasks'));
  assert.ok(viloAnalyticsData.recent.every(x=>x.userId!=='spoofed'));
  const tasks = await fetch(base + '/api/tasks',{headers});
  assert.equal(tasks.status,200);
  assert.ok(Array.isArray(await tasks.json()));

  const growth = await fetch(base + '/api/growth',{headers});
  assert.equal(growth.status,200);

  const support = await fetch(base + '/api/support',{headers});
  assert.equal(support.status,200);
  assert.ok(Array.isArray(await support.json()));

  const withdrawals = await fetch(base + '/api/withdrawals',{headers});
  assert.equal(withdrawals.status,200);
  assert.ok(Array.isArray(await withdrawals.json()));

  // Every endpoint loaded by the Mini App's initial Promise.all must be healthy.
  const [ledger, advertiser, referrals, leaderboard, advertiserAnalytics] = await Promise.all([
    fetch(base + '/api/ledger',{headers}),
    fetch(base + '/api/advertiser',{headers}),
    fetch(base + '/api/referrals',{headers}),
    fetch(base + '/api/leaderboard',{headers}),
    fetch(base + '/api/advertiser/analytics',{headers})
  ]);
  for (const response of [ledger, advertiser, referrals, leaderboard, advertiserAnalytics]) {
    assert.equal(response.status,200,'all Mini App bootstrap endpoints must return HTTP 200');
  }
  assert.ok(Array.isArray(await ledger.json()));
  const advertiserData = await advertiser.json();
  assert.equal(typeof advertiserData.balance,'number');
  assert.ok(Array.isArray(advertiserData.topups));
  assert.ok(Array.isArray(advertiserData.campaigns));
  const referralData = await referrals.json();
  assert.equal(typeof referralData.code,'string');
  assert.ok(Array.isArray(await leaderboard.json()));
  const analyticsData = await advertiserAnalytics.json();
  assert.equal(typeof analyticsData.totals.campaigns,'number');

  const user = await one('SELECT id FROM users WHERE telegram_id=$1',['900000001']);
  userId = user?.id;
  // The preview is capped at 50 rows. The daily total is not.
  await query(`INSERT INTO ledger(user_id,amount,kind,description)
    SELECT $1,0.01,'credit','CI incoming' FROM generate_series(1,55)`,[userId]);
  await query(`INSERT INTO ledger(user_id,amount,kind,description,created_at) VALUES
    ($1,99,'credit','CI old',now()-interval '2 days'),($1,-1,'debit','CI outgoing',now())`,[userId]);
  const daily=await (await fetch(base+'/api/me',{headers})).json();
  assert.equal(daily.todayReceived,0.55);
  await query("DELETE FROM ledger WHERE user_id=$1 AND description IN ('CI incoming','CI old','CI outgoing')",[userId]);
  const adminHeaders = {'x-admin-key':process.env.ADMIN_KEY,'content-type':'application/json'};
  const adminKey = process.env.ADMIN_KEY;
  try {
    process.env.ADMIN_KEY = 'too-short';
    const invalidKey = await fetch(base + '/api/admin/tasks', {headers: {'x-admin-key': 'too-short'}});
    assert.equal(invalidKey.status, 401, 'a disabled fallback key cannot grant access');
  } finally {
    process.env.ADMIN_KEY = adminKey;
  }
  // Every endpoint loaded by the admin dashboard must respond before its panels can render.
  const adminBootstrap = await Promise.all([
    fetch(base + '/api/admin/submissions',{headers:adminHeaders}),
    fetch(base + '/api/admin/deposits',{headers:adminHeaders}),
    fetch(base + '/api/admin/withdrawals',{headers:adminHeaders}),
    fetch(base + '/api/admin/advertisers',{headers:adminHeaders}),
    fetch(base + '/api/admin/support',{headers:adminHeaders}),
    fetch(base + '/api/admin/tasks',{headers:adminHeaders})
  ]);
  assert.ok(adminBootstrap.every(response=>response.status===200),'all admin dashboard bootstrap endpoints must return HTTP 200');
  const adminAdvertiserData=await adminBootstrap[3].json();
  assert.ok(Array.isArray(adminAdvertiserData.topups)&&Array.isArray(adminAdvertiserData.campaigns));

  const subscription = {title:'CI subscription', description:'Channel link validation', reward:0.29, taskType:'subscribe'};
  for (const url of ['', 'https://example.com/channel', 'https://t.me/+invitation']) {
    const invalidTask = await fetch(base + '/api/admin/tasks', {
      method:'POST', headers:adminHeaders, body:JSON.stringify({...subscription, url})
    });
    assert.equal(invalidTask.status, 400, 'a subscription task needs a public Telegram channel');
  }
  const invalidCampaign = await fetch(base + '/api/advertiser/campaigns', {
    method:'POST', headers:{...headers, 'content-type':'application/json'},
    body:JSON.stringify({...subscription, url:'https://example.com/channel', quantity:1})
  });
  assert.equal(invalidCampaign.status, 400);
  assert.match((await invalidCampaign.json()).error, /t\.me/);

  const createdTask = await fetch(base + '/api/admin/tasks',{method:'POST',headers:adminHeaders,body:JSON.stringify({title:'CI transaction task',description:'Verify PostgreSQL approval',reward:2.5,taskType:'other'})});
  assert.equal(createdTask.status,200);
  const task = await createdTask.json();

  const submitted = await fetch(base + '/api/tasks/'+task.id+'/submit',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({proof:'CI test proof'})});
  assert.equal(submitted.status,200);
  const pendingRows = await (await fetch(base + '/api/admin/submissions',{headers:adminHeaders})).json();
  const pending = pendingRows.find(row=>String(row.telegramId)==='900000001'&&String(row.title)==='CI transaction task');
  assert.ok(pending);
  const approved = await fetch(base + '/api/admin/submissions/'+pending.id+'/review',{method:'POST',headers:adminHeaders,body:JSON.stringify({approved:true})});
  assert.equal(approved.status,200);
  let balance = await one('SELECT balance FROM users WHERE id=$1',[user.id]);
  assert.equal(Number(balance.balance),2.5);

  const txid='a'.repeat(64);
  assert.equal(profile.depositAddress,process.env.DEPOSIT_ADDRESS);
  const depositBody={amount:10,txId:txid,address:profile.depositAddress};
  const stale=await fetch(base+'/api/deposits/verify',{method:'POST',headers:activityHeaders,body:JSON.stringify({...depositBody,address:'outdated'})});
  assert.equal(stale.status,409);
  assert.match((await stale.json()).error,/Адрес изменился/);
  const deposit = await fetch(base+'/api/deposits/verify',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify(depositBody)});
  assert.equal(deposit.status,200);
  const history=await (await fetch(base+'/api/deposits',{headers})).json();
  assert.ok(history.some(row=>row.txId===txid && row.status==='pending'));
  const duplicateDeposit = await fetch(base+'/api/deposits/verify',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify(depositBody)});
  assert.equal(duplicateDeposit.status,409);
  const depositRows = await (await fetch(base+'/api/admin/deposits',{headers:adminHeaders})).json();
  const depositRow = depositRows.find(row=>row.txId===txid);
  assert.ok(depositRow);
  const depositApproval = await fetch(base+'/api/admin/deposits/'+depositRow.id+'/review',{method:'POST',headers:adminHeaders,body:JSON.stringify({approved:true})});
  assert.equal(depositApproval.status,200);
  balance = await one('SELECT balance FROM users WHERE id=$1',[user.id]);
  assert.equal(Number(balance.balance),12.5);

  const advertiserTxId='c'.repeat(64);
  const outdated=await fetch(base+'/api/advertiser/topups',{method:'POST',headers:activityHeaders,body:JSON.stringify({amount:15.75,txId:advertiserTxId,address:'old'})});
  assert.equal(outdated.status,409);
  const advertiserTopup = await fetch(base+'/api/advertiser/topups',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({amount:15.75,txId:advertiserTxId,address:advertiserData.depositAddress})});
  assert.equal(advertiserTopup.status,200);
  const advertiserTopupData=await advertiserTopup.json();
  const duplicateAdvertiserTopup = await fetch(base+'/api/advertiser/topups',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({amount:15.75,txId:advertiserTxId,address:advertiserData.depositAddress})});
  assert.equal(duplicateAdvertiserTopup.status,409,'advertiser TXID must not be reusable');
  const adminAdvertisers = await (await fetch(base+'/api/admin/advertisers',{headers:adminHeaders})).json();
  const advertiserRow=adminAdvertisers.topups.find(row=>row.txId===advertiserTxId);
  assert.ok(advertiserRow);
  assert.equal(advertiserRow.address,process.env.ADVERTISER_DEPOSIT_ADDRESS);
  const advertiserApproval=await fetch(base+'/api/admin/advertisers/topups/'+advertiserTopupData.id+'/review',{method:'POST',headers:adminHeaders,body:JSON.stringify({approved:true})});
  assert.equal(advertiserApproval.status,200);
  const advertiserBalance=await one('SELECT advertiser_balance FROM users WHERE id=$1',[user.id]);
  assert.equal(Number(advertiserBalance.advertiser_balance),15.75);
  const crossWalletDuplicate=await fetch(base+'/api/deposits/verify',{method:'POST',headers:activityHeaders,body:JSON.stringify({...depositBody,amount:15.75,txId:advertiserTxId})});
  assert.match((await crossWalletDuplicate.json()).error,/TXID/);
  assert.equal(crossWalletDuplicate.status,409,'advertiser TXID must not also fund the user balance');

  const campaignResponse=await fetch(base+'/api/advertiser/campaigns',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({title:'CI campaign approval',description:'Campaign approval integration test',taskType:'other',reward:0.10,quantity:1})});
  assert.equal(campaignResponse.status,200,'funded advertiser campaign creation must work');
  const campaignData=await campaignResponse.json();
  const campaignPending=(await (await fetch(base+'/api/admin/advertisers',{headers:adminHeaders})).json()).campaigns.find(row=>String(row.id)===String(campaignData.id));
  assert.equal(Number(campaignPending.charged_total),0.11);
  assert.ok(campaignPending,'new campaign must appear in admin moderation');
  const campaignApproval=await fetch(base+'/api/admin/advertisers/campaigns/'+campaignData.id+'/review',{method:'POST',headers:adminHeaders,body:JSON.stringify({approved:true})});
  assert.equal(campaignApproval.status,200,'admin campaign approval must work');
  const publishedCampaign=await one('SELECT task_id,status FROM advertiser_campaigns WHERE id=$1',[campaignData.id]);
  assert.equal(publishedCampaign.status,'approved');
  assert.ok(publishedCampaign.task_id,'approved campaign must publish a task');

  const withdrawal = await fetch(base+'/api/withdrawals',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({amount:5.85,method:'USDT TRC20',details:'TTestWalletAddress'})});
  assert.equal(withdrawal.status,200);
  const withdrawalRows = await (await fetch(base+'/api/admin/withdrawals',{headers:adminHeaders})).json();
  const withdrawalRow = withdrawalRows.find(row=>String(row.telegramId)==='900000001'&&Number(row.amount)===5.85);
  assert.ok(withdrawalRow);
  assert.equal(Number(withdrawalRow.fee),.29);
  assert.equal(Number(withdrawalRow.netAmount),5.56);
  const withdrawalApproval = await fetch(base+'/api/admin/withdrawals/'+withdrawalRow.id+'/review',{method:'POST',headers:adminHeaders,body:JSON.stringify({approved:true,note:'CI approved'})});
  assert.equal(withdrawalApproval.status,200);
  const paid = await fetch(base+'/api/admin/withdrawals/'+withdrawalRow.id+'/mark-paid',{method:'POST',headers:adminHeaders});
  assert.equal(paid.status,200);
  balance = await one('SELECT balance FROM users WHERE id=$1',[user.id]);
  assert.equal(Number(balance.balance),6.65);

  const ticket = await fetch(base+'/api/support',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({subject:'CI support',message:'Test PostgreSQL support flow'})});
  assert.equal(ticket.status,200);
  const ticketData = await ticket.json();
  const reply = await fetch(base+'/api/admin/support/'+ticketData.id+'/reply',{method:'POST',headers:adminHeaders,body:JSON.stringify({reply:'CI response'})});
  assert.equal(reply.status,200);

  // An advertiser must not be able to complete (and be paid for) the tasks of their own campaign.
  const ownCampaign = await one("INSERT INTO advertiser_campaigns(user_id,title,description,task_type,reward,quantity,total_budget,status,platform_fee,charged_total) VALUES($1,'CI own campaign','Self completion guard','other',1,5,5,'approved',0.75,5.75) RETURNING id",[user.id]);
  const ownTask = await one("INSERT INTO tasks(title,description,reward,campaign_id,task_type) VALUES('CI own campaign task','Self completion guard',1,$1,'other') RETURNING id",[ownCampaign.id]);
  const visibleTasks = await (await fetch(base + '/api/tasks',{headers})).json();
  assert.ok(!visibleTasks.some(item=>String(item.id)===String(ownTask.id)),'own campaign tasks must be hidden from the advertiser');
  const selfSubmit = await fetch(base+'/api/tasks/'+ownTask.id+'/submit',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({proof:'CI self completion attempt'})});
  assert.equal(selfSubmit.status,403,'advertiser must not complete own campaign tasks');
  const selfSubmissions = await one('SELECT COUNT(*)::int AS n FROM submissions WHERE task_id=$1',[ownTask.id]);
  assert.equal(selfSubmissions.n,0);

  // Valid cent amounts that binary floating point cannot represent exactly must be accepted.
  const centTopup = await fetch(base+'/api/advertiser/topups',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({amount:19.99,txId:'ce'.repeat(32),address:advertiserData.depositAddress})});
  assert.equal(centTopup.status,200,'19.99 is a valid cent amount');

  // Hiding an approved campaign task refunds the places nobody can fill; pending places stay reserved until reviewed.
  const refundCampaign = await one("INSERT INTO advertiser_campaigns(user_id,title,description,task_type,reward,quantity,total_budget,status,platform_fee,charged_total,paid_count) VALUES($1,'CI refund campaign','Hide refund test','other',1,10,10,'approved',1.5,11.5,3) RETURNING id",[user.id]);
  const refundTask = await one("INSERT INTO tasks(title,description,reward,campaign_id,task_type) VALUES('CI hide campaign task','Hide refund test',1,$1,'other') RETURNING id",[refundCampaign.id]);
  await query('UPDATE advertiser_campaigns SET task_id=$1 WHERE id=$2',[refundTask.id,refundCampaign.id]);
  const refundSubmission = await one("INSERT INTO submissions(user_id,task_id,proof,status) VALUES($1,$2,'CI pending proof','pending') RETURNING id",[user.id,refundTask.id]);
  const advertiserBefore = Number((await one('SELECT advertiser_balance FROM users WHERE id=$1',[user.id])).advertiser_balance);
  const hide = await fetch(base+'/api/admin/tasks/'+refundTask.id,{method:'DELETE',headers:adminHeaders});
  assert.equal(hide.status,200);
  assert.equal((await hide.json()).refund,6.9,'6 free places (10-3 paid-1 pending) refunded with the 15% fee');
  const advertiserAfterHide = Number((await one('SELECT advertiser_balance FROM users WHERE id=$1',[user.id])).advertiser_balance);
  assert.equal(Math.round((advertiserAfterHide-advertiserBefore)*100),690);
  assert.equal((await one('SELECT status FROM advertiser_campaigns WHERE id=$1',[refundCampaign.id])).status,'closed');
  const hideAgain = await fetch(base+'/api/admin/tasks/'+refundTask.id,{method:'DELETE',headers:adminHeaders});
  assert.equal((await hideAgain.json()).refund,0,'hiding twice must not refund twice');
  const rejectReserved = await fetch(base+'/api/admin/submissions/'+refundSubmission.id+'/review',{method:'POST',headers:adminHeaders,body:JSON.stringify({approved:false})});
  assert.equal(rejectReserved.status,200);
  const advertiserAfterReject = Number((await one('SELECT advertiser_balance FROM users WHERE id=$1',[user.id])).advertiser_balance);
  assert.equal(Math.round((advertiserAfterReject-advertiserBefore)*100),805,'rejecting the reserved place returns its share');
  // Exercise the actual PostgreSQL locks with simultaneous closure and rejections.
  const actors=await query("INSERT INTO users(telegram_id) SELECT 'ci-release-'||i FROM generate_series(1,10) AS i RETURNING id");
  const actorIds=actors.rows.map(row=>row.id);
  const batch=await one("INSERT INTO advertiser_campaigns(user_id,title,description,task_type,reward,quantity,total_budget,status,platform_fee,charged_total) VALUES($1,'CI batch','Concurrent release','other',0.10,10,1,'approved',0.15,1.15) RETURNING id",[user.id]);
  const taskBatch=await one("INSERT INTO tasks(title,description,reward,campaign_id) VALUES('CI parallel review','Refund test',0.10,$1) RETURNING id",[batch.id]);
  try {
    const submissions=await query("INSERT INTO submissions(user_id,task_id,proof) SELECT unnest($1::bigint[]),$2,'test' RETURNING id",[actorIds,taskBatch.id]);
    const close=()=>fetch(base+'/api/admin/tasks/'+taskBatch.id,{method:'DELETE',headers:adminHeaders});
    const reject=row=>fetch(base+'/api/admin/submissions/'+row.id+'/review',{method:'POST',headers:adminHeaders,body:JSON.stringify({approved:false})});
    const results=await Promise.all([close(),...submissions.rows.map(reject),close()]);
    assert.ok(results.every(response=>response.ok));
    assert.equal((await reject(submissions.rows[0])).status,400);
    const after=await one('SELECT advertiser_balance FROM users WHERE id=$1',[user.id]);
    assert.equal(Math.round((Number(after.advertiser_balance)-advertiserAfterReject)*100),115);
    // Different approvals for the same inviter must combine fractional cents exactly once.
    await query('UPDATE users SET referred_by=$1 WHERE id=ANY($2::bigint[])',[user.id,actorIds.slice(0,3)]);
    const refs=await query("INSERT INTO submissions(user_id,task_id,proof) SELECT unnest($1::bigint[]),$2,'invited' RETURNING id",[actorIds.slice(0,3),ownTask.id]);
    await query("UPDATE tasks SET reward=0.30 WHERE id=$1",[ownTask.id]);
    const reviewFriend=(row,approved)=>fetch(base+'/api/admin/submissions/'+row.id+'/review',{method:'POST',headers:adminHeaders,body:JSON.stringify({approved})});
    const responses=await Promise.all(refs.rows.map((row,i)=>reviewFriend(row,i<2)));
    assert.ok(responses.every(r=>r.ok));
    assert.equal((await reviewFriend(refs.rows[0],true)).status,400);
    const summary=await (await fetch(base+'/api/referrals',{headers})).json();
    assert.equal(summary.taskEarned,0.03);
    assert.equal(summary.carry,0);
    assert.equal(summary.earned,0.03);
    assert.equal(Number((await one('SELECT balance FROM users WHERE id=$1',[user.id])).balance),6.68);
    assert.equal(Number((await one('SELECT SUM(balance) AS n FROM users WHERE id=ANY($1::bigint[])',[actorIds])).n),0.60);
  } finally {
    await query("DELETE FROM referral_task_totals WHERE referrer_id=$1",[user.id]);
    await query("DELETE FROM referral_xp_awards WHERE referred_user_id=ANY($1::bigint[])",[actorIds]);
    await query("DELETE FROM submissions WHERE task_id=$1",[ownTask.id]);
    await query("DELETE FROM ledger WHERE user_id=ANY($1::bigint[])",[actorIds]);
    await query('DELETE FROM submissions WHERE task_id=$1',[taskBatch.id]);
    await query('DELETE FROM tasks WHERE id=$1',[taskBatch.id]);
    await query('DELETE FROM users WHERE id=ANY($1::bigint[])',[actorIds]);
  }
  const badId = await fetch(base+'/api/admin/tasks/abc',{method:'DELETE',headers:adminHeaders});
  assert.equal(badId.status,400);

  const poorCampaign = await fetch(base+'/api/advertiser/campaigns',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({title:'CI campaign',description:'Insufficient balance test',taskType:'other',reward:100,quantity:1})});
  assert.equal(poorCampaign.status,400);
  console.log('PostgreSQL application runtime and core API smoke tests passed.');
} finally {
  await new Promise(resolve=>server.close(resolve));
  if(userId){
    await query('DELETE FROM support_tickets WHERE user_id=$1',[userId]);
    await query('DELETE FROM withdrawals WHERE user_id=$1',[userId]);
    await query("DELETE FROM crypto_tx_registry WHERE (payment_type='advertiser_topup' AND payment_id IN (SELECT id FROM advertiser_topups WHERE user_id=$1)) OR (payment_type='user_deposit' AND payment_id IN (SELECT id FROM crypto_deposits WHERE user_id=$1))",[userId]);
    await query('DELETE FROM advertiser_topups WHERE user_id=$1',[userId]);
    await query('UPDATE advertiser_campaigns SET task_id=NULL WHERE user_id=$1',[userId]);
    await query('DELETE FROM tasks WHERE title=$1',['CI campaign approval']);
    await query('DELETE FROM tasks WHERE title=$1',['CI own campaign task']);
    await query('DELETE FROM submissions WHERE user_id=$1',[userId]);
    await query('DELETE FROM tasks WHERE title=$1',['CI hide campaign task']);
    await query('DELETE FROM advertiser_campaigns WHERE user_id=$1',[userId]);
    await query('DELETE FROM crypto_deposits WHERE user_id=$1',[userId]);
    await query('DELETE FROM ledger WHERE user_id=$1',[userId]);
    await query('DELETE FROM submissions WHERE user_id=$1',[userId]);
    await query('DELETE FROM tasks WHERE title=$1',['CI transaction task']);
    await query('DELETE FROM user_achievements WHERE user_id=$1',[userId]);
    await query('DELETE FROM daily_claims WHERE user_id=$1',[userId]);
    await query('DELETE FROM users WHERE id=$1',[userId]);
  }
  await closeDatabase();
}

