# NEON EARN — Render deployment

The production frontend is in the repository-root `public/` directory. The Express server is in `Server/` and serves that sibling directory.

## Render Web Service

Connect `Skeke16/neon-earn` and use:

- Runtime: Node
- **Root Directory: leave blank** (use the repository root).
- Build Command: `cd Server && npm install`
- Start Command: `cd Server && npm start`
- Health Check Path: `/api/health`

Do not set Root Directory to `Server`: the server needs the sibling `public/` folder. Keeping the repository root as the service root ensures both directories are available.

## Environment variables

- `BOT_TOKEN`: token from BotFather.
- `ADMIN_KEY`: long random admin secret.
- `DEMO_MODE`: `false` in production.
- `DATABASE_PATH`: `/var/data/neon-earn.sqlite`.

Attach a persistent disk with mount path `/var/data`. Otherwise the SQLite database may be lost on redeploy/replacement.

## URLs

- Main app: `https://YOUR-SERVICE.onrender.com/`
- Admin panel: `https://YOUR-SERVICE.onrender.com/admin`
- Health: `https://YOUR-SERVICE.onrender.com/api/health`

Configure the main HTTPS URL as the Mini App/menu button URL in @BotFather. Users must launch it through Telegram to authenticate. Direct access from a normal browser without Telegram `initData` shows the Telegram launch notice; a separate website login has not been built.

## Local preview

From the repository root:

```bash
cd Server
npm install
cp .env.example .env
```

For a local browser preview only, set `DEMO_MODE=true` in local `.env`, then run `npm start` and open `http://localhost:3001/`. Never enable demo mode on a public service.
