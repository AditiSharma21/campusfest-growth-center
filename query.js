// Generic, read-only query layer over the deduplicated, as-of-filtered tables.
// Lets the AI copilot answer questions nobody anticipated ("how many manual check-ins on day 2?",
// "which owner has the most overdue tasks?") without hardcoded answers.
import { prepare, EOD, latestStatuses, campaignName } from './engine.js';

export const QUERY_TABLES = {
  people: { time: 'first_seen_at', desc: 'One row per identity. person_type: external|internal|staff|test. first_touch_source: campaign|walk_in|internal_registration|event_access. Enriched: has_registration, is_verified_visitor.' },
  interactions: { time: 'occurred_at', desc: 'Identified engagement actions. event_type: page_visit, brochure_download, registration_start, event_question_submitted, nurture_email_sent, nurture_email_opened, nurture_email_clicked, opted_out. Enriched: person_type.' },
  registrations: { time: 'registered_at', desc: 'One row per registration (one per person). Enriched: person_type, latest_status (as of the snapshot date), visited (verified visit as of snapshot).' },
  registration_history: { time: 'effective_at', desc: 'Full-state status versions (interested, confirmed, cancelled, waitlisted). Use registrations.latest_status for the current state.' },
  checkins: { time: 'occurred_at', desc: 'Admission observations. result: admitted|denied|pending; verification: verified|unverified; source: scanner|manual. Enriched: person_type, counts_as_attendance (admitted+verified+external).' },
  daily_marketing: { time: 'activity_date', desc: 'Anonymous daily campaign aggregates: impressions, clicks, reported_reach, landing_page_sessions, registration_starts, marketing_spend_inr (net; negatives are vendor credits), platform.' },
  campaigns: { time: null, desc: 'Campaign definitions plus management fields (status, allocated_budget_inr, notes).' },
  targets: { time: 'effective_at', desc: 'Dated target versions: identified_external_people_goal, registration_goal, unique_external_visitors_goal, marketing_budget_inr.' },
  tasks: { time: null, desc: 'Execution tasks: id, title, campaign_id, initiative_id, owner, due_date, status (todo|in_progress|blocked|done), priority (P0|P1|P2), created_by.' },
  initiatives: { time: null, desc: 'The ranked 2026 growth bets with budget, expected visitors, KPIs and thresholds.' },
};

function tableRows(ds, workspace, table, asOf) {
  const p = prepare(ds);
  const eod = EOD(asOf);
  const inTime = (v) => !v || v <= eod;
  switch (table) {
    case 'people': {
      const regPeople = new Set(p.registrations.filter((r) => r.registered_at <= eod).map((r) => r.person_id));
      const vis = new Set(p.checkins.filter((c) => c.occurred_at <= eod && c.result === 'admitted' && c.verification === 'verified').map((c) => c.person_id));
      return p.people.filter((r) => inTime(r.first_seen_at)).map((r) => ({ ...r, has_registration: regPeople.has(r.person_id), is_verified_visitor: r.person_type === 'external' && vis.has(r.person_id) }));
    }
    case 'interactions':
      return p.interactions.filter((r) => inTime(r.occurred_at)).map((r) => ({ ...r, detail: undefined, person_type: p.personById.get(r.person_id)?.person_type || null }));
    case 'registrations': {
      const st = latestStatuses(ds, asOf);
      const vis = new Set(p.checkins.filter((c) => c.occurred_at <= eod && c.result === 'admitted' && c.verification === 'verified').map((c) => c.person_id));
      return p.registrations.filter((r) => inTime(r.registered_at)).map((r) => ({ ...r, person_type: p.personById.get(r.person_id)?.person_type || null, latest_status: st.get(r.registration_id)?.status || null, visited: vis.has(r.person_id) }));
    }
    case 'registration_history':
      return p.history.filter((r) => inTime(r.effective_at));
    case 'checkins':
      return p.checkins.filter((r) => inTime(r.occurred_at)).map((r) => {
        const pt = p.personById.get(r.person_id)?.person_type || null;
        return { ...r, person_type: pt, campaign_name: r.campaign_name || 'Unattributed', counts_as_attendance: r.result === 'admitted' && r.verification === 'verified' && pt === 'external' };
      });
    case 'daily_marketing':
      return p.daily.filter((r) => !r.activity_date || r.activity_date <= asOf);
    case 'campaigns':
      return (ds.campaigns || []).map((c) => ({ ...c, ...(workspace?.campaignMgmt?.[c.campaign_id] || {}) }));
    case 'targets':
      return (ds.targets || []).filter((t) => inTime(t.effective_at));
    case 'tasks':
      return (workspace?.tasks || []).map((t) => ({ ...t, campaign_name: t.campaign_id ? campaignName(ds, t.campaign_id) : null }));
    case 'initiatives':
      return workspace?.initiatives || [];
    default:
      throw new Error(`Unknown table "${table}". Valid tables: ${Object.keys(QUERY_TABLES).join(', ')}`);
  }
}

