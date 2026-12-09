# NEON EARN

Telegram Mini App with a responsive browser version, Express API, SQLite storage and an admin panel.

## Project structure
- `Server/` — Express API, SQLite database and server dependencies.
- `public/` — production frontend served by Express (mobile and desktop layouts).
- `client/` and `src/` — separate React/Vite prototype; not required for the production deployment below.

## Requirements
- Node.js 20 or newer
- Telegram bot created with @BotFather
- HTTPS hosting for Telegram Mini App

## Run locally
From the repository root:
```bash
cd Server
npm install
cp .env.example .env
npm start
```
Set `BOT_TOKEN` and `ADMIN_KEY` in `Server/.env`. For a local browser preview only, set `DEMO_MODE=true`, then open `http://localhost:3001/`. Never enable demo mode on a public deployment.

## Render deployment
Create a Web Service connected to this repository:
- **Root Directory:** `Server`
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Runtime:** Node

Environment variables:
- `BOT_TOKEN` — token from BotFather (keep it secret).
- `ADMIN_KEY` — long random secret for the admin panel.
- `DEMO_MODE` — `false`.
- `DATABASE_PATH` — `/var/data/neon-earn.sqlite` when using the persistent disk below.

Attach a Render persistent disk mounted at `/var/data`. Without persistent storage, SQLite data may be lost when the service is replaced or redeployed.

After deployment:
- Main app: `https://YOUR-SERVICE.onrender.com/`
- Admin panel: `https://YOUR-SERVICE.onrender.com/admin`
- Health check: `https://YOUR-SERVICE.onrender.com/api/health`

In @BotFather, set the Mini App/menu button URL to the HTTPS main-app URL. Launch it from Telegram so Telegram supplies signed `initData`.

## Admin panel
Open `/admin` and enter the `ADMIN_KEY`. Never publish the key or put it in frontend source.

## Important production notes
- Keep `DEMO_MODE=false` in production.
- The `BOT_TOKEN` must belong to the bot that launches the Mini App.
- Withdrawal requests are manually reviewed; approval does not transfer money automatically.
- Sample tasks are placeholders. Replace them with advertiser-authorized campaigns.
- This is a starter application, not an audited financial platform. Before public launch, add rate limiting, backups, monitoring, anti-fraud controls, privacy/legal notices and a suitable payment provider.
