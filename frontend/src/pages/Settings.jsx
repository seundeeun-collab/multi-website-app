import { useEffect, useState } from 'react';
import { api, json } from '../api.js';
import { useWalletSession } from '../hooks/useWalletSession.jsx';

const ton = nano => nano == null ? '—' : `${(Number(nano) / 1e9).toLocaleString(undefined, { maximumFractionDigits: 4 })} TON`;

export default function Settings() {
  const auth = useWalletSession();
  const me = auth?.me;
  const [data, setData] = useState(null), [limit, setLimit] = useState(''), [days, setDays] = useState(30), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { api('/settings').then(setData).catch(e => setMessage(e.message)); }, []);
  async function run(fn) { setBusy(true); setMessage(''); try { setMessage(await fn()); await auth.refreshMe(); } catch (e) { setMessage(e.message); } finally { setBusy(false); } }
  const saveLimit = () => run(async () => {
    const value = limit.trim() === '' ? null : Number(limit);
    if (value !== null && !(value > 0)) throw new Error('Enter a positive amount, or leave it empty to remove the limit.');
    const r = await api('/account/limit', json({ dailyStakeLimitTon: value }));
    return r.appliesNow ? 'Your new limit applies now.' : `Raising or removing a limit takes effect after ${data?.limitIncreaseDelayHours || 24} hours.`;
  });
  const exclude = () => run(async () => {
    if (!window.confirm(`Block this wallet from betting for ${days} day(s)? This cannot be undone early.`)) return '';
    const r = await api('/account/self-exclusion', json({ days }));
    return `Betting is blocked until ${new Date(r.selfExcludedUntil).toLocaleString()}.`;
  });
  return <section className="narrow-page"><div className="section-head"><div><small>RESPONSIBLE PLAY</small><h2>Limits</h2></div></div>
    {!auth?.signedIn ? <div className="empty-state">Connect your TON wallet to set limits.</div> : <>
      <div className="settings-card"><h3>Your activity</h3><p>Staked in the last 24 hours: <b>{ton(me?.staked24hNano)}</b></p><p>Staked in the last 30 days: <b>{ton(me?.staked30dNano)}</b></p>{me && me.kycStatus !== 'verified' && <p className="muted">Above {ton(me.kycThresholdNano)} in 30 days we must verify your identity before more bets.</p>}</div>
      <div className="settings-card"><h3>Daily stake limit</h3><p>Current: <b>{me?.dailyStakeLimitNano ? ton(me.dailyStakeLimitNano) : 'No limit'}</b>{me?.pendingLimitAt && <> · changing to {me.pendingDailyStakeLimitNano ? ton(me.pendingDailyStakeLimitNano) : 'no limit'} on {new Date(me.pendingLimitAt).toLocaleString()}</>}</p>
        <label>New limit in TON (leave empty for none)<input type="number" min="0.1" step="0.1" value={limit} onChange={e => setLimit(e.target.value)} /></label>
        <button className="secondary-action" disabled={busy} onClick={saveLimit}>Save limit</button><p className="muted">Lowering applies now. Raising or removing waits {data?.limitIncreaseDelayHours || 24} hours.</p></div>
      <div className="settings-card"><h3>Take a break</h3>{me?.selfExcluded ? <p>Betting is blocked until <b>{new Date(me.selfExcludedUntil).toLocaleString()}</b>.</p> : <>
        <label>Block betting for<select value={days} onChange={e => setDays(Number(e.target.value))}>{(data?.selfExclusionOptionsDays || [1, 7, 30, 90, 180, 365]).map(d => <option key={d} value={d}>{d} day{d === 1 ? '' : 's'}</option>)}</select></label>
        <button className="secondary-action" disabled={busy} onClick={exclude}>Start break</button></>}</div>
    </>}
    <div className="settings-card"><h3>Licence</h3>{data?.licence?.number ? <p>{data.licence.operatorName} is licensed by {data.licence.authority}, licence No. {data.licence.number}.</p> : <p className="muted">Licence details have not been configured yet.</p>}<p className="muted">18+ only. If gambling stops being fun, take a break above.</p></div>
    {message && <div className="inline-alert">{message}</div>}
  </section>;
}
