// Tools the AI Growth Analyst can call. Read tools run the same engine functions the dashboard
// uses, on the CURRENT in-app data (including the user's edits/imports). Write tools never
// mutate anything: they create a proposal that the user must confirm in the chat UI.
import { overview, campaignMetrics, funnel, recommendations, timeSeries, dataQuality, taskStats, leadingIndicators, TS_METRICS, UNATTRIBUTED, campaignName } from './engine.js';
import { runQuery, calculate, QUERY_TABLES } from './query.js';

const TASK_STATUSES = ['todo', 'in_progress', 'blocked', 'done'];
const CAMPAIGN_STATUSES = ['planned', 'active', 'scaling', 'paused', 'stopped'];
const INITIATIVE_STATUSES = ['planned', 'testing', 'scaling', 'paused', 'stopped', 'done'];
const CAMPAIGN_FIELDS = ['campaign_id', 'campaign_name', 'channel', 'owner_name', 'status', 'allocated_budget_inr', 'spend_inr', 'budget_used_pct', 'impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts_anon', 'identified_people', 'engaged_people', 'brochure_people', 'question_people', 'reg_start_people', 'opted_out_people', 'registrations', 'confirmed', 'interested', 'waitlisted', 'cancelled', 'visitors', 'visitors_multi_day', 'committed_registrants', 'ctr', 'click_to_session', 'session_to_start_anon', 'people_to_registration', 'confirm_rate', 'cancel_rate', 'show_rate', 'optout_rate', 'commitment_rate', 'cost_per_identified_person', 'cost_per_registration', 'cost_per_visitor', 'notes'];

const asOfProp = { type: 'string', description: 'Snapshot date YYYY-MM-DD (end of day IST). Omit to use the date currently selected in the dashboard.' };

