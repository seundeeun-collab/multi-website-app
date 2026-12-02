import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { requireWallet } from '../middleware/session.js';
import { effectiveStakeLimit, isSelfExcluded, requireAllowedCountry } from '../services/complianceService.js';

const router = Router();
router.use(requireWallet);
const audit = (actor, action, metadata) => prisma.auditLog.create({ data: { actor, action, subject: actor, metadata: JSON.stringify(metadata) } });

router.post('/attest', requireAllowedCountry, async (req, res, next) => {
  try {
    const input = z.object({ over18: z.literal(true), acceptTerms: z.literal(true), termsVersion: z.literal(config.termsVersion) }).strict().parse(req.body);
    const now = new Date();
    await prisma.user.update({ where: { walletAddress: req.wallet }, data: { ageAttestedAt: now, termsAcceptedAt: now, termsVersion: input.termsVersion, lastCountry: req.country } });
    await audit(req.wallet, 'account.attest', { termsVersion: input.termsVersion, country: req.country });
    res.json({ confirmedAgeAndTerms: true });
  } catch (error) { next(error); }
});

// Lowering a limit applies at once; raising or removing it waits out a cooling-off period.
router.post('/limit', async (req, res, next) => {
  try {
    const { dailyStakeLimitTon } = z.object({ dailyStakeLimitTon: z.number().positive().max(1_000_000).nullable() }).strict().parse(req.body);
    const user = await prisma.user.findUniqueOrThrow({ where: { walletAddress: req.wallet } });
    const current = effectiveStakeLimit(user);
    const next = dailyStakeLimitTon === null ? null : BigInt(Math.round(dailyStakeLimitTon * 1e9)).toString();
    const lowering = next !== null && (current === null || BigInt(next) <= BigInt(current));
    const data = lowering
      ? { depositLimit: next, pendingDepositLimit: null, pendingLimitAt: null }
      : { depositLimit: current, pendingDepositLimit: next, pendingLimitAt: new Date(Date.now() + config.limitIncreaseDelayHours * 3600_000) };
    await prisma.user.update({ where: { id: user.id }, data });
    await audit(req.wallet, 'account.limit', { requested: next, appliesNow: lowering });
    res.json({ appliesNow: lowering, dailyStakeLimitNano: data.depositLimit, pendingDailyStakeLimitNano: data.pendingDepositLimit, pendingLimitAt: data.pendingLimitAt });
  } catch (error) { next(error); }
});

// Self-exclusion cannot be shortened or lifted early by the player.
router.post('/self-exclusion', async (req, res, next) => {
  try {
    const { days } = z.object({ days: z.number().int().refine(d => config.selfExclusionOptionsDays.includes(d), 'Unsupported period') }).strict().parse(req.body);
    const user = await prisma.user.findUniqueOrThrow({ where: { walletAddress: req.wallet } });
    const until = new Date(Date.now() + days * 86_400_000);
    const finalUntil = isSelfExcluded(user) && user.selfExcludedUntil && user.selfExcludedUntil > until ? user.selfExcludedUntil : until;
    await prisma.user.update({ where: { id: user.id }, data: { selfExcludedAt: new Date(), selfExcludedUntil: finalUntil } });
    await audit(req.wallet, 'account.self-exclusion', { days, until: finalUntil });
    res.json({ selfExcluded: true, selfExcludedUntil: finalUntil });
  } catch (error) { next(error); }
});

export default router;
