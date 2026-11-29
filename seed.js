// Seed for the *management* layer. Everything here is SIMULATED / PLANNING data, not source data.
// The source dataset (CampusFest 2025) is loaded separately and never mixed into this file.
import { DEFAULT_ASSUMPTIONS } from './engine.js';

export const TEAM = [
  { id: 'T03', name: 'Meera Iyer', role: 'Campus & college partnerships' },
  { id: 'T04', name: 'Arjun Verma', role: 'Paid social & organic' },
  { id: 'T05', name: 'Nisha Rao', role: 'Creators & community' },
  { id: 'T06', name: 'Dev Malhotra', role: 'Referrals' },
  { id: 'GAPM', name: 'Aditi Sharma', role: 'Growth APM (lead)' },
];

// Simulated per-campaign allocation of the approved ₹3,00,000 revised budget.
// The source has only a total budget; per-campaign splits are a management assumption.
export const SEED_CAMPAIGN_MGMT = {
  C01: { status: 'active', allocated_budget_inr: 45000, notes: '' },
  C02: { status: 'active', allocated_budget_inr: 95000, notes: '' },
  C03: { status: 'active', allocated_budget_inr: 60000, notes: '' },
  C04: { status: 'active', allocated_budget_inr: 35000, notes: '' },
  C05: { status: 'active', allocated_budget_inr: 20000, notes: '' },
  C06: { status: 'active', allocated_budget_inr: 20000, notes: '' },
  C07: { status: 'active', allocated_budget_inr: 25000, notes: '' },
};

