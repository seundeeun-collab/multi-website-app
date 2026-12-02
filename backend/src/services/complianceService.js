// Player-protection and licence rules checked before every wager.
import { config } from '../config.js';

const DAY = 24 * 60 * 60 * 1000;

export function countryFromRequest(req, c = config) {
  const raw = String(req.get(c.geoCountryHeader) || '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(raw) ? raw : null;
}

export function geoDecision(country, c = config) {
  if (!c.geoEnforce) return { allowed: true, country };
  if (!country) return { allowed: false, country, error: 'LOCATION_UNVERIFIED' };
  if (!c.allowedCountries.includes(country)) return { allowed: false, country, error: 'NOT_AVAILABLE_IN_YOUR_COUNTRY' };
  return { allowed: true, country };
}

export function requireAllowedCountry(req, res, next) {
  const decision = geoDecision(countryFromRequest(req));
  if (!decision.allowed) return res.status(451).json({ error: decision.error, allowedCountries: config.allowedCountries });
  req.country = decision.country;
  next();
}

export function licenceConfigured(c = config) {
  return Boolean(c.licence.operatorName && c.licence.authority && c.licence.number);
}

// Applies a pending limit increase once its cooling-off time has passed.
export function effectiveStakeLimit(user, now = Date.now()) {
  if (user.pendingDepositLimit !== undefined && user.pendingLimitAt && new Date(user.pendingLimitAt).getTime() <= now) return user.pendingDepositLimit || null;
  return user.depositLimit || null;
}

export function isSelfExcluded(user, now = Date.now()) {
  if (!user.selfExcludedAt) return false;
  return !user.selfExcludedUntil || new Date(user.selfExcludedUntil).getTime() > now;
}

// Pure decision so it can be unit tested. Amounts are nanoTON as BigInt.
export function wagerDecision({ user, stakeNano, staked24hNano, staked30dNano, now = Date.now(), c = config }) {
  if (!user) return { ok: false, status: 403, error: 'ACCOUNT_SETUP_REQUIRED' };
  if (!user.ageAttestedAt || !user.termsAcceptedAt || user.termsVersion !== c.termsVersion) return { ok: false, status: 403, error: 'AGE_AND_TERMS_CONFIRMATION_REQUIRED' };
  if (isSelfExcluded(user, now)) return { ok: false, status: 403, error: 'ACCOUNT_SELF_EXCLUDED', until: user.selfExcludedUntil };
  const limit = effectiveStakeLimit(user, now);
  if (limit && staked24hNano + stakeNano > BigInt(limit)) return { ok: false, status: 403, error: 'DAILY_STAKE_LIMIT_REACHED', limitNano: String(limit) };
  if (user.kycStatus !== 'verified' && staked30dNano + stakeNano > c.kycThresholdNano) return { ok: false, status: 403, error: 'IDENTITY_VERIFICATION_REQUIRED', thresholdNano: c.kycThresholdNano.toString() };
  return { ok: true };
}

export async function stakeTotals(prisma, walletAddress, now = Date.now()) {
  const rows = await prisma.bet.findMany({ where: { walletAddress, createdAt: { gte: new Date(now - 30 * DAY) } }, select: { stakeNano: true, createdAt: true } });
  let day = 0n, month = 0n;
  for (const r of rows) { const v = BigInt(r.stakeNano); month += v; if (r.createdAt.getTime() >= now - DAY) day += v; }
  return { staked24hNano: day, staked30dNano: month };
}
