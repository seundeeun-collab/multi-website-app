// Signs the wallet in with TON Connect's ton_proof, so the server knows the user owns the address.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTonConnectUI } from '@tonconnect/ui-react';
import { Address } from '@ton/core';
import { api, json, session } from '../api.js';

const SessionContext = createContext(null);
const sameAddress = (a, b) => { try { return Address.parse(a).equals(Address.parse(b)); } catch { return false; } };

export function WalletSessionProvider({ children }) {
  const [ui] = useTonConnectUI();
  const [state, setState] = useState(() => session.get());
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');
  const refreshTimer = useRef(null);

  const refreshPayload = useCallback(async () => {
    ui.setConnectRequestParameters({ state: 'loading' });
    try { const { payload } = await api('/auth/payload'); ui.setConnectRequestParameters({ state: 'ready', value: { tonProof: payload } }); }
    catch { ui.setConnectRequestParameters(null); }
  }, [ui]);

  const refreshMe = useCallback(async () => {
    if (!session.get()) return setMe(null);
    try { setMe(await api('/auth/me')); } catch (e) { if (e.status === 401) { session.set(null); setState(null); } setMe(null); }
  }, []);

  useEffect(() => {
    if (!ui.wallet) { refreshPayload(); refreshTimer.current = setInterval(refreshPayload, 10 * 60 * 1000); }
    const off = ui.onStatusChange(async wallet => {
      if (!wallet) { session.set(null); setState(null); setMe(null); refreshPayload(); return; }
      const proof = wallet.connectItems?.tonProof;
      if (proof && 'proof' in proof) {
        try {
          const result = await api('/auth/verify', json({ address: wallet.account.address, network: wallet.account.chain, public_key: wallet.account.publicKey, proof: { ...proof.proof, state_init: wallet.account.walletStateInit } }));
          session.set(result); setState(result); setError(''); refreshMe();
        } catch (e) { setError(`Wallet sign-in failed: ${e.message}`); session.set(null); setState(null); }
      } else if (!session.get() || !sameAddress(session.get().walletAddress, wallet.account.address)) {
        // Connected from an earlier visit without a fresh proof: ask the user to reconnect to sign in.
        session.set(null); setState(null);
      }
    });
    return () => { off(); clearInterval(refreshTimer.current); };
  }, [ui, refreshPayload, refreshMe]);

  useEffect(() => { refreshMe(); }, [state, refreshMe]);

  const signOut = useCallback(async () => { session.set(null); setState(null); setMe(null); await ui.disconnect().catch(() => {}); }, [ui]);
  return <SessionContext.Provider value={{ signedIn: Boolean(state?.token), walletAddress: state?.walletAddress || null, me, refreshMe, signOut, error }}>{children}</SessionContext.Provider>;
}

export function useWalletSession() { return useContext(SessionContext); }
