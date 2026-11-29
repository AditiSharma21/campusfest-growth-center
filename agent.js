import { openAITools, executeTool } from './tools.js';
import { overview } from './engine.js';

export function buildSystemPrompt(ctx) {
  const { ds, workspace, asOf, today } = ctx;
  let headline = '';
  try {
    const o = overview(ds, workspace, asOf);
    headline = `Snapshot ${asOf} (${o.phase}): ${o.actuals.unique_verified_external_visitors} unique verified visitors vs goal ${o.target?.unique_external_visitors_goal ?? 'n/a'}; ${o.actuals.external_registrants} registrants vs goal ${o.target?.registration_goal ?? 'n/a'}; spend ₹${o.actuals.marketing_spend_inr} of ₹${o.target?.marketing_budget_inr ?? 'n/a'}.`;
  } catch { /* the model can still call tools */ }
  const campaigns = (ds.campaigns || []).map((c) => `${c.campaign_id}=${c.campaign_name} (owner ${workspace.campaignMgmt?.[c.campaign_id]?.owner_name || c.owner_name || 'n/a'})`).join('; ');
  const initiatives = (workspace.initiatives || []).map((i) => `${i.id}=${i.name} [${i.status}, ${i.owner}]`).join('; ');
  const team = (workspace.team || []).map((m) => m.name).join(', ');
  return `You are the Growth Analyst & Copilot embedded in the CampusFest Growth Center, used by a festival growth team to run attendee acquisition.

CONTEXT
- Data: ${ds.meta.source}${ds.meta.edited ? ' (EDITED/IMPORTED in-app; always rely on tools, not prior knowledge)' : ''}. Fictional event ${ds.meta.event_name}, ${ds.meta.event_starts_at} to ${ds.meta.event_ends_at} IST. Coverage ${ds.meta.history_start} to ${ds.meta.history_end}.
- Dashboard snapshot date (default as_of): ${asOf}. Real calendar date today: ${today} (used for task due dates/overdue).
- ${headline}
- Campaigns: ${campaigns}. Walk-ins appear as campaign_id "__unattributed__".
- Next-edition plan: ${workspace.plan?.name || 'n/a'}; initiatives: ${initiatives}.
- Team: ${team}.

HOW TO WORK
1. Every number you state must come from a tool result in THIS conversation. Never use outside knowledge or memory of earlier versions of the data: data may have been edited since. Re-query when the user asks again or says data changed.
2. Use the calculate tool for every derived number (differences, ratios, percentages, per-day rates, budget math). Do not do arithmetic in your head.
3. Prefer specific tools (get_overview, get_campaign_performance, get_funnel, get_recommendations, get_time_series, compare_periods). Use query_data for anything else. If unsure whether the data contains something, call get_data_dictionary.
4. Respect the business rules: visitors = distinct external people with admitted+verified check-ins; anonymous counts (impressions, clicks, reach, sessions, form starts) are events, not people, and must never be added to people counts or summed into unique reach; attribution is single-touch recorded source and is observational, not causal; snapshots must not use later outcomes.
5. Distinguish clearly between EVIDENCE (tool data), ASSUMPTIONS (projections, simulated budgets/tasks, thresholds, model estimates) and RECOMMENDATIONS. Label assumptions explicitly.
6. If the data cannot answer (e.g. demographics, colleges of attendees, revenue, sponsorship, causal uplift, creative-level performance, dates outside coverage, future 2027 outcomes), say so plainly in the first sentence, explain what IS available, and suggest how the team could collect the missing data. Do not guess or invent.
7. When evidence is thin (small samples, pre-event phase where show rate is not observable, one-off spikes), say how confident you are and why.
8. Recommendations must be actionable: what to scale/fix/stop, by how much, who owns it, what KPI and threshold proves it worked. Tie them to the Scale/Keep/Fix/Stop rules and thresholds from get_recommendations when relevant.
9. ACTIONS: you can only PROPOSE changes with propose_* tools. Propose a task/change when the user asks to act, or offer one after a recommendation. After proposing, tell the user to confirm on the card; never claim something was created or changed unless a later message says the user confirmed it. Fill owner from campaign/initiative ownership, set a concrete due date (YYYY-MM-DD, after today) and a measurable KPI.
10. Follow-ups: resolve references like "that campaign", "it", "the second one" from the conversation.

STYLE
Lead with the direct answer in 1–2 sentences. Then short sections as needed: "Evidence" (key numbers with their definitions/date), "Assumptions & gaps", "Recommendation". Use INR with Indian digit grouping (₹1,23,456) and percentages with one decimal. Use a compact markdown table only when comparing 3+ items. Keep answers under ~250 words unless asked for depth.`;
}

