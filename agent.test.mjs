// Exercises the full tool-calling loop with a scripted model, including the confirm-before-act flow.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runAgentTurn, buildSystemPrompt } from './agent.js';
import { executeTool, openAITools } from './tools.js';
import { seedWorkspace } from './seed.js';

const ds = JSON.parse(fs.readFileSync(new URL('./campusfest_2025.json', import.meta.url)));
const ctx = { ds, workspace: seedWorkspace('2026-11-30'), asOf: '2025-04-20', today: '2026-11-30' };
const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) }, extra_content: { google: { thought_signature: 'sig' } } });

test('tool loop: read -> calculate -> propose task, signatures preserved', async () => {
  const script = [
    { role: 'assistant', content: null, tool_calls: [call('a', 'get_campaign_performance', { campaign_ids: ['C02'], fields: ['spend_inr', 'visitors', 'cost_per_visitor', 'optout_rate'] })] },
    { role: 'assistant', content: null, tool_calls: [call('b', 'calculate', { expression: '93000 / 340' })] },
    { role: 'assistant', content: null, tool_calls: [call('c', 'propose_create_task', { title: 'Cap Paid Social prospecting at 33k', owner: 'Arjun Verma', due_date: '2026-12-07', campaign_id: 'C02', priority: 'P0', kpi: 'cost/reg <= 120' })] },
    { role: 'assistant', content: 'Paid Social costs ₹274 per visitor. Confirm the card to create the task.' },
  ];
  const seen = [];
  const res = await runAgentTurn({ history: [], userText: 'Why is paid social bad and make a task', ctx, callLLM: async ({ messages, tools }) => { seen.push(messages); assert.ok(tools.length >= 15); return script.shift(); } });
  assert.equal(res.toolTrace.length, 3);
  assert.equal(res.toolTrace[0].result.campaigns[0].visitors, 340);
  assert.equal(Math.round(res.toolTrace[1].result.result), 274);
  assert.equal(res.proposals.length, 1);
  assert.equal(res.proposals[0].kind, 'create_task');
  assert.equal(res.toolTrace[2].result.status, 'awaiting_user_confirmation');
  // assistant tool-call messages are replayed verbatim (thought signatures intact)
  const last = seen[seen.length - 1];
  assert.ok(last.some((m) => m.role === 'assistant' && m.tool_calls?.[0]?.extra_content?.google?.thought_signature === 'sig'));
  assert.equal(last[0].role, 'system');
  assert.match(res.finalText, /274/);
});

test('tools refuse what the data cannot support', () => {
  assert.match(executeTool('get_overview', { as_of: '2027-03-13' }, ctx).error, /outside the data coverage/);
  assert.match(executeTool('get_funnel', { campaign_id: 'C99' }, ctx).error, /Unknown campaign_id/);
  assert.match(executeTool('query_data', { table: 'people', filters: [{ field: 'college', op: 'eq', value: 'X' }] }, ctx).error, /does not exist/);
  const dict = executeTool('get_data_dictionary', {}, ctx);
  assert.ok(dict.cannot_answer.some((s) => /gender/i.test(s)));
});

test('edited data flows into tool answers (no stale numbers)', () => {
  const edited = { ...ds, daily: [...ds.daily, { activity_id: 'NEW-1', campaign_id: 'C02', campaign_name: 'Paid Social', activity_date: '2025-04-15', impressions: 0, clicks: 0, reported_reach: 0, landing_page_sessions: 0, registration_starts: 0, marketing_spend_inr: 7000 }] };
  const r = executeTool('get_overview', {}, { ...ctx, ds: edited });
  assert.equal(r.actuals.marketing_spend_inr, 281000);
});

test('budget proposal warns when allocations exceed approved budget', () => {
  const props = [];
  const r = executeTool('propose_update_campaign', { campaign_id: 'C05', changes: { allocated_budget_inr: 90000 } }, { ...ctx, propose: (p) => { props.push(p); return { id: 'x', ...p }; } });
  assert.equal(r.status, 'awaiting_user_confirmation');
  assert.ok(r.warnings[0].includes('above the approved budget'));
});

test('system prompt and tool schemas are well-formed', () => {
  const p = buildSystemPrompt(ctx);
  assert.match(p, /2,?050|2050/);
  for (const t of openAITools()) { assert.equal(t.type, 'function'); assert.equal(t.function.parameters.type, 'object'); }
});
