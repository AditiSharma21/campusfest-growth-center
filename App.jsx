import React, { useEffect, useMemo, useState } from 'react';
import { useStore, todayStr, remoteEnabled } from './store.jsx';
import { overview, campaignMetrics, recommendations, funnel } from './engine.js';
import { TimelineScrubber } from './ui.jsx';
import Copilot from './Copilot.jsx';
import Overview from './Overview.jsx';
import Campaigns from './Campaigns.jsx';
import Diagnose from './Diagnose.jsx';
import Execute from './Execute.jsx';
import Data from './Data.jsx';

const PAGES = [['overview', 'Overview'], ['campaigns', 'Campaigns'], ['diagnose', 'Diagnose'], ['execute', 'Execute & plan'], ['data', 'Data & settings']];
const ICON = {
  overview: <path d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z" />,
  campaigns: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" /></>,
  diagnose: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  execute: <path d="M4 6h16M4 12h10M4 18h7M17 15l2 2 4-4" />,
  data: <><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>,
};
const Icon = ({ k }) => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ICON[k]}</svg>;

export default function App() {
  const { dataset: ds, workspace, asOf, setAsOf, status } = useStore();
  const [page, setPage] = useState(() => (window.location.hash.slice(1) || 'overview'));
  const [copilotOpen, setCopilotOpen] = useState(() => window.innerWidth >= 1500);
  const [pendingPrompt, setPendingPrompt] = useState(null);
  const [selected, setSelected] = useState(null);
  const today = todayStr();

  useEffect(() => {
    const h = () => setPage(window.location.hash.slice(1) || 'overview');
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  const go = (p) => { window.location.hash = p; setPage(p); };

  const a = useMemo(() => {
    if (!ds || !workspace || !asOf) return null;
    return { overview: overview(ds, workspace, asOf), campaigns: campaignMetrics(ds, workspace, asOf), recs: recommendations(ds, workspace, asOf), funnel: funnel(ds, workspace, asOf) };
  }, [ds, workspace, asOf]);

  if (status.error && !ds) return <div className="empty"><h2>Could not start</h2><p>{status.error}</p></div>;
  if (status.loading || !a) return <div className="empty">Loading CampusFest data…</div>;

  const askCopilot = (q) => { setCopilotOpen(true); setPendingPrompt(q); };
  const openCampaign = (id) => { go('campaigns'); setSelected(id); };
  const props = { ds, workspace, asOf, a, go, askCopilot, openCampaign, today };

  const pageLabel = PAGES.find(([k]) => k === page)?.[1] || 'Overview';
  const saveText = status.error ? 'Save error — export a backup' : status.saving ? 'Saving…' : remoteEnabled ? `Synced · ${status.remote}` : 'All changes saved in this browser';
  return (
    <div className="app">
      <aside className="side">
        <div className="side-brand">
          <span className="logo" aria-hidden>C</span>
          <div><b>CampusFest</b><small>Growth Center</small></div>
        </div>
        <div className="side-user">
          <span className="avatar" aria-hidden>AS</span>
          <div><b>Aditi Sharma</b><small>Growth APM assignment</small></div>
        </div>
        <nav className="side-nav" aria-label="Sections">
          {PAGES.map(([k, l]) => (
            <button key={k} aria-current={page === k ? 'page' : undefined} onClick={() => go(k)}>
              <Icon k={k} /><span>{l}</span>
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <small>North star</small>
          <b>Verified arrivals</b>
          <p>Every person counted once. Every decision grounded in the data.</p>
          <span className={`save-dot ${status.error ? 'err' : status.saving ? 'busy' : ''}`}>{saveText}</span>
        </div>
      </aside>
      <div className="shell">
        <header className="topbar">
          <div className="crumbs"><span>CampusFest 2027 · Bengaluru</span><span aria-hidden>/</span><b>{pageLabel}</b></div>
          <div className="top-actions">
            <label className="asof-pick"><span>Data as of</span>
              <input type="date" min={ds.meta.history_start} max={ds.meta.history_end} value={asOf} onChange={(e) => e.target.value && setAsOf(e.target.value)} />
            </label>
            <button className="btn-copilot" onClick={() => setCopilotOpen((v) => !v)}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden><path d="M12 2l1.8 5.6L19.5 9l-5.7 1.5L12 16l-1.8-5.5L4.5 9l5.7-1.4z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></svg>
              {copilotOpen ? 'Hide copilot' : 'Growth copilot'}
            </button>
          </div>
        </header>
        <TimelineScrubber ds={ds} asOf={asOf} setAsOf={setAsOf} phase={a.overview.phase} />
        <div className={`body ${copilotOpen ? 'with-copilot' : ''}`} style={{ minHeight: 0 }}>
          <main className="main">
            {page === 'overview' && <Overview {...props} />}
            {page === 'campaigns' && <Campaigns {...props} selected={selected} setSelected={setSelected} />}
            {page === 'diagnose' && <Diagnose {...props} />}
            {page === 'execute' && <Execute {...props} />}
            {page === 'data' && <Data {...props} />}
          </main>
          {copilotOpen && <Copilot ds={ds} workspace={workspace} asOf={asOf} today={today} onClose={() => setCopilotOpen(false)} pendingPrompt={pendingPrompt} clearPending={() => setPendingPrompt(null)} />}
        </div>
      </div>
    </div>
  );
}
