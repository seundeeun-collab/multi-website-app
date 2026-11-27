import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';

const catalog = {
  aviator: {
    eyebrow: 'CRASH GAME · PROVIDER INTEGRATION',
    description: 'A real-time crash game must be launched and settled by an authorized game provider. This site will not generate rounds, multipliers, or outcomes.',
    requirements: ['Licensed provider account and production credentials', 'Signed launch and settlement integration', 'Audited wallet and responsible-gambling controls'],
  },
  virtualFootball: {
    eyebrow: 'VIRTUAL SPORTS · PROVIDER INTEGRATION',
    description: 'Live virtual football needs a licensed event feed and verifiable settlement data. No fixtures or scores are generated locally.',
    requirements: ['Licensed virtual-sports provider and production credentials', 'Authenticated event feed and signed results', 'Audited wallet and responsible-gambling controls'],
  },
};

export default function GameProvider({ game, title }) {
  const [health, setHealth] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const spec = catalog[game];

  async function refresh() {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/providers', { cache: 'no-store' });
      if (!response.ok) throw new Error(`Status request failed (${response.status})`);
      const data = await response.json();
      setHealth(data[game] || null);
    } catch (reason) {
      setError(reason.message || 'Game provider status is unavailable.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { refresh(); }, [game]);

  const enabled = health?.status === 'CONNECTED';
  return <section className="provider-page">
    <motion.div className="provider-panel" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .35 }}>
      <div className="provider-heading">
        <div><span className="provider-eyebrow">{spec.eyebrow}</span><h1>{title}</h1><p>{spec.description}</p></div>
        <div className={`provider-status ${enabled ? 'ready' : ''}`}><i />{loading ? 'CHECKING' : error ? 'STATUS ERROR' : health?.status || 'UNAVAILABLE'}</div>
      </div>
      {error && <div className="provider-error" role="alert">{error}<button onClick={refresh}>Retry</button></div>}
      {!loading && !error && health?.status !== 'CONNECTED' && <div className="provider-blocked" role="status">
        <span className="provider-icon">◇</span>
        <h2>Real provider connection required</h2>
        <p>{health?.reason || 'This game is unavailable until a real production provider is integrated and verified.'}</p>
        {health?.missing?.length > 0 && <p className="provider-missing">Missing configuration: <code>{health.missing.join(', ')}</code></p>}
        {health?.status === 'CONFIGURED_UNVERIFIED' && <p className="provider-missing">Credentials are configured, but the connection has not passed production verification. Betting stays disabled.</p>}
        <button className="provider-retry" onClick={refresh}>Check provider status</button>
      </div>}
      {enabled && <div className="provider-blocked"><h2>Provider connected</h2><p>Provider status is available. Wagering still requires the platform escrow, funding, licensing, and wallet settlement checks to pass.</p></div>}
      <div className="provider-requirements"><h3>Production requirements</h3><ul>{spec.requirements.map(item => <li key={item}>{item}</li>)}</ul></div>
      <p className="provider-foot">No demo rounds, generated odds, pretend balances, or local outcome simulation are used on this page.</p>
    </motion.div>
  </section>;
}