export const TOOL_DEFS = [
  { name: 'get_overview', description: 'Headline KPIs at a snapshot date: targets (version in force), actuals (identified external people, registrants, status mix, unique verified visitors, admissions, walk-ins, spend), % of target, pacing/run-rate, projection with its stated basis, event phase.', parameters: { type: 'object', properties: { as_of: asOfProp } } },
  { name: 'get_campaign_performance', description: 'Per-campaign metrics at a snapshot date: anonymous events (impressions, clicks, sessions, form starts), identified people, registrations & latest status mix, verified visitors (attributed by recorded acquisition source), spend, allocated budget, conversion rates, cost per registration/visitor, opt-outs, management status. Includes an "Unattributed" row for walk-ins.', parameters: { type: 'object', properties: { as_of: asOfProp, campaign_ids: { type: 'array', items: { type: 'string' }, description: 'Optional filter, e.g. ["C02"]' }, fields: { type: 'array', items: { type: 'string' }, description: `Optional subset of fields. Available: ${CAMPAIGN_FIELDS.join(', ')}` } } } },
  { name: 'get_funnel', description: 'Stage-by-stage funnel (impressions -> clicks -> sessions -> form starts | identified people -> registered -> confirmed -> verified visitors) with conversion between stages, for all campaigns or one campaign. Notes where the funnel switches from anonymous events to identified people.', parameters: { type: 'object', properties: { as_of: asOfProp, campaign_id: { type: 'string' } } } },
  { name: 'get_recommendations', description: 'Rule-based Scale / Keep / Fix / Stop decision per campaign with evidence, bottleneck stage vs portfolio, thresholds used and suggested action. Rules and thresholds are editable by the team, so always report the thresholds when citing a decision.', parameters: { type: 'object', properties: { as_of: asOfProp } } },
  { name: 'get_time_series', description: `Daily or weekly series up to the snapshot date. Metrics: ${TS_METRICS.join(', ')} plus cumulative_registrations, cumulative_identified_people, cumulative_spend_inr.`, parameters: { type: 'object', properties: { metrics: { type: 'array', items: { type: 'string' } }, campaign_id: { type: 'string' }, granularity: { type: 'string', enum: ['day', 'week'] }, start: { type: 'string', description: 'YYYY-MM-DD' }, end: { type: 'string', description: 'YYYY-MM-DD' }, as_of: asOfProp }, required: ['metrics'] } },
  { name: 'compare_periods', description: 'Compare activity totals (spend, impressions, clicks, sessions, form starts, new identified people, registrations, cancellations, opt-outs) between two date ranges, optionally for one campaign. Use to explain trends ("what changed").', parameters: { type: 'object', properties: { period_a_start: { type: 'string' }, period_a_end: { type: 'string' }, period_b_start: { type: 'string' }, period_b_end: { type: 'string' }, campaign_id: { type: 'string' } }, required: ['period_a_start', 'period_a_end', 'period_b_start', 'period_b_end'] } },
  { name: 'query_data', description: `Flexible read-only query over deduplicated, snapshot-filtered tables for questions the other tools do not cover. Tables: ${Object.entries(QUERY_TABLES).map(([k, v]) => `${k} (${v.desc})`).join(' || ')}. Date fields can be bucketed with suffix :date, :week, :month, :hour (e.g. "occurred_at:date"). If a field does not exist the error lists available fields.`, parameters: { type: 'object', properties: { table: { type: 'string', enum: Object.keys(QUERY_TABLES) }, filters: { type: 'array', items: { type: 'object', properties: { field: { type: 'string' }, op: { type: 'string', enum: ['eq', 'neq', 'in', 'nin', 'gt', 'gte', 'lt', 'lte', 'contains', 'is_null', 'not_null'] }, value: {} }, required: ['field'] } }, group_by: { type: 'array', items: { type: 'string' } }, aggregate: { type: 'string', enum: ['count', 'count_distinct', 'sum', 'avg', 'min', 'max', 'rows'] }, field: { type: 'string', description: 'Field for count_distinct/sum/avg/min/max' }, fields: { type: 'array', items: { type: 'string' }, description: 'Columns to return when aggregate=rows' }, sort: { type: 'string', enum: ['desc', 'asc', 'key'] }, limit: { type: 'integer' }, as_of: asOfProp }, required: ['table'] } },
  { name: 'calculate', description: 'Exact arithmetic. ALWAYS use this for any number you derive (differences, ratios, percentages, projections) instead of mental math. Supports + - * / ^ % ( ) and round(x,d), min, max, abs, sqrt, floor, ceil, pow. Do not use thousands separators.', parameters: { type: 'object', properties: { expression: { type: 'string' }, label: { type: 'string', description: 'What this calculation represents' } }, required: ['expression'] } },
  { name: 'get_data_dictionary', description: 'Definitions, business rules, attribution logic, what is sourced vs simulated vs assumed, and a list of questions the data CANNOT answer. Call this when unsure whether data exists.', parameters: { type: 'object', properties: {} } },
  { name: 'get_leading_indicators', description: 'Which pre-event engagement signals (brochure download, question submitted, email open/click, opt-out) predicted attendance: show rate of registrants with vs without each signal (observable after the event starts). Optional campaign filter.', parameters: { type: 'object', properties: { as_of: asOfProp, campaign_id: { type: 'string' } } } },
  { name: 'get_data_quality', description: 'Duplicates removed per table, person types, check-in audit (denied/pending/unverified/non-external excluded), vendor-credit spend rows.', parameters: { type: 'object', properties: { as_of: asOfProp } } },
  { name: 'list_tasks', description: 'Execution tasks with filters. Overdue = not done and due_date before today (real calendar date).', parameters: { type: 'object', properties: { status: { type: 'string', enum: TASK_STATUSES }, owner: { type: 'string' }, campaign_id: { type: 'string' }, initiative_id: { type: 'string' }, overdue_only: { type: 'boolean' } } } },
  { name: 'list_initiatives', description: 'The ranked growth bets (S1..S5) and kill list (K) for the next edition: owner, status, budget, expected incremental visitors (base/stretch), KPIs, leading indicator and scale/change/stop thresholds. These are PLAN assumptions, not observed results.', parameters: { type: 'object', properties: {} } },
  { name: 'propose_create_task', description: 'Propose a new task in the execution board. Does NOT create it: the user must click Confirm. Use after giving a recommendation the user wants to act on.', parameters: { type: 'object', properties: { title: { type: 'string' }, description: { type: 'string', description: 'Why: the insight and evidence behind the task' }, owner: { type: 'string' }, due_date: { type: 'string', description: 'YYYY-MM-DD' }, priority: { type: 'string', enum: ['P0', 'P1', 'P2'] }, campaign_id: { type: 'string' }, initiative_id: { type: 'string' }, kpi: { type: 'string', description: 'Metric + threshold that defines done/success' } }, required: ['title'] } },
  { name: 'propose_update_task', description: 'Propose changes to an existing task (status, owner, due_date, priority, title, description, kpi). Requires user confirmation.', parameters: { type: 'object', properties: { task_id: { type: 'string' }, changes: { type: 'object', properties: { status: { type: 'string', enum: TASK_STATUSES }, owner: { type: 'string' }, due_date: { type: 'string' }, priority: { type: 'string', enum: ['P0', 'P1', 'P2'] }, title: { type: 'string' }, description: { type: 'string' }, kpi: { type: 'string' } } } }, required: ['task_id', 'changes'] } },
  { name: 'propose_update_campaign', description: 'Propose a campaign management change: status (planned|active|scaling|paused|stopped), allocated_budget_inr, owner_name, notes. Requires user confirmation.', parameters: { type: 'object', properties: { campaign_id: { type: 'string' }, changes: { type: 'object', properties: { status: { type: 'string', enum: CAMPAIGN_STATUSES }, allocated_budget_inr: { type: 'number' }, owner_name: { type: 'string' }, notes: { type: 'string' } } } }, required: ['campaign_id', 'changes'] } },
  { name: 'propose_update_initiative', description: 'Propose changing an initiative (S1..S5, K) status or owner. Requires user confirmation.', parameters: { type: 'object', properties: { initiative_id: { type: 'string' }, changes: { type: 'object', properties: { status: { type: 'string', enum: INITIATIVE_STATUSES }, owner: { type: 'string' } } } }, required: ['initiative_id', 'changes'] } },
];

