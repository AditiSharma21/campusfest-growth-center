import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval';
import { seedWorkspace } from './seed.js';
import { clearCache } from './engine.js';
import datasetUrl from './campusfest_2025.json?url';

// Persistence model
//  - dataset  : the source tables (default = original assignment workbook). Stored in IndexedDB
//               only once the user edits or imports data; otherwise re-fetched from /data.
//  - workspace: management layer (campaign status/budgets, tasks, initiatives, assumptions,
//               activity log). Saved to IndexedDB on every change and, when configured, to a
//               Supabase table so the whole team shares one workspace.
const DATASET_KEY = 'cf-dataset-v1';
const WORKSPACE_KEY = 'cf-workspace-v1';
const UI_KEY = 'cf-ui-v1';
export const todayStr = () => new Date().toISOString().slice(0, 10);

const SUPABASE_URL = import.meta.env?.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env?.VITE_SUPABASE_ANON_KEY;
const WORKSPACE_ID = import.meta.env?.VITE_WORKSPACE_ID || 'campusfest-2027';
export const remoteEnabled = Boolean(SUPABASE_URL && SUPABASE_KEY);

async function remoteLoad() {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/growth_workspace?id=eq.${encodeURIComponent(WORKSPACE_ID)}&select=data,updated_at`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } });
  if (!r.ok) throw new Error(`Supabase load failed (${r.status})`);
  const rows = await r.json();
  return rows[0] || null;
}
async function remoteSave(data) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/growth_workspace`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ id: WORKSPACE_ID, data, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error(`Supabase save failed (${r.status})`);
}

const Ctx = createContext(null);

const ID_FIELD = { daily: 'activity_id', people: 'person_id', interactions: 'interaction_id', registrations: 'registration_id', history: 'history_id', checkins: 'event_id', campaigns: 'campaign_id', targets: 'effective_at' };
export { ID_FIELD };

