// Checks how we handle AI replies. The network is replaced, so no key or quota is used.
const { test } = require('node:test');
const assert = require('node:assert/strict');
process.env.GEMINI_API_KEY = 'test'; process.env.GROQ_API_KEY = 'test'; process.env.ANTHROPIC_API_KEY = '';
delete process.env.LLM_PROVIDER;
const { makeRound, gradeAll } = require('../lib/rounds');

const ROUND = { ready: true, why: 'w', type: 'quiz', concept: 'Dropout', q: 'What does dropout do?', options: ['Turns off neurons', 'B', 'C', 'D'], correct: 0, explain: 'e', tip: 't' };
const gemini = (o) => ({ candidates: [{ content: { parts: [{ text: typeof o === 'string' ? o : JSON.stringify(o) }] } }] });
const groq = (o) => ({ choices: [{ message: { content: JSON.stringify(o) } }] });
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
console.error = () => {};

test('a Gemini reply becomes a round and the right answer survives shuffling', async () => {
  global.fetch = async () => reply(gemini('```json\n' + JSON.stringify(ROUND) + '\n```'));
  const { def } = await makeRound('dropout…');
  assert.equal(def.options[def.correct], 'Turns off neurons');
});
test('Groq takes over when Gemini is out of quota', async () => {
  const used = [];
  global.fetch = async (u) => { used.push(new URL(u).host); return u.includes('google') ? reply({}, 429) : reply(groq(ROUND)); };
  assert.equal((await makeRound('dropout…')).def.concept, 'Dropout');
  assert.equal(used.at(-1), 'api.groq.com'); assert.ok(used.length > 2, 'tries other Gemini models first');
});
test('a busy Gemini model is replaced by the next one and then rested', async () => {
  const used = [];
  global.fetch = async (u) => { used.push(u); return used.length === 1 ? reply({}, 503) : reply(gemini(ROUND)); };
  await makeRound('dropout…'); await makeRound('dropout…');
  assert.equal(used.length, 3); assert.ok(used.every((u) => u.includes('google')));
  assert.equal(used[2], used[1]);
});
test('"not ready" waits instead of forcing a round', async () => {
  global.fetch = async () => reply(gemini({ ready: false }));
  assert.deepEqual(await makeRound('so the learning rate'), { def: null, status: 'waiting' });
});
test('a broken reply falls back to the offline bank, only on topic', async () => {
  global.fetch = async (u) => reply(u.includes('google') ? gemini({ ...ROUND, correct: 9 }) : groq({ ...ROUND, options: [] }));
  assert.equal((await makeRound('the learning rate is the step size')).def.concept, 'Learning rate');
  assert.deepEqual(await makeRound('today we study the French revolution'), { def: null, status: 'error' });
});
test('one AI call grades many answers', async () => {
  let calls = 0;
  global.fetch = async () => { calls++; return reply(gemini({ grades: [{ n: 1, score: 90, feedback: 'ok', botReply: 'thanks' }, { n: 2, score: 900 }] })); };
  const g = await gradeAll({ q: 'q', explain: 'e' }, [{ id: 'a', text: 'x' }, { id: 'b', text: 'y' }, { id: 'c', text: 'z' }]);
  assert.equal(calls, 1); assert.equal(g.a.score, 90); assert.equal(g.b.score, 100); assert.equal(g.c.score, 35);
});
