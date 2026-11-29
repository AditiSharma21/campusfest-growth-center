// CampusFest Growth Center — analytics engine.
// Pure functions over (dataset, workspace, asOf). The dashboard, the decision rules and the
// AI copilot's tools all call these, so a number shown on screen and a number the copilot
// quotes come from the same code path.
//
// Source rules implemented (from the dataset's "Read me" + "Field guide"):
//  R1  A selected date means END of that day in IST -> include timestamps <= `${asOf}T23:59:59`.
//  R2  Exact repeated source IDs are import copies -> dedupe by stable ID (activity_id,
//      history_id, event_id, interaction_id, registration_id, person_id).
//  R3  Registration status = latest full-state history version with effective_at <= asOf.
//  R4  Actual attendance = check-in with result=admitted AND verification=verified AND
//      person_type=external; count DISTINCT person_id (multiple admissions = one visitor).
//  R5  Targets = latest target version with effective_at <= asOf (budget changes over time).
//  R6  Anonymous daily counts (impressions, clicks, reach, sessions, reg starts) are events,
//      not people; never mixed with identified people counts.
//  R7  Campaign attribution = recorded acquisition source (registration campaign_id, which
//      equals the person's first_campaign_id in this dataset). Visitors without a
//      registration/campaign are "Unattributed" (walk-ins).
//  R8  Spend = net posted ledger (negative rows are vendor credits) on activity_date <= asOf.

export const EOD = (asOf) => `${asOf}T23:59:59`;
export const UNATTRIBUTED = '__unattributed__';
const ACTIVE_STATUSES = ['confirmed', 'interested', 'waitlisted'];

export const DEFAULT_ASSUMPTIONS = {
  show_rate_confirmed: 0.75, // Pre-event projection prior. PheedLoop: large (500+) free events ~24% median no-show.
  show_rate_source: 'Assumption: PheedLoop Event Data Lab #05 reports ~24% median no-show for 500+ free events -> ~75% show.',
  walk_ins: 100, // Pre-event projection prior for unregistered walk-ins.
  run_rate_window_days: 14,
  thresholds: {
    min_spend_for_decision: 10000,
    scale_cost_ratio: 0.8, // cost per visitor (or per registration pre-event) <= 0.8x portfolio average
    fix_cost_ratio: 1.2,
    stop_cost_ratio: 2.0,
    scale_show_rate: 0.75,
    min_show_rate: 0.65,
    warn_optout_rate: 0.05,
    max_optout_rate: 0.1,
  },
};

// ---------------------------------------------------------------- helpers
const round = (x, d = 0) => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);
export const ratio = (a, b) => (b ? a / b : null);
export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(a, b) {
  return Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000);
}
function weekStart(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}
export function dedupe(rows, key) {
  const seen = new Set();
  const out = [];
  let removed = 0;
  for (const r of rows || []) {
    const k = r[key];
    if (k === null || k === undefined) { out.push(r); continue; }
    if (seen.has(k)) { removed++; continue; }
    seen.add(k);
    out.push(r);
  }
  return { rows: out, removed };
}

// ---------------------------------------------------------------- preparation (cached per dataset object)
const prepCache = new WeakMap();
export function prepare(ds) {
  if (prepCache.has(ds)) return prepCache.get(ds);
  const daily = dedupe(ds.daily, 'activity_id');
  const people = dedupe(ds.people, 'person_id');
  const interactions = dedupe(ds.interactions, 'interaction_id');
  const registrations = dedupe(ds.registrations, 'registration_id');
  const history = dedupe(ds.history, 'history_id');
  const checkins = dedupe(ds.checkins, 'event_id');
  const personById = new Map(people.rows.map((p) => [p.person_id, p]));
  const regById = new Map(registrations.rows.map((r) => [r.registration_id, r]));
  const histByReg = new Map();
  for (const h of history.rows) {
    if (!histByReg.has(h.registration_id)) histByReg.set(h.registration_id, []);
    histByReg.get(h.registration_id).push(h);
  }
  for (const list of histByReg.values()) {
    list.sort((a, b) => (a.effective_at < b.effective_at ? -1 : a.effective_at > b.effective_at ? 1 : String(a.history_id).localeCompare(String(b.history_id))));
  }
  const isExternal = (pid) => personById.get(pid)?.person_type === 'external';
  const p = {
    ds,
    daily: daily.rows,
    people: people.rows,
    interactions: interactions.rows,
    registrations: registrations.rows,
    history: history.rows,
    checkins: checkins.rows,
    personById,
    regById,
    histByReg,
    isExternal,
    duplicatesRemoved: {
      daily_marketing: daily.removed,
      people: people.removed,
      interactions: interactions.removed,
      registrations: registrations.removed,
      registration_history: history.removed,
      checkins: checkins.removed,
    },
  };
  prepCache.set(ds, p);
  return p;
}