export function StoreProvider({ children }) {
  const [dataset, setDataset] = useState(null);
  const [datasetDirty, setDatasetDirty] = useState(false);
  const [workspace, setWorkspace] = useState(null);
  const [asOf, setAsOfState] = useState(null);
  const [status, setStatus] = useState({ loading: true, error: null, saving: false, lastSaved: null, remote: remoteEnabled ? 'connecting' : 'off' });
  const saveTimer = useRef(null);
  const loaded = useRef(false);
  const wsRef = useRef(null);
  wsRef.current = workspace;

  // ------------------------------------------------ load
  useEffect(() => {
    (async () => {
      try {
        let ds = await idbGet(DATASET_KEY).catch(() => null);
        const fromIdb = Boolean(ds);
        if (!ds) {
          const r = await fetch(datasetUrl);
          if (!r.ok) throw new Error(`Could not load the default dataset (${r.status}).`);
          ds = await r.json();
        }
        let ws = await idbGet(WORKSPACE_KEY).catch(() => null);
        let remote = 'off';
        if (remoteEnabled) {
          try {
            const row = await remoteLoad();
            if (row?.data) ws = row.data;
            remote = 'synced';
          } catch (e) { remote = `error: ${e.message}`; }
        }
        if (!ws) ws = seedWorkspace(todayStr());
        const ui = (await idbGet(UI_KEY).catch(() => null)) || {};
        setDataset(ds);
        setDatasetDirty(fromIdb);
        setWorkspace(ws);
        setAsOfState(ui.asOf && ui.asOf >= ds.meta.history_start && ui.asOf <= ds.meta.history_end ? ui.asOf : ds.meta.history_end);
        setStatus((s) => ({ ...s, loading: false, remote }));
        loaded.current = true;
      } catch (e) {
        setStatus((s) => ({ ...s, loading: false, error: e.message }));
      }
    })();
  }, []);

  // ------------------------------------------------ save (debounced)
  useEffect(() => {
    if (!loaded.current || !workspace) return;
    clearTimeout(saveTimer.current);
    setStatus((s) => ({ ...s, saving: true }));
    saveTimer.current = setTimeout(async () => {
      try {
        await idbSet(WORKSPACE_KEY, workspace);
        let remote = status.remote;
        if (remoteEnabled) {
          try { await remoteSave(workspace); remote = 'synced'; } catch (e) { remote = `error: ${e.message}`; }
        }
        setStatus((s) => ({ ...s, saving: false, lastSaved: new Date().toISOString(), remote }));
      } catch (e) {
        setStatus((s) => ({ ...s, saving: false, error: `Save failed: ${e.message}` }));
      }
    }, 350);
    return () => clearTimeout(saveTimer.current);
  }, [workspace]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!loaded.current || !dataset || !datasetDirty) return;
    const t = setTimeout(() => { idbSet(DATASET_KEY, dataset).catch((e) => setStatus((s) => ({ ...s, error: `Dataset save failed: ${e.message}` }))); }, 500);
    return () => clearTimeout(t);
  }, [dataset, datasetDirty]);

  const setAsOf = useCallback((d) => { setAsOfState(d); idbSet(UI_KEY, { asOf: d }).catch(() => {}); }, []);

  // ------------------------------------------------ workspace mutations
  const log = (ws, action, actor = 'user') => ({ ...ws, activity: [{ at: new Date().toISOString(), actor, action }, ...(ws.activity || [])].slice(0, 300) });

  const updateWorkspace = useCallback((fn, action, actor) => {
    setWorkspace((ws) => { const next = fn(ws); return action ? log(next, action, actor) : next; });
  }, []);

  const api = useMemo(() => ({
    addTask(task, actor = 'user') {
      const ws0 = wsRef.current;
      const num = ws0.nextTaskNumber || ws0.tasks.length + 1;
      const id = `T-${String(num).padStart(3, '0')}`;
      const created = { status: 'todo', priority: 'P1', description: '', campaign_id: null, initiative_id: null, owner: 'Aditi Sharma', due_date: null, kpi: '', ...task, id, created_by: actor === 'ai-copilot' ? 'ai-copilot' : 'user', created_at: new Date().toISOString() };
      wsRef.current = { ...ws0, tasks: [created, ...ws0.tasks], nextTaskNumber: num + 1 };
      setWorkspace((ws) => log({ ...ws, tasks: [created, ...ws.tasks.filter((t) => t.id !== id)], nextTaskNumber: Math.max(ws.nextTaskNumber || 0, num + 1) }, `Created task ${id}: ${created.title}`, actor));
      return created;
    },
    updateTask(id, patch, actor = 'user') {
      const found = (wsRef.current?.tasks || []).some((t) => t.id === id);
      if (!found) return false;
      wsRef.current = { ...wsRef.current, tasks: wsRef.current.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) };
      setWorkspace((ws) => log({ ...ws, tasks: ws.tasks.map((t) => (t.id === id ? { ...t, ...patch, updated_at: new Date().toISOString() } : t)) }, `Updated task ${id}: ${Object.entries(patch).map(([k, v]) => `${k}=${v}`).join(', ')}`, actor));
      return true;
    },
    deleteTask(id) { updateWorkspace((ws) => ({ ...ws, tasks: ws.tasks.filter((t) => t.id !== id) }), `Deleted task ${id}`); },
    updateCampaignMgmt(campaignId, patch, actor = 'user') {
      updateWorkspace((ws) => ({ ...ws, campaignMgmt: { ...ws.campaignMgmt, [campaignId]: { ...(ws.campaignMgmt[campaignId] || {}), ...patch } } }), `Campaign ${campaignId}: ${Object.entries(patch).map(([k, v]) => `${k}=${v}`).join(', ')}`, actor);
    },
    updateInitiative(id, patch, actor = 'user') {
      updateWorkspace((ws) => ({ ...ws, initiatives: ws.initiatives.map((i) => (i.id === id ? { ...i, ...patch } : i)) }), `Initiative ${id}: ${Object.keys(patch).join(', ')} updated`, actor);
    },
    setAssumptions(patch) {
      updateWorkspace((ws) => ({ ...ws, assumptions: { ...ws.assumptions, ...patch, thresholds: { ...ws.assumptions.thresholds, ...(patch.thresholds || {}) } } }), 'Assumptions/thresholds updated');
    },
    logActivity(action, actor = 'user') { updateWorkspace((ws) => ws, action, actor); },
    // ---------------- dataset mutations (any source table)
    upsertRow(table, row, actor = 'user') {
      const idf = ID_FIELD[table];
      setDataset((ds) => {
        const rows = ds[table] || [];
        const exists = rows.some((r) => r[idf] === row[idf]);
        const next = exists ? rows.map((r) => (r[idf] === row[idf] ? { ...r, ...row } : r)) : [...rows, row];
        const nd = { ...ds, [table]: next, meta: { ...ds.meta, edited: true } };
        clearCache(ds);
        return nd;
      });
      setDatasetDirty(true);
      updateWorkspace((ws) => ws, `Data: ${table} row ${row[idf]} saved`, actor);
    },
    deleteRow(table, id) {
      const idf = ID_FIELD[table];
      setDataset((ds) => ({ ...ds, [table]: (ds[table] || []).filter((r) => r[idf] !== id), meta: { ...ds.meta, edited: true } }));
      setDatasetDirty(true);
      updateWorkspace((ws) => ws, `Data: ${table} row ${id} deleted`);
    },
    addCampaign(c) {
      setDataset((ds) => ({ ...ds, campaigns: [...ds.campaigns, { ...c, source: 'user', created_at: new Date().toISOString().slice(0, 19) }], meta: { ...ds.meta, edited: true } }));
      setDatasetDirty(true);
      updateWorkspace((ws) => ({ ...ws, campaignMgmt: { ...ws.campaignMgmt, [c.campaign_id]: { status: 'planned', allocated_budget_inr: c.allocated_budget_inr || 0, notes: '' } } }), `Added campaign ${c.campaign_id}: ${c.campaign_name}`);
    },
    replaceDataset(ds, label) {
      setDataset(ds);
      setDatasetDirty(true);
      setAsOfState(ds.meta.history_end);
      updateWorkspace((ws) => ws, `Dataset replaced: ${label}`);
    },
    async resetDataset() {
      await idbDel(DATASET_KEY);
      const r = await fetch(datasetUrl);
      const ds = await r.json();
      setDataset(ds);
      setDatasetDirty(false);
      setAsOfState(ds.meta.history_end);
      updateWorkspace((ws) => ws, 'Dataset reset to original assignment data');
    },
    resetWorkspace() { setWorkspace(seedWorkspace(todayStr())); },
    importWorkspace(ws) { setWorkspace(log(ws, 'Workspace imported from backup')); },
  }), [updateWorkspace]);

  const value = { dataset, workspace, asOf, setAsOf, status, datasetDirty, ...api };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useStore = () => useContext(Ctx);
