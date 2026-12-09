# NEON EARN

Telegram Mini App with a responsive interface, Express API, SQLite wallet, task moderation, withdrawal requests and a Telegram bot launcher.

## Project structure
- `Server/` — Express API, Telegram bot, SQLite database and server dependencies.
- `public/` — production Mini App and admin panel served by Express.
- `client/` and `src/` — optional React/Vite development build.

## Free Render test deployment

The repository includes a Render Blueprint configured for the **Free** web-service plan. It uses temporary SQLite storage and Telegram webhooks, so no paid disk or paid service is required.

1. Open [Render Blueprint](https://render.com/deploy) and connect `Skeke16/neon-earn`.
2. Confirm the service plan is **Free**.
3. Enter only `BOT_TOKEN` from @BotFather. Never commit it or send it in chat.
4. Render generates `ADMIN_KEY` and `TELEGRAM_WEBHOOK_SECRET` automatically.
5. Create the Blueprint and wait for deployment.
6. Open your bot in Telegram, send `/start`, and tap **Открыть NEON EARN**.

No files or other secrets need to be entered manually. Render supplies the Mini App URL automatically.

### Free-plan limitations

- The service sleeps after 15 minutes without inbound HTTP traffic. The first request after sleep may take about a minute.
- Telegram uses a webhook instead of polling. Incoming webhook requests can wake the service; Telegram retries delivery if the service is still starting. The first response after idle can still be delayed.
- The filesystem is temporary. Test users, tasks, balances, submissions and withdrawal requests may be lost on restart, sleep or redeploy. This is intentional for this test setup.
- Do not use this free test deployment for real deposits, promised earnings, or durable balances.
- Before public launch, move to paid compute with persistent storage or migrate to a suitable persistent database.

## Admin panel

Open `/admin` from the NEON EARN Mini App or the bot's `/admin` Web App button while signed in with the Telegram account whose ID matches `ADMIN_TELEGRAM_ID`. The panel verifies Telegram's signed WebApp session automatically. The generated `ADMIN_KEY` remains available only as a manual fallback; never share it.

Optional notifications: send `/id` to the bot, then add the returned numeric ID as `ADMIN_TELEGRAM_ID` in Render. The admin account must also send `/start` to the bot.

## Manual Render setup

- Runtime: Node
- Root Directory: leave blank (repository root)
- Build Command: `cd Server && npm install --no-audit --no-fund`
- Start Command: `cd Server && npm start`
- Health Check Path: `/api/health`
- Plan: **Free**
- Environment: `BOT_TOKEN`, `ADMIN_KEY` (at least 32 characters), `TELEGRAM_WEBHOOK_SECRET`, `DATABASE_PATH=/tmp/neon-earn.sqlite`, `DEMO_MODE=false`

Do not set Root Directory to `Server`: Express serves the sibling repository-root `public/` directory.

## App URLs
- Mini App: `https://YOUR-SERVICE.onrender.com/`
- Admin panel: `https://YOUR-SERVICE.onrender.com/admin`
- Health check: `https://YOUR-SERVICE.onrender.com/api/health`

## How the app works

- Users open tasks, submit proof and wait for administrator review.
- Approved tasks credit the user's wallet and create a ledger entry.
- Rejected submissions can be corrected and submitted again.
- Withdrawal requests reserve available balance and appear in the admin panel.
- Admin approval deducts the balance and records the debit. **The actual payout is manual**; approval does not transfer funds automatically.

## Development

For a local browser preview, run `cd Server && npm install`, copy `.env.example` to `.env`, keep `DEMO_MODE=true`, and run `npm start`. Open `http://localhost:3001/`.

The optional Vite client is separate: from repository root run `cd client && npm install && npm run dev`. It calls the API at `http://localhost:3001` by default.

## Safety
- Keep `DEMO_MODE=false` on the public service.
- Never commit `.env` or expose `BOT_TOKEN` / `ADMIN_KEY`.
- Withdrawal processing is manual until a real payout provider is integrated.
- This starter project has not undergone an independent security or financial audit.
