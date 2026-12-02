import { Router } from 'express';
import { requireWallet } from '../middleware/session.js';
import { getAddressBalance, getContractBalance, parseTonAddress } from '../services/tonWalletService.js';
import { prisma } from '../db.js';

const router = Router();
router.get('/escrow', async (_req, res, next) => {
  try { res.json(await getContractBalance()); }
  catch (error) { next(error); }
});
router.get('/balance/:address', async (req, res, next) => {
  try { res.json(await getAddressBalance(req.params.address)); }
  catch (error) { next(error); }
});
router.get('/positions/:address', requireWallet, async (req, res, next) => {
  try {
    const walletAddress = parseTonAddress(req.params.address);
    if (walletAddress !== req.wallet) return res.status(403).json({ error: 'WALLET_DOES_NOT_MATCH_SIGNED_IN_WALLET' });
    const bets = await prisma.bet.findMany({ where: { walletAddress }, include: { game: true }, orderBy: { createdAt: 'desc' }, take: 100 });
    res.json({ bets: bets.map(b => ({ ...b, odds: JSON.parse(b.game.oddsJson).odds, game: { ...b.game, oddsJson: undefined } })) });
  } catch (error) { next(error); }
});
export default router;
