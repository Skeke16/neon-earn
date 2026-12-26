import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import crypto from 'node:crypto';
import {readFileSync, readdirSync, existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {isCentAmount,percentFee,campaignRefund} from './amounts.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const ui = name => read('../public/' + name);
const noop = () => {};

test('production JS parses and local server imports resolve', () => {
  for (const file of readdirSync('.').filter(f => f.endsWith('.js') && !f.startsWith('test'))) {
    execFileSync(process.execPath, ['--check', file]);
    for (const [,path] of read(file).matchAll(/(?:from\s+|import\s*\(?\s*)['"](\.\.?\/[^'"]+\.js)['"]/g)) {
      assert.ok(existsSync(path), file + ' missing ' + path);
    }
  }
});

for (const [page, script] of [['index','app'],['admin','admin']]) {
  test(page + ': controls, script order and syntax', () => {
    const html = ui(page + '.html');
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
    assert.equal(ids.length, new Set(ids).size, 'duplicate id');
    const scripts = [...html.matchAll(/<script[^>]+src="\/([\w.-]+\.js)/g)].map(m => m[1]);
    assert.ok(scripts.includes('request.js') && scripts.indexOf('request.js') < scripts.indexOf(script + '.js'));
    for (const file of scripts) new vm.Script(ui(file), {filename:file});
    for (const [,id] of ui(script+'.js').matchAll(/\$\('([\w-]+)'\)/g)) {
      assert.ok(ids.includes(id),'missing #' + id);
    }
    if (page === 'index') {
      assert.match(html,/href="https:\/\/t\.me\/EarnviloBot"/);
      assert.match(html,/#app-content\.hidden\s*\{\s*display:\s*none\s*!important/);
      assert.ok(scripts.includes('games.js'));
    }
  });
}

function requestMock(...results) {
  let calls = 0;
  const request = vm.runInNewContext(ui('request.js') + '\nearnviloRequest', {
    AbortController, clearTimeout, setTimeout: (fn,ms) => { if (ms < 1000) fn(); },
    fetch: async () => {
      const result = results[calls++];
      if (result instanceof Error) throw result;
      return result;
    }
  });
  return {request, count: () => calls};
}
const reply = (status,data) => ({status,ok:status===200,json:async()=>data});
const htmlPage = {status:200,ok:true,json:async()=>{throw Error('HTML')}};
test('recover once from a broken read, do not retry denials or writes', async () => {
  for (const failure of [new Error('offline'),htmlPage,reply(503,{})]) {
    const get = requestMock(failure,reply(200,{ok:true}));
    assert.equal((await get.request('/api/health')).ok,true);
    assert.equal(get.count(),2);
    for (const method of ['POST','DELETE']) {
      const write = requestMock(failure);
      await assert.rejects(write.request('/api/test',{method}));
      assert.equal(write.count(),1);
    }
  }
  for (const status of [400,401,403,409,429]) {
    const get = requestMock(reply(status,{error:'denied'}));
    await assert.rejects(get.request('/api/me'),/denied/);
    assert.equal(get.count(),1);
  }
  const down = requestMock(htmlPage,htmlPage);
  await assert.rejects(down.request('/api/health'));
  assert.equal(down.count(),2);
});

const arcade=()=>{
  const source=ui('games.js');
  return vm.runInNewContext(source.slice(source.indexOf('const dirs='),source.indexOf('function tile('))+
    source.slice(source.indexOf('function rotate('),source.indexOf('function place('))+
    '({rotate,puzzle,connected,overlap})');
};

test('circuit boards start unsolved and can be restored using only quarter turns',()=>{
  const {rotate,puzzle,connected}=arcade();
  for(let i=0;i<150;i++){
    const {n,cells,solution}=puzzle(i%6);
    assert.equal(n,3+Math.floor(i%6/2));
    assert.ok(connected(cells,n).size<n*n);
    cells.forEach((mask,j)=>{
      for(let k=0;k<4&&mask!==solution[j];k++)mask=rotate(mask);
      assert.equal(mask,solution[j]);cells[j]=mask;
    });
    assert.equal(connected(cells,n).size,n*n);
  }
});
test('tower trims both edges and distinguishes misses from precise landings',()=>{
  const {overlap}=arcade(),base={x:70,w:80};
  assert.equal(overlap(base,0).w,10);
  assert.equal(overlap(base,75).w,80);
  assert.equal(overlap(base,100).x,100);
  assert.equal(overlap(base,100).w,50);
  assert.equal(overlap(base,150).w,0);
});
test('flight counts a pickup once and takes one life per impact',()=>{
  const src=ui('games.js');
  const world={time:0,timer:10,points:0,lives:3,x:180,target:180,items:[{x:180,y:290,rock:false},{x:180,y:289,rock:true}]};
  const run=vm.runInNewContext(src.slice(src.indexOf('function advance('),src.indexOf('function draw('))+'advance',
    {world,mode:'flight',clamp:x=>x,score:noop,burst:noop});
  run(.02);run(.02);
  assert.equal(world.lives,2);assert.equal(world.points,10);assert.equal(world.items.length,0);
});

// Bind real route handlers to an isolated app. No live database, network, or credentials.
async function routesFor(env,db) {
  const routes = new Map();
  const context = vm.createContext({URL,Buffer,console:{warn:noop},process:{env,once:noop}});
  const imports = {
    'node:crypto':{default:crypto},
    './vilo-analytics.js':{registerViloAnalytics:noop},
    './db-postgres.js':{query:noop,one:db.one,many:noop,transaction:db.transaction,closeDatabase:noop},
    'express-rate-limit':{default:()=>noop},
    './growth-postgres.js':{registerPostgresGrowthRoutes:()=>noop},
    './bot.js':{startTelegramBot:noop,notifyAdmin:db.notifyAdmin ?? noop,notifyUser:noop,stopTelegramBot:noop,getBotUsername:noop},
    './amounts.js':{isCentAmount,percentFee,campaignRefund},
    './telegram-channel.js':{channelLinkError:noop,channelUsernameFromUrl:noop}
  };
  const mod = new vm.SourceTextModule(read('postgres-server.js'),{context});
  await mod.link(name=>{
    const values=imports[name];
    assert.ok(values,'mock missing: '+name);
    return new vm.SyntheticModule(Object.keys(values),function(){
      for(const [key,value] of Object.entries(values)) this.setExport(key,value);
    },{context});
  });
  await mod.evaluate();
  const register = method => (path,...callbacks)=>routes.set(method+' '+path,callbacks.at(-1));
  const app = {use:noop,param:noop,listen:noop,get:register('GET'),post:register('POST'),delete:register('DELETE')};
  await mod.namespace.startPostgresServer({app,demoMode:false});
  return async (key,body={},id=1)=>{
    const result={status:200};
    const response={status(n){result.status=n;return this;},json(data){result.data=data;}};
    await routes.get(key)({body,user:{id:1},params:{id}},response);
    return result;
  };
}

// Synthetic TRON test address with an all-zero account payload.
const address = 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb';
const shared = {ADVERTISER_DEPOSIT_ADDRESS:address,SHARE_ADVERTISER_DEPOSIT_ADDRESS:'true'};
test('health reflects database outage and wallet settings', async () => {
  for(const [env,expected] of [[{},false],[{ADVERTISER_DEPOSIT_ADDRESS:address},false],
    [shared,true],[{...shared,DEPOSIT_ADDRESS:address.slice(0,-1)+'a'},false]]) {
    const run=await routesFor(env,{one:async()=>({ok:true})});
    assert.equal((await run('GET /api/health')).data.depositsEnabled,expected);
  }
  const down=await routesFor(shared,{one:async()=>{throw Error('offline');}});
  assert.equal((await down('GET /api/health')).status,503);
});

test('personal deposits require review, duplicate TXID and repeated review cannot credit twice',async()=>{
  const rows=[],credits=[],commissions=[];
  const tx={
    async one(sql,args){
      if(sql.startsWith('INSERT INTO crypto_deposits')){
        if(rows.some(r=>r.tx_id===args[1]))return null;
        const row={id:rows.length+1,user_id:args[0],tx_id:args[1],amount:args[2],status:'pending'};
        rows.push(row);return row;
      }
      if(sql.startsWith('SELECT * FROM crypto_deposits'))return rows[args[0]-1];
      if(sql.startsWith('SELECT telegram_id,referred_by'))return {telegram_id:1,referred_by:2};
      if(sql.startsWith('INSERT INTO referral_commissions')){commissions.push(args[3]);return {id:1};}
      if(sql.startsWith('SELECT telegram_id FROM users'))return {telegram_id:2};
      throw Error(sql);
    },
    async query(sql,args){
      if(sql.startsWith('UPDATE users SET balance'))credits.push([args[1],args[0]]);
      if(sql.startsWith('UPDATE crypto_deposits'))rows[args[1]-1].status=args[0];
    }
  };
  const run=await routesFor(shared,{transaction:fn=>fn(tx)});
  const submit=body=>run('POST /api/deposits/verify',body);
  const review=(id,approved)=>run('POST /api/admin/deposits/:id/review',{approved},id);
  const body={address,amount:1.50,txId:'a'.repeat(64)};
  assert.equal((await submit({...body,address:''})).status,409);
  for (const amount of [-1,0,1.111,100001]) assert.equal((await submit({...body,amount})).status,400);
  assert.equal((await submit({...body,txId:'bad'})).status,400);
  assert.equal((await submit(body)).status,200);
  assert.equal((await submit(body)).status,409);
  assert.deepEqual(credits,[]);
  assert.equal((await review(1,false)).status,200);
  assert.deepEqual(credits,[]);
  assert.deepEqual(commissions,[]);
  assert.equal((await submit({...body,txId:'b'.repeat(64)})).status,200);
  assert.equal((await review(2,true)).status,200);
  assert.equal((await review(2,true)).status,400);
  assert.deepEqual(credits,[[1,1.5],[2,.05]]);
  assert.deepEqual(commissions,[.05]);
});

test('static API calls in both clients have production routes', () => {
  const source = ['postgres-server.js','growth-postgres.js','vilo-analytics.js'].map(read).join('\n');
  const paths = new Set([...source.matchAll(/app\.(?:get|post|delete|put|patch)\(\s*['"]([^'"]+)/g)].map(m=>m[1]));
  for (const file of ['app.js','admin.js']) {
    const calls = [...ui(file).matchAll(/\b(?:api|call|earnviloRequest)\(['"](\/api\/[^'"]+)/g)];
    assert.ok(calls.length > 0);
    for (const [,url] of calls) {
      if (url.endsWith('/')) continue; // prefix concatenated with a dynamic id
      assert.ok(paths.has(url.split('?')[0]), file + ': unknown API path ' + url);
    }
  }
});


test('withdrawal and campaign previews match the amounts written by production handlers',async()=>{
  const app=ui('app.js');
  const nodes={
    'withdraw-amount':{value:'5.85'},'withdraw-method':{value:'USDT (TRC20)'},'withdraw-details':{value:'test'},
    'campaign-reward':{value:'0.10'},'campaign-quantity':{value:'1'},'campaign-total':{},
    'campaign-affordability':{classList:{toggle:noop}}
  };
  let submit,preview,payment,charge;
  nodes['withdraw-form']={addEventListener:(event,fn)=>{submit=fn;}};
  const ctx=vm.createContext({state:{},$:id=>nodes[id],confirm:msg=>{preview=msg;return false;}});
  vm.runInContext(app.slice(app.indexOf('function previewFee'),app.indexOf('function safeHttpUrl')),ctx);
  vm.runInContext(app.slice(app.indexOf("$('withdraw-form').addEventListener('submit'"),app.indexOf('function toggleWithdrawal')),ctx);
  await submit({preventDefault:noop,currentTarget:{querySelector:()=>({})}});
  vm.runInContext(app.slice(app.indexOf('function updateCampaignTotal'),app.indexOf("$('campaign-reward').addEventListener"))+';updateCampaignTotal()',ctx);
  const tx={
    one:async(sql,args)=>{
      if(sql.startsWith('INSERT INTO advertiser_campaigns'))charge=args.slice(6,9);
      return {id:1,n:0,balance:100,advertiser_balance:100};
    },
    query:async(sql,args)=>{if(sql.startsWith('INSERT INTO withdrawals'))payment=args.slice(1,4);}
  };
  const run=await routesFor({}, {transaction:fn=>fn(tx)});
  const w=await run('POST /api/withdrawals',{amount:5.85,method:'USDT (TRC20)',details:'test'});
  assert.equal(w.status,200);
  assert.deepEqual([...payment],[5.85,.59,5.26]);
  assert.ok(preview.includes('$0.59') && preview.includes('$5.26'));
  const c=await run('POST /api/advertiser/campaigns',{reward:.1,quantity:1,taskType:'other',title:'demo',description:'sample'});
  assert.equal(c.status,200);
  assert.deepEqual([...charge],[.1,.02,.12]);
  assert.ok(nodes['campaign-total'].textContent.includes('$0.02') && nodes['campaign-total'].textContent.includes('$0.12'));
  const browserFee=ctx.previewFee;
  for(let cents=500;cents<=1000000;cents++){
    const expected=Math.floor((cents+5)/10)/100;
    if(browserFee(cents/100,10)!==expected || percentFee(cents/100,10)!==expected)assert.fail('withdrawal '+cents);
  }
  for(const base of [0,100000,9999900000]){
    for(let i=1;i<=100000;i++){
      const cents=base+i,expected=Math.floor((cents*3+10)/20)/100;
      if(browserFee(cents/100,15)!==expected || percentFee(cents/100,15)!==expected)assert.fail('campaign '+cents);
    }
  }
});

test('closing and reviewing a campaign releases exactly its unused share, even on repeated calls',async()=>{
  for(const [initialPaid,initialPending,accepted] of [[0,10,0],[0,0,0],[1,6,2],[0,10,10],[4,4,0],[10,0,0]]){
    const campaign={id:1,user_id:1,reward:'.10',quantity:10,total_budget:'1.00',charged_total:'1.15',paid_count:initialPaid,status:'approved'};
    const task={id:1,active:1,campaign_id:1,reward:'.10'};
    const pending=new Set(Array.from({length:initialPending},(_,i)=>i+1));
    let refunded=0;
    const tx={
      async one(sql,args){
        if(sql.startsWith('UPDATE tasks')){if(!task.active)return null; task.active=0;return task;}
        if(sql.includes('FROM tasks'))return task;
        if(sql.includes('FROM advertiser_campaigns'))return campaign;
        if(sql.includes('COUNT(*)'))return {n:pending.size};
        if(sql.includes('FROM submissions'))return {id:args[0],status:pending.has(args[0])?'pending':'reviewed',task_id:1,user_id:args[0]+1};
        if(sql.includes('FROM users'))return {telegram_id:1};
        throw Error(sql);
      },
      async query(sql,args){
        if(sql.includes("status='closed'"))campaign.status='closed';
        if(sql.includes('advertiser_balance='))refunded+=Math.round(args[0]*100);
        if(sql.startsWith('UPDATE submissions'))pending.delete(args[1]);
        if(sql.includes('SET paid_count='))campaign.paid_count++;
      }
    };
    const run=await routesFor({}, {transaction:fn=>fn(tx)});
    const close=()=>run('DELETE /api/admin/tasks/:id');
    assert.equal((await close()).status,200);
    assert.equal((await close()).data.refund,0);
    for(let id=1;id<=initialPending;id++){
      const review=()=>run('POST /api/admin/submissions/:id/review',{approved:id<=accepted},id);
      assert.equal((await review()).status,200);
      assert.equal((await review()).status,400);
    }
    assert.equal(refunded,Math.round(115*(10-initialPaid-accepted)/10));
    assert.equal(campaign.paid_count,initialPaid+accepted);
  }
});

test('refund deltas conserve the charge for small, uneven and maximum campaigns',()=>{
  for(const quantity of [1,2,3,7,10,99,100000]){
    for(const price of [1,10,29,99999,100000]){
      const cents=quantity*price+Math.floor((quantity*price*15+50)/100);
      const c={quantity,charged_total:cents/100,paid_count:0};
      let refunded=0;
      for(let pending=quantity-1;pending>=0;pending--){
        const value=Math.round(campaignRefund(c,pending,1)*100);
        if(value<price)assert.fail('release below reward');
        refunded+=value;
      }
      assert.equal(refunded,cents);
    }
  }
});

test('a committed withdrawal is acknowledged even while Telegram delivery is pending',async()=>{
  const events=[];
  let release;
  const delivery=new Promise(resolve=>{release=resolve;});
  const run=await routesFor({},{
    transaction:async fn=>{
      await fn({one:async()=>({balance:20,n:0}),query:async()=>events.push('write')});
      events.push('commit');
    },
    notifyAdmin:()=>{events.push('notify');return delivery;}
  });
  try {
    const response=run('POST /api/withdrawals',{amount:5,method:'USDT',details:'demo'});
    const result=await Promise.race([response,new Promise(resolve=>setImmediate(()=>resolve(null)))]);
    assert.deepEqual(events,['write','commit','notify']);
    assert.equal(result?.data?.ok,true);
  } finally {release();}
});

test('an invalid advertiser wallet checksum disables advertising deposits',async()=>{
  const run=await routesFor({ADVERTISER_DEPOSIT_ADDRESS:address.slice(0,-1)+'a'},{one:async()=>({ok:true})});
  assert.equal((await run('GET /api/health')).data.advertiserDepositsEnabled,false);
  assert.equal((await run('POST /api/advertiser/topups')).status,503);
});