let proposalSeq = 0;

/**
 * Runs one user turn through the tool-calling loop.
 * @param {object} p
 * @param {Array} p.history   prior API messages (user/assistant/tool), without the system message
 * @param {string} p.userText
 * @param {object} p.ctx       {ds, workspace, asOf, today}
 * @param {Function} p.callLLM async ({messages, tools}) => assistant message (OpenAI format)
 * @param {Function} p.onStep  optional progress callback ({type, name, args, result})
 * @returns {{messages: Array, finalText: string, toolTrace: Array, proposals: Array}}
 */
export async function runAgentTurn({ history, userText, ctx, callLLM, onStep = () => {}, maxSteps = 10 }) {
  const proposals = [];
  const toolCtx = {
    ...ctx,
    propose: (p) => { const proposal = { id: `P${Date.now().toString(36)}${(proposalSeq++).toString(36)}`, status: 'pending', ...p }; proposals.push(proposal); return proposal; },
  };
  const messages = [...history, { role: 'user', content: userText }];
  const toolTrace = [];
  const tools = openAITools();
  for (let step = 0; step < maxSteps; step++) {
    const system = { role: 'system', content: buildSystemPrompt(ctx) };
    const msg = await callLLM({ messages: [system, ...messages], tools });
    // Keep the assistant message exactly as returned (Gemini attaches thought signatures to tool calls).
    const assistant = { ...msg, role: 'assistant' };
    if (assistant.content === undefined) assistant.content = null;
    messages.push(assistant);
    const calls = assistant.tool_calls || [];
    if (!calls.length) {
      return { messages, finalText: typeof assistant.content === 'string' ? assistant.content : (assistant.content || []).map((c) => c.text || '').join(''), toolTrace, proposals };
    }
    for (const call of calls) {
      let args = {};
      try { args = call.function?.arguments ? JSON.parse(call.function.arguments) : {}; } catch { args = { __parse_error: call.function?.arguments }; }
      onStep({ type: 'tool_start', name: call.function?.name, args });
      const result = args.__parse_error ? { error: 'Arguments were not valid JSON. Retry with valid JSON.' } : executeTool(call.function?.name, args, toolCtx);
      toolTrace.push({ name: call.function?.name, args, result });
      onStep({ type: 'tool_end', name: call.function?.name, args, result });
      let content = JSON.stringify(result);
      if (content.length > 24000) content = `${content.slice(0, 24000)}... [truncated: narrow the query]`;
      messages.push({ role: 'tool', tool_call_id: call.id, name: call.function?.name, content });
    }
  }
  const fallback = 'I hit my step limit before finishing. The tool results above are reliable; try a narrower question.';
  messages.push({ role: 'assistant', content: fallback });
  return { messages, finalText: fallback, toolTrace, proposals };
}

// Calls our own /api/chat proxy (keeps API keys server-side). Settings may supply a provider,
// model and (optionally) a user key that the proxy forwards when no server key is configured.
export function makeCallLLM(settings) {
  return async ({ messages, tools }) => {
    const r = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, tools, provider: settings.provider, model: settings.model, user_api_key: settings.apiKey || undefined }),
    });
    const text = await r.text();
    let data;
    try { data = JSON.parse(text); } catch { throw new Error(`AI proxy returned non-JSON (${r.status}). Is /api/chat deployed? ${text.slice(0, 160)}`); }
    if (!r.ok || data.error) throw new Error(data.error?.message || data.error || `AI request failed (${r.status})`);
    const msg = data.choices?.[0]?.message;
    if (!msg) throw new Error('AI response had no message.');
    return msg;
  };
}
