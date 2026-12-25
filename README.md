# NEON EARN

NEON EARN is a Telegram Mini App with a responsive user interface, Express API, PostgreSQL production database, task moderation, wallet ledger, withdrawal requests, advertiser campaigns, referrals, growth achievements, mini-games and Telegram bot launcher.

## Project structure

- `Server/` — Express API, Telegram bot, PostgreSQL runtime/schema and integration tests.
- `public/` — production Mini App, admin panel and static assets.
- `client/` and `src/` — optional React/Vite development scaffold.

## Production

Production runs on Render with Neon PostgreSQL. Set these Render environment variables:

- `BOT_TOKEN` — Telegram bot token.
- `ADMIN_KEY` — random secret, at least 32 characters.
- `ADMIN_TELEGRAM_ID` — numeric Telegram administrator ID.
- `TELEGRAM_WEBHOOK_SECRET` — random webhook secret.
- `DATABASE_DRIVER=postgres`.
- `DATABASE_URL` — Neon PostgreSQL connection string.
- `DEMO_MODE=false`.
- `DEPOSIT_ADDRESS` — only after verifying your own USDT TRC20 receiving wallet; alternatively set `SHARE_ADVERTISER_DEPOSIT_ADDRESS=true` to explicitly reuse the verified advertiser TRC20 wallet for personal deposits. A dedicated address takes precedence.

The production service initializes and checks its PostgreSQL schema at startup. Do not commit environment secrets or share them in chat.

See [Server/DEPLOY.md](Server/DEPLOY.md) for deployment, operational and launch-safety instructions.

## How the platform works

- Users open active tasks, submit proof and wait for administrator review.
- Approved tasks credit the user's balance and append a ledger entry.
- Rejected submissions can be corrected and resubmitted.
- Withdrawal requests reserve available balance. Admin approval debits the balance; actual payout is manual and must be sent separately before marking the request paid.
- Deposit requests are currently manual-review only. The API does not independently verify a blockchain transfer. Personal deposits require a valid dedicated address or explicit sharing as described above. Verify the sender, recipient, token, transaction and amount manually before approval. A public TXID alone does not prove who sent the transfer.
- Advertisers request manual top-ups, create campaigns and reserve campaign budgets plus a 15% platform fee. Campaigns require admin moderation.
- Referrals, achievements, XP, daily rewards and leaderboards are supported. Daily rewards grant XP, not cash.

## Development

For a local browser preview, run `cd Server && npm install`, copy `.env.example` to `.env`, keep `DEMO_MODE=true` and leave `DATABASE_DRIVER` unset to use the local SQLite fallback. Run `npm start` and open `http://localhost:3001/`.

For PostgreSQL integration testing, configure a test `DATABASE_URL`, set `DATABASE_DRIVER=postgres`, and run the test commands used by [the CI workflow](.github/workflows/ci.yml).

Run `npm run test:ui` in `Server/` with Chrome installed, or set `CHROME_PATH` to a Chromium executable. The browser test uses an in-memory SQLite database on port 3191. It checks admin sign-in, task submission and review, and the resulting balance without using Telegram or a live database.

## Safety and limitations

- Keep `DEMO_MODE=false` on the public service.
- Never commit `.env`, `BOT_TOKEN`, `DATABASE_URL`, `ADMIN_KEY` or wallet private keys.
- Render Free may sleep after inactivity; Neon Free has usage limits. Monitor both services.
- This starter project has not undergone an independent security, legal, tax or financial audit.