export const openAITools = () => TOOL_DEFS.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));

// ---------------------------------------------------------------------------- helpers
function compact(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? v : Math.round(v * 10000) / 10000;
  if (Array.isArray(v)) return v.map(compact);
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) o[k] = compact(x);
    return o;
  }
  return v;
}
function resolveAsOf(args, ctx) {
  const d = args?.as_of || ctx.asOf;
  const { history_start: s, history_end: e } = ctx.ds.meta;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error(`as_of must be YYYY-MM-DD, got "${d}".`);
  if (d < s || d > e) throw new Error(`as_of ${d} is outside the data coverage (${s} to ${e}). The data cannot describe that date.`);
  return d;
}
function checkCampaign(ctx, id) {
  if (!id) return null;
  const ok = (ctx.ds.campaigns || []).some((c) => c.campaign_id === id) || id === UNATTRIBUTED;
  if (!ok) throw new Error(`Unknown campaign_id "${id}". Valid: ${(ctx.ds.campaigns || []).map((c) => `${c.campaign_id}=${c.campaign_name}`).join(', ')}`);
  return id;
}
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

function dataDictionary(ctx) {
  const ws = ctx.workspace;
  return {
    sourced_facts: `Source: ${ctx.ds.meta.source}. Fictional event ${ctx.ds.meta.event_name} held ${ctx.ds.meta.event_starts_at} to ${ctx.ds.meta.event_ends_at} (IST). Records cover ${ctx.ds.meta.history_start} to ${ctx.ds.meta.history_end}.${ctx.ds.meta.edited ? ' NOTE: the dataset has been edited or imported by the user in this app.' : ''}`,
    definitions: {
      identified_external_people: 'Distinct person_id with person_type=external and first_seen_at <= snapshot.',
      registrants: 'Distinct external people with a registration created <= snapshot (one registration per person).',
      registration_status: 'Latest status version (effective_at <= snapshot) per registration_id: confirmed, interested, waitlisted, cancelled.',
      unique_verified_visitors: 'Distinct external person_id with at least one check-in where result=admitted AND verification=verified, occurred <= snapshot. Denied, pending, unverified, internal, staff and test records are excluded. Multiple admissions (e.g. both days) count once.',
      admissions: 'Count of admitted+verified external check-in events (a person attending both days = 2 admissions).',
      walk_ins: 'Verified visitors with no registration/campaign (first_touch_source=walk_in): reported as "Unattributed".',
      attribution: 'Campaign credit = recorded acquisition source on the registration (equals the person\'s first campaign in this data). This is single-touch; interactions with other campaigns are not credited. Alternative attributions would change per-campaign numbers.',
      spend: 'Net posted marketing ledger (debits minus credits) by activity_date. Negative rows are vendor credits.',
      show_rate: 'Verified visitors / registrations for a campaign (only observable once the event has happened).',
      anonymous_metrics: 'impressions, clicks, reported_reach, landing_page_sessions, registration_starts are anonymous platform event counts. They are NOT people, overlap across days, and cannot be summed into unique reach.',
      targets: 'Target versions take effect at effective_at; the version in force at the snapshot applies (budget rose from ₹2.4L to ₹3.0L on 2025-03-15).',
    },
    simulated_or_assumed: {
      campaign_allocated_budgets: 'Per-campaign allocated budgets are SIMULATED management data (source only has a total budget).',
      tasks_initiatives_owners_of_tasks: 'Tasks and initiatives are the team\'s plan for CampusFest 2027 Bengaluru (simulated).',
      projections: `Pre-event projections use ASSUMPTIONS: show rate ${ws?.assumptions?.show_rate_confirmed}, walk-ins ${ws?.assumptions?.walk_ins}. ${ws?.assumptions?.show_rate_source || ''}`,
      decision_thresholds: ws?.assumptions?.thresholds,
      initiative_expected_visitors: 'Model outputs from the strategy deck (elasticity 0.7 diminishing returns), not observed results.',
    },
    cannot_answer: [
      'Demographics (gender, age, year of study), college/university of a person, home location or city of attendees',
      'Ticket prices, revenue, or sponsorship cash (this is the attendee track; no sponsor data loaded)',
      'Unique reach across days or cross-campaign deduplicated audience size',
      'Causal/incremental impact of a campaign (attribution is observational, single-touch; no holdout data)',
      'Creative-level, ad-set-level, post-level or creator-level performance (only campaign-day aggregates exist)',
      'Why a specific person did or did not attend, satisfaction/NPS, on-site behaviour after entry, dwell time',
      'Anything after the history end date or about CampusFest 2027 outcomes (only plans exist)',
      'Weather, competitor events, exam calendars or other external factors (not in the data)',
    ],
    tables: QUERY_TABLES,
  };
}

