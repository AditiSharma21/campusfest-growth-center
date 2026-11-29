import React, { useMemo, useState } from 'react';
import { useStore, ID_FIELD, remoteEnabled } from './store.jsx';
import { Modal } from './ui.jsx';
import { normalizeWorkbook, TABLES, toIsoDateTime, toIsoDate } from './normalize.js';
import { DEFAULT_ASSUMPTIONS, fmtINR } from './engine.js';

const TABLE_LABEL = { daily: 'Daily Marketing', campaigns: 'Campaigns', targets: 'Targets', people: 'People', interactions: 'Interest and Engagement', registrations: 'Registrations', history: 'Registration History', checkins: 'Check-ins' };
const NUMERIC = new Set(['impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts', 'marketing_spend_inr', 'identified_external_people_goal', 'registration_goal', 'unique_external_visitors_goal', 'marketing_budget_inr']);

export default function Data({ ds, workspace }) {
  const [tab, setTab] = useState('tables');
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Data and settings</h1><p>Every table here feeds the dashboard and the copilot. Edits are saved in this browser{remoteEnabled ? ' (workspace also synced to Supabase)' : ''}; the original assignment data can be restored any time.</p></div>
        <div className="seg" role="group" aria-label="Section">
          {[['tables', 'Tables'], ['targets', 'Targets'], ['assumptions', 'Assumptions'], ['io', 'Import / export']].map(([k, l]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}
        </div>
      </div>
      <p className="note" style={{ marginBottom: 14 }}>Dataset: <b>{ds.meta.source}</b>{ds.meta.edited ? ' — edited in-app' : ' — unmodified original'}. Coverage {ds.meta.history_start} to {ds.meta.history_end}.</p>
      {tab === 'tables' && <Tables ds={ds} />}
      {tab === 'targets' && <Targets ds={ds} />}
      {tab === 'assumptions' && <Assumptions workspace={workspace} />}
      {tab === 'io' && <ImportExport ds={ds} workspace={workspace} />}
    </div>
  );
}

function Tables({ ds }) {
  const store = useStore();
  const [table, setTable] = useState('daily');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [edit, setEdit] = useState(null);
  const rows = ds[table] || [];
  const idf = ID_FIELD[table];
  const dupIds = useMemo(() => { const c = {}; rows.forEach((r) => { c[r[idf]] = (c[r[idf]] || 0) + 1; }); return c; }, [rows, idf]);
  const filtered = useMemo(() => (q ? rows.filter((r) => Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(q.toLowerCase()))) : rows), [rows, q]);
  const cols = rows[0] ? Object.keys(rows[0]).filter((k) => k !== 'source') : [];
  const pageRows = filtered.slice(page * 50, page * 50 + 50);
  const blank = () => Object.fromEntries(cols.map((c) => [c, NUMERIC.has(c) ? 0 : null]));
  return (
    <div className="panel">
      <header>
        <div className="row">
          <select className="input" style={{ width: 'auto' }} value={table} onChange={(e) => { setTable(e.target.value); setPage(0); setQ(''); }}>{Object.keys(TABLE_LABEL).map((k) => <option key={k} value={k}>{TABLE_LABEL[k]} ({(ds[k] || []).length})</option>)}</select>
          <input className="input" style={{ width: 220 }} placeholder="Search any column" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
          <span className="small muted">{filtered.length} rows · key <code>{idf}</code></span>
        </div>
        <button className="btn primary" onClick={() => setEdit({ row: blank(), isNew: true })}>Add row</button>
      </header>
      <div className="table-wrap" style={{ maxHeight: 520 }}>
        <table className="t">
          <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>
            {pageRows.map((r, i) => (
              <tr key={`${r[idf]}-${i}`} className="click" onClick={() => setEdit({ row: { ...r }, isNew: false })}>
                {cols.map((c) => <td key={c} className={typeof r[c] === 'number' ? 'r' : ''} style={{ whiteSpace: 'nowrap', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>{c === idf && dupIds[r[c]] > 1 ? <span title="Import duplicate: counted once">{String(r[c])} <span className="tag sim">dup ×{dupIds[r[c]]}</span></span> : String(r[c] ?? '')}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <button className="btn sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
        <span className="small muted">Page {page + 1} of {Math.max(1, Math.ceil(filtered.length / 50))}</span>
        <button className="btn sm" disabled={(page + 1) * 50 >= filtered.length} onClick={() => setPage(page + 1)}>Next</button>
      </div>
      {edit && <RowEditor table={table} cols={cols} idf={idf} edit={edit} onClose={() => setEdit(null)} onSave={(row) => { store.upsertRow(table, row); setEdit(null); }} onDelete={(id) => { store.deleteRow(table, id); setEdit(null); }} existingIds={dupIds} />}
    </div>
  );
}

function RowEditor({ table, cols, idf, edit, onClose, onSave, onDelete, existingIds }) {
  const [row, setRow] = useState(edit.row);
  const [err, setErr] = useState('');
  const spec = TABLES[table] || {};
  const save = () => {
    const out = { ...row };
    for (const c of cols) {
      if (NUMERIC.has(c)) { const n = Number(out[c]); if (!Number.isFinite(n)) { setErr(`${c} must be a number`); return; } out[c] = n; }
      if ((spec.datetimes || []).includes(c) && out[c]) out[c] = toIsoDateTime(out[c]);
      if ((spec.dates || []).includes(c) && out[c]) out[c] = toIsoDate(out[c]);
      if (out[c] === '') out[c] = null;
    }
    if (!out[idf]) { setErr(`${idf} is required`); return; }
    if (edit.isNew && existingIds[out[idf]]) { setErr(`${idf} ${out[idf]} already exists`); return; }
    onSave(out);
  };
  return (
    <Modal title={`${edit.isNew ? 'Add' : 'Edit'} ${TABLE_LABEL[table]} row`} onClose={onClose}>
      <p className="small muted">Dates: YYYY-MM-DD; timestamps: YYYY-MM-DDTHH:MM:SS (IST). Saving updates every metric that uses this row.</p>
      <div className="form-grid">
        {cols.map((c) => (
          <label className="field" key={c}><span>{c}{c === idf ? ' (key)' : ''}</span>
            <input className="input" value={row[c] ?? ''} disabled={!edit.isNew && c === idf} onChange={(e) => setRow({ ...row, [c]: e.target.value })} />
          </label>
        ))}
      </div>
      {err && <p className="small" style={{ color: 'var(--stop)', marginTop: 8 }}>{err}</p>}
      <div className="row" style={{ marginTop: 12, justifyContent: 'space-between' }}>
        <div className="row"><button className="btn primary" onClick={save}>Save row</button><button className="btn" onClick={onClose}>Cancel</button></div>
        {!edit.isNew && <button className="btn danger" onClick={() => window.confirm('Delete this row (all copies with this ID)?') && onDelete(row[idf])}>Delete row</button>}
      </div>
    </Modal>
  );
}

function Targets({ ds }) {
  const store = useStore();
  const [draft, setDraft] = useState({ effective_at: '', identified_external_people_goal: '', registration_goal: '', unique_external_visitors_goal: '', marketing_budget_inr: '', target_version: '' });
  const list = [...ds.targets].sort((a, b) => (a.effective_at < b.effective_at ? -1 : 1));
  return (
    <div className="panel">
      <header><div><h3>Target versions</h3><p>The version with the latest effective time at or before the snapshot applies. Adding a version changes goals, % to target, pacing and copilot answers from that date on.</p></div></header>
      <table className="t">
        <thead><tr><th>Effective</th><th>Version</th><th className="r">People goal</th><th className="r">Registration goal</th><th className="r">Visitor goal</th><th className="r">Budget</th><th /></tr></thead>
        <tbody>
          {list.map((t) => <tr key={t.effective_at}><td>{t.effective_at}</td><td>{t.target_version}</td><td className="r">{t.identified_external_people_goal}</td><td className="r">{t.registration_goal}</td><td className="r">{t.unique_external_visitors_goal}</td><td className="r">{fmtINR(t.marketing_budget_inr)}</td><td><button className="btn sm danger" onClick={() => window.confirm('Delete this target version?') && store.deleteRow('targets', t.effective_at)}>Delete</button></td></tr>)}
        </tbody>
      </table>
      <h3 style={{ margin: '14px 0 8px' }}>Add a version</h3>
      <div className="form-grid">
        <label className="field"><span>Effective at (YYYY-MM-DDTHH:MM)</span><input className="input" type="datetime-local" value={draft.effective_at} onChange={(e) => setDraft({ ...draft, effective_at: e.target.value })} /></label>
        <label className="field"><span>Version label</span><input className="input" value={draft.target_version} onChange={(e) => setDraft({ ...draft, target_version: e.target.value })} /></label>
        {['identified_external_people_goal', 'registration_goal', 'unique_external_visitors_goal', 'marketing_budget_inr'].map((k) => <label className="field" key={k}><span>{k.replaceAll('_', ' ')}</span><input className="input" type="number" value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} /></label>)}
      </div>
      <button className="btn primary" style={{ marginTop: 10 }} disabled={!draft.effective_at || !draft.target_version} onClick={() => { store.upsertRow('targets', { ...draft, effective_at: toIsoDateTime(draft.effective_at), identified_external_people_goal: Number(draft.identified_external_people_goal), registration_goal: Number(draft.registration_goal), unique_external_visitors_goal: Number(draft.unique_external_visitors_goal), marketing_budget_inr: Number(draft.marketing_budget_inr) }); setDraft({ ...draft, effective_at: '', target_version: '' }); }}>Add version</button>
    </div>
  );
}

function Assumptions({ workspace }) {
  const store = useStore();
  const a = workspace.assumptions;
  const [f, setF] = useState({ show_rate_confirmed: a.show_rate_confirmed, walk_ins: a.walk_ins, run_rate_window_days: a.run_rate_window_days, ...a.thresholds });
  const thKeys = Object.keys(DEFAULT_ASSUMPTIONS.thresholds);
  const save = () => {
    const num = (k) => Number(f[k]);
    store.setAssumptions({ show_rate_confirmed: num('show_rate_confirmed'), walk_ins: num('walk_ins'), run_rate_window_days: Math.max(1, Math.round(num('run_rate_window_days'))), thresholds: Object.fromEntries(thKeys.map((k) => [k, num(k)])) });
  };
  return (
    <div className="grid g2">
      <div className="panel">
        <header><div><h3>Projection assumptions</h3><p>Used only before the event, when show rate cannot be observed. Labelled as assumptions everywhere they appear.</p></div></header>
        <div className="form-grid">
          <label className="field"><span>Show rate of active registrants (0–1)</span><input className="input" type="number" step="0.01" value={f.show_rate_confirmed} onChange={(e) => setF({ ...f, show_rate_confirmed: e.target.value })} /></label>
          <label className="field"><span>Walk-ins</span><input className="input" type="number" value={f.walk_ins} onChange={(e) => setF({ ...f, walk_ins: e.target.value })} /></label>
          <label className="field"><span>Run-rate window (days)</span><input className="input" type="number" value={f.run_rate_window_days} onChange={(e) => setF({ ...f, run_rate_window_days: e.target.value })} /></label>
        </div>
        <p className="note">{a.show_rate_source}</p>
      </div>
      <div className="panel">
        <header><div><h3>Decision thresholds</h3><p>Drive Scale / Fix / Stop calls in the dashboard and the copilot.</p></div></header>
        <div className="form-grid">
          {thKeys.map((k) => <label className="field" key={k}><span>{k.replaceAll('_', ' ')}</span><input className="input" type="number" step="0.01" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>)}
        </div>
      </div>
      <div className="row"><button className="btn primary" onClick={save}>Save assumptions</button><button className="btn" onClick={() => setF({ ...DEFAULT_ASSUMPTIONS, ...DEFAULT_ASSUMPTIONS.thresholds })}>Restore defaults (then save)</button></div>
    </div>
  );
}

function download(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ImportExport({ ds, workspace }) {
  const store = useStore();
  const [msg, setMsg] = useState('');
  const [csvTable, setCsvTable] = useState('daily');
  const importXlsx = async (file) => {
    setMsg('Reading workbook…');
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await file.arrayBuffer());
      const { dataset, warnings } = normalizeWorkbook(wb, XLSX, `Imported: ${file.name}`);
      if (!dataset.people.length || !dataset.campaigns.length) { setMsg(`Import rejected: ${warnings.join(' ') || 'no People or Campaigns rows found.'}`); return; }
      store.replaceDataset(dataset, file.name);
      setMsg(`Imported ${file.name}. ${warnings.join(' ')} Rows: ${Object.entries(dataset).filter(([, v]) => Array.isArray(v)).map(([k, v]) => `${k} ${v.length}`).join(', ')}.`);
    } catch (e) { setMsg(`Import failed: ${e.message}`); }
  };
  const importCsv = async (file) => {
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await file.text(), { type: 'string' });
      const sheet = wb.SheetNames[0];
      const fake = { SheetNames: [TABLES[csvTable].aliases[0]], Sheets: { [TABLES[csvTable].aliases[0]]: wb.Sheets[sheet] } };
      const { dataset } = normalizeWorkbook(fake, XLSX, 'csv');
      const rows = dataset[csvTable];
      if (!rows.length) { setMsg('CSV had no rows.'); return; }
      store.replaceDataset({ ...ds, [csvTable]: rows, meta: { ...ds.meta, edited: true, source: `${ds.meta.source} + ${TABLE_LABEL[csvTable]} from ${file.name}` } }, `${TABLE_LABEL[csvTable]} replaced from ${file.name}`);
      setMsg(`Replaced ${TABLE_LABEL[csvTable]} with ${rows.length} rows from ${file.name}.`);
    } catch (e) { setMsg(`CSV import failed: ${e.message}`); }
  };
  const exportXlsx = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([{ event_name: ds.meta.event_name, history_start: ds.meta.history_start, history_end: ds.meta.history_end, event_starts_at: ds.meta.event_starts_at, event_ends_at: ds.meta.event_ends_at, timezone: ds.meta.timezone, currency: ds.meta.currency, fictional: ds.meta.fictional }]), 'Event');
    for (const k of ['targets', 'campaigns', 'daily', 'people', 'interactions', 'registrations', 'history', 'checkins']) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ds[k] || []), TABLE_LABEL[k]);
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    download('campusfest_current_data.xlsx', new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  };
  return (
    <div className="grid g2">
      <div className="panel">
        <h3>Import data</h3>
        <p className="small muted">Replace the whole dataset with a workbook using the assignment's sheet names (Event, Targets, Campaigns, Daily Marketing, People, Interest and Engagement, Registrations, Registration History, Check-ins), or replace one table from a CSV with the same columns.</p>
        <label className="field"><span>Workbook (.xlsx)</span><input type="file" accept=".xlsx,.xls" onChange={(e) => e.target.files[0] && importXlsx(e.target.files[0])} /></label>
        <div className="row" style={{ marginTop: 10 }}>
          <select className="input" style={{ width: 'auto' }} value={csvTable} onChange={(e) => setCsvTable(e.target.value)}>{Object.keys(TABLE_LABEL).map((k) => <option key={k} value={k}>{TABLE_LABEL[k]}</option>)}</select>
          <input type="file" accept=".csv" onChange={(e) => e.target.files[0] && importCsv(e.target.files[0])} />
        </div>
        {msg && <p className="callout" style={{ marginTop: 10 }} role="status">{msg}</p>}
      </div>
      <div className="panel">
        <h3>Export and backup</h3>
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn" onClick={exportXlsx}>Download current data (.xlsx)</button>
          <button className="btn" onClick={() => download('growth_workspace.json', new Blob([JSON.stringify(workspace, null, 2)], { type: 'application/json' }))}>Download workspace (.json)</button>
          <label className="btn">Restore workspace…<input type="file" accept=".json" hidden onChange={async (e) => { try { const ws = JSON.parse(await e.target.files[0].text()); if (!ws.tasks || !ws.campaignMgmt) throw new Error('not a workspace file'); store.importWorkspace(ws); setMsg('Workspace restored.'); } catch (err) { setMsg(`Restore failed: ${err.message}`); } }} /></label>
        </div>
        <h3 style={{ marginTop: 16 }}>Reset</h3>
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn danger" onClick={() => window.confirm('Restore the original assignment dataset? Your data edits will be discarded (tasks are kept).') && store.resetDataset()}>Restore original dataset</button>
          <button className="btn danger" onClick={() => window.confirm('Reset tasks, initiatives, budgets and assumptions to the seed?') && store.resetWorkspace()}>Reset workspace to seed</button>
        </div>
      </div>
    </div>
  );
}
