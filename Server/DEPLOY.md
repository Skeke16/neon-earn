# NEON EARN — free Render test deployment

## One-time setup

The repository's `render.yaml` is configured for Render's **Free** web-service plan. It has no paid disk, no paid compute, and uses Telegram webhooks instead of a constantly running polling process.

1. Open [Render Blueprint](https://render.com/deploy) and connect `Skeke16/neon-earn`.
2. Confirm the service plan is **Free**.
3. Enter only `BOT_TOKEN` from @BotFather when prompted.
4. Render generates `ADMIN_KEY` and `TELEGRAM_WEBHOOK_SECRET` automatically.
5. Create the Blueprint and wait for the first deploy to finish.
6. Open your bot in Telegram, send `/start`, and tap **Открыть NEON EARN**.

No other secret or file needs to be entered manually. The Mini App URL is detected automatically from Render's assigned hostname.

## Free-plan behavior and limits

- The service sleeps after 15 minutes without inbound HTTP traffic. The first request after sleep may take about a minute while the service wakes.
- Telegram is configured to deliver bot updates to a webhook endpoint. An incoming Telegram webhook request can wake the service; if Telegram cannot reach it during startup, Telegram retries webhook delivery. This avoids relying on an always-running polling loop, but the first response after idle can still be delayed.
- The filesystem is temporary. SQLite data (test users, tasks, balances, submissions and withdrawal requests) may disappear on restart, sleep or redeploy. This is intentional for the requested test setup.
- This setup is for testing only. Do not accept real deposits, promise real earnings, or rely on balances or withdrawal requests being retained.
- Free services have usage limits and may be suspended if the account exceeds Render's free-instance limits.
- Before a real launch, move to paid compute with persistent storage or migrate to a suitable persistent database.

## Admin panel

Open `/admin` from the NEON EARN Mini App or use the bot's `/admin` Web App button while signed in with the Telegram account configured as `ADMIN_TELEGRAM_ID`. Telegram's signed WebApp session is verified automatically. The generated `ADMIN_KEY` remains a manual fallback; do not share it.

Optional admin notifications:
1. Send `/id` to your bot and copy the numeric Telegram ID.
2. Add `ADMIN_TELEGRAM_ID` in Render → service → Environment.
3. Save and wait for redeployment, then send `/start` to the bot from your admin account.

Without `ADMIN_TELEGRAM_ID`, the Mini App and admin panel still run, but admin notifications and the bot's `/admin` shortcut are disabled.

## Manual Render setup (only if not using Blueprint)

- Runtime: Node
- Root Directory: leave blank (repository root)
- Build Command: `cd Server && npm install --no-audit --no-fund`
- Start Command: `cd Server && npm start`
- Health Check Path: `/api/health`
- Plan: **Free**
- Environment variables:
  - `BOT_TOKEN` — from @BotFather
  - `ADMIN_KEY` — random secret, at least 32 characters
  - `TELEGRAM_WEBHOOK_SECRET` — random secret (letters, digits, underscore or hyphen)
  - `DATABASE_PATH=/tmp/neon-earn.sqlite`
  - `DEMO_MODE=false`

Do not set Root Directory to `Server`: Express serves the sibling repository-root `public/` directory.

## URLs

- Mini App: `https://YOUR-SERVICE.onrender.com/`
- Admin: `https://YOUR-SERVICE.onrender.com/admin`
- Health: `https://YOUR-SERVICE.onrender.com/api/health`

## Notes

- Keep `DEMO_MODE=false`; the Telegram Mini App verifies Telegram's signed `initData` using the bot token.
- The bot sets its commands and Mini App menu button automatically.
- Task rewards are credited only after admin approval.
- Withdrawal approval records the debit but **does not send money**. Actual payout remains manual.
- This starter project has not undergone an independent security or financial audit.
