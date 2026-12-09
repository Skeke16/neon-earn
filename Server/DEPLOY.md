# NEON EARN — Render deployment

The production frontend is in the repository-root `public/` directory. The Express server is in `Server/` and serves that directory directly.

## Render Web Service
Connect `Skeke16/neon-earn` and use:
- Runtime: Node
- Root Directory: `Server`
- Build Command: `npm install`
- Start Command: `npm start`

Do not move `public/` into `Server/`. The server resolves it as the sibling directory `../public`.

## Environment variables
- `BOT_TOKEN`: token from BotFather.
- `ADMIN_KEY`: long random admin secret.
- `DEMO_MODE`: `false` in production.
- `DATABASE_PATH`: `/var/data/neon-earn.sqlite` when the persistent disk is mounted at `/var/data`.

Attach a persistent disk with mount path `/var/data`. Otherwise the SQLite database may be lost on redeploy/replacement.

## URLs
- Main app / desktop browser version: `https://YOUR-SERVICE.onrender.com/`
- Admin panel: `https://YOUR-SERVICE.onrender.com/admin`
- Health: `https://YOUR-SERVICE.onrender.com/api/health`

Configure the main HTTPS URL as the Mini App/menu button URL in @BotFather. The app must be opened from Telegram for real-user authentication.

## Local preview
From the repository root:
```bash
cd Server
npm install
cp .env.example .env
```
Set `DEMO_MODE=true` in local `.env`, then run `npm start` and open `http://localhost:3001/`. Never enable demo mode on a public service.
