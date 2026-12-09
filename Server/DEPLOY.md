# NEON EARN — Telegram Mini App deployment

## Render Web Service

Connect `Skeke16/neon-earn` and use:

- Runtime: Node
- **Root Directory: leave blank** (repository root).
- Build Command: `cd Server && npm install`
- Start Command: `cd Server && npm start`
- Health Check Path: `/api/health`

Do not set Root Directory to `Server`: the Express app serves the sibling repository-root `public/` directory.

## Required environment variables

- `BOT_TOKEN`: token from @BotFather.
- `WEB_APP_URL`: full public HTTPS URL, e.g. `https://your-service.onrender.com`.
- `ADMIN_KEY`: random secret of at least 32 characters.
- `ADMIN_TELEGRAM_ID`: numeric Telegram ID that receives admin notifications.
- `DEMO_MODE`: `false`.
- `DATABASE_PATH`: `/var/data/neon-earn.sqlite`.

Attach a persistent disk mounted at `/var/data`. Leave `WEB_ORIGIN` unset for the same-origin production frontend. For a separate Vite development client, set `WEB_ORIGIN` to the exact comma-separated allowed origins.

## Telegram bot setup

1. Create the bot in @BotFather and set `BOT_TOKEN`.
2. Set `WEB_APP_URL` to the deployed HTTPS Mini App URL.
3. Send `/id` to the bot to retrieve the administrator's numeric Telegram ID, then set it as `ADMIN_TELEGRAM_ID`.
4. Deploy/restart the Render service.
5. Send `/start` to the bot. The bot sends an Open App button and configures the bot's menu button automatically.
6. The configured admin can send `/admin` to receive the admin-panel URL.
7. Optionally configure the Main Mini App in @BotFather to show the Launch App button on the bot profile.

The bot uses long polling in the same Render web service. Do not run another poller with the same token or leave a competing webhook active.

## URLs

- Mini App: `https://YOUR-SERVICE.onrender.com/`
- Admin: `https://YOUR-SERVICE.onrender.com/admin`
- Health: `https://YOUR-SERVICE.onrender.com/api/health`

## Important

- Telegram `initData` is verified on the server and must come from the bot associated with `BOT_TOKEN`.
- Production startup fails early if `BOT_TOKEN`, `WEB_APP_URL`, or a sufficiently long `ADMIN_KEY` is missing.
- Keep `DEMO_MODE=false` in production.
- Attach persistent storage and back up SQLite.
- Task rewards are credited only after admin approval.
- Withdrawal approval records the debit but **does not send money**. Actual payout remains manual until a payment provider is integrated.
- The admin receives task and withdrawal notifications only when `ADMIN_TELEGRAM_ID` is configured and the admin has started the bot.
