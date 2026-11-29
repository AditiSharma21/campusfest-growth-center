import React, { useEffect, useRef, useState } from 'react';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import { runAgentTurn, makeCallLLM } from './agent.js';
import { useStore } from './store.jsx';
import { Markdown } from './ui.jsx';
import { campaignName, fmtINR } from './engine.js';

const CHAT_KEY = 'cf-chat-v1';
const SETTINGS_KEY = 'cf-ai-settings-v1';
const SUGGESTIONS = [
  'Why did we miss the visitor goal? Separate evidence from assumptions.',
  'Which campaign should we cut, and where should that money go instead?',
  'On 15 March 2025, were we on track? What would you have changed that week?',
  'How many visitors came on both days, and what share of all visitors is that?',
  'Create a task for Arjun to cap Paid Social prospecting, due next Friday.',
  'What was the gender split of attendees?',
];
const TOOL_LABEL = { get_overview: 'overview', get_campaign_performance: 'campaign metrics', get_funnel: 'funnel', get_recommendations: 'decision rules', get_time_series: 'time series', compare_periods: 'period comparison', query_data: 'query', calculate: 'calculation', get_data_dictionary: 'data dictionary', get_data_quality: 'data quality', get_leading_indicators: 'leading indicators', list_tasks: 'tasks', list_initiatives: 'initiatives', propose_create_task: 'proposed task', propose_update_task: 'proposed task change', propose_update_campaign: 'proposed campaign change', propose_update_initiative: 'proposed initiative change' };

