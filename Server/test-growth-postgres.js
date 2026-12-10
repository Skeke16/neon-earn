import assert from 'node:assert/strict';
import express from 'express';
import { one, query, closeDatabase } from './db-postgres.js';
import { registerPostgresGrowthRoutes } from './growth-postgres.js';

const app = express();
app.use(express.json());
const user = await one(
  "INSERT INTO users (telegram_id,first_name) VALUES ($1,'Growth CI') RETURNING id,xp",
  ['growth-ci-' + Date.now()]
);
const auth = (req, _res, next) => { req.user = { id: user.id }; next(); };
const streakUser = await one(
  "INSERT INTO users (telegram_id,first_name) VALUES ($1,'Streak CI') RETURNING id",
  ['growth-streak-ci-' + Date.now()]
);
const kyivParts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
  timeZone:'Europe/Kyiv', year:'numeric', month:'2-digit', day:'2-digit'
}).formatToParts(new Date()).map(part => [part.type, part.value]));
const yesterdayKyiv = new Date(Date.UTC(
  Number(kyivParts.year), Number(kyivParts.month) - 1, Number(kyivParts.day) - 1
)).toISOString().slice(0, 10);
await query(
  "INSERT INTO daily_claims (user_id,claim_date,streak,xp_awarded) VALUES ($1,$2::date,1,5)",
  [streakUser.id, yesterdayKyiv]
);
registerPostgresGrowthRoutes(app, auth);
const server = app.listen(0, '127.0.0.1');
const address = await new Promise((resolve, reject) => {
  server.once('listening', () => resolve(server.address()));
  server.once('error', reject);
});
const base = 'http://127.0.0.1:' + address.port;

try {
  const claims = await Promise.all([
    fetch(base + '/api/daily-bonus', { method:'POST' }),
    fetch(base + '/api/daily-bonus', { method:'POST' })
  ]);
  const statuses = claims.map(response => response.status).sort();
  assert.deepEqual(statuses, [200, 409]);

  const claimCount = await one('SELECT COUNT(*)::int AS count FROM daily_claims WHERE user_id=$1', [user.id]);
  assert.equal(claimCount.count, 1);
  const updatedUser = await one('SELECT xp FROM users WHERE id=$1', [user.id]);
  assert.equal(Number(updatedUser.xp), 5);

  const growthResponse = await fetch(base + '/api/growth');
  assert.equal(growthResponse.status, 200);
  const growth = await growthResponse.json();
  assert.equal(growth.xp, 5);
  assert.equal(growth.daily.claimedToday, true);

  const streakApp = express();
  streakApp.use(express.json());
  registerPostgresGrowthRoutes(streakApp, (req, _res, next) => { req.user = { id: streakUser.id }; next(); });
  const streakServer = streakApp.listen(0, '127.0.0.1');
  const streakAddress = await new Promise(resolve => streakServer.once('listening', () => resolve(streakServer.address())));
  try {
    const streakResponse = await fetch('http://127.0.0.1:' + streakAddress.port + '/api/daily-bonus', { method:'POST' });
    assert.equal(streakResponse.status, 200);
    const streakResult = await streakResponse.json();
    assert.equal(streakResult.streak, 2, 'PostgreSQL DATE values must continue a consecutive Kyiv streak');
  } finally {
    await new Promise(resolve => streakServer.close(resolve));
  }

  const leaderboardResponse = await fetch(base + '/api/leaderboard');
  assert.equal(leaderboardResponse.status, 200);
  assert.ok(Array.isArray(await leaderboardResponse.json()));
  console.log('PostgreSQL growth routes and concurrent daily reward tests passed.');
} finally {
  await new Promise(resolve => server.close(resolve));
  await query('DELETE FROM daily_claims WHERE user_id=$1', [user.id]);
  await query('DELETE FROM user_achievements WHERE user_id=$1', [user.id]);
  await query('DELETE FROM daily_claims WHERE user_id=$1', [streakUser.id]);
  await query('DELETE FROM users WHERE id=$1', [streakUser.id]);
  await query('DELETE FROM users WHERE id=$1', [user.id]);
  await closeDatabase();
}
