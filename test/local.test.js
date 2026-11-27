import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePotentialReturn } from '../backend/src/services/betMath.js';
import { formatTonBalance } from '../backend/src/services/walletBalance.js';
import { normalizeMatch } from '../backend/src/services/sportybetService.js';
import { minimumReceiveUnits, validateSwapQuote } from '../frontend/src/lib/swapQuote.js';
import { compileSolidity } from '../backend/src/services/ideCompiler.js';
import { runSkill } from '../backend/src/services/botSkills.js';
import { readFile } from 'node:fs/promises';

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

test('Solidity IDE compiles the escrow contract source', async () => {
  const source = await readFile(new URL('../contracts/BettingEscrow.sol', import.meta.url), 'utf8');
  const result = compileSolidity(source);
  assert.equal(result.success, true, result.errors.join('\n'));
  assert.ok(result.contract.bytecode.length > 0);
});

test('bot local summarize skill returns useful text without external services', async () => {
  const result = await runSkill('summarize', { text: 'This is a sufficiently long sentence that contains useful information for the summary. A second useful sentence gives another detail.' });
  assert.match(result.text, /useful information/);
});
