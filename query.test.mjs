import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runQuery, calculate } from './query.js';
const ds = JSON.parse(fs.readFileSync(new URL('./campusfest_2025.json', import.meta.url)));
const ctx = { ds, workspace: { tasks: [{ id: 'T-1', owner: 'Meera Iyer', status: 'todo' }, { id: 'T-2', owner: 'Meera Iyer', status: 'done' }] }, asOf: '2025-04-20' };

test('count distinct verified external visitors via generic query', () => {
  const r = runQuery({ table: 'checkins', filters: [{ field: 'counts_as_attendance', op: 'eq', value: true }], aggregate: 'count_distinct', field: 'person_id' }, ctx);
  assert.equal(r.value, 2050);
});
test('manual verified admissions grouped by day', () => {
  const r = runQuery({ table: 'checkins', filters: [{ field: 'counts_as_attendance', op: 'eq', value: true }, { field: 'source', op: 'eq', value: 'manual' }], group_by: 'occurred_at:date', aggregate: 'count', sort: 'key' }, ctx);
  assert.equal(r.groups.reduce((s, g) => s + g.value, 0), 305); // 307 raw rows incl. 2 import duplicates
});
test('opt-outs by campaign and unknown fields error helpfully', () => {
  const r = runQuery({ table: 'interactions', filters: [{ field: 'event_type', op: 'eq', value: 'opted_out' }], group_by: 'campaign_name', aggregate: 'count_distinct', field: 'person_id' }, ctx);
  assert.equal(r.groups[0].group, 'Paid Social'); assert.equal(r.groups[0].value, 117);
  assert.throws(() => runQuery({ table: 'people', filters: [{ field: 'gender', op: 'eq', value: 'F' }] }, ctx), /does not exist/);
});
test('latest status as of a past date respects snapshot', () => {
  const r = runQuery({ table: 'registrations', filters: [{ field: 'person_type', op: 'eq', value: 'external' }], group_by: 'latest_status', aggregate: 'count' }, { ...ctx, asOf: '2025-04-20' });
  assert.equal(r.groups.find((g) => g.group === 'confirmed').value, 2500);
  const early = runQuery({ table: 'registrations', aggregate: 'count' }, { ...ctx, asOf: '2025-02-01' });
  assert.ok(early.value < 200);
});
test('workspace tables are queryable', () => {
  assert.equal(runQuery({ table: 'tasks', filters: [{ field: 'status', op: 'neq', value: 'done' }], aggregate: 'count' }, ctx).value, 1);
});
test('calculator', () => {
  assert.equal(calculate('274000 / 2050'), 274000 / 2050);
  assert.equal(calculate('round((2200-2050)/2200*100, 1)'), 6.8);
  assert.equal(calculate('max(100,200) + 2^3'), 208);
  assert.equal(calculate('-5 + 3 * (2 + 1)'), 4);
  assert.throws(() => calculate('process.exit()'));
  assert.throws(() => calculate('1/0'), /Division/);
});
