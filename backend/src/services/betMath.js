export function calculatePotentialReturn(stakeNano, oddsBps) {
  const stake = BigInt(stakeNano);
  const odds = BigInt(oddsBps);
  if (stake <= 0n || odds < 10_000n || odds > 1_000_000n) throw new RangeError('Invalid stake or decimal odds.');
  return stake * odds / 10_000n;
}