// The five ranked bets from the strategy deck (slide 2) + the kill list.
// Expected visitors come from docs/model (sequential waterfall, base / stretch).
export const SEED_INITIATIVES = [
  {
    id: 'S1', rank: 1, name: 'Show-Up Engine', owner: 'Nisha Rao', status: 'planned',
    concept: 'Turn registrations into arrivals: WhatsApp utility reminders at D-7/D-3/D-1, calendar invite within 24h, "reconfirm to keep your spot" at D-5 that releases unconfirmed seats to the waitlist, and a ₹99 refundable deposit A/B test.',
    evidence: '2025: 875 of 2,800 registrants (31%) never arrived; 88 waitlisted and 29 still "interested" got no seat. Registrants who downloaded the brochure showed up at 74.7% vs 61.9%.',
    budget_base_inr: 20000, budget_stretch_inr: 25000, expected_visitors_base: 120, expected_visitors_stretch: 209,
    timeline: 'Build Dec 7–20; live from first registration; reminders peak Mar 6–13',
    kpis: ['Reconfirmation rate (D-5)', 'Show rate of registrants', 'Waitlist seats released'],
    leading_indicator: 'Reconfirmation rate by D-5',
    thresholds: { scale: 'Reconfirm >= 70% at D-5 -> add D-0 morning nudge + extend deposit arm', change: '55–70% -> rewrite copy, add friend-tag reminder', stop: '< 55% after 2 waves or deposit arm cuts registrations > 25% -> drop deposit, keep reminders' },
    test: 'Randomise 50/50 reminder cadence (3 vs 1 message) and 20% deposit arm at registration; compare show rate.',
  },
  {
    id: 'S2', rank: 2, name: 'Squad Pass referral loop', owner: 'Dev Malhotra', status: 'planned',
    concept: 'Every registrant gets a squad link. Squads of 4 that all check in get a fast lane + merch; referrer earns a reward only on verified check-in of friends.',
    evidence: '2025 Student Referrals: ₹69 per verified visitor, 78.6% show rate, 3.4% opt-outs — best efficiency in the portfolio.',
    budget_base_inr: 50000, budget_stretch_inr: 75000, expected_visitors_base: 264, expected_visitors_stretch: 475,
    timeline: 'Launch Dec 14 with registration open; reward tiers reviewed weekly',
    kpis: ['Invites sent per registrant', 'Referred registrations', 'Squad completion rate', 'Cost per verified visitor'],
    leading_indicator: 'Referred registrations per 100 registrants (k-factor)',
    thresholds: { scale: 'k >= 0.20 and cost/reg <= ₹90 -> release stretch budget', change: 'k 0.10–0.20 -> raise reward, simplify share flow', stop: 'k < 0.10 after 3 weeks -> fold into ambassadors' },
    test: 'Two reward designs (merch vs fast lane) split by registration week; measure k-factor and squad check-in.',
  },
  {
    id: 'S3', rank: 3, name: 'College Club Captains', owner: 'Meera Iyer', status: 'planned',
    concept: 'Formal partnerships with cultural/tech clubs at 80 Bengaluru colleges (of 1,148). Each club captain registers a group, owns its reminders and checks the group in together.',
    evidence: '2025 College Partnerships: 85.6% show rate (highest), ₹81 per verified visitor.',
    budget_base_inr: 60000, budget_stretch_inr: 85000, expected_visitors_base: 213, expected_visitors_stretch: 398,
    timeline: 'Outreach Dec 1–Jan 15 (before semester exams), group drives Jan 20–Mar 6',
    kpis: ['Colleges signed', 'Registrations per college', 'Group show rate'],
    leading_indicator: 'Signed colleges by Jan 15 and registrations per signed college',
    thresholds: { scale: '>= 8 regs per signed college by week 6 -> add 20 colleges', change: '4–8 -> add captain incentives', stop: '< 4 regs per college -> stop new sign-ups, keep top 20' },
    test: 'Stagger launches across 4 college clusters; compare per-college yield.',
  },
  {
    id: 'S4', rank: 4, name: 'Lead Rescue', owner: 'Arjun Verma', status: 'planned',
    concept: 'Re-engage identified people who showed interest but never registered (700 in 2025, 19% of identified people) and form-start abandoners via WhatsApp/email and a small retargeting audience.',
    evidence: '2025: 700 identified external people (L-prefixed) never registered; 280 of them came from Paid Social.',
    budget_base_inr: 15000, budget_stretch_inr: 20000, expected_visitors_base: 72, expected_visitors_stretch: 150,
    timeline: 'Weekly batches from Jan 5; final push Mar 1–10',
    kpis: ['Rescue rate (leads -> registrations)', 'Opt-out rate of rescued leads'],
    leading_indicator: 'Rescue rate per weekly batch',
    thresholds: { scale: 'Rescue >= 20% -> extend to all reg-start abandoners', change: '10–20% -> new offer/creative', stop: '< 10% or opt-outs > 5% -> stop' },
    test: 'Holdout 20% of each weekly lead batch to measure true incremental registrations.',
  },
  {
    id: 'S5', rank: 5, name: 'Ambassadors paid per verified check-in', owner: 'Meera Iyer', status: 'planned',
    concept: 'Re-base the ambassador incentive from registrations to verified check-ins with a weekly leaderboard; same budget.',
    evidence: '2025 Campus Ambassadors: 520 registrations but 75% show rate and ₹108 per visitor; paying on arrivals aligns incentives with the target.',
    budget_base_inr: 0, budget_stretch_inr: 0, expected_visitors_base: 21, expected_visitors_stretch: 35,
    timeline: 'Brief ambassadors Dec 10; payouts after event',
    kpis: ['Ambassador-sourced show rate', 'Active ambassadors per week'],
    leading_indicator: 'Reconfirmation rate of ambassador-sourced registrants',
    thresholds: { scale: 'Show >= 82% -> add 20 ambassadors in non-partner colleges', change: '75–82% -> add team bonus', stop: 'Active ambassadors drop > 30% -> revert to hybrid incentive' },
    test: 'Before/after vs 2025 baseline (75%); monitor weekly.',
  },
  {
    id: 'K', rank: null, name: 'Kill list: broad paid prospecting & macro-creator posts', owner: 'Arjun Verma', status: 'planned',
    concept: 'Cut Paid Social from ₹93k to ₹33k (retargeting + lookalikes of verified attendees only) and Creators from ₹59k to ₹35k (micro-creators with attendance-linked fees). Freed budget funds S2 and S3.',
    evidence: '2025: Paid Social ₹274/visitor, 50% show, 12.2% opt-outs; Creator Partners ₹337/visitor, 50% show. Cutting them loses ~299 visitors but frees ~₹1.05L (₹352 per lost visitor) that buys ~2x more visitors in S2/S3.',
    budget_base_inr: -105255, budget_stretch_inr: -97255, expected_visitors_base: -299, expected_visitors_stretch: -248,
    timeline: 'Effective from launch',
    kpis: ['Paid cost per verified visitor', 'Opt-out rate'],
    leading_indicator: 'Paid cost per registration vs ₹120 cap',
    thresholds: { scale: 'n/a', change: 'If retargeting cost/reg < ₹100 for 2 weeks, allow +₹10k', stop: 'Opt-outs > 10% -> pause' },
    test: 'Geo/time holdout on retargeting to confirm incrementality.',
  },
];

