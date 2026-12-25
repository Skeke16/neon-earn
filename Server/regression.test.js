import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import crypto from 'node:crypto';
import {readFileSync, readdirSync, existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {isCentAmount} from './amounts.js';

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

test('quiz updates immediately and totals five answers', () => {
  const classes = {add:noop,remove:noop};
  const nodes = {};
  let click, next;
  const stage = {classList:classes,querySelectorAll:()=>[],
    querySelector:key=>nodes[key] ??= {after:button=>{next=button;}}};
  const document = {
    getElementById:id=>id==='game-stage'?stage:{querySelector:()=>({classList:classes})},
    addEventListener:(event,callback)=>{click=callback;},createElement:()=>({})
  };
  class Element { closest(){return {dataset:{gameStart:'quiz'}};} }
  vm.runInNewContext(ui('games.js'),{document,Element});
  click({target:new Element(),preventDefault:noop,stopImmediatePropagation:noop});
  for (let i=1;i<=5;i++) {
    const options=[...stage.innerHTML.matchAll(/data-quiz-answer="(\d)">([^<]+)/g)];
    const answer=options.find(m=>/^(56|Марс|6|17|120|Токио)$/.test(m[2]));
    assert.ok(answer);
    stage.onclick({target:{closest:()=>({dataset:{quizAnswer:answer[1]}})}});
    assert.equal(nodes['#quiz-score'].textContent,i+' очк.');
    next.onclick();
  }
  assert.match(stage.innerHTML,/5 \/ 5/);
});

// Bind real route handlers to an isolated app. No live database, network, or credentials.
async function routesFor(env,db) {
  const routes = new Map();
  const context = vm.createContext({Buffer,console:{warn:noop},process:{env,once:noop}});
  const imports = {
    'node:crypto':{default:crypto},
    './vilo-analytics.js':{registerViloAnalytics:noop},
    './db-postgres.js':{query:noop,one:db.one,many:noop,transaction:db.transaction,closeDatabase:noop},
    'express-rate-limit':{default:()=>noop},
    './growth-postgres.js':{registerPostgresGrowthRoutes:()=>noop},
    './bot.js':{startTelegramBot:noop,notifyAdmin:noop,notifyUser:noop,stopTelegramBot:noop,getBotUsername:noop},
    './amounts.js':{isCentAmount},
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
  const app = {use:noop,param:noop,listen:noop,get:register('GET'),post:register('POST'),delete:noop};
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
