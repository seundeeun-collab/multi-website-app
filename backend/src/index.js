import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, productionConfigProblems } from './config.js';
import { prisma } from './db.js';
import { startOddsScheduler } from './services/oddsService.js';
import { syncSettlements } from './services/settlementService.js';
import { checkReserve } from './services/reserveService.js';
import games from './routes/games.js';
import odds from './routes/odds.js';
import wallet from './routes/wallet.js';
import bets from './routes/bets.js';
import admin from './routes/admin.js';
import settings from './routes/settings.js';
import health from './routes/health.js';
import sportybet from './routes/sportybet.js';
import auth from './routes/auth.js';
import account from './routes/account.js';
import { licenceConfigured } from './services/complianceService.js';
import { getSportyBetHealth, getMatches } from './services/sportybetService.js';
import { tonClient } from './services/tonWalletService.js';
import { Address } from '@ton/core';

const problems = productionConfigProblems();
if (problems.length) {
  console.error('Refusing to start in production:\n - ' + problems.join('\n - '));
  process.exit(1);
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', 'https:'], connectSrc: ["'self'", 'https:', 'wss:'], frameSrc: ['https:'], objectSrc: ["'none'"], baseUri: ["'self'"] } } }));
app.use(cors({ origin: config.frontendOrigin.split(',').map(s => s.trim()), credentials: false, methods: ['GET', 'POST', 'OPTIONS'], allowedHeaders: ['Content-Type', 'Authorization'] }));
app.use(express.json({ limit: '64kb', strict: true }));
app.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false }));
app.get('/health', async (_req, res) => {
  const [db, wallet, sports, dex, escrow] = await Promise.allSettled([
    prisma.$queryRaw`SELECT 1`,
    tonClient.getMasterchainInfo(),
    getMatches(),
    fetch(config.stonfiRouter ? `https://api.ston.fi/v1/routers/${encodeURIComponent(config.stonfiRouter)}` : 'https://api.ston.fi/v1/routers', { signal: AbortSignal.timeout(8000) }).then(r => { if (!r.ok) throw new Error(`STON.fi HTTP ${r.status}`); return r.json(); }),
    config.escrowContractAddress ? tonClient.getContractState(Address.parse(config.escrowContractAddress)) : Promise.resolve(null),
  ]);
  const sportsHealth = getSportyBetHealth();
  res.json({
    website: { status: 'OK' },
    walletRpc: wallet.status === 'fulfilled' ? { status: 'CONNECTED', network: config.tonNetwork } : { status: 'BLOCKED', reason: wallet.reason?.message || 'TON RPC unavailable' },
    sportyBet: sports.status === 'fulfilled' ? { status: sportsHealth.status, liveMatches: sports.value.matches.length, lastFetchAt: sportsHealth.lastFetchAt, reason: sportsHealth.reason } : { ...sportsHealth, status: 'BLOCKED', liveMatches: sportsHealth.matches, reason: sports.reason?.message || sportsHealth.reason },
    stonfi: dex.status === 'fulfilled' ? { status: 'CONNECTED' } : { status: 'BLOCKED', reason: dex.reason?.message || 'STON.fi API unavailable' },
    games: {
      aviator: config.aviatorProvider && config.aviatorApiUrl && config.aviatorApiKey
        ? { status: 'CONFIGURED_UNVERIFIED', provider: config.aviatorProvider, reason: 'Provider credentials are present; authenticated launch, signature verification, and real-money wallet callbacks have not been validated.' }
        : { status: 'BLOCKED', missing: [['AVIATOR_PROVIDER', config.aviatorProvider], ['AVIATOR_API_URL', config.aviatorApiUrl], ['AVIATOR_API_KEY', config.aviatorApiKey]].filter(([, value]) => !value).map(([name]) => name) },
      virtualFootball: config.virtualFootballProvider && config.virtualFootballApiUrl && config.virtualFootballApiKey
        ? { status: 'CONFIGURED_UNVERIFIED', provider: config.virtualFootballProvider, reason: 'Provider credentials are present; event feed, settlement, and real-money wallet callbacks have not been validated.' }
        : { status: 'BLOCKED', missing: [['VIRTUAL_FOOTBALL_PROVIDER', config.virtualFootballProvider], ['VIRTUAL_FOOTBALL_API_URL', config.virtualFootballApiUrl], ['VIRTUAL_FOOTBALL_API_KEY', config.virtualFootballApiKey]].filter(([, value]) => !value).map(([name]) => name) },
    },
    licence: licenceConfigured() ? { status: 'CONFIGURED', authority: config.licence.authority, number: config.licence.number } : { status: 'MISSING' },
    database: db.status === 'fulfilled' ? { status: 'OK' } : { status: 'BLOCKED', reason: db.reason?.message || 'Database unavailable' },
    escrow: config.escrowContractAddress && escrow.status === 'fulfilled' && escrow.value?.state === 'active' ? { status: 'DEPLOYED', address: config.escrowContractAddress } : { status: 'NOT_DEPLOYED', address: config.escrowContractAddress || null },
    time: new Date().toISOString(),
  });
});
app.use('/api/health', health);
app.use('/api/games', games);
app.use('/api/odds', odds);
app.use('/api/wallet', wallet);
app.use('/api/bets', bets);
app.use('/api/admin', admin);
app.use('/api/settings', settings);
app.use('/api/sportybet', sportybet);
app.use('/api/auth', auth);
app.use('/api/account', account);
app.get('/api/config', async (_req, res, next) => {
  try { const reserve = await checkReserve(); res.set('Cache-Control', 'no-store').json({ network: config.tonNetwork, tonNetworkId: config.tonNetwork === 'mainnet' ? '-239' : '-3', manifestUrl: config.tonconnectManifestUrl, escrowAddress: config.escrowContractAddress || null, adminWalletAddress: config.adminWalletAddress || null, minimumStakeNano: '100000000', apiKeyRequired: false, bettingEnabled: reserve.enabled, disabledReason: reserve.enabled ? null : !reserve.licensed ? 'Operator licence details are not configured' : !reserve.oddsReady ? 'Odds feed not configured or stale' : 'Escrow contract not deployed or reserves too low', reserve, licence: config.licence, allowedCountries: config.allowedCountries, termsVersion: config.termsVersion, kycThresholdNano: config.kycThresholdNano.toString(), minimumAge: config.minimumAge }); }
  catch (error) { next(error); }
});
app.get('/api/providers', (_req, res) => {
  const providerStatus = (name, url, key, variables) => name && url && key
    ? { status: 'CONFIGURED_UNVERIFIED', provider: name, message: 'Credentials are present. Production connectivity, licensing, signatures, and settlement are not verified.' }
    : { status: 'BLOCKED', missing: variables.filter(([, value]) => !value).map(([envName]) => envName) };
  res.set('Cache-Control', 'no-store').json({
    aviator: providerStatus(config.aviatorProvider, config.aviatorApiUrl, config.aviatorApiKey, [['AVIATOR_PROVIDER', config.aviatorProvider], ['AVIATOR_API_URL', config.aviatorApiUrl], ['AVIATOR_API_KEY', config.aviatorApiKey]]),
    virtualFootball: providerStatus(config.virtualFootballProvider, config.virtualFootballApiUrl, config.virtualFootballApiKey, [['VIRTUAL_FOOTBALL_PROVIDER', config.virtualFootballProvider], ['VIRTUAL_FOOTBALL_API_URL', config.virtualFootballApiUrl], ['VIRTUAL_FOOTBALL_API_KEY', config.virtualFootballApiKey]]),
  });
});
app.get('/tonconnect-manifest.json', (_req, res) => {
  if (!config.publicUrl.startsWith('https://') && config.nodeEnv === 'production') return res.status(503).json({ error: 'PUBLIC_URL must use HTTPS in production.' });
  const origin = (config.publicUrl || config.frontendOrigin.split(',')[0]).replace(/\/$/, '');
  res.set('Access-Control-Allow-Origin', '*').set('Cache-Control', 'public, max-age=300').json({ url: origin, name: 'Fairplay TON', iconUrl: `${origin}/icon.png` });
});
app.use('/api', (_req, res) => res.status(404).json({ error: 'NOT_FOUND' }));
const frontendDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend/dist');
app.use(express.static(frontendDist, { index: false, maxAge: config.nodeEnv === 'production' ? '1h' : 0 }));
app.get(/^\/(?!api\/|health$).*/, (_req, res, next) => res.sendFile(path.join(frontendDist, 'index.html'), error => error && next(error)));
app.use((req, res) => res.status(404).json({ error: 'NOT_FOUND', path: req.path }));
app.use((error, _req, res, _next) => {
  const status = Number.isInteger(error.status) ? error.status : error.name === 'ZodError' ? 400 : 500;
  if (status >= 500) console.error('Request failed:', error.message);
  res.status(status).json({ error: status === 500 ? 'INTERNAL_SERVER_ERROR' : error.name === 'ZodError' ? 'INVALID_REQUEST' : error.message, ...(error.name === 'ZodError' ? { details: error.issues.map(i => ({ path: i.path, message: i.message })) } : {}) });
});

const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(`Fairplay TON API listening on :${config.port}; network=${config.tonNetwork}; licence=${licenceConfigured() ? config.licence.number : 'MISSING'}`);
  startOddsScheduler();
  setInterval(() => syncSettlements().catch(e => console.error('Settlement sync failed:', e.message)), 30_000).unref();
});
async function shutdown() { server.close(); await prisma.$disconnect(); process.exit(0); }
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
