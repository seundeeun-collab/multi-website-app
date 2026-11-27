import { motion } from 'framer-motion';
import { useTonWalletBalance } from '../hooks/useTonWallet.js';

export default function Deposit() {
  const { address, balance, error } = useTonWalletBalance();
  async function copy() { if (address) await navigator.clipboard.writeText(address); }
  return <section className="bank-page"><motion.section className="bank-card" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
    <span className="bank-eyebrow">YOUR WALLET · RECEIVING ADDRESS</span><h1>Receive TON</h1>
    <p>Send funds directly to your connected on-chain address from your own wallet or exchange. Fairplay never takes custody of this transfer.</p>
    {!address ? <div className="bank-empty">Connect Tonkeeper, Telegram Wallet, or another TON Connect wallet to see your address.</div> : <>
      <div className="receive-balance"><small>On-chain wallet balance</small><strong>{balance ? Number(balance.ton).toFixed(4) : '—'} <i>TON</i></strong></div>
      <label className="bank-label">YOUR TON ADDRESS<div className="address-copy"><code>{address}</code><button onClick={copy}>Copy</button></div></label>
      <div className="bank-note">Use the TON network when sending. Jettons sent to this address remain in your wallet; they are not converted into a site balance.</div>
      {error && <div className="inline-alert">Balance lookup failed: {error}</div>}
    </>}
  </motion.section></section>;
}