export function clearCache(ds) { prepCache.delete(ds); }

// ---------------------------------------------------------------- campaign list (dataset + user-added)
export function campaignList(ds) {
  return (ds.campaigns || []).map((c) => ({ ...c }));
}
export function campaignName(ds, id) {
  if (!id || id === UNATTRIBUTED) return 'Unattributed (walk-in / no campaign)';
  return (ds.campaigns || []).find((c) => c.campaign_id === id)?.campaign_name || id;
}

// ---------------------------------------------------------------- snapshot primitives
export function targetsAt(ds, asOf) {
  const list = [...(ds.targets || [])].sort((a, b) => (a.effective_at < b.effective_at ? -1 : 1));
  const eligible = list.filter((t) => t.effective_at <= EOD(asOf));
  return { current: eligible[eligible.length - 1] || null, all: list, firstFuture: list.find((t) => t.effective_at > EOD(asOf)) || null };
}

export function latestStatuses(ds, asOf) {
  const p = prepare(ds);
  const eod = EOD(asOf);
  const map = new Map();
  for (const [regId, list] of p.histByReg) {
    let latest = null;
    for (const h of list) { if (h.effective_at <= eod) latest = h; else break; }
    if (latest) map.set(regId, latest);
  }
  return map;
}

/** Visitor = distinct external person with an admitted+verified check-in at or before asOf. */
export function visitorsAt(ds, asOf) {
  const p = prepare(ds);
  const eod = EOD(asOf);
  const visitors = new Map(); // person_id -> {first, days:Set, campaign_id, registration_id, sources:Set}
  let admissions = 0;
  for (const c of p.checkins) {
    if (c.occurred_at > eod) continue;
    if (c.result !== 'admitted' || c.verification !== 'verified') continue;
    if (!p.isExternal(c.person_id)) continue;
    admissions++;
    let v = visitors.get(c.person_id);
    if (!v) {
      v = { person_id: c.person_id, first: c.occurred_at, days: new Set(), sources: new Set(), registration_id: c.registration_id, campaign_id: null };
      visitors.set(c.person_id, v);
    }
    if (c.occurred_at < v.first) v.first = c.occurred_at;
    v.days.add(c.occurred_at.slice(0, 10));
    v.sources.add(c.source);
    if (!v.registration_id && c.registration_id) v.registration_id = c.registration_id;
  }
  for (const v of visitors.values()) v.campaign_id = attributionForPerson(p, v.person_id, v.registration_id);
  return { visitors, admissions };
}

function attributionForPerson(p, personId, registrationId) {
  const reg = registrationId ? p.regById.get(registrationId) : null;
  if (reg?.campaign_id) return reg.campaign_id;
  const person = p.personById.get(personId);
  return person?.first_campaign_id || UNATTRIBUTED;
}

// ---------------------------------------------------------------- per-campaign metrics
function emptyCampaignRow(c) {
  return {
    campaign_id: c.campaign_id, campaign_name: c.campaign_name, channel: c.channel, owner_name: c.owner_name, owner_id: c.owner_id,
    impressions: 0, clicks: 0, reported_reach: 0, landing_page_sessions: 0, registration_starts_anon: 0, spend_inr: 0, active_days: 0,
    identified_people: 0, engaged_people: 0, brochure_people: 0, question_people: 0, reg_start_people: 0, opted_out_people: 0,
    registrations: 0, confirmed: 0, interested: 0, waitlisted: 0, cancelled: 0, no_status: 0,
    visitors: 0, visitors_multi_day: 0, committed_registrants: 0,
  };
}

