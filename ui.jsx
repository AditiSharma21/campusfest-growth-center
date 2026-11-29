import React, { useEffect, useMemo, useState } from 'react';
import { fmtNum, fmtPct, addDays, daysBetween, timeSeries } from './engine.js';

export function KpiCard({ label, value, goal, pct, foot, format = fmtNum, invert = false, tag }) {
  const p = pct === null || pct === undefined ? null : pct;
  let cls = '';
  if (p !== null) cls = invert ? (p > 1 ? 'bad' : p > 0.9 ? 'warn' : 'ok') : p >= 1 ? 'ok' : p >= 0.85 ? 'warn' : 'bad';
  return (
    <div className="panel kpi">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="k-label">{label}</span>
        {tag}
      </div>
      <span className="k-value">{format(value)}</span>
      {goal !== undefined && <span className="k-goal">{goal === null ? 'No target in force' : <>of {format(goal)} goal {p !== null && <b className="tnum" style={{ color: 'var(--ink)' }}>· {fmtPct(p)}</b>}</>}</span>}
      {p !== null && <div className={`bar ${cls}`} aria-hidden><i style={{ width: `${Math.min(p, 1) * 100}%` }} /></div>}
      {foot && <div className="k-foot">{foot}</div>}
    </div>
  );
}

const DCLASS = { Scale: 'd-scale', Fix: 'd-fix', 'Stop / restructure': 'd-stop', Keep: 'd-keep', Monitor: 'd-monitor' };
export const DecisionBadge = ({ d }) => <span className={`badge ${DCLASS[d] || 'd-monitor'}`}>{d}</span>;

export function Funnel({ data }) {
  const max = Math.max(...data.stages.map((s) => s.value), 1);
  const identMax = Math.max(...data.stages.filter((s) => s.layer === 'identified people').map((s) => s.value), 1);
  return (
    <div className="funnel">
      {data.stages.map((s, i) => (
        <React.Fragment key={s.key}>
          {(i === 0 || data.stages[i - 1].layer !== s.layer) && (
            <div className="f-layer">{s.layer === 'anonymous events' ? 'Anonymous platform events (not people)' : 'Identified people (distinct, external)'}</div>
          )}
          <div className="f-row">
            <span>{s.label}</span>
            <div className={`f-bar ${s.layer === 'anonymous events' ? 'anon' : 'ident'}`}>
              <i style={{ width: `${(s.value / (s.layer === 'anonymous events' ? max : identMax)) * 100}%` }} />
              <em>{fmtNum(s.value)}</em>
            </div>
            <span className="f-conv" title={s.note || ''}>
              {s.key === 'visitors' ? `${fmtPct(s.conversion_from_registered)} of reg.` : s.conversion_from_previous !== null ? fmtPct(s.conversion_from_previous) : '—'}
            </span>
          </div>
        </React.Fragment>
      ))}
    </div>
  );
}

