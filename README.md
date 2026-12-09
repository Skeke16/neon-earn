# NEON EARN

Telegram Mini App with a responsive interface, Express API, SQLite wallet, task moderation, withdrawal requests and a Telegram bot launcher.

## Project structure
- `Server/` — Express API, Telegram bot, SQLite database and server dependencies.
- `public/` — production Mini App and admin panel served by Express.
- `client/` and `src/` — optional React/Vite development build. Production hosting serves `public/`; the Vite build is separate.

## Requirements
- Node.js 20 or newer
- A Telegram bot created with @BotFather
- An HTTPS URL for the deployed Mini App
- A persistent disk for the SQLite database

## Local demo
From the repository root:

```bash
cd Server
npm install
cp .env.example .env
npm start
```

For a local browser preview only, leave `DEMO_MODE=true` and open `http://localhost:3001/`. Demo mode creates sample tasks and accepts a local preview identity. **Never enable demo mode on a public deployment.**

## Production setup

1. Create a bot with @BotFather and copy its token into `BOT_TOKEN`.
2. Deploy the service using the Render settings below.
3. Set `WEB_APP_URL` to the final HTTPS URL, for example `https://your-service.onrender.com`.
4. Set `ADMIN_KEY` to a long random secret of at least 32 characters.
5. Send `/id` to the bot to see your numeric Telegram ID, then set that value as `ADMIN_TELEGRAM_ID`. The bot sends new task-submission and withdrawal notifications to this account.
6. Set `DEMO_MODE=false`.
7. After deployment, send `/start` to the bot. It replies with an Open App button. The server also configures the persistent bot menu button to open the Mini App.
8. Open `/admin` on the deployed domain and sign in with `ADMIN_KEY`. Use `/admin` in the bot to get the admin-panel URL (only the configured admin Telegram ID can use this command).

The bot uses long polling and runs alongside the Express service. Do not run a second copy of this bot with the same token or configure a competing webhook while this service is polling.

## Render deployment

Create a Node Web Service connected to this repository:

- **Root Directory:** leave blank (repository root)
- **Build Command:** `cd Server && npm install`
- **Start Command:** `cd Server && npm start`
- **Health Check Path:** `/api/health`

The Root Directory must remain blank because the Express server serves the sibling repository-root `public/` directory.

Add these environment variables:

- `BOT_TOKEN` — token from BotFather.
- `WEB_APP_URL` — full public HTTPS URL of this Mini App.
- `ADMIN_KEY` — random secret, minimum 32 characters.
- `ADMIN_TELEGRAM_ID` — numeric Telegram ID that receives admin alerts.
- `DEMO_MODE` — `false`.
- `DATABASE_PATH` — `/var/data/neon-earn.sqlite`.

Attach a Render persistent disk mounted at `/var/data`. Without persistent storage, SQLite data may be lost when the service is replaced or redeployed. Leave `WEB_ORIGIN` unset for the production same-origin frontend. If using the separate Vite dev server, set it to a comma-separated list of allowed development origins, such as `http://localhost:5173,http://localhost:4173`.

## App URLs

- Mini App: `https://YOUR-SERVICE.onrender.com/`
- Admin panel: `https://YOUR-SERVICE.onrender.com/admin`
- Health check: `https://YOUR-SERVICE.onrender.com/api/health`

The bot configures the menu button automatically after startup. To enable the prominent Main Mini App profile button, configure the same HTTPS URL in @BotFather's Mini App settings. Users must open the app through Telegram so the server can verify Telegram's signed `initData`. A separate browser login has not been implemented.

## How the app works

- Users open tasks, submit proof and wait for administrator review.
- Approved tasks credit the user's wallet and create a ledger entry.
- Rejected submissions can be corrected and submitted again.
- Withdrawal requests reserve available balance and appear in the admin panel.
- Admin approval deducts the balance and records the debit. **The actual payout is still manual**; approval does not transfer funds automatically.
- Admin notifications are sent only when `ADMIN_TELEGRAM_ID` is configured and that account can receive bot messages. The admin should start the bot once.

## Optional React/Vite development app

From the repository root:

```bash
cd client
npm install
npm run dev
```

The Vite app is a separate development client. It calls the API at `http://localhost:3001` by default. Configure `VITE_API_URL` if needed and set `WEB_ORIGIN` in the server environment to allow the Vite origin. Build with `npm run build`; output is `client/dist/`, not the production `public/` directory.

## Production checklist

- Keep `DEMO_MODE=false`.
- Never commit `.env` or expose `BOT_TOKEN` / `ADMIN_KEY`.
- Keep the persistent disk attached and back up the SQLite database.
- Replace any demo/test campaigns with real campaigns for which you have authorization.
- Withdrawal processing is manual until a real payout provider and its verified API integration are added.
- Before public launch, add legal/privacy disclosures, support contact, monitoring, backups, anti-fraud review and a payment-provider integration appropriate to your jurisdiction. This starter project has not undergone an independent security or financial audit.
