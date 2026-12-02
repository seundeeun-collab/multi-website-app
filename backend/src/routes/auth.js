import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { generatePayload, issueSession, verifyTonProof } from '../services/tonProofService.js';
import { tonClient } from '../services/tonWalletService.js';
import { requireWallet } from '../middleware/session.js';
import { countryFromRequest, effectiveStakeLimit, isSelfExcluded, stakeTotals } from '../services/complianceService.js';

const router = Router();
const authLimiter = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false });

router.get('/payload', authLimiter, (_req, res) => res.set('Cache-Control', 'no-store').json({ payload: generatePayload() }));

router.post('/verify', authLimiter, async (req, res, next) => {
  try {
    const walletAddress = await verifyTonProof(req.body, { client: tonClient });
    await prisma.user.upsert({ where: { walletAddress }, create: { walletAddress, lastLoginAt: new Date(), lastCountry: countryFromRequest(req) }, update: { lastLoginAt: new Date(), lastCountry: countryFromRequest(req) } });
    res.json({ token: issueSession(walletAddress), walletAddress, expiresInHours: config.sessionHours });
  } catch (error) { next(error); }
});

router.get('/me', requireWallet, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { walletAddress: req.wallet } });
    if (!user) return res.status(404).json({ error: 'ACCOUNT_NOT_FOUND' });
    const totals = await stakeTotals(prisma, req.wallet);
    res.json({
      walletAddress: user.walletAddress,
      confirmedAgeAndTerms: Boolean(user.ageAttestedAt && user.termsAcceptedAt && user.termsVersion === config.termsVersion),
      termsVersion: config.termsVersion,
      kycStatus: user.kycStatus,
      selfExcluded: isSelfExcluded(user),
      selfExcludedUntil: user.selfExcludedUntil,
      dailyStakeLimitNano: effectiveStakeLimit(user),
      pendingDailyStakeLimitNano: user.pendingLimitAt && user.pendingLimitAt > new Date() ? user.pendingDepositLimit : null,
      pendingLimitAt: user.pendingLimitAt && user.pendingLimitAt > new Date() ? user.pendingLimitAt : null,
      staked24hNano: totals.staked24hNano.toString(),
      staked30dNano: totals.staked30dNano.toString(),
      kycThresholdNano: config.kycThresholdNano.toString(),
    });
  } catch (error) { next(error); }
});

export default router;
