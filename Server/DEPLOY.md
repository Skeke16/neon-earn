# NEON EARN — deployment notes

## What's included
- `public/` — responsive Telegram Mini App frontend.
- `index.js` — your existing API with static frontend hosting added.
- Existing API routes and SQLite tables are retained.

## Render settings
1. In your repository screenshot, the existing app files are inside the `Server/` folder. Put the new `index.js`, `package.json`, `.env.example`, and `public/` folder inside that same `Server/` folder. Keep `index.js` and `package.json` side by side, with `public/` next to them.
2. In Render, set Root Directory to `Server` (if it is already set that way, leave it). Build Command: `npm install`; Start Command: `npm start`.
3. Environment variables:
   - `BOT_TOKEN` = token from BotFather (secret; never put it in frontend code or GitHub).
   - `DEMO_MODE` = `false`.
   - `ADMIN_KEY` = long random secret.
   - `DATABASE_PATH` = `/var/data/neon-earn.sqlite` if a persistent disk is mounted at `/var/data`.
4. In Render, attach a Persistent Disk to the service, mount path `/var/data`. SQLite data on an ephemeral filesystem can be lost on redeploy/restart.
5. Deploy and open `https://YOUR-SERVICE.onrender.com/`. It should serve the Mini App, not the API status page. `/api/health` remains the health endpoint.

## Telegram setup
1. In BotFather, select your bot and configure its Mini App / menu button URL to `https://YOUR-SERVICE.onrender.com/` (or use `/setmenubutton` and follow BotFather prompts).
2. Open the bot in Telegram and launch the Mini App using the configured button.
3. Telegram sends signed `initData`; the frontend forwards it in `x-telegram-init-data`, and the backend validates it against `BOT_TOKEN`.

## Important checks before public launch
- `DEMO_MODE=false` in production. Demo mode bypasses Telegram authentication when the `x-demo-user: local-preview` header is present.
- Set `BOT_TOKEN` to the token of the same bot used for the Mini App.
- Mount persistent storage for SQLite.
- Test a task submission and withdrawal request with a test Telegram account. Admin review endpoints remain server-side and require `x-admin-key`.
- Withdrawal requests are only requests for manual review; this app does not automatically send money.

## Local preview
`npm install`, set `DEMO_MODE=true` in a local `.env`, then `npm start` and visit `http://localhost:3001/`. Do not use demo mode on a public production service.
