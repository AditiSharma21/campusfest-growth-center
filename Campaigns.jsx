import React, { useMemo, useState } from 'react';
import { ResponsiveContainer, ScatterChart, Scatter, XAxis, YAxis, ZAxis, Tooltip, CartesianGrid, ReferenceLine, ComposedChart, Bar, Line, Cell } from 'recharts';
import { funnel, timeSeries, fmtINR, fmtNum, fmtPct, UNATTRIBUTED } from './engine.js';
import { DecisionBadge, Funnel, Modal } from './ui.jsx';
import { useStore } from './store.jsx';
import { shortDate } from './Overview.jsx';

const COLS = [
  { k: 'campaign_name', l: 'Campaign' },
  { k: 'status', l: 'Status' },
  { k: 'decision', l: 'Decision' },
  { k: 'spend_inr', l: 'Spend', f: fmtINR, r: true },
  { k: 'allocated_budget_inr', l: 'Allocated*', f: fmtINR, r: true },
  { k: 'identified_people', l: 'People', f: fmtNum, r: true },
  { k: 'registrations', l: 'Registered', f: fmtNum, r: true },
  { k: 'people_to_registration', l: 'Reg. rate', f: fmtPct, r: true },
  { k: 'visitors', l: 'Visitors', f: fmtNum, r: true },
  { k: 'show_rate', l: 'Show rate', f: fmtPct, r: true },
  { k: 'cost_per_registration', l: '₹ / reg.', f: fmtINR, r: true },
  { k: 'cost_per_visitor', l: '₹ / visitor', f: fmtINR, r: true },
  { k: 'optout_rate', l: 'Opt-out', f: fmtPct, r: true },
];
const DCOL = { Scale: '#18845a', Fix: '#a86a06', 'Stop / restructure': '#c23a4a', Keep: '#4e6378', Monitor: '#9196a8' };

