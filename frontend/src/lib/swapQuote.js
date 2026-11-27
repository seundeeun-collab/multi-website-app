export function validateSwapQuote(result) {
  if (!result?.router?.address || !result.minAskUnits || BigInt(result.minAskUnits) <= 0n) {
    throw new Error('STON.fi did not find an executable route for this pair and amount.');
  }
  return result;
}

export function minimumReceiveUnits(quotedUnits, slippagePercent) {
  const amount = BigInt(quotedUnits);
  const slip = Number(slippagePercent);
  if (amount <= 0n || !Number.isFinite(slip) || slip < 0.1 || slip > 5) throw new RangeError('Invalid swap quote or slippage.');
  return (amount * BigInt(Math.floor((100 - slip) * 100)) / 10_000n).toString();
}
