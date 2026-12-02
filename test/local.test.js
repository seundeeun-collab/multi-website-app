import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePotentialReturn } from '../backend/src/services/betMath.js';
import { formatTonBalance } from '../backend/src/services/walletBalance.js';
import { normalizeMatch } from '../backend/src/services/sportybetService.js';
import { minimumReceiveUnits, validateSwapQuote } from '../frontend/src/lib/swapQuote.js';

test('bet payout uses integer nano units and includes stake', () => {
  assert.equal(calculatePotentialReturn(100_000_000n, 18_500n), 185_000_000n);
  assert.throws(() => calculatePotentialReturn(0n, 18_500n), /Invalid stake/);
});

test('TON wallet balance converts nano units without floating point loss', () => {
  assert.equal(formatTonBalance('1234567890'), '1.23456789');
  assert.throws(() => formatTonBalance('-1'), /non-negative/);
});

test('SportteryAPI shaped match normalizes teams, outcomes, and odds', () => {
  const match = normalizeMatch({ matchId: 55, home: { name: 'Home FC' }, away: { name: 'Away FC' }, markets: { had: { outcomes: [{ key: 'home', odds: '1.8' }, { key: 'draw', odds: '3.2' }, { key: 'away', odds: '4.1' }] } } });
  assert.equal(match.id, '55');
  assert.equal(match.odds.home, 1.8);
  assert.equal(match.odds.draw, 3.2);
});

test('swap quote validator and mock slippage calculation preserve integer token units', () => {
  const quote = validateSwapQuote({ router: { address: 'router' }, minAskUnits: '995000' });
  assert.equal(quote.minAskUnits, '995000');
  assert.equal(minimumReceiveUnits('1000000', 0.5), '995000');
  assert.throws(() => validateSwapQuote({}), /executable route/);
});

