// Provider-agnostic proxy for OpenAI-compatible Chat Completions with tool calling.
// Keeps API keys on the server. Only allow-listed hosts can be called (no open relay).
export const PROVIDERS = {
  gemini: { base: 'https://generativelanguage.googleapis.com/v1beta/openai', keyEnv: 'GEMINI_API_KEY', defaultModel: 'gemini-flash-latest' },
  groq: { base: 'https://api.groq.com/openai/v1', keyEnv: 'GROQ_API_KEY', defaultModel: 'llama-3.3-70b-versatile' },
  openai: { base: 'https://api.openai.com/v1', keyEnv: 'OPENAI_API_KEY', defaultModel: 'gpt-4.1-mini' },
  openrouter: { base: 'https://openrouter.ai/api/v1', keyEnv: 'OPENROUTER_API_KEY', defaultModel: 'openai/gpt-4.1-mini' },
};

export function providerStatus(env) {
  const configured = Object.entries(PROVIDERS).filter(([, p]) => env[p.keyEnv]).map(([k]) => k);
  const preferred = env.LLM_PROVIDER && PROVIDERS[env.LLM_PROVIDER] ? env.LLM_PROVIDER : configured[0] || 'gemini';
  return { configured, default_provider: preferred, default_model: env.LLM_MODEL || PROVIDERS[preferred].defaultModel, models: Object.fromEntries(Object.entries(PROVIDERS).map(([k, p]) => [k, p.defaultModel])) };
}

export async function handleChat(body, env) {
  const status = providerStatus(env);
  const providerKey = body?.provider && PROVIDERS[body.provider] ? body.provider : status.default_provider;
  const provider = PROVIDERS[providerKey];
  const apiKey = env[provider.keyEnv] || body?.user_api_key;
  if (!apiKey) return { status: 400, json: { error: `No API key for provider "${providerKey}". Set ${provider.keyEnv} on the server (Vercel env var / .env) or paste a key in Copilot settings.` } };
  let model = body?.model || (providerKey === status.default_provider ? status.default_model : provider.defaultModel);
  if (!/^[\w.\-:/]{2,80}$/.test(model)) return { status: 400, json: { error: 'Invalid model name.' } };
  if (!Array.isArray(body?.messages) || body.messages.length > 200) return { status: 400, json: { error: 'messages must be an array (max 200).' } };
  const payload = { model, messages: body.messages, temperature: 0.2 };
  if (Array.isArray(body.tools) && body.tools.length) { payload.tools = body.tools; payload.tool_choice = 'auto'; }
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` };
  if (providerKey === 'openrouter') { headers['HTTP-Referer'] = 'https://campusfest-growth-center.vercel.app'; headers['X-Title'] = 'CampusFest Growth Center'; }
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(`${provider.base}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(payload) });
    const text = await r.text();
    if (r.ok) {
      try { return { status: 200, json: JSON.parse(text) }; } catch { return { status: 502, json: { error: 'Provider returned non-JSON.' } }; }
    }
    lastErr = { status: r.status, text: text.slice(0, 600) };
    if (![429, 500, 502, 503].includes(r.status)) break;
    await new Promise((res) => setTimeout(res, 800 * (attempt + 1)));
  }
  let msg = lastErr?.text;
  try { const j = JSON.parse(lastErr.text); msg = j.error?.message || j[0]?.error?.message || msg; } catch { /* keep text */ }
  return { status: lastErr?.status || 502, json: { error: `${providerKey} (${model}) error ${lastErr?.status}: ${msg}` } };
}