function isoDaysFrom(base, n) {
  const d = new Date(`${base}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function seedTasks(today) {
  const t = (n) => isoDaysFrom(today, n);
  const mk = (id, title, extra) => ({ id, title, status: 'todo', priority: 'P1', created_by: 'seed', created_at: `${today}T09:00:00`, description: '', campaign_id: null, initiative_id: null, owner: 'Aditi Sharma', due_date: t(7), kpi: '', ...extra });
  return [
    mk('T-001', 'Book WhatsApp Business API provider and get reminder templates approved as Utility', { initiative_id: 'S1', owner: 'Nisha Rao', due_date: t(-3), status: 'in_progress', priority: 'P0', kpi: 'Templates approved' }),
    mk('T-002', 'Design Squad Pass reward tiers and referral link flow', { initiative_id: 'S2', campaign_id: 'C05', owner: 'Dev Malhotra', due_date: t(6), priority: 'P0', kpi: 'k-factor >= 0.20' }),
    mk('T-003', 'Shortlist 120 Bengaluru colleges and contact club presidents (target 80 signed)', { initiative_id: 'S3', campaign_id: 'C04', owner: 'Meera Iyer', due_date: t(10), status: 'in_progress', priority: 'P0', kpi: 'Colleges signed' }),
    mk('T-004', 'Cap Paid Social at ₹33k; rebuild audiences as retargeting + lookalikes of 2025 verified attendees', { initiative_id: 'K', campaign_id: 'C02', owner: 'Arjun Verma', due_date: t(-1), priority: 'P0', kpi: 'Paid cost/registration <= ₹120' }),
    mk('T-005', 'Export 2025 unregistered leads with consent status for Lead Rescue batch 1', { initiative_id: 'S4', owner: 'Arjun Verma', due_date: t(14), priority: 'P1', kpi: 'Rescue rate' }),
    mk('T-006', 'Rewrite ambassador agreement: payout per verified check-in', { initiative_id: 'S5', campaign_id: 'C01', owner: 'Meera Iyer', due_date: t(9), priority: 'P1' }),
    mk('T-007', 'Confirm venue capacity (3,000/day) and add 2 extra scanner lanes for squads', { owner: 'Aditi Sharma', due_date: t(21), priority: 'P1', kpi: 'Admissions per lane-hour' }),
    mk('T-008', 'Move creator deals to attendance-linked fees; drop macro posts', { initiative_id: 'K', campaign_id: 'C03', owner: 'Nisha Rao', due_date: t(12), priority: 'P1' }),
    mk('T-009', 'Set up weekly growth review using the Growth Center (Mondays 10:00)', { owner: 'Aditi Sharma', due_date: t(2), status: 'done', priority: 'P2' }),
  ];
}

export function seedWorkspace(today) {
  return {
    version: 1,
    created_at: `${today}T09:00:00`,
    plan: { name: 'CampusFest 2027 — Bengaluru', event_dates: '13–14 March 2027', city: 'Bengaluru', base_target_visitors: 2580, stretch_target_visitors: 3280, base_budget_inr: 300000, stretch_budget_inr: 353000, venue_capacity_per_day: 3000 },
    team: TEAM,
    campaignMgmt: JSON.parse(JSON.stringify(SEED_CAMPAIGN_MGMT)),
    assumptions: JSON.parse(JSON.stringify(DEFAULT_ASSUMPTIONS)),
    initiatives: JSON.parse(JSON.stringify(SEED_INITIATIVES)),
    tasks: seedTasks(today),
    activity: [{ at: `${today}T09:00:00`, actor: 'system', action: 'Workspace created from seed (simulated management data).' }],
    nextTaskNumber: 10,
  };
}