function getField(row, field) {
  // Support derived date buckets: "occurred_at:date", "occurred_at:week", "occurred_at:month", "occurred_at:hour".
  const [f, part] = String(field).split(':');
  const v = row[f];
  if (!part || v === null || v === undefined) return v;
  const s = String(v);
  if (part === 'date') return s.slice(0, 10);
  if (part === 'month') return s.slice(0, 7);
  if (part === 'hour') return s.slice(11, 13);
  if (part === 'week') {
    const d = new Date(`${s.slice(0, 10)}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return `week of ${d.toISOString().slice(0, 10)}`;
  }
  return v;
}

function matches(row, f) {
  const v = getField(row, f.field);
  const val = f.value;
  const cmp = (a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b)));
  switch (f.op || 'eq') {
    case 'eq': return v === val || String(v) === String(val);
    case 'neq': return !(v === val || String(v) === String(val));
    case 'in': return Array.isArray(val) && val.map(String).includes(String(v));
    case 'nin': return Array.isArray(val) && !val.map(String).includes(String(v));
    case 'gt': return v !== null && v !== undefined && cmp(v, val) > 0;
    case 'gte': return v !== null && v !== undefined && cmp(v, val) >= 0;
    case 'lt': return v !== null && v !== undefined && cmp(v, val) < 0;
    case 'lte': return v !== null && v !== undefined && cmp(v, val) <= 0;
    case 'contains': return v !== null && v !== undefined && String(v).toLowerCase().includes(String(val).toLowerCase());
    case 'is_null': return v === null || v === undefined || v === '';
    case 'not_null': return !(v === null || v === undefined || v === '');
    default: throw new Error(`Unknown operator "${f.op}". Use eq, neq, in, nin, gt, gte, lt, lte, contains, is_null, not_null.`);
  }
}

/**
 * runQuery({table, filters, group_by, aggregate, field, sort, limit, fields}, ctx)
 * aggregate: count | count_distinct | sum | avg | min | max | rows
 */
export function runQuery(args, { ds, workspace, asOf }) {
  const { table, filters = [], group_by = null, aggregate = 'count', field = null, sort = 'desc', limit = 50, fields = null } = args || {};
  if (!QUERY_TABLES[table]) throw new Error(`Unknown table "${table}". Valid tables: ${Object.keys(QUERY_TABLES).join(', ')}`);
  const rows = tableRows(ds, workspace, table, asOf);
  const available = rows.length ? Object.keys(rows[0]).filter((k) => rows[0][k] !== undefined) : [];
  const check = (f) => {
    const base = String(f).split(':')[0];
    if (rows.length && !available.includes(base)) throw new Error(`Field "${base}" does not exist on ${table}. Available fields: ${available.join(', ')}`);
  };
  filters.forEach((f) => check(f.field));
  const groups = group_by ? (Array.isArray(group_by) ? group_by : [group_by]) : [];
  groups.forEach(check);
  if (field) check(field);
  const filtered = rows.filter((r) => filters.every((f) => matches(r, f)));
  const meta = { table, as_of: asOf, rows_scanned: rows.length, rows_matched: filtered.length, note: 'Duplicates removed by stable ID; time-filtered to end of the as-of day (IST).' };
  if (aggregate === 'rows') {
    const pickFields = fields && fields.length ? fields : available.slice(0, 10);
    return { ...meta, rows: filtered.slice(0, Math.min(limit, 50)).map((r) => Object.fromEntries(pickFields.map((k) => [k, getField(r, k)]))), truncated: filtered.length > Math.min(limit, 50) };
  }
  if (['sum', 'avg', 'min', 'max', 'count_distinct'].includes(aggregate) && !field) throw new Error(`aggregate "${aggregate}" requires "field".`);
  const agg = (list) => {
    if (aggregate === 'count') return list.length;
    if (aggregate === 'count_distinct') return new Set(list.map((r) => getField(r, field))).size;
    const nums = list.map((r) => Number(getField(r, field))).filter(Number.isFinite);
    if (aggregate === 'sum') return nums.reduce((a, b) => a + b, 0);
    if (aggregate === 'avg') return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
    if (aggregate === 'min') return nums.length ? Math.min(...nums) : null;
    if (aggregate === 'max') return nums.length ? Math.max(...nums) : null;
    throw new Error(`Unknown aggregate "${aggregate}".`);
  };
  if (!groups.length) return { ...meta, aggregate, field, value: agg(filtered) };
  const map = new Map();
  for (const r of filtered) {
    const key = groups.map((g) => String(getField(r, g) ?? '(blank)')).join(' | ');
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(r);
  }
  let result = [...map.entries()].map(([k, list]) => ({ group: k, value: agg(list) }));
  result.sort((a, b) => (sort === 'asc' ? a.value - b.value : sort === 'key' ? a.group.localeCompare(b.group) : b.value - a.value));
  const total = result.length;
  result = result.slice(0, Math.min(limit, 100));
  return { ...meta, aggregate, field, group_by: groups, groups: result, groups_total: total, truncated: total > result.length };
}

// ------------------------------------------------------------------ safe calculator
// Supports + - * / ^ %, parentheses, numbers (with optional _ separators) and
// functions: round(x[,d]) floor ceil abs sqrt min max pow log ln exp. No eval().
export function calculate(expr) {
  const src = String(expr).replace(/_/g, ''); // no thousands commas: "," separates function arguments
  const tokens = src.match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[a-z]+|\*\*|[-+*/^%(),]/gi);
  if (!tokens || tokens.join('') !== src.replace(/\s+/g, '')) throw new Error(`Could not parse expression: ${expr}`);
  let i = 0;
  const peek = () => tokens[i];
  const next = () => tokens[i++];
  const FN = { round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d, floor: Math.floor, ceil: Math.ceil, abs: Math.abs, sqrt: Math.sqrt, min: Math.min, max: Math.max, pow: Math.pow, log: Math.log10, ln: Math.log, exp: Math.exp };
  function primary() {
    const t = next();
    if (t === undefined) throw new Error('Unexpected end of expression');
    if (t === '(') { const v = expression(); if (next() !== ')') throw new Error('Missing )'); return v; }
    if (t === '-') return -factor();
    if (t === '+') return factor();
    if (/^[a-z]+$/i.test(t)) {
      const f = FN[t.toLowerCase()];
      if (!f) throw new Error(`Unknown function ${t}`);
      if (next() !== '(') throw new Error(`Expected ( after ${t}`);
      const args = [];
      if (peek() !== ')') { do { args.push(expression()); } while (peek() === ',' && next()); }
      if (next() !== ')') throw new Error('Missing )');
      return f(...args);
    }
    const n = Number(t);
    if (!Number.isFinite(n)) throw new Error(`Bad number ${t}`);
    return n;
  }
  function factor() {
    let v = primary();
    while (peek() === '^' || peek() === '**') { next(); v = v ** factor(); }
    return v;
  }
  function term() {
    let v = factor();
    while (['*', '/', '%'].includes(peek())) {
      const op = next(); const r = factor();
      if (op === '*') v *= r; else if (op === '/') { if (r === 0) throw new Error('Division by zero'); v /= r; } else v %= r;
    }
    return v;
  }
  function expression() {
    let v = term();
    while (peek() === '+' || peek() === '-') { const op = next(); const r = term(); v = op === '+' ? v + r : v - r; }
    return v;
  }
  const value = expression();
  if (i < tokens.length) throw new Error(`Unexpected token "${tokens[i]}"`);
  return value;
}
