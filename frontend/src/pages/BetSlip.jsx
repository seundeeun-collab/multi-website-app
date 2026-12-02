import { useState } from 'react';
import { useTonBet } from '../hooks/useTonBet.js';
import { useWalletSession } from '../hooks/useWalletSession.jsx';
import { api, json } from '../api.js';

export default function BetSlip({ config, slip, setSlip, wallet }) {
  const [stake, setStake] = useState('0.2'), [adult, setAdult] = useState(false), [terms, setTerms] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const { placeBet } = useTonBet();
  const auth = useWalletSession();
  const confirmed = Boolean(auth?.me?.confirmedAgeAndTerms);
  async function submit() {
    if (!wallet.address) return setMessage('Connect the TON wallet that will sign and fund the wager.');
    if (!auth?.signedIn) return setMessage('Disconnect and reconnect your wallet to sign in first.');
    if (!config?.bettingEnabled) return setMessage(config?.disabledReason || 'Wagering is currently unavailable.');
    if (!confirmed && (!adult || !terms)) return setMessage('Tick both boxes to confirm you are 18+ and accept the terms.');
    setBusy(true); setMessage('');
    try {
      if (!confirmed) { await api('/account/attest', json({ over18: true, acceptTerms: true, termsVersion: config.termsVersion })); await auth.refreshMe(); }
      const done = [];
      for (const pick of slip) done.push(await placeBet({ game: pick.game, selection: pick.outcome, stakeTon: stake, config }));
      setSlip([]); setMessage(`${done.length} bet${done.length === 1 ? '' : 's'} placed and confirmed on-chain.`);
      auth.refreshMe();
    } catch (e) { setMessage(e.message); }
    finally { setBusy(false); }
  }
  return <section className="narrow-page"><div className="section-head"><div><small>SIGNED IN YOUR TON WALLET</small><h2>Bet slip</h2></div></div>
    {!slip.length ? <div className="empty-state"><b>Your slip is empty</b><span>Choose an outcome from an open market.</span></div> : <>
      <div className="slip-list">{slip.map((pick, i) => <article className="slip-row" key={pick.game.id}><div><b>{pick.game.awayTeam} @ {pick.game.homeTeam}</b><span>{pick.outcome.toUpperCase()} · {pick.price.toFixed(2)}</span></div><button onClick={() => setSlip(slip.filter((_, j) => j !== i))}>Remove</button></article>)}</div>
      <div className="slip-card"><label>STAKE PER PICK (TON)<input type="number" min="0.1" step="0.01" value={stake} onChange={e => setStake(e.target.value)} /></label><div className="slip-math"><span>{slip.length} separate bet(s)</span><b>Potential return per pick: {(Number(stake || 0) * (slip[0]?.price || 0)).toFixed(4)} TON</b></div><div className="slip-note">Your wallet sends each stake straight to the escrow contract and pays out winnings straight back to your wallet. We never hold your funds. Each bet adds 0.1 TON for network fees. You are responsible for your wallet, your balance and your bets.</div>
        {!confirmed && <><label className="adult-confirm"><input type="checkbox" checked={adult} onChange={e => setAdult(e.target.checked)} />I am 18 or older and in Nigeria.</label>
        <label className="adult-confirm"><input type="checkbox" checked={terms} onChange={e => setTerms(e.target.checked)} />I accept the terms ({config?.termsVersion}) and understand I control my own wallet and funds.</label></>}
        <button className="primary-action" disabled={busy || !config?.bettingEnabled} onClick={submit}>{busy ? 'Waiting for wallet and chain…' : 'Sign bets in TON wallet'}</button>
        {message && <div className="inline-alert">{message}</div>}
      </div>
    </>}
  </section>;
}