export function TimelineScrubber({ ds, asOf, setAsOf, phase }) {
  const start = ds.meta.history_start;
  const end = ds.meta.history_end;
  const total = daysBetween(start, end);
  const idx = daysBetween(start, asOf);
  const weekly = useMemo(() => timeSeries(ds, end, { granularity: 'day' }), [ds, end]);
  const maxReg = Math.max(...weekly.map((r) => r.registrations), 1);
  const evStart = (ds.meta.event_starts_at || '').slice(0, 10);
  const evEnd = (ds.meta.event_ends_at || '').slice(0, 10);
  const targetChanges = (ds.targets || []).map((t) => t.effective_at.slice(0, 10)).filter((d) => d > start && d <= end);
  const x = (d) => `${(daysBetween(start, d) / total) * 100}%`;
  const marks = [
    { d: start, label: 'Start' },
    ...targetChanges.map((d) => ({ d, label: 'Targets revised' })),
    ...(evStart ? [{ d: addDays(evStart, -1), label: 'Eve of event' }] : []),
    { d: end, label: 'Final' },
  ];
  const label = new Date(`${asOf}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return (
    <div className="scrubber">
      <div className="scrubber-inner">
        <div className="asof">
          <span className="label">Data as of end of (bars = daily registrations, green = event)</span>
          <span className="date">{label}<span className="phase">{phase}</span></span>
        </div>
        <div className="track">
          <svg viewBox={`0 0 ${weekly.length} 38`} preserveAspectRatio="none" aria-hidden>
            {evStart && <rect x={daysBetween(start, evStart)} y="0" width={daysBetween(evStart, evEnd) + 1} height="38" fill="#18845a" opacity="0.18" />}
            {weekly.map((r, i) => {
              const h = (r.registrations / maxReg) * 34;
              const past = r.date <= asOf;
              return <rect key={r.date} x={i + 0.15} y={38 - h} width="0.7" height={h} fill={past ? '#7353c9' : '#d5d8e2'} />;
            })}
            {targetChanges.map((d) => <line key={d} x1={daysBetween(start, d)} x2={daysBetween(start, d)} y1="0" y2="38" stroke="#a86a06" strokeWidth="0.35" strokeDasharray="1 1" />)}
          </svg>
          <input type="range" min="0" max={total} value={idx} aria-label="Snapshot date" onChange={(e) => setAsOf(addDays(start, Number(e.target.value)))} />
          <div className="marks">
            {marks.map((m) => <button key={m.label + m.d} style={{ left: x(m.d) }} onClick={() => setAsOf(m.d)}>{m.label}</button>)}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <>
      <div className="drawer-bg" onClick={onClose} />
      <div className={wide ? 'drawer' : 'modal'} role="dialog" aria-label={title}>
        <button className="close" onClick={onClose} aria-label="Close">×</button>
        <h2 style={{ marginBottom: 12 }}>{title}</h2>
        {children}
      </div>
    </>
  );
}

export function useToast() {
  const [msg, setMsg] = useState(null);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 2600); return () => clearTimeout(t); }, [msg]);
  return [msg ? <div className="toast" role="status">{msg}</div> : null, setMsg];
}

// ----------------------------------------------------------- minimal, safe markdown renderer
function inline(text, keyBase) {
  const parts = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g;
  let last = 0; let m; let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**')) parts.push(<strong key={`${keyBase}-${k++}`}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('`')) parts.push(<code key={`${keyBase}-${k++}`}>{t.slice(1, -1)}</code>);
    else parts.push(<em key={`${keyBase}-${k++}`}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function Markdown({ text }) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0; let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1])) {
      const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(line); i += 2; const body = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { body.push(cells(lines[i])); i++; }
      out.push(<table key={key++}><thead><tr>{head.map((h, j) => <th key={j}>{inline(h, `h${j}`)}</th>)}</tr></thead><tbody>{body.map((r, a) => <tr key={a}>{r.map((c, b) => <td key={b}>{inline(c, `c${a}${b}`)}</td>)}</tr>)}</tbody></table>);
      continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]/.test(line);
      const items = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*([-*•]|\d+[.)])\s+/, '')); i++; }
      const L = ordered ? 'ol' : 'ul';
      out.push(<L key={key++}>{items.map((it, j) => <li key={j}>{inline(it, `l${j}`)}</li>)}</L>);
      continue;
    }
    if (/^#{1,4}\s+/.test(line)) { out.push(<h4 key={key++}>{inline(line.replace(/^#{1,4}\s+/, ''), 'h')}</h4>); i++; continue; }
    if (!line.trim()) { i++; continue; }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^\s*([-*•]|\d+[.)])\s+/.test(lines[i]) && !/^#{1,4}\s+/.test(lines[i]) && !/^\s*\|.*\|\s*$/.test(lines[i])) { para.push(lines[i]); i++; }
    out.push(<p key={key++}>{inline(para.join(' '), `p${key}`)}</p>);
  }
  return <div className="md">{out}</div>;
}
