const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, next, sleep } = require('./helper');

const TALK = 'The learning rate controls the size of every step we take. If the learning rate is too large we jump over the minimum and the loss explodes, and if it is too small the training is very slow.';
const AR_TALK = 'النهاردة هنتكلم عن الـ learning rate وده بيتحكم في حجم الخطوة اللي بناخدها في كل مرة ولو كبير أوي هنعدي الـ minimum والـ loss هيتنطط ولو صغير أوي الـ training هيبقى بطيء';
let S;
before(async () => { S = await startServer(3121); });
after(() => S.stop());

// Starts a round from speech. Returns the planned correct answer from the lecturer's private plan.
async function planned(lect, text = TALK) {
  const p = next(lect, 'plan');
  lect.emit('transcript', text);
  return p;
}
async function playRound(lect, students, wrong) {
  const p = await planned(lect);
  const start = next(students[0], 'round:start'), results = students.map((s) => next(s, 'round:result'));
  lect.emit('plan:launch');
  const r = await start;
  students.forEach((s) => s.emit('answer', { id: r.id, choice: wrong ? (p.correct + 1) % p.options.length : p.correct }));
  return Promise.all(results);
}

test('pages load', async () => {
  for (const p of ['/', '/lecturer', '/join', '/health', '/style.css', '/fx.js', '/img/confused-bot.png', '/img/league-diamond.png'])
    assert.equal((await fetch(S.url + p)).status, 200, p);
});

test('two classes on one server do not mix', async () => {
  const a = await S.lecturer(), b = await S.lecturer();
  assert.notEqual(a.code, b.code);
  const sa = await S.student(a.code, 'iso-a'), sb = await S.student(b.code, 'iso-b');
  const start = next(sa, 'round:start');
  await S.ask(a, 'round:now', '').catch(() => {});
  a.emit('transcript', TALK);
  await next(a, 'plan'); a.emit('plan:launch');
  await start; await sleep(200);
  assert.ok(!sb.log.some(([e]) => e === 'round:start'));
  assert.ok((await S.student('ZZZZZ', 'x')).joined.error);
});

test('a student cannot control the lecture or see the question early', async () => {
  const l = await S.lecturer(), s = await S.student(l.code, 'sneaky');
  s.emit('demo:start'); s.emit('bots:add'); s.emit('lecture:end'); s.emit('transcript', TALK);
  await sleep(400);
  const p = await planned(l);
  assert.ok(p.q);
  await sleep(200);
  for (const [e, d] of s.log) {
    assert.ok(!['plan', 'transcript', 'agent', 'report'].includes(e), 'student received ' + e);
    assert.ok(!JSON.stringify(d ?? '').includes(p.q), 'question leaked in ' + e);
  }
  const start = next(s, 'round:start'); l.emit('plan:launch');
  assert.equal((await start).correct, undefined);
  assert.ok(!s.log.some(([e, d]) => e === 'state' && (d.demo || d.bots || d.ended)));
});

test('the lecturer can edit the question, options and answer before launch', async () => {
  const l = await S.lecturer(), s = await S.student(l.code, 'ed');
  const p = await planned(l);
  let upd = next(l, 'plan'); l.emit('plan:hold');
  assert.equal((await upd).auto, null);
  const correct = (p.correct + 1) % 4;
  upd = next(l, 'plan'); l.emit('plan:edit', { q: 'New question?', options: ['1', '2', '3', '4'], correct });
  assert.equal((await upd).q, 'New question?');
  const start = next(s, 'round:start'); l.emit('plan:launch');
  const r = await start;
  assert.deepEqual([r.q, r.options], ['New question?', ['1', '2', '3', '4']]);
  const res = next(s, 'round:result'); s.emit('answer', { id: r.id, choice: correct });
  assert.equal((await res).ok, true);
});

