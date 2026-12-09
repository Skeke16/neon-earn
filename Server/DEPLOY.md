# NEON EARN — Telegram Mini App deployment

## Free test deployment with Render Blueprint

The repository includes `render.yaml` configured for Render's **Free** web-service plan. No paid disk or paid compute is required for this test deployment.

1. Open [Render Blueprint](https://render.com/deploy) and connect `Skeke16/neon-earn`.
2. Render reads `render.yaml`. Confirm the web service uses the **Free** plan.
3. Enter only `BOT_TOKEN` from @BotFather when prompted. Never put it in GitHub or send it in chat.
4. Create the Blueprint and wait for the first deploy to finish.
5. Open the service URL in Telegram using your bot: send `/start` and tap **Открыть NEON EARN**.

The app URL is detected automatically from Render's assigned hostname. Render generates `ADMIN_KEY` automatically. To sign in at `/admin`, copy its generated value from the service's Environment settings in Render; do not share it.

## Important limitations of the free test

- The service sleeps after 15 minutes without inbound traffic and can take about a minute to wake up.
- The free filesystem is temporary. SQLite data can be lost whenever Render restarts, sleeps, or redeploys the service. Test users, tasks, balances, submissions, and withdrawal requests are not durable.
- The Telegram bot uses long polling in the same web service. When the free service sleeps, the bot cannot respond until the service wakes again from an incoming web request.
- This setup is for testing the app and Telegram integration only. Do not accept real deposits, promise real earnings, or rely on stored balances or withdrawal requests.
- When moving beyond testing, switch to a paid web service with a persistent disk (or migrate the database to a suitable persistent database) before storing real user data.

## Admin notifications (optional, after first launch)

1. Send `/id` to your bot and copy the numeric Telegram ID it returns.
2. In Render → service → Environment, add `ADMIN_TELEGRAM_ID` with that number.
3. Save changes and let Render redeploy. Then send `/start` to the bot from your admin account.

Without `ADMIN_TELEGRAM_ID`, the Mini App and admin panel still run, but admin notifications and the bot's `/admin` shortcut are disabled. You can still open `/admin` directly and sign in with `ADMIN_KEY`.

## Manual Render setup (if not using Blueprint)

- Runtime: Node
- **Root Directory: leave blank** (repository root).
- Build Command: `cd Server && npm install --no-audit --no-fund`
- Start Command: `cd Server && npm start`
- Health Check Path: `/api/health`
- Plan: **Free**
- Environment: `BOT_TOKEN`, `ADMIN_KEY` (at least 32 characters), `DATABASE_PATH=/tmp/neon-earn.sqlite`, and `DEMO_MODE=false`.

Do not set Root Directory to `Server`: Express serves the sibling repository-root `public/` directory.

## Telegram bot behavior

- `/start` opens the Mini App with an inline Web App button.
- The bot configures its menu button to open the Mini App.
- `/id` displays your numeric Telegram ID.
- `/admin` returns the admin-panel URL only when `ADMIN_TELEGRAM_ID` is configured.
- The bot uses long polling in the same Render web service. Do not run another poller with the same token or leave a competing webhook active.

## URLs

- Mini App: `https://YOUR-SERVICE.onrender.com/`
- Admin: `https://YOUR-SERVICE.onrender.com/admin`
- Health: `https://YOUR-SERVICE.onrender.com/api/health`

## Important

- Telegram `initData` is verified on the server and must come from the bot associated with `BOT_TOKEN`.
- Keep `DEMO_MODE=false`; the Telegram authentication flow requires a real bot token.
- Task rewards are credited only after admin approval.
- Withdrawal approval records the debit but **does not send money**. Actual payout remains manual until a payment provider is integrated.
- This starter project has not undergone an independent security or financial audit.