export function campaignMetrics(ds, workspace, asOf) {
  const p = prepare(ds);
  const eod = EOD(asOf);
  const rows = new Map();
  for (const c of campaignList(ds)) rows.set(c.campaign_id, emptyCampaignRow(c));
  const ensure = (id) => {
    if (!rows.has(id)) rows.set(id, emptyCampaignRow({ campaign_id: id, campaign_name: campaignName(ds, id) }));
    return rows.get(id);
  };
  for (const d of p.daily) {
    if (!d.activity_date || d.activity_date > asOf) continue;
    const r = ensure(d.campaign_id);
    r.impressions += d.impressions || 0;
    r.clicks += d.clicks || 0;
    r.reported_reach += d.reported_reach || 0;
    r.landing_page_sessions += d.landing_page_sessions || 0;
    r.registration_starts_anon += d.registration_starts || 0;
    r.spend_inr += d.marketing_spend_inr || 0;
    r.active_days += 1;
  }
  for (const person of p.people) {
    if (person.person_type !== 'external' || !person.first_seen_at || person.first_seen_at > eod) continue;
    if (!person.first_campaign_id) continue;
    ensure(person.first_campaign_id).identified_people += 1;
  }
  const sets = {};
  const engagedBy = (cid, type, pid) => {
    const key = `${cid}|${type}`;
    if (!sets[key]) sets[key] = new Set();
    sets[key].add(pid);
  };
  const committed = new Set();
  for (const i of p.interactions) {
    if (i.occurred_at > eod || !p.isExternal(i.person_id)) continue;
    engagedBy(i.campaign_id, 'any', i.person_id);
    engagedBy(i.campaign_id, i.event_type, i.person_id);
    if (i.event_type === 'brochure_download' || i.event_type === 'event_question_submitted') committed.add(i.person_id);
  }
  for (const [key, set] of Object.entries(sets)) {
    const [cid, type] = key.split('|');
    const r = ensure(cid);
    if (type === 'any') r.engaged_people = set.size;
    if (type === 'brochure_download') r.brochure_people = set.size;
    if (type === 'event_question_submitted') r.question_people = set.size;
    if (type === 'registration_start') r.reg_start_people = set.size;
    if (type === 'opted_out') r.opted_out_people = set.size;
  }
  const statuses = latestStatuses(ds, asOf);
  for (const reg of p.registrations) {
    if (!reg.registered_at || reg.registered_at > eod || !p.isExternal(reg.person_id)) continue;
    const r = ensure(reg.campaign_id || UNATTRIBUTED);
    r.registrations += 1;
    const st = statuses.get(reg.registration_id)?.status;
    if (st && r[st] !== undefined) r[st] += 1; else r.no_status += 1;
    if (committed.has(reg.person_id)) r.committed_registrants += 1;
  }
  const { visitors } = visitorsAt(ds, asOf);
  for (const v of visitors.values()) {
    const r = ensure(v.campaign_id);
    r.visitors += 1;
    if (v.days.size > 1) r.visitors_multi_day += 1;
  }
  const mgmt = workspace?.campaignMgmt || {};
  return [...rows.values()].map((r) => {
    const m = mgmt[r.campaign_id] || {};
    const derived = {
      ctr: ratio(r.clicks, r.impressions),
      click_to_session: ratio(r.landing_page_sessions, r.clicks),
      session_to_start_anon: ratio(r.registration_starts_anon, r.landing_page_sessions),
      people_to_registration: ratio(r.registrations, r.identified_people),
      confirm_rate: ratio(r.confirmed, r.registrations),
      cancel_rate: ratio(r.cancelled, r.registrations),
      show_rate: r.campaign_id === UNATTRIBUTED ? null : ratio(r.visitors, r.registrations),
      optout_rate: ratio(r.opted_out_people, r.identified_people),
      commitment_rate: ratio(r.committed_registrants, r.registrations),
      cost_per_identified_person: r.campaign_id === UNATTRIBUTED ? null : ratio(r.spend_inr, r.identified_people),
      cost_per_registration: r.campaign_id === UNATTRIBUTED ? null : ratio(r.spend_inr, r.registrations),
      cost_per_visitor: r.campaign_id === UNATTRIBUTED ? null : ratio(r.spend_inr, r.visitors),
    };
    return {
      ...r,
      ...derived,
      status: m.status || (r.campaign_id === UNATTRIBUTED ? 'n/a' : 'active'),
      allocated_budget_inr: m.allocated_budget_inr ?? null,
      budget_used_pct: m.allocated_budget_inr ? r.spend_inr / m.allocated_budget_inr : null,
      notes: m.notes || '',
      owner_name: m.owner_name || r.owner_name || null,
    };
  });
}

