import React, { useMemo } from 'react';
import { ResponsiveContainer, ComposedChart, Line, Area, XAxis, YAxis, Tooltip, ReferenceLine, CartesianGrid, Bar, Legend } from 'recharts';
import { timeSeries, fmtINR, fmtNum, fmtPct } from './engine.js';
import { KpiCard, Funnel, DecisionBadge } from './ui.jsx';

const shortDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export default function Overview({ ds, workspace, asOf, a, go, openCampaign, askCopilot, today }) {
  const ov = a.overview;
  const t = ov.target;
  const pacing = useMemo(() => {
    const ts = timeSeries(ds, ds.meta.history_end, { granularity: 'day' });
    const evStart = (ds.meta.event_starts_at || '').slice(0, 10);
    const rr = ov.pacing.registration_run_rate_per_day;
    const nowReg = ov.actuals.external_registrants;
    return ts.map((r) => {
      const goal = (ds.targets || []).filter((x) => x.effective_at.slice(0, 10) <= r.date).slice(-1)[0]?.registration_goal ?? null;
      const proj = ov.phase === 'pre-event' && r.date > asOf && r.date <= evStart ? Math.round(nowReg + rr * ((new Date(`${r.date}T00:00:00Z`) - new Date(`${asOf}T00:00:00Z`)) / 86400000)) : null;
      return { date: r.date, registrations: r.date <= asOf ? r.cumulative_registrations : null, projected: r.date === asOf ? nowReg : proj, goal, spend: r.date <= asOf ? r.spend_inr : null };
    });
  }, [ds, asOf, ov]);
  const weekly = useMemo(() => timeSeries(ds, asOf, { granularity: 'week' }), [ds, asOf]);
  const recs = a.recs.items.filter((r) => r.decision !== 'Keep' && r.decision !== 'Monitor').slice(0, 5);
  const overdue = (workspace.tasks || []).filter((x) => x.status !== 'done' && x.due_date && x.due_date < today);
  const visPct = ov.vs_target.visitors_pct;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">{ov.event.name} history, replayed for the 2027 plan</div>
          <h1>Turn interest into verified arrivals</h1>
          <p>Targets in force: <b>{t?.version || 'none yet'}</b>{t && <> (effective {t.effective_at.slice(0, 10)})</>}{ov.next_target_change && <> · next revision {ov.next_target_change.effective_at.slice(0, 10)}</>}. Drag the timeline to replay the campaign without future leakage.</p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => askCopilot(ov.phase === 'pre-event' ? 'Are we on track to hit the visitor goal? What should we change this week?' : 'Why did we land where we did versus the visitor goal, and what should we change for next year?')}>Ask copilot to explain</button>
        </div>
      </div>

      <div className="grid g4">
        <KpiCard label="Unique verified visitors" value={ov.actuals.unique_verified_external_visitors} goal={t?.unique_external_visitors_goal ?? null} pct={visPct}
          foot={ov.phase === 'pre-event' ? <><span>Projected {fmtNum(ov.projection.projected_visitors)}</span><span className="tag sim" title={ov.projection.basis}>assumption-based</span></> : <><span>{fmtNum(ov.actuals.walk_in_visitors_unattributed)} walk-ins</span><span>{fmtNum(ov.actuals.multi_day_visitors)} came both days</span></>} />
        <KpiCard label="External registrants" value={ov.actuals.external_registrants} goal={t?.registration_goal ?? null} pct={ov.vs_target.registrations_pct}
          foot={<><span>{fmtNum(ov.actuals.registration_status.confirmed)} confirmed</span><span>{fmtNum(ov.actuals.registration_status.cancelled)} cancelled · {fmtNum(ov.actuals.registration_status.waitlisted)} waitlisted</span></>} />
        <KpiCard label="Identified external people" value={ov.actuals.identified_external_people} goal={t?.identified_external_people_goal ?? null} pct={ov.vs_target.identified_people_pct}
          foot={<span>{fmtPct(ov.rates.registration_rate_of_identified)} registered</span>} />
        <KpiCard label="Marketing spend (net)" value={ov.actuals.marketing_spend_inr} goal={t?.marketing_budget_inr ?? null} pct={ov.vs_target.budget_used_pct} format={fmtINR} invert
          foot={<><span>{fmtINR(ov.rates.cost_per_visitor)} per visitor</span><span>{fmtINR(ov.rates.cost_per_registrant)} per registrant</span></>} />
      </div>

      <div className="grid g-wide mt">
        <div className="panel">
          <header>
            <div><h3>Registration pacing</h3><p>Cumulative external registrants vs the registration goal in force each day{ov.phase === 'pre-event' ? '; dashed = straight-line projection at the last 14-day run rate' : ''}.</p></div>
            {ov.phase === 'pre-event' && <div className="small tnum" style={{ textAlign: 'right' }}>Run rate <b>{ov.pacing.registration_run_rate_per_day.toFixed(1)}</b>/day<br />Needed <b style={{ color: ov.pacing.required_run_rate_per_day > ov.pacing.registration_run_rate_per_day ? 'var(--stop)' : 'var(--scale)' }}>{ov.pacing.required_run_rate_per_day?.toFixed(1) ?? '—'}</b>/day</div>}
          </header>
          <div style={{ height: 250 }}>
            <ResponsiveContainer>
              <ComposedChart data={pacing} margin={{ top: 5, right: 10, bottom: 0, left: -10 }}>
                <CartesianGrid stroke="#eef0f4" vertical={false} />
                <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 11 }} minTickGap={40} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip labelFormatter={shortDate} formatter={(v, n) => [fmtNum(v), n]} />
                <Area type="monotone" dataKey="registrations" name="Registrants" stroke="#7353c9" fill="#eee8fb" strokeWidth={2} connectNulls={false} />
                <Line type="stepAfter" dataKey="goal" name="Registration goal" stroke="#a86a06" strokeDasharray="5 4" dot={false} strokeWidth={1.5} />
                <Line type="linear" dataKey="projected" name="Projection" stroke="#7353c9" strokeDasharray="3 3" dot={false} connectNulls />
                <ReferenceLine x={asOf} stroke="#1d1a33" strokeWidth={1} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          {ov.phase === 'pre-event' && <p className="note">{ov.projection.basis} Gap to visitor goal: <b>{fmtNum(ov.projection.projected_visitor_gap_to_goal)}</b>. Change the assumptions under Data → Assumptions.</p>}
        </div>

        <div className="panel">
          <header><div><h3>Needs a decision</h3><p>Rule-based Scale / Fix / Stop calls on {a.recs.basis.split(':')[0]} data.</p></div><button className="btn sm" onClick={() => go('campaigns')}>All campaigns</button></header>
          <ul className="attn">
            {recs.length === 0 && <li><span /><span className="muted">No campaign breaches a threshold at this date.</span><span /></li>}
            {recs.map((r) => (
              <li key={r.campaign_id}>
                <DecisionBadge d={r.decision} />
                <div><button className="btn sm" style={{ border: 0, padding: 0, fontWeight: 600, background: 'none' }} onClick={() => openCampaign(r.campaign_id)}>{r.campaign_name}</button><div className="why">{r.reason}</div></div>
                <button className="btn sm" onClick={() => askCopilot(`What should we do about ${r.campaign_name}? Show the evidence and propose a task if action is needed.`)}>Ask</button>
              </li>
            ))}
            {overdue.length > 0 && (
              <li>
                <span className="badge d-stop">Overdue</span>
                <div><b>{overdue.length} task{overdue.length > 1 ? 's' : ''} past due</b><div className="why">{overdue.slice(0, 2).map((x) => `${x.id} ${x.title}`).join(' · ')}</div></div>
                <button className="btn sm" onClick={() => go('execute')}>Open</button>
              </li>
            )}
          </ul>
        </div>
      </div>

      <div className="grid g2 mt">
        <div className="panel">
          <header><div><h3>Funnel</h3><p>All campaigns, as of the snapshot. Visitors exclude {fmtNum(ov.actuals.walk_in_visitors_unattributed)} unattributed walk-ins.</p></div></header>
          <Funnel data={a.funnel} />
        </div>
        <div className="panel">
          <header><div><h3>Weekly spend and registrations</h3><p>Net spend (vendor credits subtract) and new external registrations per week.</p></div></header>
          <div style={{ height: 270 }}>
            <ResponsiveContainer>
              <ComposedChart data={weekly} margin={{ top: 5, right: 0, bottom: 0, left: -6 }}>
                <CartesianGrid stroke="#eef0f4" vertical={false} />
                <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 11 }} minTickGap={20} />
                <YAxis yAxisId="l" tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${v / 1000}k`} />
                <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11 }} />
                <Tooltip labelFormatter={(d) => `Week of ${shortDate(d)}`} formatter={(v, n) => [n === 'Spend' ? fmtINR(v) : fmtNum(v), n]} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="l" dataKey="spend_inr" name="Spend" fill="#c9c0ea" radius={[3, 3, 0, 0]} />
                <Line yAxisId="r" dataKey="registrations" name="Registrations" stroke="#1d1a33" strokeWidth={2} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {ov.phase !== 'pre-event' && (
        <div className="grid g3 mt">
          <div className="panel"><h3>Show rate</h3><p className="num" style={{ fontSize: 26, margin: '6px 0 2px' }}>{fmtPct(ov.rates.show_rate_of_registrants)}</p><p className="small muted">{fmtNum(ov.actuals.visitors_with_registration)} of {fmtNum(ov.actuals.external_registrants)} registrants arrived ({fmtPct(ov.rates.show_rate_of_confirmed)} of confirmed). Benchmark: large free events ~76%.</p></div>
          <div className="panel"><h3>Attendance by day</h3>{Object.entries(ov.actuals.visitors_by_day).map(([d, v]) => <p key={d} className="row" style={{ justifyContent: 'space-between' }}><span>{shortDate(d)}</span><b className="tnum">{fmtNum(v)}</b></p>)}<p className="small muted">{fmtNum(ov.actuals.verified_external_admissions)} admissions → {fmtNum(ov.actuals.unique_verified_external_visitors)} unique people.</p></div>
          <div className="panel"><h3>Check-in hygiene</h3><p className="small">{fmtNum(ov.actuals.manual_only_visitors)} visitors were recorded only by manual check-in — a scanner-only count would miss them.</p><button className="btn sm" onClick={() => go('diagnose')}>See audit</button></div>
        </div>
      )}
      <p className="note">Data: {ds.meta.source}{ds.meta.edited ? ' (edited in-app)' : ''}. All records are synthetic. Snapshot rule: a date means the end of that day in IST; nothing recorded later is shown.</p>
    </div>
  );
}

export { shortDate };
