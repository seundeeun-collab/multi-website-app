import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { NavLink, Route, Routes, Link } from 'react-router-dom';
import { TonConnectUIProvider } from '@tonconnect/ui-react';
import { api } from './api.js';
import TonConnectButton from './components/TonConnectButton.jsx';
import ReserveBanner from './components/ReserveBanner.jsx';
import { useTonWalletBalance } from './hooks/useTonWallet.js';
import Home from './pages/Home.jsx';
import BetSlip from './pages/BetSlip.jsx';
import MyBets from './pages/MyBets.jsx';
import Wallet from './pages/Wallet.jsx';
import Admin from './pages/Admin.jsx';
import Settings from './pages/Settings.jsx';
import Deposit from './pages/Deposit.jsx';
import Withdraw from './pages/Withdraw.jsx';
import GameProvider from './pages/GameProvider.jsx';
const Swap = lazy(() => import('./pages/Swap.jsx'));
import { WalletSessionProvider, useWalletSession } from './hooks/useWalletSession.jsx';

function AppShell() {
  const [config, setConfig] = useState(null), [slip, setSlip] = useState([]);
  const wallet = useTonWalletBalance();
  const auth = useWalletSession();
  const refreshConfig = useCallback(async () => { try { setConfig(await api('/config')); } catch { setConfig({ bettingEnabled: false, disabledReason: 'Backend unavailable' }); } }, []);
  useEffect(() => { refreshConfig(); const id = setInterval(refreshConfig, 30000); return () => clearInterval(id); }, [refreshConfig]);
  return <div className="app-shell"><header className="topbar"><Link to="/" className="brand"><span className="brand-mark">&#9671;</span>FAIRPLAY<span className="brand-ton">TON</span></Link><nav><NavLink to="/">Markets</NavLink><NavLink to="/virtual-football">Virtual football</NavLink><NavLink to="/aviator">Aviator</NavLink><NavLink to="/my-bets">My bets</NavLink><NavLink to="/wallet">Wallet</NavLink><NavLink to="/swap">Swap</NavLink><NavLink to="/settings">Limits</NavLink><NavLink to="/deposit">Receive</NavLink><NavLink to="/withdraw">Send</NavLink><NavLink to="/bet-slip" className="nav-slip">Slip {slip.length}</NavLink></nav><div className="wallet-actions"><span className="network-label"><i />TON MAINNET</span><TonConnectButton /></div></header>
    <main><ReserveBanner config={config} />{auth?.error && <div className="inline-alert">{auth.error}</div>}{wallet.address && !auth?.signedIn && <div className="inline-alert">Disconnect and reconnect your wallet to sign in. Your wallet will ask you to confirm it is yours; this costs nothing.</div>}<Suspense fallback={<div className="page-loading">Loading workspace...</div>}><Routes>
      <Route path="/" element={<Home config={config} slip={slip} setSlip={setSlip} />} />
      <Route path="/bet-slip" element={<BetSlip config={config} slip={slip} setSlip={setSlip} wallet={wallet} />} />
      <Route path="/my-bets" element={<MyBets config={config} />} />
      <Route path="/virtual-football" element={<GameProvider game="virtualFootball" title="Virtual football" />} />
      <Route path="/aviator" element={<GameProvider game="aviator" title="Aviator" />} />
      <Route path="/wallet" element={<Wallet config={config} />} />
      <Route path="/swap" element={<Swap config={config} />} />
      <Route path="/deposit" element={<Deposit />} />
      <Route path="/withdraw" element={<Withdraw config={config} />} />
      <Route path="/admin" element={<Admin config={config} />} />
      <Route path="/settings" element={<Settings />} />
    </Routes></Suspense></main>
    <footer><span>FAIRPLAY &#183; TON NETWORK</span><span>18+ only &#183; Nigeria only &#183; Bet responsibly{config?.licence?.number ? <> &#183; {config.licence.operatorName}, licensed by {config.licence.authority} (No. {config.licence.number})</> : null}</span></footer>
  </div>;
}

export default function App() {
  return <TonConnectUIProvider manifestUrl={`${window.location.origin}/tonconnect-manifest.json`}><WalletSessionProvider><AppShell /></WalletSessionProvider></TonConnectUIProvider>;
}
