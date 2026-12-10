# NEON EARN — production deployment

## Current production architecture

- Render hosts the Express API, Telegram webhook and static Mini App.
- Neon PostgreSQL stores users, balances, ledger entries, tasks, submissions, deposits, withdrawals, advertiser campaigns, support tickets and growth progress.
- The production runtime is selected with `DATABASE_DRIVER=postgres`; it initializes and verifies the PostgreSQL schema before accepting traffic.
- Render's filesystem is not used for production business data. A Render restart or redeploy does not erase the Neon database.
- The current Render service is on the Free plan: expect cold starts and platform usage limits. Check Neon plan limits and configure a suitable backup/restore plan before holding real customer funds.

## Required Render environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `BOT_TOKEN` | Yes | Telegram bot token from @BotFather |
| `ADMIN_KEY` | Yes | Long random fallback key (at least 32 characters) |
| `ADMIN_TELEGRAM_ID` | Recommended | Numeric Telegram ID for admin access and notifications |
| `TELEGRAM_WEBHOOK_SECRET` | Yes | Telegram webhook request secret |
| `DATABASE_DRIVER` | Yes | Must be `postgres` |
| `DATABASE_URL` | Yes | Neon PostgreSQL connection string; keep secret |
| `DEMO_MODE` | Yes | Must be `false` |
| `DEPOSIT_ADDRESS` | Only if accepting deposits | Your verified USDT TRC20 receiving address |
| `ADVERTISER_DEPOSIT_ADDRESS` | Only if accepting advertiser top-ups | Your verified USDT TRC20 receiving address for advertiser payments |
| `BOT_USERNAME` | Recommended | Bot username without `@` (for example `NeonEarnOfficialBot`); keeps referral links working even if Telegram is unreachable at startup |
| `API_RATE_LIMIT` | Optional | API requests allowed per IP per 15 minutes (default `600`) |
| `TELEGRAM_AUTH_MAX_AGE_SECONDS` | Optional | How long Telegram login data stays valid (default `86400`, i.e. 24 hours) |

Never paste tokens, connection strings or private keys into GitHub, source files, screenshots or chat messages.

## Deploy using Render Blueprint

The repository's `render.yaml` describes the PostgreSQL production runtime and the existing Free Render web service. Connect `Skeke16/neon-earn`, keep the plan on Free, and supply the required secret values in Render. For an already-created service, verify the existing environment values in the Render dashboard rather than creating a duplicate service.

## First launch checklist

1. Confirm `/api/health` returns `ok: true` and `database: postgres`. User deposits require a verified `DEPOSIT_ADDRESS`; advertiser top-ups separately require `ADVERTISER_DEPOSIT_ADDRESS`.
2. Open the bot in Telegram and launch the Mini App. A normal browser visit is not an authenticated user session.
3. Sign in with the configured admin Telegram account and create funded, accurately described tasks before inviting users.
4. Test task submission, admin approval, ledger credit, referral attribution, advertiser campaign moderation, support replies and withdrawal review with test accounts.
5. Configure `ADVERTISER_DEPOSIT_ADDRESS` only after confirming it is a wallet that can receive USDT on TRON (TRC20). Advertiser payments are submitted with a TXID and manually checked in TronScan for successful status, USDT token, TRC20 network, exact destination and received amount. The app does not independently verify blockchain payments; never approve from TXID format alone. User deposits separately require `DEPOSIT_ADDRESS`.
6. Withdrawals are manual. Admin approval debits the wallet and marks the request as awaiting manual payout; the admin must actually send the payout before selecting "Mark as paid".
7. Rotate any Telegram bot token that may have appeared in historical logs. Revoke the old token in @BotFather and replace `BOT_TOKEN` in Render; never send the new token in chat.

## Admin panel

Open `/admin` from the NEON EARN Mini App or use the bot's `/admin` Web App button while signed in with the Telegram account configured as `ADMIN_TELEGRAM_ID`. Telegram's signed WebApp session is verified automatically. `ADMIN_KEY` is a manual fallback; do not share it.

## Free-plan limitations

- Render Free can sleep after inactivity; the first request after idle may be delayed.
- Neon Free has usage and compute limits. Monitor usage and database availability.
- This setup is suitable for development and controlled testing. Do not promise guaranteed earnings or accept customer funds until the wallet, on-chain verification, manual payout controls, support process and operational backup plan have been independently tested.
- This project has not undergone an independent security, legal, tax or financial audit.

## Local development

Copy `.env.example` to `.env`. For a local SQLite preview, leave `DATABASE_DRIVER` unset and set `DEMO_MODE=true`. For PostgreSQL integration testing, set `DATABASE_DRIVER=postgres`, `DATABASE_URL` and `PGSSLMODE=disable` only for a local test database.

Run `cd Server && npm install && npm start`, then open `http://localhost:3001/`.
