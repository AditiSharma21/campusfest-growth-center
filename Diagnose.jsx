import React, { useMemo } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid } from 'recharts';
import { leadingIndicators, dataQuality, fmtNum, fmtPct, fmtINR, UNATTRIBUTED } from './engine.js';

const STAGES = [
  ['ctr', 'CTR'],
  ['click_to_session', 'Click → session'],
  ['session_to_start_anon', 'Session → form start'],
  ['people_to_registration', 'Person → registered'],
  ['confirm_rate', 'Registered → confirmed'],
  ['show_rate', 'Registered → visited'],
];
const SIGNAL_LABEL = { brochure_download: 'Downloaded brochure', event_question_submitted: 'Asked a question', nurture_email_opened: 'Opened nurture email', nurture_email_clicked: 'Clicked nurture email', opted_out: 'Opted out of messages' };

function heat(v, base) {
  if (v === null || v === undefined || !base) return {};
  const g = v / base - 1;
  if (g <= -0.15) return { background: '#fbe6e9', color: '#9b2433' };
  if (g <= -0.05) return { background: '#fbf0dc', color: '#7d4f04' };
  if (g >= 0.1) return { background: '#e3f4ec', color: '#11613f' };
  return {};
}

export default function Diagnose({ ds, asOf, a, askCopilot, openCampaign }) {
  const rows = a.campaigns.filter((r) => r.campaign_id !== UNATTRIBUTED);
  const port = a.recs.portfolio;
  const li = useMemo(() => leadingIndicators(ds, asOf), [ds, asOf]);
  const dq = useMemo(() => dataQuality(ds, asOf), [ds, asOf]);
  const statusData = rows.map((r) => ({ name: r.campaign_name.replace(' Partners', '').replace('Campus ', ''), confirmed: r.confirmed, interested: r.interested, waitlisted: r.waitlisted, cancelled: r.cancelled }));
  const post = a.overview.phase !== 'pre-event';

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Diagnose</h1><p>Where each campaign leaks relative to the portfolio, which signals predict attendance, and whether the attendance count itself can be trusted.</p></div>
        <button className="btn" onClick={() => askCopilot('Where is the biggest bottleneck in our funnel right now, and which campaign drives it? Separate evidence from assumptions.')}>Ask copilot for a diagnosis</button>
      </div>

      <div className="panel">
        <header><div><h3>Stage conversion by campaign</h3><p>Red = 15%+ below portfolio rate, amber = 5–15% below, green = 10%+ above. The first three stages are anonymous event ratios; the last three are people.</p></div></header>
        <div className="table-wrap">
          <table className="t heat">
            <thead><tr><th>Campaign</th>{STAGES.map(([k, l]) => <th key={k} className="r">{l}</th>)}<th className="r">Biggest leak</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const rec = a.recs.items.find((x) => x.campaign_id === r.campaign_id);
                return (
                  <tr key={r.campaign_id} className="click" onClick={() => openCampaign(r.campaign_id)}>
                    <td>{r.campaign_name}</td>
                    {STAGES.map(([k]) => <td key={k} className="cell" style={heat(r[k], port[k])}>{k === 'show_rate' && !post ? '—' : fmtPct(r[k])}</td>)}
                    <td className="r small">{rec?.bottleneck ? `${rec.bottleneck.stage} (${(rec.bottleneck.gap_pct * 100).toFixed(0)}%)` : '—'}</td>
                  </tr>
                );
              })}
              <tr><td><b>Portfolio</b></td>{STAGES.map(([k]) => <td key={k} className="cell"><b>{k === 'show_rate' && !post ? '—' : fmtPct(port[k])}</b></td>)}<td /></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid g2 mt">
        <div className="panel">
          <header><div><h3>Registration status mix (latest version)</h3><p>Cancelled and waitlisted registrants are lost attendance unless seats are released or re-confirmed.</p></div></header>
          <div style={{ height: 270 }}>
            <ResponsiveContainer>
              <BarChart data={statusData} layout="vertical" margin={{ left: 20, right: 10 }}>
                <CartesianGrid stroke="#eef0f4" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={110} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="confirmed" stackId="a" fill="#7353c9" />
                <Bar dataKey="interested" stackId="a" fill="#b7aee0" />
                <Bar dataKey="waitlisted" stackId="a" fill="#a86a06" />
                <Bar dataKey="cancelled" stackId="a" fill="#c23a4a" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="panel">
          <header><div><h3>Leading indicators of attendance</h3><p>{li.note}</p></div></header>
          <table className="t">
            <thead><tr><th>Signal before the event</th><th className="r">Registrants</th><th className="r">Show with</th><th className="r">Show without</th><th className="r">Lift</th></tr></thead>
            <tbody>
              {li.signals.map((s) => (
                <tr key={s.signal}>
                  <td>{SIGNAL_LABEL[s.signal]}</td>
                  <td className="r">{fmtNum(s.registrants_with_signal)} <span className="faint">({fmtPct(s.share_of_registrants, 0)})</span></td>
                  <td className="r">{fmtPct(s.show_rate_with)}</td>
                  <td className="r">{fmtPct(s.show_rate_without)}</td>
                  <td className="r" style={{ color: s.lift_pp > 5 ? 'var(--scale)' : 'var(--muted)', fontWeight: s.lift_pp > 5 ? 600 : 400 }}>{s.lift_pp === null ? '—' : `${s.lift_pp > 0 ? '+' : ''}${s.lift_pp.toFixed(1)} pp`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note">Use the strong signals as early-warning KPIs (e.g. brochure downloads per new registrant). Email opens show no lift, so open rate is not a useful target.</p>
        </div>
      </div>

      <div className="grid g2 mt">
        <div className="panel">
          <header><div><h3>Attendance audit</h3><p>What was excluded to get to verified unique external visitors.</p></div></header>
          <table className="t">
            <tbody>
              <tr><td>Check-in rows after removing import duplicates</td><td className="r">{fmtNum(dq.checkins.total_after_dedupe)}</td></tr>
              <tr><td>Duplicates removed (exact repeated event_id)</td><td className="r">{fmtNum(dq.duplicates_removed.checkins)}</td></tr>
              <tr><td>Denied</td><td className="r">{fmtNum(dq.checkins.denied)}</td></tr>
              <tr><td>Pending or unverified</td><td className="r">{fmtNum(dq.checkins.pending_or_unverified)}</td></tr>
              <tr><td>Internal, staff or test identities</td><td className="r">{fmtNum(dq.checkins.excluded_non_external)}</td></tr>
              <tr><td>Verified external admissions</td><td className="r">{fmtNum(a.overview.actuals.verified_external_admissions)}</td></tr>
              <tr><td><b>Unique verified external visitors</b></td><td className="r"><b>{fmtNum(a.overview.actuals.unique_verified_external_visitors)}</b></td></tr>
              <tr><td>…of which recorded only by manual check-in</td><td className="r">{fmtNum(a.overview.actuals.manual_only_visitors)}</td></tr>
            </tbody>
          </table>
        </div>
        <div className="panel">
          <header><div><h3>Source data hygiene</h3><p>Duplicates removed per table and ledger credits applied.</p></div></header>
          <table className="t">
            <tbody>
              {Object.entries(dq.duplicates_removed).map(([k, v]) => <tr key={k}><td>{k.replaceAll('_', ' ')}</td><td className="r">{v} duplicate{v === 1 ? '' : 's'} removed</td></tr>)}
              <tr><td>Person types</td><td className="r">{Object.entries(dq.person_types).map(([k, v]) => `${k} ${v}`).join(', ')}</td></tr>
              {dq.vendor_credit_rows.map((r) => <tr key={r.activity_id}><td>Vendor credit {r.activity_id} ({r.date})</td><td className="r">{fmtINR(r.amount)}</td></tr>)}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
