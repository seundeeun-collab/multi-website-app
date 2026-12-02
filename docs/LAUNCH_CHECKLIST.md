# Launch checklist (real money)

Code-side items are done. These need you, outside the code:

- [ ] Licence covers **online sports betting** in each state you serve. Since the Supreme Court ruling of 22 Nov 2024, licences are state-level (e.g. LSLGA in Lagos), and the NLRC covers only the FCT. Some states prohibit gambling, so list only your licensed states in `LICENSED_STATES`.
- [ ] SCUML registration done (betting is a designated business under the Money Laundering Act 2022). `KYC_THRESHOLD_TON` set to what your compliance officer and licence require, and a process to verify wallets that cross it.
- [ ] Independent audit of `backend/contracts/BettingPool.tolk` before mainnet funds.
- [ ] Licensed odds feed connected via `ODDS_FEED_URL`.
- [ ] Escrow funded above `MIN_RESERVE_TON` plus expected liabilities. Owner wallet secured (hardware wallet or multisig).
- [ ] Site behind Cloudflare so `cf-ipcountry` is trustworthy.
- [ ] Terms of service and responsible-gambling page published, with `TERMS_VERSION` matching.
- [ ] Database backups and uptime monitoring on `/health`.
- [ ] Aviator / virtual football stay off until a licensed provider is integrated with signed callbacks.
