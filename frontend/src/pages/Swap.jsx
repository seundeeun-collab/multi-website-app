import { useCallback, useEffect, useMemo, useState } from 'react';
import { Address } from '@ton/core';
import { StonApiClient } from '@ston-fi/api';
import { Client, dexFactory } from '@ston-fi/sdk';
import { useTonConnectUI } from '@tonconnect/ui-react';
import { useTonWalletBalance } from '../hooks/useTonWallet.js';
import { validateSwapQuote } from '../lib/swapQuote.js';

const ston = new StonApiClient();
const tonClient = new Client({ endpoint: 'https://toncenter.com/api/v2/jsonRPC' });
const assetAddress = asset => asset.kind === 'Ton' ? 'ton' : asset.contractAddress;
const amountUnits = (value, decimals) => {
  if (!/^\d*(\.\d*)?$/.test(value) || !value || value === '.') throw new Error('Enter a valid amount.');
  const [whole = '0', fraction = ''] = value.split('.');
  if (fraction.length > decimals) throw new Error(`This token supports at most ${decimals} decimal places.`);
  return (BigInt(whole || '0') * (10n ** BigInt(decimals)) + BigInt((fraction + '0'.repeat(decimals)).slice(0, decimals) || '0')).toString();
};
const displayUnits = (value, decimals, places = 5) => {
  if (!value) return '0';
  const n = Number(value) / (10 ** decimals);
  return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: places }) : '—';
};
const getFriendly = address => Address.parse(address).toString({ urlSafe: true, bounceable: false });

