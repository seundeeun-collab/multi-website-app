import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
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
import ide from './routes/ide.js';
import bot from './routes/bot.js';
import { getSportyBetHealth, getMatches } from './services/sportybetService.js';
import { tonClient } from './services/tonWalletService.js';
import { Address } from '@ton/core';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', 'https:'], connectSrc: ["'self'", 'https:', 'wss:'], frameSrc: ['https:'], objectSrc: ["'none'"], baseUri: ["'self'"] } } }));
app.use(cors({ origin: config.frontendOrigin.split(',').map(s => s.trim()), credentials: false, methods: ['GET', 'POST', 'OPTIONS'], allowedHeaders: ['Content-Type', 'Authorization'] }));
app.use(express.json({ limit: '256kb', strict: true }));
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
    botWebSearch: config.tavilyApiKey ? { status: 'CONNECTED' } : { status: 'BLOCKED', reason: 'TAVILY_API_KEY is not configured' },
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
app.use('/api/ide', ide);
app.use('/api/bot', bot);
app.get('/api/ai/training', async (_req, res) => {
  const statePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../ai/state/training.json');
  try { res.json(JSON.parse(await (await import('node:fs/promises')).readFile(statePath, 'utf8'))); }
  catch (error) { if (error.code === 'ENOENT') return res.json({ status: 'not_started', gpu: null, step: null, epoch: null, losses: [] }); res.status(500).json({ error: 'TRAINING_STATE_UNAVAILABLE' }); }
});
app.post('/api/ai/generate', async (req, res, next) => {
  try {
    const { z } = await import('zod');
    const { prompt, language } = z.object({ prompt: z.string().min(1).max(4000), language: z.enum(['Python','JavaScript','TypeScript','HTML','CSS','Java','C++','Go','Rust','PHP','SQL']) }).strict().parse(req.body);
    const { spawn } = await import('node:child_process');
    const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../ai/generate.py');
    const child = spawn(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), [script], { stdio: ['pipe','pipe','pipe'], windowsHide: true });
    let output = '', errors = '';
    child.stdout.on('data', chunk => { output += chunk; if (output.length > 20_000) child.kill(); });
    child.stderr.on('data', chunk => { errors += chunk; if (errors.length > 4000) errors = errors.slice(-4000); });
    child.stdin.end(JSON.stringify({ language: language.toLowerCase().replace('++', 'pp'), prompt }));
    child.on('error', error => next(Object.assign(new Error(`AI runtime unavailable: ${error.message}`), { status: 503 })));
    child.on('close', code => code === 0 ? res.json({ code: output.trim() }) : res.status(503).json({ error: errors.trim() || 'Trained NanoGPT checkpoint is unavailable.' }));
  } catch (error) { next(error); }
});
app.get('/api/config', async (_req, res, next) => {
  try { const reserve = await checkReserve(); res.set('Cache-Control', 'no-store').json({ network: config.tonNetwork, tonNetworkId: config.tonNetwork === 'mainnet' ? '-239' : '-3', manifestUrl: config.tonconnectManifestUrl, escrowAddress: config.escrowContractAddress || null, adminWalletAddress: config.adminWalletAddress || null, minimumStakeNano: '100000000', apiKeyRequired: false, bettingEnabled: reserve.enabled, disabledReason: reserve.enabled ? null : !reserve.oddsReady ? 'Odds feed not configured or stale' : 'Wagering unavailable - deployment/reserves/odds feed not configured', reserve }); }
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
  console.log(`TON betting API listening on :${config.port}; network=${config.tonNetwork}; odds API key required=false`);
  startOddsScheduler();
  setInterval(() => syncSettlements().catch(e => console.error('Settlement sync failed:', e.message)), 30_000).unref();
});
async function shutdown() { server.close(); await prisma.$disconnect(); process.exit(0); }
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