test('start round now, in Arabic, and end it early', async () => {
  const l = await S.lecturer(), s = await S.student(l.code, 'ar');
  assert.ok((await S.ask(l, 'round:now', '')).error, 'needs some speech first');
  l.emit('transcript', AR_TALK); await sleep(150);
  const start = next(s, 'round:start');
  assert.deepEqual(await S.ask(l, 'round:now', 'predict'), { ok: true });
  const r = await start;
  assert.equal(r.type, 'predict'); assert.match(r.q, /[؀-ۿ]/);
  const res = next(s, 'round:result'); l.emit('round:stop');
  assert.equal((await res).answered, false);
});

test('teach the bot is graded without an AI key', async () => {
  const l = await S.lecturer(), s = await S.student(l.code, 'teacher');
  l.emit('transcript', TALK); await sleep(150);
  const start = next(s, 'round:start');
  await S.ask(l, 'round:now', 'teach');
  const r = await start, res = next(s, 'round:result');
  s.emit('answer', { id: r.id, text: 'too big means you overshoot the minimum' });
  const g = await res;
  assert.ok(g.ok && g.botReply && g.xp > 0);
});

test('reload and rejoin keep the class, the score and a locked answer', async () => {
  const l = await S.lecturer(), s = await S.student(l.code, 'back'), other = await S.student(l.code, 'other');
  const p = await planned(l), start = next(s, 'round:start');
  l.emit('plan:launch'); const r = await start;
  s.emit('answer', { id: r.id, choice: p.correct }); await sleep(150); s.close(); l.close();
  const l2 = await S.lecturer(l.hello.token);
  assert.equal(l2.code, l.code); assert.equal(l2.hello.round.progress.answered, 1);
  const s2 = await S.student(l.code, 'back');
  assert.equal(s2.joined.round.answered, true);
  const res = next(s2, 'round:result'); other.emit('answer', { id: r.id, choice: p.correct });
  assert.equal((await res).ok, true);
});

test('shields absorb three mistakes, then points are lost, and the Golem heals at zero hearts', async () => {
  const l = await S.lecturer(), st = [await S.student(l.code, 'p1'), await S.student(l.code, 'p2')];
  const falls = []; l.on('boss:hit', (h) => falls.push(h.fell));
  let [r] = await playRound(l, st, false);
  const score = r.score; assert.ok(score > 0);
  const seen = [];
  // The offline bank has six English learning-rate questions at most, so edited rematches keep the rounds coming.
  for (let i = 0; i < 5; i++) {
    const plan = next(l, 'plan');
    if (i === 0) l.emit('transcript', TALK + ' And the gradient and the loss function and SGD and the decay schedule matter too.');
    else l.emit('rematch');
    const p = await plan, start = next(st[0], 'round:start'), res = st.map((s) => next(s, 'round:result'));
    l.emit('plan:launch'); const q = await start;
    st.forEach((s) => s.emit('answer', { id: q.id, choice: (p.correct + 1) % 4 }));
    [r] = await Promise.all(res); seen.push([r.shield, r.shields, r.pts]);
    await sleep(100);
  }
  assert.deepEqual(seen, [['used', 2, 0], ['used', 1, 0], ['used', 0, 0], ['none', 0, -25], ['none', 0, -25]]);
  assert.equal(r.score, score - 50);
  assert.deepEqual(falls, [false, false, false, false, false, true]);
});

test('ending the lecture scores the open round and reports it', async () => {
  const l = await S.lecturer(), s = await S.student(l.code, 'end'), slow = await S.student(l.code, 'slow');
  const p = await planned(l), start = next(s, 'round:start');
  l.emit('plan:launch'); const r = await start;
  s.emit('answer', { id: r.id, choice: p.correct }); await sleep(150);
  const rep = next(l, 'report'), fin = next(s, 'final'); next(slow, 'final').catch(() => {});
  l.emit('lecture:end');
  assert.equal((await rep).rounds, 1); assert.equal((await fin).right, 1);
});
