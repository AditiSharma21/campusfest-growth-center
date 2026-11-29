// Verifies the JS engine against independently computed pandas ground truth (see tests/ground_truth.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { overview, campaignMetrics, funnel, recommendations, dataQuality, timeSeries } from './engine.js';

const ds = JSON.parse(fs.readFileSync(new URL('./campusfest_2025.json', import.meta.url)));
const byName = (rows) => Object.fromEntries(rows.map((r) => [r.campaign_name, r]));

test('final snapshot (2025-04-20) headline metrics match pandas ground truth', () => {
  const o = overview(ds, {}, '2025-04-20');
  assert.equal(o.actuals.identified_external_people, 3625);
  assert.equal(o.actuals.external_registrants, 2800);
  assert.equal(o.actuals.unique_verified_external_visitors, 2050);
  assert.equal(o.actuals.verified_external_admissions, 3250);
  assert.equal(o.actuals.walk_in_visitors_unattributed, 125);
  assert.equal(o.actuals.multi_day_visitors, 725);
  assert.equal(o.actuals.manual_only_visitors, 165);
  assert.equal(o.actuals.marketing_spend_inr, 274000);
  assert.deepEqual(o.actuals.registration_status, { confirmed: 2500, interested: 29, waitlisted: 88, cancelled: 183, no_status: 0 });
  assert.equal(o.target.version, 'Attendee revised plan');
  assert.equal(o.target.unique_external_visitors_goal, 2200);
  assert.equal(o.actuals.visitors_by_day['2025-04-12'], 1430);
  assert.equal(o.actuals.visitors_by_day['2025-04-13'], 1345);
});

test('per-campaign attribution matches ground truth', () => {
  const c = byName(campaignMetrics(ds, {}, '2025-04-20'));
  const expect = { 'Campus Ambassadors': [520, 390, 42000, 600], 'College Partnerships': [450, 385, 31000, 500], 'Community Groups': [200, 165, 16000, 250], 'Creator Partners': [350, 175, 59000, 490], 'Organic Search': [250, 195, 14000, 290], 'Paid Social': [680, 340, 93000, 960], 'Student Referrals': [350, 275, 19000, 410] };
  for (const [n, [regs, vis, spend, ppl]] of Object.entries(expect)) {
    assert.equal(c[n].registrations, regs, n); assert.equal(c[n].visitors, vis, n); assert.equal(c[n].spend_inr, spend, n); assert.equal(c[n].identified_people, ppl, n);
  }
  assert.equal(c['Paid Social'].opted_out_people, 117);
  assert.equal(c['Paid Social'].cancelled, 60);
  // 40 internal registrants are tagged Organic Search; they must not inflate external counts.
  assert.equal(c['Organic Search'].registrations, 250);
});

test('anonymous totals and dedupe counts', () => {
  const f = funnel(ds, {}, '2025-04-20');
  const v = Object.fromEntries(f.stages.map((s) => [s.key, s.value]));
  assert.equal(v.impressions, 1029015); assert.equal(v.clicks, 32070); assert.equal(v.landing_page_sessions, 24645); assert.equal(v.registration_starts_anon, 5548);
  const q = dataQuality(ds, '2025-04-20');
  assert.deepEqual(q.duplicates_removed, { daily_marketing: 2, people: 0, interactions: 0, registrations: 0, registration_history: 4, checkins: 20 });
});

test('target version switches on 2025-03-15 and no future leakage', () => {
  const a = overview(ds, {}, '2025-03-14');
  assert.equal(a.target.version, 'Attendee launch plan');
  assert.equal(a.target.marketing_budget_inr, 240000);
  assert.equal(a.actuals.unique_verified_external_visitors, 0);
  const b = overview(ds, {}, '2025-03-15');
  assert.equal(b.target.version, 'Attendee revised plan');
  assert.equal(a.phase, 'pre-event');
  assert.ok(a.projection.projected_visitors > 0);
});

test('decision rules reproduce the strategy diagnosis', () => {
  const r = Object.fromEntries(recommendations(ds, {}, '2025-04-20').items.map((i) => [i.campaign_name, i.decision]));
  assert.equal(r['Paid Social'], 'Stop / restructure');
  assert.equal(r['Creator Partners'], 'Stop / restructure');
  assert.equal(r['Student Referrals'], 'Scale');
  assert.equal(r['College Partnerships'], 'Scale');
});

test('time series sums agree with totals', () => {
  const ts = timeSeries(ds, '2025-04-20');
  assert.equal(ts.reduce((s, r) => s + r.spend_inr, 0), 274000);
  assert.equal(ts.reduce((s, r) => s + r.registrations, 0), 2800);
  assert.equal(ts.reduce((s, r) => s + r.visitors_first_admission, 0), 2050);
});
