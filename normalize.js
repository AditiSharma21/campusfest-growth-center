// Normalizes the CampusFest attendee workbook (xlsx or the CSV-pack sheet names)
// into the app's internal dataset shape. Used both by scripts/build-data.mjs (Node)
// and by the in-app "Import dataset" feature (browser), so both paths agree.
//
// Rules applied here are only *format* rules (dates -> IST ISO strings, numbers, blanks).
// Business rules (dedup by ID, external-only, verified admissions, latest status) are
// applied at query time in src/analytics/engine.js so the raw data stays inspectable.

export const TABLES = {
  event: { aliases: ['event', 'event.csv'], dates: ['history_start', 'history_end'], datetimes: ['event_starts_at', 'event_ends_at'] },
  targets: { aliases: ['targets', 'targets.csv'], datetimes: ['effective_at'], numbers: ['identified_external_people_goal', 'registration_goal', 'unique_external_visitors_goal', 'marketing_budget_inr'] },
  campaigns: { aliases: ['campaigns', 'campaigns.csv'], datetimes: ['created_at', 'planned_start_at', 'planned_end_at'] },
  daily: { aliases: ['dailymarketing', 'campaign_daily.csv', 'campaigndaily'], dates: ['activity_date'], numbers: ['impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts', 'marketing_spend_inr'] },
  people: { aliases: ['people', 'people.csv'], datetimes: ['first_seen_at'] },
  interactions: { aliases: ['interestandengagement', 'lead_interactions.csv', 'leadinteractions'], datetimes: ['occurred_at'] },
  registrations: { aliases: ['registrations', 'registrations.csv'], datetimes: ['registered_at'] },
  history: { aliases: ['registrationhistory', 'registration_history.csv'], datetimes: ['effective_at'] },
  checkins: { aliases: ['checkins', 'check-ins', 'checkins.csv'], datetimes: ['occurred_at'] },
};

const REQUIRED = ['targets', 'campaigns', 'daily', 'people', 'registrations', 'history', 'checkins'];

const squash = (s) => String(s).toLowerCase().replace(/[^a-z0-9.]/g, '').replace(/\.csv$/, '');

function pad(n) { return String(n).padStart(2, '0'); }

// Excel serial -> 'YYYY-MM-DDTHH:MM:SS' in the workbook's own (IST) wall-clock time.
export function serialToIso(serial) {
  const ms = Math.round((serial - 25569) * 86400) * 1000;
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

export function toIsoDateTime(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return serialToIso(v);
  if (v instanceof Date) {
    return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}T${pad(v.getHours())}:${pad(v.getMinutes())}:${pad(v.getSeconds())}`;
  }
  let s = String(v).trim();
  // Strip explicit +05:30 / Z offsets: every source timestamp is IST wall-clock time.
  s = s.replace(' ', 'T').replace(/(Z|[+-]\d{2}:?\d{2})$/, '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T00:00:00`;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return `${s}:00`;
  return s.slice(0, 19);
}

export function toIsoDate(v) {
  const s = toIsoDateTime(v);
  return s ? s.slice(0, 10) : null;
}

function toNum(v) {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function cleanRow(row, spec) {
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    const key = String(k).trim();
    if (!key || key.startsWith('__EMPTY')) continue;
    out[key] = v === '' || v === undefined ? null : v;
  }
  (spec.datetimes || []).forEach((f) => { if (f in out) out[f] = toIsoDateTime(out[f]); });
  (spec.dates || []).forEach((f) => { if (f in out) out[f] = toIsoDate(out[f]); });
  (spec.numbers || []).forEach((f) => { if (f in out) out[f] = toNum(out[f]); });
  for (const [k, v] of Object.entries(out)) {
    if (typeof v === 'string') out[k] = v.trim() === '' ? null : v.trim();
  }
  if ('fictional' in out) out.fictional = out.fictional === true || String(out.fictional).toLowerCase() === 'true';
  return out;
}

/**
 * @param {object} wb SheetJS workbook
 * @param {object} XLSX the SheetJS module (passed in so this file stays dependency-free)
 * @returns {{dataset: object, warnings: string[]}}
 */
export function normalizeWorkbook(wb, XLSX, sourceLabel = 'Imported workbook') {
  const warnings = [];
  const byKey = {};
  for (const name of wb.SheetNames) byKey[squash(name)] = name;
  const dataset = { meta: {} };
  for (const [table, spec] of Object.entries(TABLES)) {
    const sheetName = spec.aliases.map(squash).map((a) => byKey[a]).find(Boolean);
    if (!sheetName) {
      if (REQUIRED.includes(table)) warnings.push(`Missing sheet for "${table}" (expected one of: ${spec.aliases.join(', ')}).`);
      dataset[table] = [];
      continue;
    }
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { raw: true, defval: null });
    dataset[table] = rows.map((r) => cleanRow(r, spec)).filter((r) => Object.values(r).some((v) => v !== null));
  }
  const ev = dataset.event?.[0] || {};
  dataset.meta = {
    event_name: ev.event_name || 'CampusFest',
    history_start: ev.history_start || null,
    history_end: ev.history_end || null,
    event_starts_at: ev.event_starts_at || null,
    event_ends_at: ev.event_ends_at || null,
    timezone: ev.timezone || 'Asia/Kolkata',
    currency: ev.currency || 'INR',
    fictional: ev.fictional ?? true,
    source: sourceLabel,
  };
  delete dataset.event;
  // Fill derivable gaps so a partially edited workbook still loads.
  if (!dataset.meta.history_end) {
    const all = [...dataset.daily.map((r) => r.activity_date), ...dataset.checkins.map((r) => (r.occurred_at || '').slice(0, 10))].filter(Boolean).sort();
    dataset.meta.history_end = all[all.length - 1] || null;
    warnings.push('Event sheet missing history_end; derived it from the latest record.');
  }
  for (const c of dataset.campaigns) c.source = 'dataset';
  return { dataset, warnings };
}
