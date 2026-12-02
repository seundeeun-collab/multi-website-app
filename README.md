# Fairplay TON: non-custodial sports betting (Nigeria)

React frontend, Express API, Prisma (PostgreSQL), and a TON escrow contract. Players bet from their own TON wallet: stakes go from the wallet to the escrow contract and winnings are paid by the contract straight back to the wallet. The site never holds player funds, keys or balances. Players are responsible for their own wallets, balances and bets.

## What's in place

- **Wallet sign-in (TON Connect `ton_proof`).** The wallet signs a one-time message so the server knows the player owns the address. Sessions are short-lived signed tokens. Every account action needs a signed-in wallet.
- **Escrow contract** (`backend/contracts/BettingPool.tolk`). Markets, bets, payouts, voids, double-claim protection, a reserve check on every bet, and an owner `WithdrawProfit` that can never touch money reserved for open bets. Tested in a local TON sandbox (`npm test`).
- **Licence gate.** Betting stays off until `OPERATOR_NAME`, `LICENCE_AUTHORITY` and `LICENCE_NUMBER` are set, the contract is deployed and funded, and odds are fresh. The licence is shown in the footer and on the Limits page.
- **Nigeria only.** Bets and sign-up confirmations are refused unless the request comes from an allowed country (`ALLOWED_COUNTRIES=NG`), read from your CDN's country header.
- **Player protection.** 18+ and terms confirmation per wallet, daily stake limits (lowering is instant, raising waits 24h), self-exclusion that can't be ended early, and an audit log.
- **Threshold-based identity checks.** No ID is needed to start betting. A wallet is only asked to verify once its stakes over 30 days pass `KYC_THRESHOLD_TON`. Set this to match your licence conditions. Verification is recorded by an admin (`POST /api/admin/kyc/verify`) with your provider's reference.
- **Checks before signing.** The site checks limits, location and confirmations (`/api/bets/precheck`) before the wallet signs, so a bet that would be refused never goes on-chain.
- **Odds adapter.** Set `ODDS_FEED_URL` to your licensed odds provider (or a small adapter in front of it) returning `{ games: [{ id, sport, league, homeTeam, awayTeam, commenceTime, status, odds: { home, draw, away } }] }`. The public DraftKings/FanDuel/Action Network scrapers are kept only as a fallback. They are US books and often return 403, so don't rely on them.
- **Production start-up checks.** In production the server refuses to start without strong `JWT_SECRET`/`ADMIN_API_TOKEN`, an https `PUBLIC_URL`, licence details and PostgreSQL.

## Run locally

```sh
cp .env.example backend/.env    # then set NODE_ENV=development and DATABASE_URL=file:./dev.db for local use
npm install
npm run db:generate && npm run db:push
npm test
npm run build && npm run start   # http://localhost:3000
```

## Deploy

1. Put the site behind Cloudflare (or set `GEO_COUNTRY_HEADER` to a header your proxy sets and strips from clients). The location check trusts that header.
2. Compile and deploy the contract: `npm run compile:contract --workspace backend`. Deploy it with your owner wallet as `ownerAddress`, fund it, and set `ESCROW_CONTRACT_ADDRESS` and `ADMIN_WALLET_ADDRESS`.
3. Fill in `.env.example` values as deployment secrets, then `docker compose up --build -d`.
4. Open `/admin` with the owner wallet and admin token to open markets and post results.

See `docs/LAUNCH_CHECKLIST.md` before taking real stakes.