// ---------------------------------------------------------------- overview
export function overview(ds, workspace, asOf) {
  const p = prepare(ds);
  const eod = EOD(asOf);
  const assumptions = { ...DEFAULT_ASSUMPTIONS, ...(workspace?.assumptions || {}) };
  const { current: target, firstFuture } = targetsAt(ds, asOf);
  const ext = p.people.filter((x) => x.person_type === 'external' && x.first_seen_at && x.first_seen_at <= eod);
  const regs = p.registrations.filter((r) => r.registered_at && r.registered_at <= eod && p.isExternal(r.person_id));
  const registrants = new Set(regs.map((r) => r.person_id));
  const statuses = latestStatuses(ds, asOf);
  const statusCounts = { confirmed: 0, interested: 0, waitlisted: 0, cancelled: 0, no_status: 0 };
  for (const r of regs) {
    const st = statuses.get(r.registration_id)?.status;
    if (st && statusCounts[st] !== undefined) statusCounts[st]++; else statusCounts.no_status++;
  }
  const { visitors, admissions } = visitorsAt(ds, asOf);
  let walkIns = 0; let multiDay = 0; const byDay = {};
  for (const v of visitors.values()) {
    if (v.campaign_id === UNATTRIBUTED) walkIns++;
    if (v.days.size > 1) multiDay++;
    for (const d of v.days) byDay[d] = (byDay[d] || 0) + 1;
  }
  const spend = p.daily.filter((d) => d.activity_date && d.activity_date <= asOf).reduce((s, d) => s + (d.marketing_spend_inr || 0), 0);
  const eventStart = (ds.meta.event_starts_at || '').slice(0, 10);
  const eventEnd = (ds.meta.event_ends_at || '').slice(0, 10);
  const phase = !eventStart ? 'unknown' : asOf < eventStart ? 'pre-event' : asOf <= eventEnd ? 'during-event' : 'post-event';
  const daysToEvent = eventStart ? daysBetween(asOf, eventStart) : null;

  // Run-rate & projections (pre-event only; afterwards actuals are final).
  const win = assumptions.run_rate_window_days;
  const winStart = addDays(asOf, -win + 1);
  const recentRegs = regs.filter((r) => r.registered_at.slice(0, 10) >= winStart).length;
  const runRate = recentRegs / win;
  const regsNow = registrants.size;
  const daysLeftForRegs = phase === 'pre-event' ? Math.max(daysToEvent, 0) : 0;
  const projectedRegs = regsNow + runRate * daysLeftForRegs;
  const activeShare = regsNow ? (statusCounts.confirmed + statusCounts.interested) / regsNow : 0.9;
  const projectedVisitors = phase === 'pre-event'
    ? projectedRegs * activeShare * assumptions.show_rate_confirmed + assumptions.walk_ins
    : visitors.size;
  const regGoal = target?.registration_goal ?? null;
  const visGoal = target?.unique_external_visitors_goal ?? null;
  const peopleGoal = target?.identified_external_people_goal ?? null;
  const budget = target?.marketing_budget_inr ?? null;
  const requiredRegRunRate = regGoal && daysLeftForRegs > 0 ? Math.max(regGoal - regsNow, 0) / daysLeftForRegs : null;
  const verifiedFromRegs = visitors.size - walkIns;
  const scannerOnly = [...visitors.values()].filter((v) => v.sources.size === 1 && v.sources.has('scanner')).length;
  const manualOnly = [...visitors.values()].filter((v) => v.sources.size === 1 && v.sources.has('manual')).length;

  return {
    as_of: asOf,
    phase,
    event: { name: ds.meta.event_name, starts: ds.meta.event_starts_at, ends: ds.meta.event_ends_at, days_to_event: daysToEvent, history_start: ds.meta.history_start, history_end: ds.meta.history_end },
    target: target ? { version: target.target_version, effective_at: target.effective_at, identified_external_people_goal: peopleGoal, registration_goal: regGoal, unique_external_visitors_goal: visGoal, marketing_budget_inr: budget } : null,
    next_target_change: firstFuture ? { version: firstFuture.target_version, effective_at: firstFuture.effective_at } : null,
    actuals: {
      identified_external_people: ext.length,
      external_registrants: regsNow,
      registration_status: statusCounts,
      unique_verified_external_visitors: visitors.size,
      verified_external_admissions: admissions,
      visitors_with_registration: verifiedFromRegs,
      walk_in_visitors_unattributed: walkIns,
      multi_day_visitors: multiDay,
      visitors_by_day: byDay,
      manual_only_visitors: manualOnly,
      scanner_only_visitors: scannerOnly,
      marketing_spend_inr: spend,
    },
    vs_target: {
      identified_people_pct: ratio(ext.length, peopleGoal),
      registrations_pct: ratio(regsNow, regGoal),
      visitors_pct: ratio(visitors.size, visGoal),
      budget_used_pct: ratio(spend, budget),
      budget_remaining_inr: budget !== null ? budget - spend : null,
    },
    rates: {
      registration_rate_of_identified: ratio(regsNow, ext.length),
      show_rate_of_registrants: phase === 'post-event' || phase === 'during-event' ? ratio(verifiedFromRegs, regsNow) : null,
      show_rate_of_confirmed: phase === 'post-event' || phase === 'during-event' ? ratio(verifiedFromRegs, statusCounts.confirmed) : null,
      cost_per_registrant: ratio(spend, regsNow),
      cost_per_visitor: ratio(spend, visitors.size),
    },
    pacing: {
      run_rate_window_days: win,
      registrations_last_window: recentRegs,
      registration_run_rate_per_day: runRate,
      required_run_rate_per_day: requiredRegRunRate,
      days_left_for_registrations: daysLeftForRegs,
    },
    projection: {
      basis: phase === 'pre-event'
        ? `Projected registrants = current (${regsNow}) + ${round(runRate, 1)}/day x ${daysLeftForRegs} days. Visitors = projected registrants x active share (${round(activeShare * 100, 1)}%) x show-rate ASSUMPTION ${assumptions.show_rate_confirmed} + ${assumptions.walk_ins} walk-ins ASSUMPTION.`
        : 'Event has started: values are observed actuals, not projections.',
      projected_registrants: round(projectedRegs),
      projected_visitors: round(projectedVisitors),
      projected_visitor_gap_to_goal: visGoal !== null ? round(projectedVisitors - visGoal) : null,
      is_assumption_based: phase === 'pre-event',
    },
  };
}