export default function Copilot({ ds, workspace, asOf, today, onClose, pendingPrompt, clearPending }) {
  const store = useStore();
  const [items, setItems] = useState([]); // display items
  const [api, setApi] = useState([]); // OpenAI-format history (no system)
  const [notes, setNotes] = useState([]); // confirmations to tell the model next turn
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(null);
  const [settings, setSettings] = useState({ provider: '', model: '', apiKey: '' });
  const [server, setServer] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const scroller = useRef(null);
  const ctxRef = useRef();
  ctxRef.current = { ds, workspace, asOf, today };

  useEffect(() => {
    (async () => {
      const saved = await idbGet(CHAT_KEY).catch(() => null);
      if (saved) { setItems(saved.items || []); setApi(saved.api || []); setNotes(saved.notes || []); }
      const s = await idbGet(SETTINGS_KEY).catch(() => null);
      if (s) setSettings(s);
      fetch('/api/chat').then((r) => r.json()).then(setServer).catch(() => setServer({ configured: [], error: true }));
    })();
  }, []);
  useEffect(() => { idbSet(CHAT_KEY, { items, api: api.slice(-80), notes }).catch(() => {}); }, [items, api, notes]);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }); }, [items, busy]);
  useEffect(() => { if (pendingPrompt && !busy) { send(pendingPrompt); clearPending(); } }, [pendingPrompt]); // eslint-disable-line react-hooks/exhaustive-deps

  const ready = server && (server.configured?.length > 0 || settings.apiKey);

  async function send(text) {
    const q = (text ?? input).trim();
    if (!q || busy) return;
    setInput('');
    setItems((x) => [...x, { role: 'user', text: q }]);
    if (!ready) { setItems((x) => [...x, { role: 'error', text: 'The AI copilot is not configured. Set GEMINI_API_KEY (free at aistudio.google.com) on the server, or paste a key in Copilot settings.' }]); return; }
    const userText = notes.length ? `[App note: ${notes.join(' ')}]\n\n${q}` : q;
    setNotes([]);
    setBusy({ step: 'Thinking' });
    try {
      const res = await runAgentTurn({
        history: api.slice(-60),
        userText,
        ctx: { ...ctxRef.current },
        callLLM: makeCallLLM(settings),
        onStep: (s) => s.type === 'tool_start' && setBusy({ step: `Checking ${TOOL_LABEL[s.name] || s.name}` }),
      });
      setApi(res.messages);
      setItems((x) => [...x, { role: 'assistant', text: res.finalText, trace: res.toolTrace.map((t) => ({ name: t.name, args: t.args, result: t.result })), proposals: res.proposals, asOf: ctxRef.current.asOf }]);
    } catch (e) {
      setItems((x) => [...x, { role: 'error', text: e.message }]);
    } finally { setBusy(null); }
  }

  function resolveProposal(itemIdx, pid, accept) {
    const item = items[itemIdx];
    const p = item.proposals.find((x) => x.id === pid);
    let outcome;
    if (accept) {
      if (p.kind === 'create_task') { const t = store.addTask(p.payload, 'ai-copilot'); outcome = `User CONFIRMED proposal ${pid}: task ${t.id} "${t.title}" was created.`; }
      if (p.kind === 'update_task') { const ok = store.updateTask(p.payload.task_id, p.payload.changes, 'ai-copilot'); outcome = ok ? `User CONFIRMED proposal ${pid}: task ${p.payload.task_id} updated.` : `Proposal ${pid} failed: task no longer exists.`; }
      if (p.kind === 'update_campaign') { const ch = { ...p.payload.changes }; if (ch.allocated_budget_inr !== undefined) ch.allocated_budget_inr = Number(ch.allocated_budget_inr); store.updateCampaignMgmt(p.payload.campaign_id, ch, 'ai-copilot'); outcome = `User CONFIRMED proposal ${pid}: campaign ${p.payload.campaign_id} updated.`; }
      if (p.kind === 'update_initiative') { store.updateInitiative(p.payload.initiative_id, p.payload.changes, 'ai-copilot'); outcome = `User CONFIRMED proposal ${pid}: initiative ${p.payload.initiative_id} updated.`; }
    } else outcome = `User REJECTED proposal ${pid}; nothing changed.`;
    setNotes((n) => [...n, outcome]);
    setItems((x) => x.map((it, i) => (i === itemIdx ? { ...it, proposals: it.proposals.map((q) => (q.id === pid ? { ...q, status: accept ? 'confirmed' : 'rejected', outcome } : q)) } : it)));
  }

  const saveSettings = (s) => { setSettings(s); idbSet(SETTINGS_KEY, s).catch(() => {}); };

  return (
    <aside className="copilot" aria-label="AI growth copilot">
      <div className="cp-head">
        <div><h2>Growth copilot</h2><div className="small muted">Answers from live app data as of {asOf}{server?.configured?.length && (settings.provider || server.default_provider) ? ` · ${settings.provider || server.default_provider}` : ''}</div></div>
        <div className="row">
          <button className="btn sm" onClick={() => setShowSettings((v) => !v)}>Settings</button>
          <button className="btn sm" onClick={() => { setItems([]); setApi([]); setNotes([]); }}>New chat</button>
          <button className="close" onClick={onClose} aria-label="Close copilot">×</button>
        </div>
      </div>
      <div className="cp-msgs" ref={scroller}>
        {showSettings && <Settings settings={settings} server={server} onSave={saveSettings} />}
        {!items.length && (
          <div>
            <p className="small muted">I read the same data as the dashboard (including your edits), calculate with tools, say when the data cannot answer, and propose tasks or changes for you to confirm.</p>
            {server && !ready && <p className="msg error">No AI key configured yet. Open Settings or set GEMINI_API_KEY on the server.</p>}
            <div className="suggest">{SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}</div>
          </div>
        )}
        {items.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === 'assistant' && m.trace?.length > 0 && (
              <div className="trace" aria-label="Data used">
                {m.trace.map((t, j) => (
                  <details key={j}>
                    <summary style={t.result?.error ? { color: 'var(--stop)' } : undefined}>{TOOL_LABEL[t.name] || t.name}{t.result?.error ? ' (error)' : ''}</summary>
                    <pre>{JSON.stringify({ args: t.args, result: t.result }, null, 1).slice(0, 4000)}</pre>
                  </details>
                ))}
              </div>
            )}
            {m.role === 'assistant' ? <Markdown text={m.text} /> : m.text}
            {m.proposals?.map((p) => <Proposal key={p.id} p={p} ds={ds} onResolve={(acc) => resolveProposal(i, p.id, acc)} />)}
          </div>
        ))}
        {busy && <div className="thinking"><span className="dot" />{busy.step}…</div>}
      </div>
      <div className="cp-input">
        <textarea aria-label="Ask the copilot" placeholder="Ask about performance, bottlenecks or what to do next" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <div className="row" style={{ justifyContent: 'space-between', marginTop: 6 }}>
          <span className="small faint">Enter to send · Shift+Enter for a new line</span>
          <button className="btn accent sm" disabled={!input.trim() || !!busy} onClick={() => send()}>Send</button>
        </div>
      </div>
    </aside>
  );
}

