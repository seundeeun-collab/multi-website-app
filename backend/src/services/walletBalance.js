import { fromNano } from '@ton/core';

export function formatTonBalance(nano) {
  if (!/^\d+$/.test(String(nano))) throw new TypeError('TON balance must be a non-negative integer in nanotons.');
  return fromNano(BigInt(nano));
}
