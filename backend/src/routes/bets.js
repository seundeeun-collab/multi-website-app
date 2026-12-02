import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { checkReserve, wageringGateMessage } from '../services/reserveService.js';
import { findClaimTransaction, findEscrowTransaction, parseTonAddress } from '../services/tonWalletService.js';
import { marketIdForGame, syncSettlements } from '../services/settlementService.js';
import { validateBettingEnabled } from '../middleware/auth.js';
import { requireWallet } from '../middleware/session.js';
import { requireAllowedCountry, stakeTotals, wagerDecision } from '../services/complianceService.js';
import { calculatePotentialReturn } from '../services/betMath.js';

const router = Router();
const selections = z.enum(['home', 'draw', 'away']);
const placeSchema = z.object({ walletAddress: z.string(), gameId: z.string().length(64), selection: selections, stakeNano: z.string().regex(/^\d+$/).max(30), queryId: z.string().regex(/^[1-9]\d{0,19}$/) });
router.post('/place', requireWallet, async (req, res, next) => {
  try {
    const input = placeSchema.parse(req.body);
    const walletAddress = parseTonAddress(input.walletAddress);
    if (walletAddress !== req.wallet) return res.status(403).json({ error: 'WALLET_DOES_NOT_MATCH_SIGNED_IN_WALLET' });
    const game = await prisma.game.findUnique({ where: { id: input.gameId } });
    if (!game) return res.status(404).json({ error: 'GAME_NOT_FOUND' });
    if (!game.marketOpen || !game.postedOddsJson) return res.status(409).json({ error: 'ONCHAIN_MARKET_NOT_OPEN' });
    const odds = JSON.parse(game.postedOddsJson);
    const price = odds[input.selection];
    if (!Number.isFinite(price) || price <= 1) return res.status(409).json({ error: 'SELECTION_UNAVAILABLE' });
    const oddsBps = Math.round(price * 10000);
    const stakeNano = BigInt(input.stakeNano);
    if (stakeNano < 100000000n) return res.status(400).json({ error: 'MINIMUM_STAKE_IS_0_1_TON' });
    // The contract already enforced odds, close time and reserves; this records what happened on-chain.
    // Player-protection rules are enforced in /precheck, before the wallet signs.
    const marketId = marketIdForGame(game.id);
    const selectionIndex = (odds.draw ? ['home', 'draw', 'away'] : ['home', 'away']).indexOf(input.selection);
    if (selectionIndex < 0) return res.status(409).json({ error: 'SELECTION_UNAVAILABLE' });
    const verified = await findEscrowTransaction({ walletAddress, marketId, queryId: input.queryId, selection: selectionIndex, oddsBps, stakeNano: stakeNano.toString() });
    const potentialNano = calculatePotentialReturn(stakeNano, oddsBps);
    const existing = await prisma.bet.findFirst({ where: { OR: [{ chainBetId: input.queryId }, { txHash: verified.txHash }] } });
    if (existing) return res.status(existing.walletAddress === walletAddress ? 200 : 409).json(existing.walletAddress === walletAddress ? { bet: existing, verifiedOnchain: true, contractAddress: config.escrowContractAddress } : { error: 'TRANSACTION_ALREADY_RECORDED' });
    await prisma.user.upsert({ where: { walletAddress }, create: { walletAddress }, update: {} });
    const bet = await prisma.$transaction(async tx => {
      return tx.bet.create({ data: { walletAddress, gameId: game.id, selection: input.selection, decimalOdds: String(price), stakeNano: stakeNano.toString(), potentialNano: potentialNano.toString(), chainBetId: input.queryId, txHash: verified.txHash, status: 'pending' } });
    });
    res.status(201).json({ bet, verifiedOnchain: true, contractAddress: config.escrowContractAddress });
  } catch (error) { next(error); }
});
// Called before the wallet signs, so a wager that would be refused is never sent on-chain.
router.post('/precheck', requireWallet, requireAllowedCountry, validateBettingEnabled(checkReserve), async (req, res, next) => {
  try {
    const input = z.object({ gameId: z.string().length(64), selection: selections, stakeNano: z.string().regex(/^\d+$/).max(30) }).parse(req.body);
    const game = await prisma.game.findUnique({ where: { id: input.gameId } });
    if (!game?.marketOpen || !game.postedOddsJson) return res.status(409).json({ error: 'ONCHAIN_MARKET_NOT_OPEN' });
    if (game.status !== 'upcoming' || game.commenceTime.getTime() <= Date.now()) return res.status(409).json({ error: 'MARKET_CLOSED' });
    const stakeNano = BigInt(input.stakeNano);
    if (stakeNano < 100000000n) return res.status(400).json({ error: 'MINIMUM_STAKE_IS_0_1_TON' });
    const user = await prisma.user.findUnique({ where: { walletAddress: req.wallet } });
    const decision = wagerDecision({ user, stakeNano, ...(await stakeTotals(prisma, req.wallet)) });
    if (!decision.ok) { const { ok, status, ...body } = decision; return res.status(status).json(body); }
    res.json({ ok: true });
  } catch (error) { next(error); }
});
router.post('/claim/verify', requireWallet, async (req, res, next) => {
  try {
    const input = z.object({ walletAddress: z.string(), queryId: z.string().regex(/^[1-9]\d{0,19}$/) }).parse(req.body);
    const walletAddress = parseTonAddress(input.walletAddress);
    if (walletAddress !== req.wallet) return res.status(403).json({ error: 'WALLET_DOES_NOT_MATCH_SIGNED_IN_WALLET' });
    const bet = await prisma.bet.findUnique({ where: { chainBetId: input.queryId } });
    if (!bet || bet.walletAddress !== walletAddress) return res.status(404).json({ error: 'BET_NOT_FOUND' });
    const result = await findClaimTransaction({ walletAddress, queryId: input.queryId });
    await prisma.bet.update({ where: { id: bet.id }, data: { status: 'settled', resultTxHash: result.txHash, settledAt: new Date() } });
    res.json({ verifiedOnchain: true, txHash: result.txHash });
  } catch (error) { next(error); }
});
router.get('/mine/:address', requireWallet, async (req, res, next) => {
  try {
    const walletAddress = parseTonAddress(req.params.address);
    if (walletAddress !== req.wallet) return res.status(403).json({ error: 'WALLET_DOES_NOT_MATCH_SIGNED_IN_WALLET' });
    await syncSettlements();
    const bets = await prisma.bet.findMany({ where: { walletAddress }, include: { game: true }, orderBy: { createdAt: 'desc' }, take: 100 });
    res.json({ bets: bets.map(({ game, ...bet }) => ({ ...bet, game: { id: game.id, sport: game.sport, league: game.league, homeTeam: game.homeTeam, awayTeam: game.awayTeam, commenceTime: game.commenceTime }, queryId: bet.chainBetId })) });
  } catch (error) { next(error); }
});
router.get('/config', async (_req, res, next) => {
  try { const status = await checkReserve(); res.json({ bettingEnabled: status.enabled, message: wageringGateMessage(status) || 'Wagering enabled', status }); }
  catch (error) { next(error); }
});
export default router;
