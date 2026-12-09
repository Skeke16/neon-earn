# NEON EARN — Telegram Mini App deployment

## Fast deployment with Render Blueprint (recommended)

The repository includes `render.yaml`. It configures the Node web service, production mode, health check, generated admin secret and a 1 GB persistent disk for SQLite.

1. Open [Render Blueprint](https://render.com/deploy) and connect `Skeke16/neon-earn`.
2. Render reads `render.yaml`. Choose the paid **Starter** web-service plan (persistent disks require a paid service).
3. When prompted, enter only `BOT_TOKEN` from @BotFather. Never put it in GitHub or send it in chat.
4. Create the Blueprint and wait for the first deploy to finish.
5. Open the service URL in Telegram using your bot: send `/start` and tap **Открыть NEON EARN**.

The app URL is detected automatically from Render's assigned hostname, so you do not need to guess or manually enter `WEB_APP_URL`. Render generates `ADMIN_KEY` automatically. To sign in at `/admin`, copy its generated value from the service's Environment settings in Render; do not share it.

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
- Attach a paid persistent disk mounted at `/var/data` (1 GB is enough to start).

Set `BOT_TOKEN`, `ADMIN_KEY` (at least 32 characters), `DATABASE_PATH=/var/data/neon-earn.sqlite`, and `DEMO_MODE=false`. The service automatically detects Render's public hostname for the Mini App URL; outside Render, set `WEB_APP_URL` explicitly.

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
- Keep `DEMO_MODE=false` in production and keep the persistent disk attached.
- Back up SQLite regularly.
- Task rewards are credited only after admin approval.
- Withdrawal approval records the debit but **does not send money**. Actual payout remains manual until a payment provider is integrated.
- This starter project has not undergone an independent security or financial audit.
