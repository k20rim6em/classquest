// Plays the whole "Simulate lecture" demo with 12 demo players and 1 student (about 3 minutes).
// Run it before recording the video: npm run test:demo
const assert = require('node:assert/strict');
const { startServer, next } = require('./helper');

(async () => {
  const S = await startServer(3122);
  try {
    const l = await S.lecturer(), s = await S.student(l.code, 'Tester');
    const t0 = Date.now(), at = () => Math.round((Date.now() - t0) / 1000) + 's';
    let p = null;
    l.on('plan', (x) => { if (x) p = x; });
    s.on('round:start', (r) => setTimeout(() => s.emit('answer', r.type === 'teach' ? { id: r.id, text: 'the step is too big, it overshoots the minimum' } : { id: r.id, choice: p.correct }), 2000));
    l.on('round:end', (r) => console.log(at(), `round ${r.id} ${r.type}: ${r.pctWrong}% wrong on ${r.concept}`));
    l.emit('bots:add'); l.emit('demo:start');
    const final = next(s, 'final', 300000), rep = await next(l, 'report', 300000);
    console.log(at(), `report: ${rep.rounds} rounds, ${rep.accuracy}% accuracy, Golem ${rep.boss.defeated ? 'defeated' : rep.boss.hp + ' HP left'}`);
    assert.ok(rep.rounds >= 4); assert.equal(rep.players, 13); assert.ok((await final).rank >= 1);
    console.log('Demo OK');
  } catch (e) { console.error('DEMO FAILED:', e.message); process.exitCode = 1; }
  S.stop();
})();