// ---------------------------------------------------------------- funnel
export function funnel(ds, workspace, asOf, campaignId = null) {
  const rows = campaignMetrics(ds, workspace, asOf);
  const pick = campaignId ? rows.filter((r) => r.campaign_id === campaignId) : rows.filter((r) => r.campaign_id !== UNATTRIBUTED);
  const sum = (k) => pick.reduce((s, r) => s + (r[k] || 0), 0);
  const stages = [
    { key: 'impressions', label: 'Impressions', value: sum('impressions'), layer: 'anonymous events' },
    { key: 'clicks', label: 'Clicks', value: sum('clicks'), layer: 'anonymous events' },
    { key: 'landing_page_sessions', label: 'Landing sessions', value: sum('landing_page_sessions'), layer: 'anonymous events' },
    { key: 'registration_starts_anon', label: 'Form starts', value: sum('registration_starts_anon'), layer: 'anonymous events' },
    { key: 'identified_people', label: 'Identified people', value: sum('identified_people'), layer: 'identified people' },
    { key: 'registrations', label: 'Registered', value: sum('registrations'), layer: 'identified people' },
    { key: 'confirmed', label: 'Confirmed (latest status)', value: sum('confirmed'), layer: 'identified people' },
    { key: 'visitors', label: 'Verified visitors', value: sum('visitors'), layer: 'identified people' },
  ];
  stages.forEach((s, i) => {
    s.conversion_from_previous = i === 0 ? null : ratio(s.value, stages[i - 1].value);
    if (i === 4) s.note = 'Layer change: anonymous events -> identified people. This ratio is not a true conversion.';
  });
  stages[4].conversion_from_previous = null;
  // Visitors are a subset of registrants (a cancelled registrant cannot be a confirmed visitor),
  // so show rate is measured against registrations, not confirmed.
  stages[7].conversion_from_registered = ratio(stages[7].value, stages[5].value);
  return { campaign_id: campaignId, campaign_name: campaignId ? campaignName(ds, campaignId) : 'All campaigns (excl. walk-ins)', stages, spend_inr: sum('spend_inr') };
}

// ---------------------------------------------------------------- time series
export const TS_METRICS = ['spend_inr', 'impressions', 'clicks', 'landing_page_sessions', 'registration_starts_anon', 'identified_people', 'registrations', 'cancellations', 'opt_outs', 'admissions', 'visitors_first_admission'];

export function timeSeries(ds, asOf, { campaignId = null, granularity = 'day', start = null, end = null } = {}) {
  const p = prepare(ds);
  const from = start || ds.meta.history_start;
  const to = end && end < asOf ? end : asOf;
  const bucket = (d) => (granularity === 'week' ? weekStart(d) : d);
  const series = new Map();
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const b = bucket(d);
    if (!series.has(b)) series.set(b, Object.fromEntries([['date', b], ...TS_METRICS.map((m) => [m, 0])]));
  }
  const add = (date, metric, v = 1) => {
    if (!date || date < from || date > to) return;
    const row = series.get(bucket(date));
    if (row) row[metric] += v;
  };
  const okC = (cid) => !campaignId || cid === campaignId;
  for (const d of p.daily) {
    if (!okC(d.campaign_id)) continue;
    add(d.activity_date, 'spend_inr', d.marketing_spend_inr || 0);
    add(d.activity_date, 'impressions', d.impressions || 0);
    add(d.activity_date, 'clicks', d.clicks || 0);
    add(d.activity_date, 'landing_page_sessions', d.landing_page_sessions || 0);
    add(d.activity_date, 'registration_starts_anon', d.registration_starts || 0);
  }
  for (const x of p.people) if (x.person_type === 'external' && okC(x.first_campaign_id)) add(x.first_seen_at?.slice(0, 10), 'identified_people');
  for (const r of p.registrations) if (p.isExternal(r.person_id) && okC(r.campaign_id)) add(r.registered_at?.slice(0, 10), 'registrations');
  for (const h of p.history) if (h.status === 'cancelled' && p.isExternal(h.person_id) && okC(h.campaign_id)) add(h.effective_at?.slice(0, 10), 'cancellations');
  for (const i of p.interactions) if (i.event_type === 'opted_out' && p.isExternal(i.person_id) && okC(i.campaign_id)) add(i.occurred_at?.slice(0, 10), 'opt_outs');
  const firstAdmission = new Map();
  for (const c of p.checkins) {
    if (c.result !== 'admitted' || c.verification !== 'verified' || !p.isExternal(c.person_id)) continue;
    const cid = attributionForPerson(p, c.person_id, c.registration_id);
    if (campaignId && cid !== campaignId) continue;
    add(c.occurred_at.slice(0, 10), 'admissions');
    const prev = firstAdmission.get(c.person_id);
    if (!prev || c.occurred_at < prev) firstAdmission.set(c.person_id, c.occurred_at);
  }
  for (const t of firstAdmission.values()) add(t.slice(0, 10), 'visitors_first_admission');
  const out = [...series.values()];
  let cumR = 0; let cumP = 0; let cumS = 0;
  for (const r of out) { cumR += r.registrations; cumP += r.identified_people; cumS += r.spend_inr; r.cumulative_registrations = cumR; r.cumulative_identified_people = cumP; r.cumulative_spend_inr = cumS; }
  return out;
}

