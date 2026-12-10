import assert from 'node:assert/strict';
import express from 'express';
import { startPostgresServer } from './postgres-server.js';
import { one, query, closeDatabase } from './db-postgres.js';

process.env.DEMO_MODE = 'true';
const app = express();
app.use(express.json({limit:'1mb'}));
const server = await startPostgresServer({app,port:0,webAppUrl:'https://example.test',demoMode:true});
const address = await new Promise((resolve,reject)=>{\n  if(server.listening) resolve(server.address());\n  else { server.once('listening',()=>resolve(server.address())); server.once('error',reject); }\n});
const base = 'http://127.0.0.1:' + address.port;
let userId;

try {
  const health = await fetch(base + '/api/health');
  assert.equal(health.status,200);
  assert.equal((await health.json()).database,'postgres');

  const headers = {'x-demo-user':'local-preview'};
  const me = await fetch(base + '/api/me',{headers});
  assert.equal(me.status,200);
  const profile = await me.json();
  assert.equal(profile.id,'900000001');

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

  const user = await one('SELECT id FROM users WHERE telegram_id=$1',['900000001']);
  userId = user?.id;
  console.log('PostgreSQL application runtime and core API smoke tests passed.');
} finally {
  await new Promise(resolve=>server.close(resolve));
  if(userId){
    await query('DELETE FROM support_tickets WHERE user_id=$1',[userId]);
    await query('DELETE FROM user_achievements WHERE user_id=$1',[userId]);
    await query('DELETE FROM daily_claims WHERE user_id=$1',[userId]);
    await query('DELETE FROM users WHERE id=$1',[userId]);
  }
  await closeDatabase();
}
