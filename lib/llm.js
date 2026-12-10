// The ONLY file that talks to an AI provider. Order: Gemini (free), Groq (free), Claude (optional, paid).
// Set LLM_PROVIDER to try a different one first. If one fails, the next configured one is used.
const TIMEOUT = 25000;
const MODEL_TIMEOUT = 8000;
const GEMINI_MODELS = ['gemini-flash-latest', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-3.1-flash-lite-preview', 'gemini-3.5-flash-lite'];
const restUntil = new Map(); // model -> time until which it is tried last
const MAX_PER_MINUTE = Number(process.env.AI_CALLS_PER_MINUTE) || 30; // protects the free quota on a public link
const recentCalls = [];

async function post(url, headers, body, signal) {
  const res = await fetch(url, {
    method: 'POST', signal,
    headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

const PROVIDERS = {
  gemini: {
    key: 'GEMINI_API_KEY',
    async call({ system, user, json, deadline }) {
      // Free models are often overloaded, so a slow or busy one is skipped and tried last for 5 minutes.
      const names = [...new Set([process.env.GEMINI_MODEL, ...GEMINI_MODELS].filter(Boolean))];
      const resting = (m) => ((restUntil.get(m) || 0) > Date.now() ? 1 : 0);
      let last = new Error('no time left');
      for (const model of names.sort((x, y) => resting(x) - resting(y))) {
        const left = deadline - Date.now();
        if (left < 1000) break;
        try {
          const d = await post(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
            { 'x-goog-api-key': process.env.GEMINI_API_KEY },
            {
              systemInstruction: { parts: [{ text: system }] },
              contents: [{ role: 'user', parts: [{ text: user }] }],
              generationConfig: json ? { responseMimeType: 'application/json' } : {},
            }, AbortSignal.timeout(Math.min(left, MODEL_TIMEOUT)));
          restUntil.delete(model);
          return (d.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
        } catch (e) {
          if ([400, 401, 403].includes(e.status)) throw e; // a bad key or request fails on every model
          restUntil.set(model, Date.now() + 5 * 60000);
          last = new Error(`${model}: ${e.message}`);
        }
      }
      throw last;
    },
  },
  groq: {
    key: 'GROQ_API_KEY',
    async call({ system, user, json, signal }) {
      const d = await post('https://api.groq.com/openai/v1/chat/completions',
        { authorization: `Bearer ${process.env.GROQ_API_KEY}` },
        {
          model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
          ...(json ? { response_format: { type: 'json_object' } } : {}),
        }, signal);
      return d.choices?.[0]?.message?.content || '';
    },
  },
  claude: {
    key: 'ANTHROPIC_API_KEY',
    async call({ system, user, maxTokens, signal }) {
      const d = await post('https://api.anthropic.com/v1/messages',
        { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
        { model: process.env.CLAUDE_MODEL || 'claude-sonnet-5-5', max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }, signal);
      return d.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    },
  },
};

function providers() {
  const first = process.env.LLM_PROVIDER;
  return Object.keys(PROVIDERS).filter((p) => process.env[PROVIDERS[p].key])
    .sort((a, b) => Number(b === first) - Number(a === first));
}
const hasAI = () => providers().length > 0;

async function ask(system, user, { json = true, maxTokens = 2000, timeout = TIMEOUT } = {}) {
  const now = Date.now();
  while (recentCalls.length && now - recentCalls[0] > 60000) recentCalls.shift();
  if (recentCalls.length >= MAX_PER_MINUTE) throw new Error('AI limit per minute reached');
  recentCalls.push(now);

  const errors = [];
  for (const p of providers()) {
    try {
      const text = await PROVIDERS[p].call({ system, user, json, maxTokens, deadline: Date.now() + timeout, signal: AbortSignal.timeout(timeout) });
      if (!json) { if (!text.trim()) throw new Error('empty reply'); return text.trim(); }
      const match = text.match(/\{[\s\S]*\}/);
      if (!match) throw new Error('reply was not JSON');
      return JSON.parse(match[0]);
    } catch (e) { errors.push(`${p}: ${e.message}`); }
  }
  throw new Error(errors.join(' | ') || 'no AI key configured');
}

module.exports = { ask, hasAI, providers };
