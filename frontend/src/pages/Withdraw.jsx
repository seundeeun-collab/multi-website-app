import { useState } from 'react';
import { Address, toNano } from '@ton/core';
import { useTonConnectUI } from '@tonconnect/ui-react';
import { motion } from 'framer-motion';
import { useTonWalletBalance } from '../hooks/useTonWallet.js';

export default function Withdraw({ config }) {
  const { address, balance } = useTonWalletBalance();
  const [tonConnectUI] = useTonConnectUI();
  const [recipient, setRecipient] = useState(''), [amount, setAmount] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [hash, setHash] = useState('');
  async function send() {
    setError(''); setHash('');
    if (!address || !tonConnectUI.wallet) return setError('Connect the wallet that will sign and send this transaction.');
    try {
      const destination = Address.parse(recipient.trim()).toString({ urlSafe: true, bounceable: true });
      if (!/^(0|[1-9]\d*)(\.\d{1,9})?$/.test(amount) || Number(amount) <= 0) throw new Error('Enter a valid TON amount with at most 9 decimal places.');
      const value = toNano(amount);
      if (value >= BigInt(balance?.nano || '0')) throw new Error('Amount must leave TON in the wallet for network fees.');
      setBusy(true);
      const result = await tonConnectUI.sendTransaction({ validUntil: Math.floor(Date.now() / 1000) + 300, network: config?.tonNetworkId || '-239', messages: [{ address: destination, amount: value.toString() }] });
      setHash(result?.boc || 'sent'); setAmount('');
    } catch (e) { setError(e.message || 'TON wallet rejected the transfer.'); }
    finally { setBusy(false); }
  }
  return <section className="bank-page"><motion.section className="bank-card" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }}>
    <span className="bank-eyebrow">TON CONNECT · SELF-CUSTODY</span><h1>Send TON</h1><p>Transfer TON directly from your connected wallet. Review and sign the transaction on your device.</p>
    <label className="bank-label">RECIPIENT ADDRESS<input autoComplete="off" value={recipient} onChange={e => setRecipient(e.target.value)} placeholder="UQ..."/></label>
    <label className="bank-label">AMOUNT<input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00"/><small>Available {balance ? Number(balance.ton).toFixed(4) : '—'} TON. Keep enough for network fees.</small></label>
    {error && <div className="inline-alert">{error}</div>}{hash && <div className="bank-success">Wallet accepted the transaction request. Confirm its final status in your wallet or a TON explorer.</div>}
    <button className="bank-primary" disabled={!address || busy || !recipient || !amount} onClick={send}>{busy ? 'Waiting for wallet approval…' : 'Review and send'}</button>
    <small className="bank-footnote">Jetton withdrawals require a token wallet transfer flow and are not enabled here yet. This form sends TON only.</small>
  </motion.section></section>;
}
