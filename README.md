# NEON EARN — Telegram Mini App prototype

A starter project for advertiser-funded tasks, proof submission, USD balances and manually reviewed withdrawals.

## Stack
- React + Vite frontend
- Express API
- SQLite database
- Telegram Web App `initData` validation
- Admin actions protected by `ADMIN_KEY`

## 1. Requirements
- Node.js 20+
- A Telegram bot created with @BotFather
- HTTPS hosting for the deployed Mini App

## 2. Configure the server

```bash
cd server
cp .env.example .env
npm install
npm run dev
```

Set:
- `BOT_TOKEN`: token from @BotFather (server only; never put it in the frontend)
- `ADMIN_KEY`: long random admin secret
- `PORT`: optional, defaults to 3001
- `DEMO_MODE=true`: local browser preview only. Never enable this in production.

The server creates `neon-earn.sqlite` automatically and seeds sample tasks.

## 3. Configure the frontend

In another terminal:

```bash
cd client
npm install
cp .env.example .env
npm run dev
```

Set `VITE_API_URL=http://localhost:3001`.

For local browser preview, use `DEMO_MODE=true` on the server. The frontend sends a demo marker; this mode must remain off in production.

## 4. Telegram setup
1. Deploy the API and frontend over HTTPS.
2. In @BotFather, use `/setmenubutton` or the Mini App settings to set the Web App URL to your frontend URL.
3. Keep `BOT_TOKEN` only on the server.
4. Set `DEMO_MODE=false` and configure the real `BOT_TOKEN`.
5. Open the Mini App from Telegram to authenticate users.

The API validates Telegram `initData` using Telegram's HMAC procedure and rejects stale data older than 24 hours.

## 5. Admin API
Send `x-admin-key: YOUR_ADMIN_KEY`:
- `GET /api/admin/submissions`
- `POST /api/admin/submissions/:id/review` with `{ "approved": true }` or `{ "approved": false }`
- `GET /api/admin/withdrawals`
- `POST /api/admin/withdrawals/:id/review` with `{ "approved": true, "note": "Paid manually" }` or `{ "approved": false, "note": "Reason" }`
- `POST /api/admin/tasks` with `{ "title", "description", "reward", "url" }`

A withdrawal marked `approved` means it is approved for manual payout, not that money was automatically transferred. Complete the payment through your chosen provider and record it in your operational process.

## 6. Important production notes
- This is a functional starter prototype, not a fully audited financial platform.
- Sample tasks are placeholders. Replace them with advertiser-authorized campaigns.
- Do not reward clicks or subscriptions unless the advertiser permits that incentive and the action can be verified.
- Proof submissions and payouts require human review in this prototype.
- Add rate limiting, backups, monitoring, legal terms, privacy notice, anti-fraud checks and a proper payment provider before public launch.
- Use a persistent disk for SQLite or migrate to managed PostgreSQL before scaling.
