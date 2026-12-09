# NEON EARN

Telegram Mini App with a responsive interface, Express API, SQLite wallet, task moderation, withdrawal requests and a Telegram bot launcher.

## Project structure
- `Server/` — Express API, Telegram bot, SQLite database and server dependencies.
- `public/` — production Mini App and admin panel served by Express.
- `client/` and `src/` — optional React/Vite development build.

## Requirements
- Node.js 20 or newer
- A Telegram bot created with @BotFather
- An HTTPS URL for the deployed Mini App

## Local demo
From the repository root:

```bash
cd Server
npm install
cp .env.example .env
npm start
```

For a local browser preview only, leave `DEMO_MODE=true` and open `http://localhost:3001/`. Demo mode creates sample tasks and accepts a local preview identity. Never enable demo mode on a public deployment.

## Free Render test deployment

The repository includes a Render Blueprint in `render.yaml` configured for the **Free** web-service plan.

1. Open [Render Blueprint](https://render.com/deploy) and connect `Skeke16/neon-earn`.
2. Confirm the service plan is **Free**.
3. Enter `BOT_TOKEN` from @BotFather. Never commit it or send it in chat.
4. Create the Blueprint and wait for deployment.
5. Open your bot in Telegram, send `/start`, and tap **Открыть NEON EARN**.

Render automatically supplies the public hostname and generates `ADMIN_KEY`. To open `/admin`, copy the generated `ADMIN_KEY` from the Render service's Environment settings; do not share it.

### Free-plan limitations

- The service sleeps after 15 minutes without inbound traffic and may take about a minute to wake.
- The filesystem is ephemeral. SQLite data (users, tasks, balances, submissions and withdrawals) may be lost on restart, sleep or redeploy.
- The Telegram bot uses long polling in the same service, so it cannot respond while the service is asleep.
- Use this deployment only for testing. Do not handle real deposits, promise real earnings, or rely on stored balances or withdrawal requests.
- Before a real launch, move to paid compute with persistent storage or migrate to a suitable persistent database.

### Optional admin notifications

1. Send `/id` to your bot and copy your numeric Telegram ID.
2. Add `ADMIN_TELEGRAM_ID` in Render → service → Environment.
3. Save and wait for redeployment, then send `/start` to the bot from your admin account.

Without `ADMIN_TELEGRAM_ID`, the Mini App and admin panel still run, but admin notifications and the bot's `/admin` shortcut are disabled.

## Manual Render setup

- Runtime: Node
- Root Directory: leave blank (repository root)
- Build Command: `cd Server && npm install --no-audit --no-fund`
- Start Command: `cd Server && npm start`
- Health Check Path: `/api/health`
- Plan: **Free**
- Environment variables: `BOT_TOKEN`, `ADMIN_KEY` (at least 32 characters), `DATABASE_PATH=/tmp/neon-earn.sqlite`, `DEMO_MODE=false`

Do not set Root Directory to `Server`: Express serves the sibling repository-root `public/` directory.

## App URLs

- Mini App: `https://YOUR-SERVICE.onrender.com/`
- Admin panel: `https://YOUR-SERVICE.onrender.com/admin`
- Health check: `https://YOUR-SERVICE.onrender.com/api/health`

The bot configures its menu button automatically. To enable the prominent Main Mini App profile button, configure the same HTTPS URL in @BotFather's Mini App settings. Users must open the app through Telegram so the server can verify signed `initData`; a separate browser login has not been implemented.

## How the app works

- Users submit task proof and wait for administrator review.
- Approved tasks credit the wallet and create a ledger entry.
- Rejected submissions can be corrected and submitted again.
- Withdrawal requests reserve available balance and appear in the admin panel.
- Admin approval records a debit. **The actual payout is manual**; approval does not transfer funds automatically.
- Admin notifications require `ADMIN_TELEGRAM_ID` and that account must start the bot.

## Optional React/Vite development app

From the repository root:

```bash
cd client
npm install
npm run dev
```

The Vite app is a separate development client. It calls the API at `http://localhost:3001` by default. Configure `VITE_API_URL` if needed and set `WEB_ORIGIN` in the server environment to allow the Vite origin. Build with `npm run build`; output is `client/dist/`, not the production `public/` directory.

## Safety checklist

- Keep `DEMO_MODE=false` on the public service.
- Never commit `.env` or expose `BOT_TOKEN` / `ADMIN_KEY`.
- Replace demo/test campaigns with authorized campaigns.
- Withdrawal processing is manual until a real payout provider is integrated.
- Before public launch, add legal/privacy disclosures, support contact, monitoring, backups, anti-fraud review and a payment-provider integration appropriate to your jurisdiction. This starter project has not undergone an independent security or financial audit.
