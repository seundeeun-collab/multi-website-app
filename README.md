# All-in-One TON Betting

TON Connect based sports wagering application shell with a React frontend, Express API, Prisma persistence, and free public odds source adapters. Users keep their TON wallet keys and approve transactions in Tonkeeper, MyTonWallet, or another TON Connect wallet. The server does not create user wallets or keep user private keys.

## Deployment status

This repository is not currently a production wagering deployment. The application gates wagering off until an escrow contract is deployed, the reserve check succeeds on TON mainnet, and fresh bookmaker odds are available. No contract address or funded reserve is configured in this checkout. A production launch also needs a reviewed and audited escrow contract, jurisdiction-specific gambling authorization, a real KYC/AML provider, and operational monitoring. Do not accept real stakes until those pieces are completed and independently verified.

The current frontend and API implement wallet connection, odds display, market and bet workflows, responsible-gambling fields, and reserve gating. The on-chain contract and its matching generated client/deployment scripts still need to be finalized and independently tested before the app can truthfully be called ready for wagering. Backend transaction verification must also be hardened for reliable indexed/finalized transaction lookup before production.

## Odds feed

No Odds API key is required or supported. The backend polls the public DraftKings, FanDuel, Action Network scoreboard, and ESPN endpoints every 30 seconds, normalizes available prices, and stores the last known games in Prisma. ESPN contributes schedules and scores, not sportsbook prices. Public sportsbook endpoints are undocumented and may break, geoblock, or rate-limit; fresh odds availability is not guaranteed. No prices are fabricated when sources fail.

The admin settings page at `/settings` displays odds source status. Admin-only source configuration and audit endpoints require `ADMIN_API_TOKEN`.

## Local development

Requirements: Node.js 20.19+ and npm.

```sh
cp .env.example backend/.env
npm install
npm run db:generate
npm run db:push
npm run build && npm run start
```

Open the one site at `http://localhost:3000`. Express serves the built Vite/React app and the `/api` endpoints on that same origin. For hot reload, `npm run dev` runs Vite on port 3000 and proxies API requests to Express on port 3001. Configure `SPORTYBET_BASE_URL` to the compatible adapter API base URL (without `/api`); `TAVILY_API_KEY` enables the Bot web search tool. Wallet Connect itself needs no server-side key; `TON_RPC_URL` defaults to the public Toncenter endpoint. Never put a seed phrase or private key in environment variables or this website.

## Docker deployment

Set `POSTGRES_PASSWORD`, `FRONTEND_ORIGIN`, `PUBLIC_URL`, and `ADMIN_API_TOKEN` as deployment secrets/environment variables. Build and start with:

```sh
docker compose up --build -d
```

The single frontend origin is exposed on port 3000 by default and proxies API calls to the backend. PostgreSQL is used by Compose. Set the contract and TON mainnet settings only after the contract has been deployed and reviewed. The health endpoint is `/health`.

## Local checks and AI training

Run `npm test` for offline local checks. `/health` reports live TON RPC, SportyBet adapter, STON.fi, database, and escrow deployment status. With no `SPORTYBET_BASE_URL`, the sports adapter correctly reports `BLOCKED`; set it to the compatible API base (for example `https://sports-adapter.example`, without `/api`). `TAVILY_API_KEY` is needed only for Bot web search. `STONFI_ROUTER` is optional because the SDK discovers router metadata. `TON_RPC_URL` can use Toncenter's public endpoint, though rate limits may apply. Set `ESCROW_CONTRACT_ADDRESS` after deploying the TON contract to report its chain state.

AI training setup is in `ai/colab_train.ipynb`. In Colab, select a T4 GPU, clone nanoGPT, install `ai/requirements.txt`, upload the `ai/` scripts, and provide licensed UTF-8 code files under each `ai/data/languages/<language>/` directory. Run `python ai/prepare_multilang.py` then `python ai/train_multilang.py`; the wrapper uses nanoGPT's GPU-capable `train.py` and `model.py`, batch 16, context 1024, and 2,000 steps. On successful training, it writes nanoGPT's `ckpt.pt` plus `model.safetensors`; `/ai` reads the actual state file and generation loads the trained weights. Without a dataset and trained checkpoint, code generation returns a clear unavailable message rather than synthetic output.

## Wagering gate and status

The gate requires a configured `ESCROW_CONTRACT_ADDRESS`, successful on-chain reserve/liability checks with at least `MIN_RESERVE_TON` in excess reserves on mainnet, and a fresh odds feed. Check status with:

```sh
npm run check:reserve
```

This command reports the current gate state and exits nonzero while wagering is unavailable. Setting an environment variable alone is not enough to enable safe wagering; the escrow code, expected getters, wallet transaction layouts, reserve policies, and settlement verification must match and be audited.

## Virtual football and Aviator

`/virtual-football` and `/aviator` are provider-readiness pages. They do not produce simulated fixtures, rounds, odds, multipliers, or balances. The provider integration remains blocked until the operator supplies licensed production credentials and completes the provider's documented launch, signed callback, wallet, and settlement certification. See [production readiness requirements](docs/PRODUCTION_READINESS.md) and `AVIATOR_*` / `VIRTUAL_FOOTBALL_*` in `.env.example`. Credentials alone are reported as `CONFIGURED_UNVERIFIED`; they do not enable wagering.

Username-only login, multi-chain cashable welcome vouchers, auto-bet/cashout, bet builder markets, and per-wager promotional bonuses are not represented as complete. Username authentication must prove wallet ownership; promotional amounts require funded, supported reserves and clear terms. See the readiness document for the specific financial and provider constraints. No real-money feature should be enabled until the required integrations and controls have been reviewed and verified.

## Responsible gambling and legal use

The interface includes age confirmation, KYC status gates, self-exclusion fields, and stake limits. These do not replace a licensed KYC/AML provider or jurisdiction controls. Do not enable betting until those integrations and operator procedures are in place.

> Requires gambling license in your jurisdiction. Real money wagering must comply with local laws. KYC/AML required.
