const SESSION_KEY = 'fairplay.session';
export const session = {
  get: () => { try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; } },
  set: value => value ? sessionStorage.setItem(SESSION_KEY, JSON.stringify(value)) : sessionStorage.removeItem(SESSION_KEY),
};
const MESSAGES = {
  WALLET_SIGN_IN_REQUIRED: 'Connect your TON wallet to sign in.',
  SESSION_INVALID_OR_EXPIRED: 'Your sign-in expired. Disconnect and reconnect your wallet.',
  AGE_AND_TERMS_CONFIRMATION_REQUIRED: 'Confirm you are 18+ and accept the terms before betting.',
  ACCOUNT_SELF_EXCLUDED: 'This wallet is self-excluded and cannot bet right now.',
  DAILY_STAKE_LIMIT_REACHED: 'This bet would go over your daily stake limit.',
  IDENTITY_VERIFICATION_REQUIRED: 'You have reached the stake level where we must verify your identity. Contact support to complete verification.',
  NOT_AVAILABLE_IN_YOUR_COUNTRY: 'Betting is only available in Nigeria.',
  LOCATION_UNVERIFIED: 'We could not confirm your location, so betting is unavailable.',
  WALLET_DOES_NOT_MATCH_SIGNED_IN_WALLET: 'The connected wallet does not match your signed-in wallet. Reconnect it.',
};
export async function api(path, options = {}) {
  const token = session.get()?.token;
  const response = await fetch(`/api${path}`, { ...options, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && token && !options.headers?.authorization) session.set(null);
    const error = new Error(MESSAGES[data.error] || data.error || `Request failed (${response.status})`);
    error.code = data.error; error.status = response.status;
    throw error;
  }
  return data;
}
export const json = body => ({ method: 'POST', body: JSON.stringify(body) });