function sumPeriod(ds, start, end, campaignId) {
  const asOf = end > ds.meta.history_end ? ds.meta.history_end : end;
  const ts = timeSeries(ds, asOf, { campaignId, granularity: 'day', start, end: asOf });
  const keys = ['spend_inr', 'impressions', 'clicks', 'landing_page_sessions', 'registration_starts_anon', 'identified_people', 'registrations', 'cancellations', 'opt_outs', 'admissions'];
  const out = Object.fromEntries(keys.map((k) => [k, ts.reduce((s, r) => s + r[k], 0)]));
  out.days = ts.length;
  out.cost_per_registration = out.registrations ? out.spend_inr / out.registrations : null;
  out.ctr = out.impressions ? out.clicks / out.impressions : null;
  return out;
}

// ---------------------------------------------------------------------------- executor
export function executeTool(name, args, ctx) {
  try {
    const r = run(name, args || {}, ctx);
    return compact(r);
  } catch (e) {
    return { error: e.message };
  }
}

function run(name, args, ctx) {
  const { ds, workspace } = ctx;
  switch (name) {
    case 'get_overview':
      return overview(ds, workspace, resolveAsOf(args, ctx));
    case 'get_campaign_performance': {
      const asOf = resolveAsOf(args, ctx);
      (args.campaign_ids || []).forEach((id) => checkCampaign(ctx, id));
      let rows = campaignMetrics(ds, workspace, asOf);
      if (args.campaign_ids?.length) rows = rows.filter((r) => args.campaign_ids.includes(r.campaign_id));
      const fields = args.fields?.length ? ['campaign_id', 'campaign_name', ...args.fields.filter((f) => CAMPAIGN_FIELDS.includes(f))] : CAMPAIGN_FIELDS;
      return { as_of: asOf, attribution: 'recorded acquisition source (single-touch); walk-ins are Unattributed', allocated_budget_note: 'allocated_budget_inr is simulated management data', campaigns: rows.map((r) => Object.fromEntries(fields.map((f) => [f, r[f]]))) };
    }
    case 'get_funnel':
      return funnel(ds, workspace, resolveAsOf(args, ctx), checkCampaign(ctx, args.campaign_id));
    case 'get_recommendations':
      return recommendations(ds, workspace, resolveAsOf(args, ctx));
    case 'get_time_series': {
      const asOf = resolveAsOf(args, ctx);
      const allowed = [...TS_METRICS, 'cumulative_registrations', 'cumulative_identified_people', 'cumulative_spend_inr'];
      const bad = (args.metrics || []).filter((m) => !allowed.includes(m));
      if (bad.length) throw new Error(`Unknown metrics ${bad.join(', ')}. Allowed: ${allowed.join(', ')}`);
      const gran = args.granularity || 'week';
      const ts = timeSeries(ds, asOf, { campaignId: checkCampaign(ctx, args.campaign_id), granularity: gran, start: isDate(args.start) ? args.start : null, end: isDate(args.end) ? args.end : null });
      const rows = ts.map((r) => Object.fromEntries([['date', r.date], ...args.metrics.map((m) => [m, r[m]])]));
      const trimmed = rows.length > 120 ? rows.slice(-120) : rows;
      return { as_of: asOf, granularity: gran, campaign: args.campaign_id ? campaignName(ds, args.campaign_id) : 'all', note: gran === 'week' ? 'Weeks start Monday; partial first/last weeks possible.' : undefined, truncated_to_last_120: rows.length > 120, series: trimmed };
    }
    case 'compare_periods': {
      ['period_a_start', 'period_a_end', 'period_b_start', 'period_b_end'].forEach((k) => { if (!isDate(args[k])) throw new Error(`${k} must be YYYY-MM-DD`); });
      const cid = checkCampaign(ctx, args.campaign_id);
      const a = sumPeriod(ds, args.period_a_start, args.period_a_end, cid);
      const b = sumPeriod(ds, args.period_b_start, args.period_b_end, cid);
      const change = {};
      for (const k of Object.keys(a)) if (typeof a[k] === 'number' && typeof b[k] === 'number') change[k] = { abs: b[k] - a[k], pct: a[k] ? (b[k] - a[k]) / a[k] : null };
      return { campaign: cid ? campaignName(ds, cid) : 'all', period_a: { from: args.period_a_start, to: args.period_a_end, ...a }, period_b: { from: args.period_b_start, to: args.period_b_end, ...b }, change_b_vs_a: change, caution: 'Periods of different length are not normalised; compare per-day values if lengths differ.' };
    }
    case 'query_data':
      return runQuery({ ...args, filters: args.filters || [], group_by: args.group_by?.length ? args.group_by : null }, { ds, workspace, asOf: resolveAsOf(args, ctx) });
    case 'calculate':
      return { expression: args.expression, label: args.label, result: calculate(args.expression) };
    case 'get_data_dictionary':
      return dataDictionary(ctx);
    case 'get_leading_indicators':
      return leadingIndicators(ds, resolveAsOf(args, ctx), checkCampaign(ctx, args.campaign_id));
    case 'get_data_quality':
      return dataQuality(ds, resolveAsOf(args, ctx));
    case 'list_tasks': {
      let tasks = workspace.tasks || [];
      if (args.status) tasks = tasks.filter((t) => t.status === args.status);
      if (args.owner) tasks = tasks.filter((t) => (t.owner || '').toLowerCase().includes(args.owner.toLowerCase()));
      if (args.campaign_id) tasks = tasks.filter((t) => t.campaign_id === args.campaign_id);
      if (args.initiative_id) tasks = tasks.filter((t) => t.initiative_id === args.initiative_id);
      if (args.overdue_only) tasks = tasks.filter((t) => t.status !== 'done' && t.due_date && t.due_date < ctx.today);
      return { today: ctx.today, stats: taskStats(workspace, ctx.today), tasks: tasks.slice(0, 60).map((t) => ({ id: t.id, title: t.title, owner: t.owner, status: t.status, priority: t.priority, due_date: t.due_date, overdue: t.status !== 'done' && t.due_date && t.due_date < ctx.today, campaign: t.campaign_id ? campaignName(ds, t.campaign_id) : null, initiative_id: t.initiative_id, kpi: t.kpi, created_by: t.created_by })) };
    }
    case 'list_initiatives':
      return { note: 'Plan for CampusFest 2027 Bengaluru. Expected visitors are model estimates (assumptions), not results.', plan: workspace.plan, initiatives: workspace.initiatives };
    case 'propose_create_task': {
      if (!args.title || String(args.title).trim().length < 4) throw new Error('A task needs a descriptive title.');
      if (args.campaign_id) checkCampaign(ctx, args.campaign_id);
      if (args.initiative_id && !workspace.initiatives.some((i) => i.id === args.initiative_id)) throw new Error(`Unknown initiative_id ${args.initiative_id}. Valid: ${workspace.initiatives.map((i) => i.id).join(', ')}`);
      if (args.due_date && !isDate(args.due_date)) throw new Error('due_date must be YYYY-MM-DD');
      const warnings = [];
      if (args.owner && !(workspace.team || []).some((m) => m.name.toLowerCase() === args.owner.toLowerCase())) warnings.push(`Owner "${args.owner}" is not in the team list (${(workspace.team || []).map((m) => m.name).join(', ')}).`);
      if (args.due_date && args.due_date < ctx.today) warnings.push(`Due date ${args.due_date} is already in the past (today is ${ctx.today}).`);
      const p = ctx.propose({ kind: 'create_task', payload: { title: args.title, description: args.description || '', owner: args.owner || 'Aditi Sharma', due_date: args.due_date || null, priority: args.priority || 'P1', campaign_id: args.campaign_id || null, initiative_id: args.initiative_id || null, kpi: args.kpi || '' }, warnings });
      return { status: 'awaiting_user_confirmation', proposal_id: p.id, warnings, instruction: 'Nothing has been created yet. Tell the user a confirmation card is shown and the task is created only if they click Confirm.' };
    }
    case 'propose_update_task': {
      const t = (workspace.tasks || []).find((x) => x.id === args.task_id);
      if (!t) throw new Error(`Task ${args.task_id} not found. Use list_tasks to find ids.`);
      const changes = args.changes || {};
      if (!Object.keys(changes).length) throw new Error('No changes given.');
      if (changes.due_date && !isDate(changes.due_date)) throw new Error('due_date must be YYYY-MM-DD');
      const p = ctx.propose({ kind: 'update_task', payload: { task_id: t.id, changes, before: Object.fromEntries(Object.keys(changes).map((k) => [k, t[k]])), title: t.title } });
      return { status: 'awaiting_user_confirmation', proposal_id: p.id, instruction: 'Nothing has changed yet; the user must click Confirm.' };
    }
    case 'propose_update_campaign': {
      checkCampaign(ctx, args.campaign_id);
      const changes = args.changes || {};
      if (!Object.keys(changes).length) throw new Error('No changes given.');
      if (changes.allocated_budget_inr !== undefined && (!Number.isFinite(Number(changes.allocated_budget_inr)) || Number(changes.allocated_budget_inr) < 0)) throw new Error('allocated_budget_inr must be a non-negative number');
      const before = workspace.campaignMgmt?.[args.campaign_id] || {};
      const warnings = [];
      if (changes.allocated_budget_inr !== undefined) {
        const total = Object.entries(workspace.campaignMgmt || {}).reduce((s, [id, m]) => s + (id === args.campaign_id ? Number(changes.allocated_budget_inr) : (m.allocated_budget_inr || 0)), 0);
        const budget = overview(ds, workspace, ctx.asOf).target?.marketing_budget_inr;
        if (budget && total > budget) warnings.push(`Total allocations would be ₹${total.toLocaleString('en-IN')}, above the approved budget ₹${budget.toLocaleString('en-IN')}.`);
      }
      const p = ctx.propose({ kind: 'update_campaign', payload: { campaign_id: args.campaign_id, campaign_name: campaignName(ds, args.campaign_id), changes, before: Object.fromEntries(Object.keys(changes).map((k) => [k, before[k] ?? null])) }, warnings });
      return { status: 'awaiting_user_confirmation', proposal_id: p.id, warnings, instruction: 'Nothing has changed yet; the user must click Confirm.' };
    }
    case 'propose_update_initiative': {
      const i = (workspace.initiatives || []).find((x) => x.id === args.initiative_id);
      if (!i) throw new Error(`Initiative ${args.initiative_id} not found. Valid: ${(workspace.initiatives || []).map((x) => x.id).join(', ')}`);
      const p = ctx.propose({ kind: 'update_initiative', payload: { initiative_id: i.id, name: i.name, changes: args.changes || {}, before: Object.fromEntries(Object.keys(args.changes || {}).map((k) => [k, i[k]])) } });
      return { status: 'awaiting_user_confirmation', proposal_id: p.id, instruction: 'Nothing has changed yet; the user must click Confirm.' };
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}