function Proposal({ p, ds, onResolve }) {
  const title = { create_task: 'Create task', update_task: `Update task ${p.payload.task_id}`, update_campaign: `Change campaign: ${p.payload.campaign_name}`, update_initiative: `Change initiative: ${p.payload.name}` }[p.kind];
  const rows = p.kind === 'create_task'
    ? [['Title', p.payload.title], ['Owner', p.payload.owner], ['Due', p.payload.due_date || '—'], ['Priority', p.payload.priority], ['Campaign', p.payload.campaign_id ? campaignName(ds, p.payload.campaign_id) : '—'], ['Initiative', p.payload.initiative_id || '—'], ['KPI', p.payload.kpi || '—'], ['Why', p.payload.description || '—']]
    : Object.entries(p.payload.changes).map(([k, v]) => [k, `${k === 'allocated_budget_inr' ? fmtINR(p.payload.before?.[k]) : p.payload.before?.[k] ?? '—'} → ${k === 'allocated_budget_inr' ? fmtINR(Number(v)) : v}`]);
  return (
    <div className="proposal">
      <div className="p-title">{title}</div>
      <dl>{rows.map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}</dl>
      {p.warnings?.map((w) => <div key={w} className="warn">⚠ {w}</div>)}
      {p.status === 'pending' ? (
        <div className="row" style={{ marginTop: 6 }}><button className="btn sm primary" onClick={() => onResolve(true)}>Confirm</button><button className="btn sm" onClick={() => onResolve(false)}>Reject</button></div>
      ) : <div className="small" style={{ marginTop: 4, color: p.status === 'confirmed' ? 'var(--scale)' : 'var(--muted)' }}>{p.status === 'confirmed' ? 'Confirmed and saved.' : 'Rejected. Nothing changed.'}</div>}
    </div>
  );
}

function Settings({ settings, server, onSave }) {
  const [s, setS] = useState(settings);
  return (
    <div className="panel" style={{ marginBottom: 8 }}>
      <h3>AI provider</h3>
      <p className="small muted">Server keys configured: {server?.configured?.length ? server.configured.join(', ') : 'none'}{server?.error ? ' (could not reach /api/chat)' : ''}. Default model: {server?.default_model || '—'}.</p>
      <div className="form-grid">
        <label className="field"><span>Provider</span><select className="input" value={s.provider} onChange={(e) => setS({ ...s, provider: e.target.value })}><option value="">Server default</option>{['gemini', 'groq', 'openai', 'openrouter'].map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className="field"><span>Model (blank = default)</span><input className="input" value={s.model} placeholder={server?.models?.[s.provider || server?.default_provider] || ''} onChange={(e) => setS({ ...s, model: e.target.value })} /></label>
        <label className="field full"><span>Your API key (only used if the server has none; stored in this browser and sent to this app's /api/chat)</span><input className="input" type="password" value={s.apiKey} onChange={(e) => setS({ ...s, apiKey: e.target.value })} /></label>
      </div>
      <button className="btn sm primary" style={{ marginTop: 8 }} onClick={() => onSave(s)}>Save settings</button>
    </div>
  );
}
