import { config } from '../config.js';

const CACHE_MS = 30_000;
const MIN_GAP_MS = 2_000;
let cache = null;
let cacheAt = 0;
let previousRequestAt = 0;
let pending = null;
let health = { status: 'BLOCKED', reason: 'SPORTYBET_BASE_URL is not configured', matches: 0, lastFetchAt: null };

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function request(path) {
  if (!config.sportybetBaseUrl) throw new Error('SPORTYBET_BASE_URL is not configured');
  const wait = Math.max(0, MIN_GAP_MS - (Date.now() - previousRequestAt));
  if (wait) await pause(wait);
  previousRequestAt = Date.now();
  const response = await fetch(`${config.sportybetBaseUrl}/api${path}`, {
    headers: { accept: 'application/json', 'user-agent': 'FairplaySports/1.0 (+https://localhost:3000)' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`SportyBet endpoint returned HTTP ${response.status}`);
  const payload = await response.json();
  if (payload?.success === false) throw new Error(String(payload.error || 'SportyBet endpoint rejected the request'));
  return payload?.data ?? payload;
}

export function normalizeMatch(row) {
  const market = row?.markets?.had;
  const outcomes = Array.isArray(market?.outcomes) ? market.outcomes : [];
  const odds = Object.fromEntries(outcomes.map(item => [item.key, Number(item.odds)]));
  const start = row?.commenceTime || row?.startTime || row?.matchTime || row?.matchDate || null;
  return {
    id: String(row?.matchId ?? row?.id ?? ''),
    matchNumber: row?.matchNumStr || '',
    homeTeam: row?.home?.abbName || row?.home?.name || 'Home',
    awayTeam: row?.away?.abbName || row?.away?.name || 'Away',
    league: row?.league?.abbName || row?.league?.name || 'Football',
    commenceTime: start && !Number.isNaN(new Date(start).getTime()) ? new Date(start).toISOString() : null,
    status: String(row?.status || row?.matchStatus || 'upcoming').toLowerCase(),
    score: row?.score || null,
    odds: { home: Number.isFinite(odds.home) ? odds.home : null, draw: Number.isFinite(odds.draw) ? odds.draw : null, away: Number.isFinite(odds.away) ? odds.away : null },
    trends: Object.fromEntries(outcomes.map(item => [item.key, item.trend || 'flat'])),
    source: 'sportybet',
  };
}

export async function getMatches({ force = false } = {}) {
  if (!force && cache && Date.now() - cacheAt < CACHE_MS) return { matches: cache, stale: false, cachedAt: new Date(cacheAt).toISOString() };
  if (pending) return pending;
  pending = (async () => {
    try {
      const data = await request('/matches');
      if (!Array.isArray(data?.matches)) throw new Error('SportyBet response did not contain data.matches');
      const matches = data.matches.map(normalizeMatch).filter(match => match.id);
      if (!matches.length) throw new Error('SportyBet returned an empty matches list');
      cache = matches;
      cacheAt = Date.now();
      health = { status: 'CONNECTED', reason: null, matches: matches.length, lastFetchAt: new Date(cacheAt).toISOString() };
      return { matches, stale: false, cachedAt: health.lastFetchAt };
    } catch (error) {
      health = { ...health, status: 'BLOCKED', reason: error.message, matches: cache?.length || 0 };
      if (cache) return { matches: cache, stale: true, cachedAt: new Date(cacheAt).toISOString(), error: error.message };
      throw error;
    } finally { pending = null; }
  })();
  return pending;
}

export async function getMatchById(id) {
  if (!/^[\w-]{1,80}$/.test(String(id))) throw Object.assign(new Error('INVALID_MATCH_ID'), { status: 400 });
  try {
    const data = await request(`/match/${encodeURIComponent(id)}`);
    const row = data?.match || data;
    return normalizeMatch(row);
  } catch (error) {
    health = { ...health, status: 'BLOCKED', reason: error.message };
    const cached = cache?.find(item => item.id === String(id));
    if (cached) return { ...cached, stale: true };
    throw error;
  }
}

export function getSportyBetHealth() { return { ...health }; }