export default function Campaigns({ ds, workspace, asOf, a, selected, setSelected, askCopilot }) {
  const [sort, setSort] = useState({ k: 'spend_inr', dir: -1 });
  const [adding, setAdding] = useState(false);
  const decisions = Object.fromEntries(a.recs.items.map((r) => [r.campaign_id, r]));
  const rows = useMemo(() => {
    const list = a.campaigns.map((r) => ({ ...r, decision: decisions[r.campaign_id]?.decision || (r.campaign_id === UNATTRIBUTED ? '—' : 'Monitor') }));
    return list.sort((x, y) => {
      if (x.campaign_id === UNATTRIBUTED) return 1;
      if (y.campaign_id === UNATTRIBUTED) return -1;
      const vx = x[sort.k]; const vy = y[sort.k];
      if (typeof vx === 'string' || typeof vy === 'string') return String(vx).localeCompare(String(vy)) * sort.dir;
      return ((vx ?? -Infinity) - (vy ?? -Infinity)) * sort.dir;
    });
  }, [a.campaigns, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const post = a.overview.phase !== 'pre-event';
  const scatter = rows.filter((r) => r.campaign_id !== UNATTRIBUTED && r.spend_inr > 0).map((r) => ({ name: r.campaign_name, x: post ? (r.show_rate ?? 0) * 100 : (r.people_to_registration ?? 0) * 100, y: post ? r.cost_per_visitor : r.cost_per_registration, z: r.spend_inr, d: r.decision, id: r.campaign_id }));
  const avg = a.recs.portfolio.cost_metric;

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Campaigns</h1><p>Performance by recorded acquisition source. Click a row to inspect, edit status/budget, log daily activity or create a task. *Allocated budgets are simulated management data; the source only has a total budget.</p></div>
        <button className="btn primary" onClick={() => setAdding(true)}>Add campaign</button>
      </div>
      <div className="panel">
        <div className="table-wrap">
          <table className="t">
            <thead><tr>{COLS.map((c) => <th key={c.k} className={`sortable ${c.r ? 'r' : ''}`} onClick={() => setSort((s) => ({ k: c.k, dir: s.k === c.k ? -s.dir : -1 }))}>{c.l}{sort.k === c.k ? (sort.dir < 0 ? ' ↓' : ' ↑') : ''}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.campaign_id} className={`click ${selected === r.campaign_id ? 'sel' : ''}`} onClick={() => setSelected(r.campaign_id)}>
                  {COLS.map((c) => (
                    <td key={c.k} className={c.r ? 'r' : ''}>
                      {c.k === 'decision' ? (r.decision === '—' ? '—' : <DecisionBadge d={r.decision} />) : c.k === 'status' ? <span className="tag">{r.status}</span> : c.f ? c.f(r[c.k]) : r[c.k]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note">{a.recs.basis}. Show rate = verified visitors / registrations. Reach, impressions and clicks are anonymous events and are kept out of people metrics.</p>
      </div>

      <div className="grid g2 mt">
        <div className="panel">
          <header><div><h3>{post ? 'Cost per visitor vs show rate' : 'Cost per registration vs registration rate'}</h3><p>Bubble size = spend. Top-left is where budget goes to die; bottom-right is where to scale. Dashed line = portfolio average.</p></div></header>
          <div style={{ height: 280 }}>
            <ResponsiveContainer>
              <ScatterChart margin={{ top: 10, right: 20, bottom: 10, left: 0 }}>
                <CartesianGrid stroke="#eef0f4" />
                <XAxis type="number" dataKey="x" name={post ? 'Show rate' : 'Reg. rate'} unit="%" tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                <YAxis type="number" dataKey="y" name="Cost" tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${v}`} />
                <ZAxis type="number" dataKey="z" range={[80, 900]} />
                {avg && <ReferenceLine y={avg} stroke="#646a7e" strokeDasharray="4 4" />}
                <Tooltip cursor={false} content={({ payload }) => payload?.[0] ? <div className="panel small"><b>{payload[0].payload.name}</b><br />{post ? 'Show' : 'Reg.'} rate {payload[0].payload.x.toFixed(1)}%<br />{fmtINR(payload[0].payload.y)} per {post ? 'visitor' : 'registration'}<br />Spend {fmtINR(payload[0].payload.z)}</div> : null} />
                <Scatter data={scatter} onClick={(p) => setSelected(p.id)}>
                  {scatter.map((s) => <Cell key={s.id} fill={DCOL[s.d] || '#7353c9'} fillOpacity={0.75} />)}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="panel">
          <header><div><h3>Decision rules in force</h3><p>Edit thresholds under Data → Assumptions; the table, alerts and copilot all use them.</p></div></header>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
            <li><b style={{ color: 'var(--stop)' }}>Stop / restructure</b>: cost ≥ {a.recs.thresholds.stop_cost_ratio}× portfolio average, or opt-outs ≥ {fmtPct(a.recs.thresholds.max_optout_rate, 0)}.</li>
            <li><b style={{ color: 'var(--scale)' }}>Scale</b>: cost ≤ {a.recs.thresholds.scale_cost_ratio}× average{post ? `, show rate ≥ ${fmtPct(a.recs.thresholds.scale_show_rate, 0)}` : ''}, opt-outs &lt; {fmtPct(a.recs.thresholds.warn_optout_rate, 0)}.</li>
            <li><b style={{ color: 'var(--fix)' }}>Fix</b>: cost &gt; {a.recs.thresholds.fix_cost_ratio}× average{post ? `, show rate < ${fmtPct(a.recs.thresholds.min_show_rate, 0)}` : ''}, or opt-outs ≥ {fmtPct(a.recs.thresholds.warn_optout_rate, 0)}.</li>
            <li><b>Monitor</b>: spend under {fmtINR(a.recs.thresholds.min_spend_for_decision)} and fewer than 50 registrations — not enough evidence.</li>
          </ul>
          <p className="note">Pre-event, show rate cannot be observed, so the rules switch to cost per registration and show the commitment signal (brochure downloads or questions), which predicted attendance in 2025 (74.7% vs 61.9% show).</p>
        </div>
      </div>

      {selected && <CampaignDrawer key={selected} id={selected} ds={ds} workspace={workspace} asOf={asOf} a={a} rec={decisions[selected]} onClose={() => setSelected(null)} askCopilot={askCopilot} />}
      {adding && <AddCampaign ds={ds} onClose={() => setAdding(false)} />}
    </div>
  );
}

function CampaignDrawer({ id, ds, workspace, asOf, a, rec, onClose, askCopilot }) {
  const store = useStore();
  const row = a.campaigns.find((r) => r.campaign_id === id);
  const f = useMemo(() => funnel(ds, workspace, asOf, id), [ds, workspace, asOf, id]);
  const ts = useMemo(() => timeSeries(ds, asOf, { campaignId: id, granularity: 'week' }), [ds, asOf, id]);
  const mgmt = workspace.campaignMgmt[id] || {};
  const [form, setForm] = useState({ status: mgmt.status || 'active', allocated_budget_inr: mgmt.allocated_budget_inr ?? '', owner_name: mgmt.owner_name || row?.owner_name || '', notes: mgmt.notes || '' });
  const [log, setLog] = useState({ activity_date: asOf, impressions: '', clicks: '', reported_reach: '', landing_page_sessions: '', registration_starts: '', marketing_spend_inr: '' });
  const [taskOpen, setTaskOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const isUnattr = id === UNATTRIBUTED;
  if (!row) return null;
  const saveMgmt = () => {
    store.updateCampaignMgmt(id, { ...form, allocated_budget_inr: form.allocated_budget_inr === '' ? null : Number(form.allocated_budget_inr) });
    setMsg('Campaign settings saved.');
  };
  const saveLog = () => {
    const c = ds.campaigns.find((x) => x.campaign_id === id);
    const num = (v) => (v === '' ? 0 : Number(v));
    const existing = ds.daily.find((d) => d.campaign_id === id && d.activity_date === log.activity_date && String(d.activity_id).startsWith('USR-'));
    const rowNew = {
      campaign_name: c?.campaign_name, owner_name: c?.owner_name, activity_date: log.activity_date,
      impressions: num(log.impressions), clicks: num(log.clicks), reported_reach: num(log.reported_reach), landing_page_sessions: num(log.landing_page_sessions), registration_starts: num(log.registration_starts), marketing_spend_inr: num(log.marketing_spend_inr),
      platform: 'manual entry (Growth Center)', activity_id: existing?.activity_id || `USR-${id}-${log.activity_date}-${Date.now().toString(36)}`, campaign_id: id, owner_id: c?.owner_id || null,
    };
    if (log.activity_date < ds.meta.history_start || log.activity_date > ds.meta.history_end) { setMsg(`Date must be within ${ds.meta.history_start} to ${ds.meta.history_end}.`); return; }
    store.upsertRow('daily', rowNew);
    setMsg(`Logged ${fmtINR(rowNew.marketing_spend_inr)} spend and activity for ${log.activity_date}. Analytics updated.`);
  };
  return (
    <Modal title={row.campaign_name} onClose={onClose} wide>
      <div className="row" style={{ marginBottom: 10 }}>
        {rec && <DecisionBadge d={rec.decision} />}
        <span className="tag">{row.channel || 'n/a'}</span>
        <span className="small muted">Owner {form.owner_name || '—'}</span>
      </div>
      {rec && (
        <div className="callout" style={{ marginBottom: 12 }}>
          <b>{rec.reason}</b>
          <ul className="small" style={{ margin: '6px 0', paddingLeft: 18 }}>{rec.evidence.map((e) => <li key={e}>{e}</li>)}{rec.bottleneck && <li>Bottleneck: <b>{rec.bottleneck.stage}</b> at {fmtPct(rec.bottleneck.value)} vs portfolio {fmtPct(rec.bottleneck.portfolio)}</li>}</ul>
          <div className="small">Suggested: {rec.suggested_action}</div>
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn sm primary" onClick={() => setTaskOpen(true)}>Create task from this</button>
            <button className="btn sm" onClick={() => askCopilot(`Diagnose ${row.campaign_name} (${id}) in depth: bottleneck, trend over time, and what to change. Propose a task if warranted.`)}>Ask copilot</button>
          </div>
        </div>
      )}
      <div className="grid g3" style={{ marginBottom: 12 }}>
        <div><div className="small muted">Spend</div><div className="num" style={{ fontSize: 20 }}>{fmtINR(row.spend_inr)}</div><div className="small muted">{row.allocated_budget_inr ? `${fmtPct(row.budget_used_pct, 0)} of ${fmtINR(row.allocated_budget_inr)}` : 'no allocation'}</div></div>
        <div><div className="small muted">Registered → visited</div><div className="num" style={{ fontSize: 20 }}>{fmtNum(row.registrations)} → {fmtNum(row.visitors)}</div><div className="small muted">show rate {fmtPct(row.show_rate)}</div></div>
        <div><div className="small muted">Cost per visitor</div><div className="num" style={{ fontSize: 20 }}>{fmtINR(row.cost_per_visitor)}</div><div className="small muted">{fmtINR(row.cost_per_registration)} per registration</div></div>
      </div>
      <h3 style={{ marginBottom: 6 }}>Funnel</h3>
      <Funnel data={f} />
      <h3 style={{ margin: '14px 0 6px' }}>Weekly trend</h3>
      <div style={{ height: 190 }}>
        <ResponsiveContainer>
          <ComposedChart data={ts} margin={{ top: 5, right: 0, bottom: 0, left: -10 }}>
            <CartesianGrid stroke="#eef0f4" vertical={false} />
            <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 10 }} />
            <YAxis yAxisId="l" tick={{ fontSize: 10 }} tickFormatter={(v) => `₹${v / 1000}k`} />
            <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 10 }} />
            <Tooltip labelFormatter={(d) => `Week of ${shortDate(d)}`} />
            <Bar yAxisId="l" dataKey="spend_inr" name="Spend ₹" fill="#c9c0ea" />
            <Line yAxisId="r" dataKey="registrations" name="Registrations" stroke="#1d1a33" dot={false} strokeWidth={2} />
            <Line yAxisId="r" dataKey="opt_outs" name="Opt-outs" stroke="#c23a4a" dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {!isUnattr && (
        <>
          <h3 style={{ margin: '16px 0 8px' }}>Manage</h3>
          <div className="form-grid">
            <label className="field"><span>Status</span><select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>{['planned', 'active', 'scaling', 'paused', 'stopped'].map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="field"><span>Allocated budget (₹, simulated)</span><input className="input" type="number" min="0" value={form.allocated_budget_inr} onChange={(e) => setForm({ ...form, allocated_budget_inr: e.target.value })} /></label>
            <label className="field"><span>Owner</span><select className="input" value={form.owner_name} onChange={(e) => setForm({ ...form, owner_name: e.target.value })}>{[...new Set([form.owner_name, ...workspace.team.map((m) => m.name)])].filter(Boolean).map((n) => <option key={n}>{n}</option>)}</select></label>
            <label className="field full"><span>Notes</span><textarea className="input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
          </div>
          <div className="row" style={{ marginTop: 8 }}><button className="btn primary" onClick={saveMgmt}>Save campaign</button></div>

          <h3 style={{ margin: '16px 0 4px' }}>Log daily activity</h3>
          <p className="small muted">Adds or updates a row in Daily Marketing (stored with your edits); every chart, rule and the copilot recompute from it. Use a negative spend for a vendor credit.</p>
          <div className="form-grid">
            <label className="field"><span>Date</span><input className="input" type="date" min={ds.meta.history_start} max={ds.meta.history_end} value={log.activity_date} onChange={(e) => setLog({ ...log, activity_date: e.target.value })} /></label>
            {['marketing_spend_inr', 'impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts'].map((k) => (
              <label className="field" key={k}><span>{k.replaceAll('_', ' ')}</span><input className="input" type="number" value={log[k]} onChange={(e) => setLog({ ...log, [k]: e.target.value })} /></label>
            ))}
          </div>
          <div className="row" style={{ marginTop: 8 }}><button className="btn" onClick={saveLog}>Save activity</button></div>
        </>
      )}
      {msg && <p className="callout" style={{ marginTop: 10 }} role="status">{msg}</p>}
      {taskOpen && <QuickTask campaignId={id} rec={rec} workspace={workspace} owner={form.owner_name} onClose={() => setTaskOpen(false)} done={(t) => { setTaskOpen(false); setMsg(`Created ${t.id}. Find it under Execute.`); }} />}
    </Modal>
  );
}

function QuickTask({ campaignId, rec, workspace, owner, onClose, done }) {
  const store = useStore();
  const due = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const [t, setT] = useState({ title: `${rec.decision === 'Scale' ? 'Scale' : rec.decision === 'Fix' ? 'Fix' : 'Restructure'} ${rec.campaign_name}: ${rec.suggested_action.split(';')[0]}`, description: `${rec.reason}\nEvidence: ${rec.evidence.join('; ')}`, owner: owner || 'Aditi Sharma', due_date: due, priority: rec.decision === 'Stop / restructure' ? 'P0' : 'P1', kpi: '' });
  return (
    <Modal title="Create task from recommendation" onClose={onClose}>
      <TaskFields t={t} setT={setT} workspace={workspace} />
      <div className="row" style={{ marginTop: 10 }}><button className="btn primary" onClick={() => done(store.addTask({ ...t, campaign_id: campaignId }))}>Create task</button><button className="btn" onClick={onClose}>Cancel</button></div>
    </Modal>
  );
}

export function TaskFields({ t, setT, workspace, ds }) {
  return (
    <div className="form-grid">
      <label className="field full"><span>Title</span><input className="input" value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} /></label>
      <label className="field full"><span>Description</span><textarea className="input" rows={3} value={t.description} onChange={(e) => setT({ ...t, description: e.target.value })} /></label>
      <label className="field"><span>Owner</span><select className="input" value={t.owner} onChange={(e) => setT({ ...t, owner: e.target.value })}>{[...new Set([t.owner, ...workspace.team.map((m) => m.name)])].filter(Boolean).map((n) => <option key={n}>{n}</option>)}</select></label>
      <label className="field"><span>Due date</span><input className="input" type="date" value={t.due_date || ''} onChange={(e) => setT({ ...t, due_date: e.target.value })} /></label>
      <label className="field"><span>Priority</span><select className="input" value={t.priority} onChange={(e) => setT({ ...t, priority: e.target.value })}>{['P0', 'P1', 'P2'].map((p) => <option key={p}>{p}</option>)}</select></label>
      {t.status !== undefined && <label className="field"><span>Status</span><select className="input" value={t.status} onChange={(e) => setT({ ...t, status: e.target.value })}>{['todo', 'in_progress', 'blocked', 'done'].map((p) => <option key={p}>{p}</option>)}</select></label>}
      {ds && <label className="field"><span>Campaign</span><select className="input" value={t.campaign_id || ''} onChange={(e) => setT({ ...t, campaign_id: e.target.value || null })}><option value="">—</option>{ds.campaigns.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select></label>}
      {ds && <label className="field"><span>Initiative</span><select className="input" value={t.initiative_id || ''} onChange={(e) => setT({ ...t, initiative_id: e.target.value || null })}><option value="">—</option>{workspace.initiatives.map((i) => <option key={i.id} value={i.id}>{i.id} {i.name}</option>)}</select></label>}
      <label className="field full"><span>KPI / definition of done</span><input className="input" value={t.kpi} onChange={(e) => setT({ ...t, kpi: e.target.value })} placeholder="e.g. Show rate ≥ 75% by event day" /></label>
    </div>
  );
}

function AddCampaign({ ds, onClose }) {
  const store = useStore();
  const nextId = `C${String(Math.max(0, ...ds.campaigns.map((c) => Number(String(c.campaign_id).replace(/\D/g, '')) || 0)) + 1).padStart(2, '0')}`;
  const [c, setC] = useState({ campaign_id: nextId, campaign_name: '', channel: '', target_audience: '', objective: '', owner_name: 'Aditi Sharma', allocated_budget_inr: 0 });
  return (
    <Modal title="Add campaign" onClose={onClose}>
      <div className="form-grid">
        <label className="field"><span>ID</span><input className="input" value={c.campaign_id} onChange={(e) => setC({ ...c, campaign_id: e.target.value })} /></label>
        <label className="field"><span>Name</span><input className="input" value={c.campaign_name} onChange={(e) => setC({ ...c, campaign_name: e.target.value })} /></label>
        <label className="field"><span>Channel</span><input className="input" value={c.channel} onChange={(e) => setC({ ...c, channel: e.target.value })} placeholder="e.g. squad_referrals" /></label>
        <label className="field"><span>Allocated budget ₹</span><input className="input" type="number" value={c.allocated_budget_inr} onChange={(e) => setC({ ...c, allocated_budget_inr: Number(e.target.value) })} /></label>
        <label className="field full"><span>Target audience</span><input className="input" value={c.target_audience} onChange={(e) => setC({ ...c, target_audience: e.target.value })} /></label>
        <label className="field full"><span>Objective</span><input className="input" value={c.objective} onChange={(e) => setC({ ...c, objective: e.target.value })} /></label>
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn primary" disabled={!c.campaign_name || ds.campaigns.some((x) => x.campaign_id === c.campaign_id)} onClick={() => { store.addCampaign(c); onClose(); }}>Add campaign</button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}
