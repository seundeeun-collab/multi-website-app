import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });
process.env.DATABASE_URL ||= 'file:./dev.db';

export const config = {
  port: Number(process.env.PORT || (process.env.NODE_ENV === 'production' ? 3000 : 3001)),
  apiPort: Number(process.env.API_PORT || 3001),
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:3000,http://localhost:5173',
  tonNetwork: process.env.TON_NETWORK || 'mainnet',
  toncenterUrl: (process.env.TON_RPC_URL || process.env.TONCENTER_URL || 'https://toncenter.com/api/v2/jsonRPC').replace(/\/$/, ''),
  toncenterApiKey: process.env.TONCENTER_API_KEY || '',
  publicUrl: process.env.PUBLIC_URL || '',
  tonconnectManifestUrl: `${(process.env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, '')}/tonconnect-manifest.json`,
  escrowContractAddress: process.env.ESCROW_CONTRACT_ADDRESS || '',
  adminWalletAddress: process.env.ADMIN_WALLET_ADDRESS || '',
  minReserveNano: BigInt(Math.floor(Number(process.env.MIN_RESERVE_TON || 10) * 1e9)),
  oddsRefreshSeconds: Math.max(30, Number(process.env.ODDS_REFRESH_SECONDS || 30)),
  oddsSports: (process.env.ODDS_SPORTS || 'nfl,nba,mlb,nhl,soccer').split(',').map(x => x.trim()).filter(Boolean),
  adminApiToken: process.env.ADMIN_API_TOKEN || '',
  sportybetBaseUrl: (process.env.SPORTYBET_BASE_URL || '').replace(/\/$/, ''),
  stonfiRouter: process.env.STONFI_ROUTER || '',
  aviatorProvider: process.env.AVIATOR_PROVIDER || '',
  aviatorApiUrl: process.env.AVIATOR_API_URL || '',
  aviatorApiKey: process.env.AVIATOR_API_KEY || '',
  virtualFootballProvider: process.env.VIRTUAL_FOOTBALL_PROVIDER || '',
  virtualFootballApiUrl: process.env.VIRTUAL_FOOTBALL_API_URL || '',
  virtualFootballApiKey: process.env.VIRTUAL_FOOTBALL_API_KEY || '',
  jwtSecret: process.env.JWT_SECRET || '',
  sessionHours: Math.min(72, Math.max(1, Number(process.env.SESSION_HOURS || 24))),
  proofDomains: (process.env.TON_PROOF_DOMAINS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean),
  licence: {
    operatorName: process.env.OPERATOR_NAME || '',
    authority: process.env.LICENCE_AUTHORITY || '',
    number: process.env.LICENCE_NUMBER || '',
    states: (process.env.LICENSED_STATES || '').split(',').map(x => x.trim()).filter(Boolean),
  },
  allowedCountries: (process.env.ALLOWED_COUNTRIES || 'NG').split(',').map(x => x.trim().toUpperCase()).filter(Boolean),
  geoCountryHeader: (process.env.GEO_COUNTRY_HEADER || 'cf-ipcountry').toLowerCase(),
  geoEnforce: process.env.GEO_ENFORCE ? process.env.GEO_ENFORCE !== 'false' : (process.env.NODE_ENV === 'production'),
  // Identity verification is asked for only once a wallet's stakes over the last 30 days pass this amount.
  kycThresholdNano: BigInt(Math.floor(Math.max(1, Number(process.env.KYC_THRESHOLD_TON || 1000)) * 1e9)),
  minimumAge: 18,
  selfExclusionOptionsDays: [1, 7, 30, 90, 180, 365],
  limitIncreaseDelayHours: Math.max(1, Number(process.env.LIMIT_INCREASE_DELAY_HOURS || 24)),
  termsVersion: process.env.TERMS_VERSION || '2026-12',
  oddsFeedUrl: (process.env.ODDS_FEED_URL || '').replace(/\/$/, ''),
  oddsFeedApiKey: process.env.ODDS_FEED_API_KEY || '',
  oddsFeedName: process.env.ODDS_FEED_NAME || 'licensed',
};

// Refuses to start a production server that is missing what real-money wagering needs to be safe.
export function productionConfigProblems(c = config) {
  if (c.nodeEnv !== 'production') return [];
  const problems = [];
  if (c.jwtSecret.length < 32) problems.push('JWT_SECRET must be at least 32 random characters');
  if (c.adminApiToken.length < 32) problems.push('ADMIN_API_TOKEN must be at least 32 random characters');
  if (!c.publicUrl.startsWith('https://')) problems.push('PUBLIC_URL must be an https:// address');
  if (!c.licence.authority || !c.licence.number || !c.licence.operatorName) problems.push('OPERATOR_NAME, LICENCE_AUTHORITY and LICENCE_NUMBER are required');
  if (!process.env.DATABASE_URL?.startsWith('postgres')) problems.push('DATABASE_URL must point to PostgreSQL in production');
  return problems;
}
