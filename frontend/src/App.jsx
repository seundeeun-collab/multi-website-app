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
const Ide = lazy(() => import('./pages/Ide.jsx'));
const Bot = lazy(() => import('./pages/Bot.jsx'));
const Ai = lazy(() => import('./pages/Ai.jsx'));

function AppShell() {
  const [config, setConfig] = useState(null), [slip, setSlip] = useState([]);
  const wallet = useTonWalletBalance();
  const refreshConfig = useCallback(async () => { try { setConfig(await api('/config')); } catch { setConfig({ bettingEnabled: false, disabledReason: 'Backend unavailable' }); } }, []);
  useEffect(() => { refreshConfig(); const id = setInterval(refreshConfig, 30000); return () => clearInterval(id); }, [refreshConfig]);
  return <div className="app-shell"><header className="topbar"><Link to="/" className="brand"><span className="brand-mark">&#9671;</span>FAIRPLAY<span className="brand-ton">TON</span></Link><nav><NavLink to="/">Markets</NavLink><NavLink to="/virtual-football">Virtual football</NavLink><NavLink to="/aviator">Aviator</NavLink><NavLink to="/my-bets">My bets</NavLink><NavLink to="/wallet">Wallet</NavLink><NavLink to="/swap">Swap</NavLink><NavLink to="/ide">IDE</NavLink><NavLink to="/bot">Bot</NavLink><NavLink to="/ai">AI</NavLink><NavLink to="/deposit">Receive</NavLink><NavLink to="/withdraw">Send</NavLink><NavLink to="/bet-slip" className="nav-slip">Slip {slip.length}</NavLink></nav><div className="wallet-actions"><span className="network-label"><i />TON MAINNET</span><TonConnectButton /></div></header>
    <main><ReserveBanner config={config} /><Suspense fallback={<div className="page-loading">Loading workspace...</div>}><Routes>
      <Route path="/" element={<Home config={config} slip={slip} setSlip={setSlip} />} />
      <Route path="/bet-slip" element={<BetSlip config={config} slip={slip} setSlip={setSlip} wallet={wallet} />} />
      <Route path="/my-bets" element={<MyBets config={config} />} />
      <Route path="/virtual-football" element={<GameProvider game="virtualFootball" title="Virtual football" />} />
      <Route path="/aviator" element={<GameProvider game="aviator" title="Aviator" />} />
      <Route path="/wallet" element={<Wallet config={config} />} />
      <Route path="/swap" element={<Swap config={config} />} />
      <Route path="/deposit" element={<Deposit />} />
      <Route path="/withdraw" element={<Withdraw config={config} />} />
      <Route path="/ide" element={<Ide />} />
      <Route path="/bot" element={<Bot />} />
      <Route path="/ai" element={<Ai />} />
      <Route path="/admin" element={<Admin config={config} />} />
      <Route path="/settings" element={<Settings />} />
    </Routes></Suspense></main>
    <footer><span>FAIRPLAY &#183; TON NETWORK</span><span>For adults only &#183; Bet responsibly &#183; Gambling requires a license in your jurisdiction.</span></footer>
  </div>;
}

export default function App() {
  return <TonConnectUIProvider manifestUrl={`${window.location.origin}/tonconnect-manifest.json`}><AppShell /></TonConnectUIProvider>;
}
