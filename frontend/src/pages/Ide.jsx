import { useEffect, useMemo, useState } from 'react';
import Editor from '@monaco-editor/react';
import { BrowserProvider, ContractFactory } from 'ethers';
import { AnimatePresence, motion } from 'framer-motion';
import { api, json } from '../api.js';

export default function Ide() {
  const [source, setSource] = useState(''), [compileState, setCompileState] = useState('idle');
  const [diagnostics, setDiagnostics] = useState('Load BettingEscrow.sol to begin.');
  const [artifact, setArtifact] = useState(null), [walletAddress, setWalletAddress] = useState(''), [deployment, setDeployment] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { fetch('/contracts/BettingEscrow.sol').then(r => { if (!r.ok) throw new Error(`Could not load contract source (${r.status}).`); return r.text(); }).then(setSource).catch(e => setError(e.message)); }, []);
  const lines = useMemo(() => source.split('\n').length, [source]);

  async function compile() {
    setError(''); setDeployment(''); setCompileState('compiling');
    try {
      const result = await api('/ide/compile', json({ source }));
      if (!result.success) { setArtifact(null); setDiagnostics(result.errors.join('\n') || 'Compilation failed.'); setCompileState('error'); return; }
      if (!result.contract?.bytecode) throw new Error('Compiler produced no BettingEscrow deployment bytecode.');
      setArtifact({ abi: result.contract.abi, evm: { bytecode: { object: result.contract.bytecode } } }); setDiagnostics(`Compilation succeeded with Solidity ${result.compilerVersion || '0.8.x'}.${result.warnings.length ? `\nCompiler warnings:\n${result.warnings.join('\n')}` : ''}`); setCompileState('success');
    } catch (e) { setArtifact(null); setDiagnostics(e.message || 'Solidity compiler failed.'); setCompileState('error'); }
  }

  async function deploy() {
    setError(''); setBusy(true); setDeployment('');
    try {
      if (!artifact) throw new Error('Compile the contract before deploying.');
      if (!window.ethereum) throw new Error('No EVM wallet provider found. Install or unlock MetaMask to deploy this Solidity contract. TON Connect does not deploy EVM contracts.');
      const provider = new BrowserProvider(window.ethereum);
      await provider.send('eth_requestAccounts', []);
      const signer = await provider.getSigner();
      const address = await signer.getAddress(); setWalletAddress(address);
      const factory = new ContractFactory(artifact.abi, artifact.evm.bytecode.object, signer);
      const contract = await factory.deploy();
      setDeployment(`Deployment submitted: ${contract.deploymentTransaction()?.hash || 'waiting for confirmation'}`);
      await contract.waitForDeployment();
      setDeployment(`BettingEscrow deployed at ${await contract.getAddress()} · ${contract.deploymentTransaction()?.hash}`);
    } catch (e) { setError(e.shortMessage || e.message || 'Deployment failed.'); }
    finally { setBusy(false); }
  }

  return <section className="ide-page">
    <header className="ide-toolbar"><div><span className="ide-lamp"/> FAIRPLAY <small>IDE</small></div><div className="ide-toolbar-actions"><span>{walletAddress ? `${walletAddress.slice(0, 6)}...${walletAddress.slice(-4)}` : 'EVM wallet not connected'}</span><button onClick={compile} disabled={!source || compileState === 'compiling'}>{compileState === 'compiling' ? 'Compiling...' : 'Compile'}</button><button onClick={deploy} disabled={!artifact || busy}>{busy ? 'Deploying...' : 'Deploy with wallet'}</button></div></header>
    <div className="ide-workspace"><aside className="ide-tree"><b>EXPLORER</b><div className="ide-folder">⌄ contracts</div><div className="ide-file active">◈ BettingEscrow.sol</div><div className="ide-chain-note">Solidity deploys to EVM chains. TON escrow uses Tolk and TON Connect; this panel does not deploy it.</div></aside>
      <div className="ide-main"><div className="ide-tab">BettingEscrow.sol <span>×</span></div><div className="ide-editor"><Editor height="100%" defaultLanguage="sol" language="sol" theme="vs-dark" value={source} onChange={value => { setSource(value || ''); setArtifact(null); setCompileState('idle'); }} options={{ minimap: { enabled: false }, fontSize: 13, automaticLayout: true, scrollBeyondLastLine: false, tabSize: 4, wordWrap: 'on' }}/></div>
        <div className="ide-terminal"><div className="ide-terminal-tabs"><b>TERMINAL</b><span>PROBLEMS {compileState === 'error' ? '1' : '0'}</span><span>OUTPUT</span></div><pre className={compileState === 'error' ? 'ide-error' : ''}>{diagnostics}</pre>{error && <div className="ide-error">{error}</div>}</div>
      </div><aside className="ide-deploy"><h3>Deploy &amp; run</h3><p>Compile, connect an EVM wallet, and deploy the compiled contract. Your wallet signs the transaction.</p><label>ENVIRONMENT<select><option>Injected Provider · EVM wallet</option></select></label><label>CONTRACT<select><option>BettingEscrow</option></select></label><button disabled={!artifact || busy} onClick={deploy}>{busy ? 'Waiting for chain...' : 'Deploy'}</button><AnimatePresence>{deployment && <motion.div className="ide-deployed" initial={{ opacity: 0, scale: .9 }} animate={{ opacity: 1, scale: 1 }}>{deployment}</motion.div>}</AnimatePresence><small>Source lines: {lines}</small></aside>
    </div>
  </section>;
}