// ---------------------------------------------------------------- data quality / check-in audit
export function dataQuality(ds, asOf) {
  const p = prepare(ds);
  const eod = EOD(asOf);
  const typeCounts = {};
  for (const x of p.people) typeCounts[x.person_type] = (typeCounts[x.person_type] || 0) + 1;
  const chk = { total_after_dedupe: 0, by_result: {}, excluded_non_external: 0, denied: 0, pending_or_unverified: 0 };
  for (const c of p.checkins) {
    if (c.occurred_at > eod) continue;
    chk.total_after_dedupe++;
    const key = `${c.result}/${c.verification}/${c.source}`;
    chk.by_result[key] = (chk.by_result[key] || 0) + 1;
    if (!p.isExternal(c.person_id)) chk.excluded_non_external++;
    if (c.result === 'denied') chk.denied++;
    if (c.result === 'pending' || c.verification !== 'verified') chk.pending_or_unverified++;
  }
  const negativeSpendRows = p.daily.filter((d) => (d.marketing_spend_inr || 0) < 0 && d.activity_date <= asOf).map((d) => ({ activity_id: d.activity_id, campaign_id: d.campaign_id, date: d.activity_date, amount: d.marketing_spend_inr, platform: d.platform }));
  return {
    duplicates_removed: p.duplicatesRemoved,
    person_types: typeCounts,
    checkins: chk,
    vendor_credit_rows: negativeSpendRows,
    notes: [
      'Duplicates are exact import copies with the same stable ID; each ID counts once.',
      'Only admitted + verified check-ins of external people count as attendance; internal, staff and test identities are excluded.',
      'Reach/impressions/clicks are anonymous platform events and cannot be summed into unique people.',
      'Negative spend rows are vendor credits and reduce net spend on their posting date.',
    ],
  };
}

// ---------------------------------------------------------------- decision rules (scale / keep / fix / stop)
const STAGES = [
  { key: 'ctr', label: 'Impression -> click (CTR)' },
  { key: 'click_to_session', label: 'Click -> landing session' },
  { key: 'session_to_start_anon', label: 'Session -> form start' },
  { key: 'people_to_registration', label: 'Identified person -> registration' },
  { key: 'confirm_rate', label: 'Registration -> confirmed' },
  { key: 'show_rate', label: 'Registration -> verified visit' },
];

