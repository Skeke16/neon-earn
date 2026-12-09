# NEON EARN

Telegram Mini App with a responsive interface, Express API, SQLite storage and an admin panel.

## Project structure
- `Server/` — Express API, SQLite database and server dependencies.
- `public/` — production frontend served by Express; responsive on phones and desktop.
- `client/` and `src/` — optional React/Vite development build. The production Render setup below serves `public/`, not the Vite build.

## Requirements
- Node.js 20 or newer
- Telegram bot created with @BotFather
- HTTPS hosting for Telegram Mini App

## Run the production app locally
From the repository root:
```bash
cd Server
npm install
cp .env.example .env
npm start
```
Set `BOT_TOKEN` and `ADMIN_KEY` in `Server/.env`. For a local browser preview only, set `DEMO_MODE=true`, then open `http://localhost:3001/`. Never enable demo mode on a public deployment.

## Optional React/Vite development app
From the repository root, in a second terminal:
```bash
cd client
npm install
npm run dev
```
Open the Vite address shown in the terminal, at `/client/index.html`. The API defaults to `http://localhost:3001`; set `VITE_API_URL` in the shell environment if the API is hosted elsewhere. For local demo login, the API must have `DEMO_MODE=true`.

Build the optional React app with `cd client && npm run build`. It outputs to `client/dist/`; it is separate from the production `public/` frontend.

## Render deployment

**Important: leave Render Root Directory empty (repository root).** The Express server serves the sibling `public/` folder. If Root Directory is set to `Server`, files outside that directory might not be available to the service, depending on the runtime/deployment configuration.

Create a Node Web Service connected to this repository and configure:

- **Root Directory:** leave blank (repository root)
- **Build Command:** `cd Server && npm install`
- **Start Command:** `cd Server && npm start`
- **Health Check Path:** `/api/health`

Environment variables:
- `BOT_TOKEN` — token from BotFather (keep it secret).
- `ADMIN_KEY` — long random secret for the admin panel.
- `DEMO_MODE` — `false`.
- `DATABASE_PATH` — `/var/data/neon-earn.sqlite`.

Attach a Render persistent disk mounted at `/var/data`. Without persistent storage, SQLite data may be lost when the service is replaced or redeployed.

After deployment:
- Main app: `https://YOUR-SERVICE.onrender.com/`
- Admin panel: `https://YOUR-SERVICE.onrender.com/admin`
- Health check: `https://YOUR-SERVICE.onrender.com/api/health`

In @BotFather, set the Mini App/menu button URL to the HTTPS main-app URL. Real user access requires launching through Telegram so the app receives signed `initData`. Opening the URL in an ordinary browser without Telegram authentication will show the Telegram launch notice; a separate website login system has not been implemented.

## Admin panel
Open `/admin` and enter the `ADMIN_KEY`. Never publish the key or put it in frontend source.

## Important production notes
- Keep `DEMO_MODE=false` in production.
- The `BOT_TOKEN` must belong to the bot that launches the Mini App.
- Withdrawal requests are manually reviewed; approval does not transfer money automatically.
- Sample tasks are placeholders. Replace them with advertiser-authorized campaigns.
- This is a starter application, not an audited financial platform. Before public launch, add rate limiting, backups, monitoring, anti-fraud controls, privacy/legal notices and a suitable payment provider.
