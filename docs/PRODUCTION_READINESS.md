# Real-money production readiness

The application does not simulate virtual-sports events, Aviator rounds, multipliers, outcomes, payouts, account balances, or promotional credits. The `/virtual-football` and `/aviator` pages expose provider readiness and remain unavailable until the operator integration is verified.

## Game provider integrations

Configure these server-side values in `backend/.env` only after obtaining a production agreement and integration specification from the licensed provider:

```dotenv
AVIATOR_PROVIDER=
AVIATOR_API_URL=
AVIATOR_API_KEY=
VIRTUAL_FOOTBALL_PROVIDER=
VIRTUAL_FOOTBALL_API_URL=
VIRTUAL_FOOTBALL_API_KEY=
```

Presence of credentials is reported as `CONFIGURED_UNVERIFIED`, never `CONNECTED`. A production adapter must implement the provider's documented launch/session protocol, authenticate and verify signed callbacks with replay protection, reconcile round IDs and settlement idempotently, and pass provider certification. Do not enable bets or auto cashout until those checks and the wallet/escrow integration have been independently audited. The provider-specific protocol cannot be safely inferred from an API URL or generic credential.

The real-time game provider may require a remote wallet. Do not silently route such wagers through an operator-controlled balance: that would change the product's non-custodial model. Select a provider and settlement design compatible with the deployed, audited TON escrow before enabling wagering.

## Accounts and promotional assets

Username-only sign-up is not authentication: another person can claim an unverified username. The production login must bind a chosen username to a wallet using a verified TON Connect `ton_proof` challenge (domain, nonce, timestamp, signature, and replay checks). This build does not issue fake accounts or seed phrase/private-key requests.

The requested 1,000-unit promotional credits in TON/GRAM, BTC, USDT, and ETH are not issued. Those credits create withdrawable financial liabilities and cannot be represented as real tokens without funded reserves, custody/escrow support for each chain, token contract/network selection, jurisdiction rules, and explicit promotion terms. Do not count a database number as an on-chain balance. TON Connect alone cannot sign BTC or Ethereum transfers.

Automatic bet placement/cashout, per-bet bonus credits, bet builder across multiple markets, and winnings payouts must be added against the selected provider's real market and wallet contracts. Until then, the existing wagering gate must remain closed. Do not use generated odds or a local game loop to make these screens appear live.

## Status endpoints

- `GET /api/providers` returns `BLOCKED` when provider configuration is missing and `CONFIGURED_UNVERIFIED` when values are present.
- `GET /health` includes both game providers. No environment-only configuration is treated as proof of a live provider connection.

Production deployment also requires provider certification, gambling authorization for each target jurisdiction, real KYC/AML and age verification, responsible-gambling controls, audited contracts, funded reserves, monitoring, incident response, and a settlement/reconciliation process.