export function recommendations(ds, workspace, asOf) {
  const ov = overview(ds, workspace, asOf);
  const th = { ...DEFAULT_ASSUMPTIONS.thresholds, ...(workspace?.assumptions?.thresholds || {}) };
  const showPrior = workspace?.assumptions?.show_rate_confirmed ?? DEFAULT_ASSUMPTIONS.show_rate_confirmed;
  const rows = campaignMetrics(ds, workspace, asOf).filter((r) => r.campaign_id !== UNATTRIBUTED);
  const post = ov.phase !== 'pre-event';
  const tot = rows.reduce((a, r) => ({ spend: a.spend + r.spend_inr, regs: a.regs + r.registrations, vis: a.vis + r.visitors, imp: a.imp + r.impressions, clk: a.clk + r.clicks, ses: a.ses + r.landing_page_sessions, st: a.st + r.registration_starts_anon, ppl: a.ppl + r.identified_people, conf: a.conf + r.confirmed }), { spend: 0, regs: 0, vis: 0, imp: 0, clk: 0, ses: 0, st: 0, ppl: 0, conf: 0 });
  const portfolio = {
    ctr: ratio(tot.clk, tot.imp), click_to_session: ratio(tot.ses, tot.clk), session_to_start_anon: ratio(tot.st, tot.ses),
    people_to_registration: ratio(tot.regs, tot.ppl), confirm_rate: ratio(tot.conf, tot.regs), show_rate: post ? ratio(tot.vis, tot.regs) : null,
    cost_metric: post ? ratio(tot.spend, tot.vis) : ratio(tot.spend, tot.regs),
  };
  const costKey = post ? 'cost_per_visitor' : 'cost_per_registration';
  const costLabel = post ? 'cost per verified visitor' : 'cost per registration';
  const fmt = (x) => (x === null ? 'n/a' : `₹${Math.round(x).toLocaleString('en-IN')}`);
  const pct = (x) => (x === null ? 'n/a' : `${(x * 100).toFixed(1)}%`);
  const items = rows.map((r) => {
    const evidence = [];
    const cost = r[costKey];
    const costRatio = cost !== null && portfolio.cost_metric ? cost / portfolio.cost_metric : null;
    const show = post ? r.show_rate : null;
    const optout = r.optout_rate ?? 0;
    evidence.push(`${costLabel}: ${fmt(cost)} vs portfolio ${fmt(portfolio.cost_metric)}${costRatio !== null ? ` (${costRatio.toFixed(2)}x)` : ''}`);
    if (post) evidence.push(`show rate (verified visitors / registrations): ${pct(show)} vs portfolio ${pct(portfolio.show_rate)}`);
    else evidence.push(`commitment signal (registrants who downloaded brochure or asked a question): ${pct(r.commitment_rate)}`);
    evidence.push(`opt-out rate: ${pct(r.optout_rate)} (${r.opted_out_people} of ${r.identified_people} identified people)`);
    let decision; let reason;
    if (r.spend_inr < th.min_spend_for_decision && r.registrations < 50) {
      decision = 'Monitor'; reason = `Spend ${fmt(r.spend_inr)} and ${r.registrations} registrations are below the evidence threshold (${fmt(th.min_spend_for_decision)}).`;
    } else if ((costRatio !== null && costRatio >= th.stop_cost_ratio) || optout >= th.max_optout_rate) {
      decision = 'Stop / restructure';
      reason = costRatio !== null && costRatio >= th.stop_cost_ratio ? `Costs ${costRatio.toFixed(2)}x the portfolio average (stop threshold ${th.stop_cost_ratio}x).` : `Opt-out rate ${pct(optout)} breaches the ${pct(th.max_optout_rate)} limit.`;
      if (costRatio !== null && costRatio >= th.stop_cost_ratio && optout >= th.max_optout_rate) reason = `Costs ${costRatio.toFixed(2)}x portfolio average AND opt-out rate ${pct(optout)} exceeds ${pct(th.max_optout_rate)}.`;
    } else if (costRatio !== null && costRatio <= th.scale_cost_ratio && (!post || (show ?? 0) >= th.scale_show_rate) && optout < th.warn_optout_rate) {
      decision = 'Scale'; reason = `Efficient (${costRatio.toFixed(2)}x avg cost)${post ? `, ${pct(show)} show rate` : ''} and low opt-outs.`;
    } else if ((costRatio !== null && costRatio > th.fix_cost_ratio) || (post && show !== null && show < th.min_show_rate) || optout >= th.warn_optout_rate) {
      decision = 'Fix';
      const why = [];
      if (costRatio !== null && costRatio > th.fix_cost_ratio) why.push(`cost ${costRatio.toFixed(2)}x avg`);
      if (post && show !== null && show < th.min_show_rate) why.push(`show rate ${pct(show)} < ${pct(th.min_show_rate)}`);
      if (optout >= th.warn_optout_rate) why.push(`opt-outs ${pct(optout)}`);
      reason = `Underperforming on: ${why.join(', ')}.`;
    } else {
      decision = 'Keep'; reason = 'Within normal range on cost, show rate and opt-outs.';
    }
    // Bottleneck: stage with the largest relative shortfall vs portfolio.
    let bottleneck = null;
    for (const s of STAGES) {
      const v = r[s.key]; const b = portfolio[s.key];
      if (v === null || v === undefined || !b) continue;
      const gap = v / b - 1;
      if (!bottleneck || gap < bottleneck.gap) bottleneck = { stage: s.label, key: s.key, value: v, portfolio: b, gap };
    }
    const action = {
      Scale: `Shift budget toward ${r.campaign_name}; raise allocation in steps of 20% and re-check ${costLabel} weekly (diminishing returns expected).`,
      Keep: `Hold budget; watch ${bottleneck?.stage || 'the weakest stage'} for drift.`,
      Fix: `Fix ${bottleneck?.stage || 'the weakest stage'} before adding budget (e.g. reminders/commitment for show rate, tighter targeting for opt-outs).`,
      'Stop / restructure': `Cap spend now; keep only retargeting of already-engaged people and move freed budget to the best Scale campaign.`,
      Monitor: 'Collect more data before deciding.',
    }[decision];
    return { campaign_id: r.campaign_id, campaign_name: r.campaign_name, owner_name: r.owner_name, decision, reason, evidence, bottleneck: bottleneck && bottleneck.gap < -0.05 ? { ...bottleneck, gap_pct: bottleneck.gap } : null, suggested_action: action, cost_ratio: costRatio, spend_inr: r.spend_inr };
  });
  const order = { 'Stop / restructure': 0, Fix: 1, Scale: 2, Keep: 3, Monitor: 4 };
  items.sort((a, b) => order[a.decision] - order[b.decision] || (b.spend_inr - a.spend_inr));
  return {
    as_of: asOf,
    basis: post ? 'post-event: decisions use cost per verified visitor and actual show rate' : 'pre-event: decisions use cost per registration; show rate is not yet observable, so commitment signals are shown instead',
    thresholds: th,
    show_rate_prior_used_for_projection: showPrior,
    portfolio,
    items,
  };
}

