import { readSession } from '../services/tonProofService.js';

export function requireWallet(req, res, next) {
  const token = String(req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'WALLET_SIGN_IN_REQUIRED' });
  try { req.wallet = readSession(token); next(); }
  catch (error) { res.status(401).json({ error: error.message }); }
}