export default function Swap({ config, compact = false }) {
  const { address } = useTonWalletBalance();
  const [tonConnectUI] = useTonConnectUI();
  const [assets, setAssets] = useState([]), [walletAssets, setWalletAssets] = useState([]);
  const [customAddress, setCustomAddress] = useState('');
  const [from, setFrom] = useState('ton'), [to, setTo] = useState('');
  const [amount, setAmount] = useState(''), [slippage, setSlippage] = useState('0.5');
  const [quote, setQuote] = useState(null), [quoteAt, setQuoteAt] = useState(0);
  const [loading, setLoading] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');

  useEffect(() => {
    let live = true;
    ston.getAssets().then(rows => {
      if (!live) return;
      const tradable = (rows || []).filter(a => (a.kind === 'Ton' || a.kind === 'Jetton') && !a.blacklisted && !a.deprecated);
      tradable.sort((a, b) => Number(b.priority) - Number(a.priority));
      setAssets(tradable);
      const ton = tradable.find(a => a.kind === 'Ton');
      const next = tradable.find(a => a.kind === 'Jetton');
      if (ton) setFrom(assetAddress(ton));
      if (next) setTo(assetAddress(next));
    }).catch(e => { if (live) setError(`STON.fi asset list unavailable: ${e.message}`); });
    return () => { live = false; };
  }, []);

  const refreshWalletAssets = useCallback(async () => {
    if (!address) { setWalletAssets([]); return; }
    try { setWalletAssets((await ston.getWalletAssets(getFriendly(address))) || []); }
    catch (e) { setError(`Could not load TON and Jetton balances: ${e.message}`); }
  }, [address]);
  useEffect(() => { refreshWalletAssets(); }, [refreshWalletAssets]);

  const sellAsset = useMemo(() => assets.find(a => assetAddress(a) === from), [assets, from]);
  const buyAsset = useMemo(() => assets.find(a => assetAddress(a) === to), [assets, to]);
  const sellBalance = useMemo(() => walletAssets.find(a => assetAddress(a) === from)?.balance || (sellAsset?.kind === 'Ton' ? null : '0'), [walletAssets, sellAsset, from]);

  async function addCustomJetton(target) {
    setError('');
    try {
      const normalized = getFriendly(customAddress.trim());
      const asset = await ston.getAsset(normalized);
      if (!asset || asset.kind !== 'Jetton' || asset.blacklisted || asset.deprecated) throw new Error('STON.fi does not list this as an active, supported Jetton.');
      setAssets(current => current.some(a => assetAddress(a) === assetAddress(asset)) ? current : [...current, asset]);
      if (target === 'from') setFrom(assetAddress(asset)); else setTo(assetAddress(asset));
      setQuote(null); setNotice(`${asset.symbol} added. A route is available only when STON.fi has a liquid market for the selected pair.`);
    } catch (e) { setError(e.message || 'Could not load this Jetton from STON.fi.'); }
  }

  const fetchQuote = useCallback(async () => {
    setError(''); setNotice(''); setQuote(null);
    if (!address) throw new Error('Connect your TON wallet to request a swap quote.');
    if (config?.tonNetwork !== 'mainnet') throw new Error('STON.fi quote and router metadata are mainnet only. Switch the app to TON mainnet to swap.');
    if (!sellAsset || !buyAsset || from === to) throw new Error('Choose two different supported assets.');
    if (!/^(0|[1-9]\d*)(\.\d+)?$/.test(amount) || Number(amount) <= 0) throw new Error('Enter an amount greater than zero.');
    const slip = Number(slippage);
    if (!Number.isFinite(slip) || slip < 0.1 || slip > 5) throw new Error('Slippage must be between 0.1% and 5%.');
    const offerUnits = amountUnits(amount, sellAsset.decimals);
    if (sellBalance !== null && BigInt(offerUnits) > BigInt(sellBalance)) throw new Error('Amount exceeds the connected wallet balance.');
    setLoading(true);
    try {
      const result = await ston.simulateSwap({ offerAddress: from, askAddress: to, offerUnits, slippageTolerance: String(slip / 100) });
      setQuote(validateSwapQuote(result)); setQuoteAt(Date.now());
    } finally { setLoading(false); }
  }, [address, amount, buyAsset, config?.tonNetwork, from, sellAsset, sellBalance, slippage, to]);

  async function submitSwap() {
    setError(''); setNotice(''); setBusy(true);
    try {
      if (!quote || Date.now() - quoteAt > 30_000) throw new Error('Quote expired. Refresh it before signing.');
      if (!tonConnectUI.wallet || !address) throw new Error('Reconnect your TON wallet before signing.');
      const routerInfo = quote.router;
      const contracts = dexFactory(routerInfo);
      const router = tonClient.open(contracts.Router.create(routerInfo.address));
      const userWalletAddress = getFriendly(address);
      const common = { userWalletAddress, offerAmount: quote.offerUnits, minAskAmount: quote.minAskUnits, queryId: BigInt(Date.now()) };
      let params;
      if (sellAsset.kind === 'Ton') {
        const proxyTon = contracts.pTON.create(routerInfo.ptonMasterAddress);
        params = await router.getSwapTonToJettonTxParams({ ...common, proxyTon, askJettonAddress: quote.askAddress });
      } else if (buyAsset.kind === 'Ton') {
        const proxyTon = contracts.pTON.create(routerInfo.ptonMasterAddress);
        params = await router.getSwapJettonToTonTxParams({ ...common, proxyTon, offerJettonAddress: quote.offerAddress });
      } else {
        params = await router.getSwapJettonToJettonTxParams({ ...common, offerJettonAddress: quote.offerAddress, askJettonAddress: quote.askAddress });
      }
      await tonConnectUI.sendTransaction({
        validUntil: Math.floor(Date.now() / 1000) + 300,
        network: '-239',
        messages: [{ address: params.to.toString(), amount: params.value.toString(), payload: params.body?.toBoc().toString('base64') }],
      });
      setQuote(null); setAmount(''); setNotice('Transaction sent to your wallet and signed. The on-chain swap may take a short time to settle; wallet balances will refresh.');
      setTimeout(refreshWalletAssets, 8000);
    } catch (e) { setError(e.message || 'Swap could not be prepared.'); }
    finally { setBusy(false); }
  }

  const chosenWalletAssets = walletAssets.filter(a => BigInt(a.balance || '0') > 0n).sort((a, b) => a.symbol.localeCompare(b.symbol));
  return <section className={`narrow-page ${compact ? 'swap-embedded' : ''}`}>
    <div className="section-head"><div><small>NON-CUSTODIAL · ON-CHAIN</small><h2>Swap assets</h2></div></div>
    <div className="wallet-card swap-card">
      <p>Swap TON and supported Jettons through STON.fi. Quotes and minimum receive amounts come from a fresh route simulation. Your wallet signs every transaction; this site never receives your tokens or private keys.</p>
      <label className="swap-label">YOU PAY
        <div className="swap-input-row"><input aria-label="Amount to swap" inputMode="decimal" value={amount} onChange={e => { setAmount(e.target.value); setQuote(null); }} placeholder="0.0"/><select aria-label="Asset to sell" value={from} onChange={e => { setFrom(e.target.value); setQuote(null); }}>{assets.map(a => <option key={assetAddress(a)} value={assetAddress(a)}>{a.symbol} · {a.displayName || a.symbol}</option>)}</select></div>
        <small>Available: {sellBalance === null ? '—' : `${displayUnits(sellBalance, sellAsset?.decimals || 9)} ${sellAsset?.symbol || ''}`}</small>
      </label>
      <div className="swap-arrow" aria-hidden="true">↓</div>
      <label className="swap-label">YOU RECEIVE
        <select className="swap-output-select" aria-label="Asset to buy" value={to} onChange={e => { setTo(e.target.value); setQuote(null); }}>{assets.map(a => <option key={assetAddress(a)} value={assetAddress(a)}>{a.symbol} · {a.displayName || a.symbol}</option>)}</select>
      </label>
      <label className="swap-label">MAX SLIPPAGE
        <select className="slippage-select" value={slippage} onChange={e => { setSlippage(e.target.value); setQuote(null); }}><option value="0.5">0.5%</option><option value="1">1%</option><option value="2">2%</option><option value="3">3%</option><option value="5">5%</option></select>
      </label>
      <div className="custom-jetton"><label className="swap-label" htmlFor="custom-jetton-address">ADD A JETTON BY CONTRACT ADDRESS</label><div><input id="custom-jetton-address" value={customAddress} onChange={e => setCustomAddress(e.target.value)} placeholder="TON Jetton master address" autoComplete="off"/><button type="button" className="secondary-action" disabled={!customAddress.trim()} onClick={() => addCustomJetton('from')}>Sell</button><button type="button" className="secondary-action" disabled={!customAddress.trim()} onClick={() => addCustomJetton('to')}>Buy</button></div><small>Token is verified against STON.fi asset metadata. A swap requires an active pool route.</small></div>
      {quote && <div className="swap-quote" aria-live="polite">
        <div><span>Estimated receive</span><b>{displayUnits(quote.askUnits, buyAsset.decimals)} {buyAsset.symbol}</b></div>
        <div><span>Minimum receive</span><b>{displayUnits(quote.minAskUnits, buyAsset.decimals)} {buyAsset.symbol}</b></div>
        <div><span>Rate</span><b>1 {sellAsset.symbol} ≈ {((Number(quote.askUnits) / 10 ** buyAsset.decimals) / Number(amount)).toPrecision(6)} {buyAsset.symbol}</b></div>
        <div><span>Protocol fee estimate</span><b>{displayUnits(quote.feeUnits, sellAsset.decimals)} {sellAsset.symbol}{quote.feePercent ? ` (${quote.feePercent})` : ''}</b></div>
        <small>Quote expires in 30 seconds. Network gas is paid separately in TON.</small>
      </div>}
      {error && <div className="inline-alert">{error}</div>}{notice && <div className="swap-success">{notice}</div>}
      {!address ? <div className="inline-alert">Connect your wallet to see your Jetton balances and swap.</div> : <div className="swap-actions"><button className="secondary-action" disabled={loading || busy || !assets.length} onClick={() => fetchQuote().catch(e => setError(e.message))}>{loading ? 'Finding route…' : quote ? 'Refresh quote' : 'Get swap quote'}</button><button className="primary-action" disabled={busy || !quote || Date.now() - quoteAt > 30_000} onClick={submitSwap}>{busy ? 'Waiting for wallet…' : 'Review and sign in wallet'}</button></div>}
      <div className="wallet-separator"/><div className="section-head asset-list-head"><div><small>CONNECTED WALLET</small><h3>TON and Jetton balances</h3></div><button className="secondary-action" onClick={refreshWalletAssets} disabled={!address}>Refresh</button></div>
      {!address ? <small className="muted">Connect your TON wallet to read balances.</small> : chosenWalletAssets.length ? <div className="token-balances">{chosenWalletAssets.map(a => <div key={a.contractAddress}><span>{a.symbol}</span><b>{displayUnits(a.balance, a.decimals)} {a.symbol}</b></div>)}</div> : <small className="muted">No Jetton balances found. TON balance is shown on your Wallet page.</small>}
    </div>
  </section>;
}