// ---------------------------------------------------------------- execution analytics
export function taskStats(workspace, todayStr) {
  const tasks = workspace?.tasks || [];
  const open = tasks.filter((t) => t.status !== 'done');
  const overdue = open.filter((t) => t.due_date && t.due_date < todayStr);
  const byOwner = {};
  for (const t of open) byOwner[t.owner || 'Unassigned'] = (byOwner[t.owner || 'Unassigned'] || 0) + 1;
  const byStatus = {};
  for (const t of tasks) byStatus[t.status] = (byStatus[t.status] || 0) + 1;
  return { total: tasks.length, open: open.length, overdue: overdue.length, overdue_ids: overdue.map((t) => t.id), by_owner: byOwner, by_status: byStatus, ai_created: tasks.filter((t) => t.created_by === 'ai-copilot').length };
}

export const fmtINR = (x) => (x === null || x === undefined || !Number.isFinite(x) ? '—' : `₹${Math.round(x).toLocaleString('en-IN')}`);
export const fmtPct = (x, d = 1) => (x === null || x === undefined || !Number.isFinite(x) ? '—' : `${(x * 100).toFixed(d)}%`);
export const fmtNum = (x) => (x === null || x === undefined || !Number.isFinite(x) ? '—' : Math.round(x).toLocaleString('en-IN'));
export { round };

// ---------------------------------------------------------------- leading indicators
// For registrants, compare show rate of those who did vs did not perform an engagement action
// before the event. Post-event only (show rate needs check-ins); pre-event returns signal prevalence.
export function leadingIndicators(ds, asOf, campaignId = null) {
  const p = prepare(ds);
  const eod = EOD(asOf);
  const evStart = ds.meta.event_starts_at || eod;
  const regs = p.registrations.filter((r) => r.registered_at <= eod && p.isExternal(r.person_id) && (!campaignId || r.campaign_id === campaignId));
  const { visitors } = visitorsAt(ds, asOf);
  const signals = ['brochure_download', 'event_question_submitted', 'nurture_email_opened', 'nurture_email_clicked', 'opted_out'];
  const did = Object.fromEntries(signals.map((s) => [s, new Set()]));
  for (const i of p.interactions) if (did[i.event_type] && i.occurred_at <= eod && i.occurred_at < evStart) did[i.event_type].add(i.person_id);
  const observable = asOf >= evStart.slice(0, 10);
  const out = signals.map((s) => {
    const yes = regs.filter((r) => did[s].has(r.person_id));
    const no = regs.filter((r) => !did[s].has(r.person_id));
    const sr = (list) => (list.length ? list.filter((r) => visitors.has(r.person_id)).length / list.length : null);
    return { signal: s, registrants_with_signal: yes.length, share_of_registrants: ratio(yes.length, regs.length), show_rate_with: observable ? sr(yes) : null, show_rate_without: observable ? sr(no) : null, lift_pp: observable && yes.length && no.length ? (sr(yes) - sr(no)) * 100 : null };
  });
  return { as_of: asOf, campaign_id: campaignId, observable, registrants: regs.length, note: observable ? 'Correlation, not causation: engaged people may simply be more interested.' : 'Show rate not observable before the event; showing how common each signal is.', signals: out };
}
