// One live lecture: players, rounds, agent, world map, boss and report.
// Every lecture is its own room, so many classes can play on one server.
const fs = require('fs');
const path = require('path');
const { ask, hasAI } = require('./llm');
const { TYPES, makeRound, aiRound, gradeAll } = require('./rounds');
const DEMO = require('./demo');

// ---------- Teams (pan-Arab identity) ----------
const TEAMS = [
  { id: 'sphinx', en: 'Sphinx Squad', ar: 'سفنكس', color: '#FFB547' },
  { id: 'falcon', en: 'Falcon Force', ar: 'صقور', color: '#5CD6E8' },
  { id: 'oryx', en: 'Oryx Order', ar: 'مها', color: '#FF6B8A' },
  { id: 'cedar', en: 'Cedar Clan', ar: 'أرز', color: '#9B8CFF' },
];
// Drop your branding in public/img/ named team-sphinx.png, team-falcon.png, team-oryx.png, team-cedar.png
// (png, webp, jpg or svg). They are picked up automatically, no code change needed.
for (const t of TEAMS)
  for (const ext of ['png', 'webp', 'jpg', 'svg'])
    if (fs.existsSync(path.join(__dirname, '..', 'public', 'img', `team-${t.id}.${ext}`))) { t.img = `/img/team-${t.id}.${ext}`; break; }

// ---------- Course map (World map tiles). Concepts from rounds light up the matching tile; unknown ones are added. ----------
const COURSE_MAP = ['Learning rate', 'LR schedule', 'Backpropagation', 'Loss functions', 'Gradient descent', 'Activation functions',
  'Overfitting', 'Regularization', 'Batch norm', 'CNN basics', 'Optimizers', 'Dropout'];
const ALIAS = { backprop: 'backpropagation', lrdecay: 'lrschedule', learningrateschedule: 'lrschedule', lr: 'learningrate' };
const ckey = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, '');
const canon = (s) => { const k = ckey(s); return ALIAS[k] || k; };
const HELD = 65, FADING = 45; // mastery thresholds (percent)
const RESCUE_DURATION = 10000;
const BOSS_HP_PER_PLAYER = 120; // sized so a class that plays well finishes the Golem around the last round
const PLAN_DELAY = 6000;
const HEARD_WINDOW = 180000; // rounds use the last 3 minutes of speech
const NO_SHIELD_PENALTY = 25;
const MAX_PLAYERS = 400;

module.exports = function createSession(io, code) {
  const room = 'class:' + code, lecturerRoom = 'lecturer:' + code;
  const toAll = (...args) => io.to(room).emit(...args);
  const toLecturer = (...args) => io.to(lecturerRoom).emit(...args);

  const bossSize = () => Math.max(400, connected() * BOSS_HP_PER_PLAYER);
  const freshBoss = () => ({ name: 'The Midterm Golem', hp: 0, max: 0, armed: false, lives: 5, byTeam: {}, defeated: false, falls: 0 });

  const S = {
    code, players: new Map(), round: null, planned: null, transcript: [], heard: [], buffer: '',
    concepts: {}, lost: [], history: [], roundN: 0, lastTypes: [], demo: false, busy: false,
    autoT: null, idleT: null, boss: freshBoss(), rescue: null, lectureEnded: false,
  };
  let demoToken = 0;
  let rescueId = 0;
  let epoch = 0; // bumped on reset/end so a slow AI reply cannot land in the wrong lecture
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function newPlayer(id, name, bot = false) {
    const count = Object.fromEntries(TEAMS.map((t) => [t.id, 0]));
    for (const p of S.players.values()) count[p.team]++;
    const team = TEAMS.map((t) => t.id).sort((a, b) => count[a] - count[b])[0];
    return { id, name, team, score: 0, combo: 0, shields: 3, bot, sid: null, best: 0, right: 0, played: 0 };
  }
  const isHere = (p) => p.bot || !!p.sid;
  const connected = () => [...S.players.values()].filter(isHere).length;
  const allAnswered = (r) => { const here = [...S.players.values()].filter(isHere); return here.length > 0 && here.every((p) => r.answers.has(p.id)); };
  const pub = (p) => ({ id: p.id, name: p.name, team: p.team, score: p.score, combo: p.combo, shields: p.shields });
  const botCount = () => [...S.players.values()].filter((p) => p.bot).length;
  const canStart = () => !roundInProgress() && !S.planned && !S.busy && !rescuePending();
  const roundInProgress = () => S.round && (!S.round.ended || S.round.grading);

  function worldTiles() {
    const tiles = new Map();
    for (const n of COURSE_MAP) tiles.set(canon(n), { name: n, pct: null, total: 0, status: 'new' });
    for (const [name, c] of Object.entries(S.concepts)) {
      const k = canon(name), base = tiles.get(k);
      const pct = c.recent != null ? c.recent : Math.round((100 * c.right) / c.total);
      tiles.set(k, { name: base ? base.name : name, pct, total: c.total, status: pct >= HELD ? 'held' : pct >= FADING ? 'fading' : 'attack' });
    }
    return [...tiles.values()];
  }
  function bossPublic() {
    const weak = worldTiles().filter((t) => t.pct != null).sort((a, b) => a.pct - b.pct).slice(0, 2).map((t) => ({ name: t.name, pct: t.pct }));
    const B = S.boss, max = B.armed ? B.max : bossSize(), hp = B.armed ? B.hp : max;
    return { name: B.name, hp, max, lives: B.lives, falls: B.falls, defeated: B.defeated, byTeam: B.byTeam, weak };
  }

  function rescueCandidates(tiles) {
    const rounds = new Map(S.history.map(({ def }) => [canon(def.concept), def]));
    return tiles.filter((tile) => tile.pct != null && tile.pct < HELD && rounds.has(canon(tile.name)))
      .sort((a, b) => a.pct - b.pct).slice(0, 2)
      .map(({ name, pct }) => ({ name, pct, round: rounds.get(canon(name)) }));
  }

  const rescuePending = () => S.rescue && S.rescue.phase !== 'empty';
  const canOpenRescue = (candidates) => candidates.length === 2 &&
    !S.lectureEnded && !roundInProgress() && !S.planned && !S.busy && !rescuePending();

  function publicRescue() {
    const vote = S.rescue;
    if (!vote) return null;
    return {
      id: vote.id, phase: vote.phase, remainingMs: Math.max(0, vote.endsAt - Date.now()),
      options: vote.options.map(({ name, pct }, index) => ({ name, pct, votes: vote.counts[index] })),
      winner: vote.winner,
    };
  }

  function clearRescue() {
    clearTimeout(S.rescue?.timer);
    S.rescue = null;
  }

  function closeRescue(vote) {
    if (S.rescue !== vote || vote.phase !== 'open') return;
    clearTimeout(vote.timer);
    const [first, second] = vote.counts;
    vote.phase = first || second ? 'ready' : 'empty';
    vote.winner = vote.phase === 'ready' ? Number(second > first) : null;
    pushState();
  }

  function snapshot() {
    const teams = TEAMS.map((t) => ({ ...t, score: 0, members: 0 }));
    const byId = Object.fromEntries(teams.map((t) => [t.id, t]));
    for (const p of S.players.values()) { byId[p.team].score += p.score; byId[p.team].members++; }
    const top = [...S.players.values()].sort((a, b) => b.score - a.score).slice(0, 5)
      .map((p) => ({ name: p.name, team: p.team, score: p.score }));
    const now = Date.now();
    const world = worldTiles();
    const last = S.history.at(-1)?.summary ?? null;
    const target = S.round?.rescueTarget;
    const tile = target && world.find((t) => t.name === target.name);
    const rescueRematch = tile ? {
      roundId: S.round.id, name: tile.name, before: target.pct, pct: tile.pct,
      status: tile.status, finished: last?.id === S.round.id,
    } : null;
    return {
      code: S.code, players: connected(), teams, top, hasAI: hasAI(), demo: S.demo, ended: S.lectureEnded, canStart: canStart(), bots: botCount(), world, boss: bossPublic(), roundN: S.roundN,
      rescue: publicRescue(), rescueRematch, canOpenRescue: canOpenRescue(rescueCandidates(world)),
      lost5: S.lost.filter((t) => now - t < 300000).length,
      concepts: Object.entries(S.concepts).map(([name, c]) => ({ name, pct: Math.round((100 * c.right) / c.total), total: c.total })),
      last,
    };
  }
  const pushState = () => toAll('state', snapshot());

  const publicRound = (r) => ({
    id: r.id, type: r.type, concept: r.concept, q: r.q, options: r.options,
    rescueTarget: r.rescueTarget,
    total: r.seconds, left: Math.max(1, Math.ceil((r.startedAt + r.seconds * 1000 - Date.now()) / 1000)),
  });


  // ---------- Plan -> launch -> end ----------
  const publicPlan = () => S.planned && {
    type: S.planned.def.type, concept: S.planned.def.concept, q: S.planned.def.q, options: S.planned.def.options, correct: S.planned.def.correct,
    why: S.planned.why, auto: S.planned.held ? null : Math.max(0, Math.ceil((S.planned.at - Date.now()) / 1000)),
  };
  function armPlan() {
    clearTimeout(S.autoT);
    S.planned.held = false;
    S.planned.at = Date.now() + PLAN_DELAY;
    S.autoT = setTimeout(launchPlanned, PLAN_DELAY);
    toLecturer('plan', publicPlan());
  }
  function plan(def, why) {
    S.planned = { def, why };
    armPlan();
    pushState();
  }
  function launchPlanned() {
    if (!S.planned) return;
    if (roundInProgress()) { S.autoT = setTimeout(launchPlanned, 2000); return; }
    startRound(S.planned.def);
  }
  function startRound(def, rescueTarget = null) {
    clearTimeout(S.autoT);
    clearRescue();
    S.lectureEnded = false;
    S.planned = null;
    const r = { ...def, rescueTarget, id: ++S.roundN, seconds: def.type === 'teach' ? 40 : 25, startedAt: Date.now(), answers: new Map(), ended: false };
    S.round = r;
    if (!S.boss.armed) { S.boss.max = S.boss.hp = bossSize(); S.boss.armed = true; } // Golem is sized to the class at first round
    S.lastTypes.push(r.type);
    toLecturer('plan', null);
    toAll('round:start', publicRound(r));
    r.timer = setTimeout(() => endRound(r), r.seconds * 1000);
    scheduleBots(r);
    emitProgress();
    pushState();
  }
  const emitProgress = () => S.round && toAll('round:progress', { answered: S.round.answers.size, total: connected() });

  async function endRound(r) {
    if (r.ended) return;
    r.ended = true;
    clearTimeout(r.timer);
    const order = [...S.players.values()].map((p) => ({ p, a: r.answers.get(p.id) }))
      .sort((x, y) => (x.a ? x.a.t : 1e9) - (y.a ? y.a.t : 1e9));
    const grades = {};
    if (r.type === 'teach') {
      r.grading = true;
      Object.assign(grades, await gradeAll(r, order.filter((o) => o.a).map(({ p, a }) => ({ id: p.id, bot: p.bot, text: a.text }))));
      r.grading = false;
    }
    if (S.round !== r) return;

    const counts = r.options.map(() => 0);
    let right = 0, total = 0, teachSum = 0, teachN = 0;
    const results = [], teamDmg = {};
    for (const { p, a } of order) {
      let ok = false, pts = 0, fb = '', botReply = '', shield = '';
      if (a) {
        total++;
        if (r.type === 'teach') {
          const g = grades[p.id]; ok = g.score >= 60; fb = g.feedback; botReply = g.botReply;
          teachSum += g.score; teachN++; pts = g.score;
        } else {
          if (counts[a.choice] !== undefined) counts[a.choice]++;
          ok = a.choice === r.correct;
          pts = ok ? 100 + Math.round(100 * (1 - a.t / (r.seconds * 1000))) : 0;
        }
        if (ok) right++;
      }
      let mult = 1;
      if (ok) { p.combo++; mult = p.combo >= 3 ? 1.5 : 1; pts = Math.round(pts * mult); }
      else {
        p.combo = 0;
        if (a && p.shields > 0) { p.shields--; shield = 'used'; } // the shield absorbs the hit
        else if (a && r.type !== 'teach') { pts = -Math.min(p.score, NO_SHIELD_PENALTY); shield = 'none'; }
      }
      p.score += pts;
      p.best = Math.max(p.best, p.combo);
      if (a) {
        p.played++; if (ok) p.right++;
        const c = (S.concepts[r.concept] = S.concepts[r.concept] || { right: 0, total: 0 });
        c.total++; if (ok) c.right++;
      }
      // every correct answer is an attack on the boss
      let dmg = 0;
      if (ok && !S.boss.defeated) { dmg = Math.round(pts / 3); teamDmg[p.team] = (teamDmg[p.team] || 0) + dmg; }
      results.push({ p, a, ok, pts, mult, fb, botReply, dmg, shield });
    }
    const pctWrong = total ? Math.round((100 * (total - right)) / total) : 0;

    // concept mastery leans on the latest round, so a good rematch visibly heals a weak tile
    if (total) { const c = S.concepts[r.concept], pct = Math.round((100 * right) / total); c.recent = c.recent == null ? pct : Math.round(0.35 * c.recent + 0.65 * pct); }

    // boss fight: damage from the whole class, hearts lost on a bad round, healed on a great one
    const B = S.boss, dmgTotal = Object.values(teamDmg).reduce((x, y) => x + y, 0);
    let defeatedNow = false, fellNow = false;
    if (!B.defeated) {
      B.hp = Math.max(0, B.hp - dmgTotal);
      for (const [t, d] of Object.entries(teamDmg)) B.byTeam[t] = (B.byTeam[t] || 0) + d;
      if (r.type !== 'teach' && total >= 2) {
        if (pctWrong >= 50) B.lives = Math.max(0, B.lives - 1);
        else if (pctWrong < 30 && B.lives < 5) B.lives++;
      }
      if (B.hp <= 0) { B.defeated = true; defeatedNow = true; }
      else if (B.lives === 0) { // the class fell: the Golem heals 30% and the fight starts over
        B.hp = Math.min(B.max, B.hp + Math.round(B.max * 0.3)); B.lives = 5; B.falls++; fellNow = true;
      }
    }

    for (const x of results) {
      if (!x.p.sid) continue;
      io.to(x.p.sid).emit('round:result', {
        answered: !!x.a, ok: x.ok, pts: x.pts, mult: x.mult, combo: x.p.combo, shields: x.p.shields, score: x.p.score,
        shield: x.shield, xp: x.ok ? 20 + Math.round(x.pts / 10) : x.a ? 5 : 0,
        explain: r.explain, correctText: r.options[r.correct], fb: x.fb, botReply: x.botReply,
        myDmg: x.dmg, teamDmg: teamDmg[x.p.team] || 0, bossHp: B.hp, bossMax: B.max, bossDefeated: B.defeated,
      });
      io.to(x.p.sid).emit('me', pub(x.p));
    }
    const summary = {
      id: r.id, type: r.type, concept: r.concept, q: r.q, options: r.options, correct: r.correct, counts, total, right,
      pctWrong, explain: r.explain, tip: r.tip || '', avgTeach: teachN ? Math.round(teachSum / teachN) : null,
      needsRematch: r.type !== 'teach' && total >= 2 && pctWrong >= 50,
    };
    S.history.push({ summary, def: r });
    toAll('round:end', summary);
    toAll('boss:hit', { dmg: dmgTotal, teamDmg, defeated: defeatedNow, fell: fellNow, boss: bossPublic() });
    pushState();
  }

  // ---------- Demo bots (so one laptop + one phone still looks like a full class) ----------
  const BOT_NAMES = ['Salma', 'Youssef', 'Malak', 'Omar', 'Nour', 'Karim', 'Haneen', 'Laila', 'Hamza', 'Rana', 'Tariq', 'Dina'];
  function addBots(n = 12) {
    n = Math.min(n, 24 - botCount());
    for (let i = 0; i < n; i++) {
      const id = 'bot' + Math.random().toString(36).slice(2, 8);
      S.players.set(id, newPlayer(id, BOT_NAMES[i % BOT_NAMES.length], true));
    }
    pushState();
  }
  function scheduleBots(r) {
    // Exactly round(botAcc x bots) bots answer correctly (random which ones), so the scripted demo tells the same story every take.
    const bots = [...S.players.values()].filter((p) => p.bot);
    const luckyIds = new Set(bots.map((p) => p.id).sort(() => Math.random() - 0.5).slice(0, Math.round((r.botAcc ?? 0.55) * bots.length)));
    for (const p of bots) {
      setTimeout(() => {
        if (r.ended) return;
        const good = luckyIds.has(p.id);
        let choice, text = '';
        if (r.type === 'teach') text = good ? 'the step is too big so it overshoots the minimum' : 'not sure';
        else choice = good ? r.correct : (r.correct + 1 + Math.floor(Math.random() * (r.options.length - 1))) % r.options.length;
        r.answers.set(p.id, { choice, text, t: Date.now() - r.startedAt });
        emitProgress();
        if (allAnswered(r)) setTimeout(() => endRound(r), 700);
      }, 1500 + Math.random() * r.seconds * 1000 * 0.6);
    }
  }

  // ---------- Live agent (Listen -> Wait -> Create) ----------
  function addTranscript(text) {
    S.transcript.push(text); S.transcript = S.transcript.slice(-60);
    const now = Date.now();
    S.heard.push({ text, at: now }); S.heard = S.heard.filter((h) => now - h.at < HEARD_WINDOW);
    toLecturer('transcript', text);
  }
  const roundContext = () => ({ lastTypes: S.lastTypes, concepts: Object.keys(S.concepts), used: S.history.map((h) => h.def.q) });
  async function agentTick() {
    if (S.lectureEnded) return;
    const words = S.buffer.trim().split(/\s+/).filter(Boolean).length;
    if (words < 20) { toLecturer('agent', 'waiting'); return; }
    if (!canStart()) { clearTimeout(S.idleT); S.idleT = setTimeout(agentTick, 3000); return; }
    const my = epoch, text = S.buffer;
    S.busy = true; toLecturer('agent', 'thinking'); pushState();
    const { def, status } = await makeRound(text, roundContext());
    if (my !== epoch) return;
    S.busy = false;
    if (def) {
      S.buffer = S.buffer.slice(text.length); // keep what was said while the AI was thinking
      plan(def, def.why); toLecturer('agent', 'planned');
    } else { toLecturer('agent', status); pushState(); }
  }

  // "Start round now": the lecturer does not want to wait for the agent.
  async function startNow(type, ack) {
    if (!canStart()) return ack({ error: 'Wait for the current round to finish.' });
    const now = Date.now(), text = S.heard.filter((h) => now - h.at < HEARD_WINDOW).map((h) => h.text).join(' ');
    if (text.split(/\s+/).filter(Boolean).length < 8) return ack({ error: 'The agent needs to hear a few sentences first.' });
    const my = epoch;
    S.busy = true; toLecturer('agent', 'thinking'); pushState();
    const { def } = await makeRound(text, { ...roundContext(), force: true, type: TYPES.includes(type) ? type : null });
    if (my !== epoch) return ack({ error: 'The lecture was reset.' });
    S.busy = false;
    if (!def) {
      toLecturer('agent', hasAI() ? 'waiting' : 'noai'); pushState();
      return ack({ error: hasAI() ? 'No clear idea to ask about yet. Keep talking and try again.' : 'No offline round matches this. Add a free AI key, or try another type.' });
    }
    S.buffer = ''; S.lectureEnded = false;
    toLecturer('agent', 'planned');
    startRound(def);
    ack({ ok: true });
  }

  async function runDemo() {
    const my = ++demoToken;
    S.demo = true; S.lectureEnded = false; pushState();
    for (const ch of DEMO) {
      for (const line of ch.lines) {
        if (my !== demoToken) return;
        addTranscript(line); toLecturer('agent', 'listening');
        await sleep(1800 + line.length * 22);
      }
      if (my !== demoToken) return;
      toLecturer('agent', 'waiting'); await sleep(1500);
      toLecturer('agent', 'thinking'); await sleep(1200);
      while (my === demoToken && !canStart()) await sleep(400);
      if (my !== demoToken) return;
      plan(ch.round, ch.why); toLecturer('agent', 'planned');
      while (my === demoToken && (S.planned || roundInProgress() || rescuePending())) await sleep(400);
      await sleep(4500);
    }
    while (my === demoToken && (roundInProgress() || rescuePending())) await sleep(400);
    if (my === demoToken) endLecture();
  }

  async function rematchQuestion(round) {
    if (round.rematch) return { ...round.rematch, concept: round.concept, tip: round.tip, botAcc: 0.85 };
    if (!hasAI()) return round;
    const def = await aiRound(`Concept: ${round.concept}. Lecturer's explanation: ${round.explain}`, {
      force: true, extra: 'Write an EASIER rematch question on the same concept from a different angle. Earlier question: ' + round.q,
    });
    if (!def) throw new Error('AI did not provide a rematch question');
    return { ...def, concept: round.concept };
  }

  // ---------- End of lecture: report for the lecturer + final rank for every student ----------
  function buildReport() {
    const snap = snapshot();
    const players = [...S.players.values()].sort((a, b) => b.score - a.score);
    const rounds = S.history.map((h) => h.summary);
    const answered = rounds.reduce((x, r) => x + r.total, 0), right = rounds.reduce((x, r) => x + r.right, 0);
    const concepts = worldTiles().filter((t) => t.pct != null).sort((a, b) => a.pct - b.pct);
    const weak = concepts.filter((c) => c.status !== 'held'), strong = concepts.filter((c) => c.status === 'held');
    const actions = weak.map((c) => {
      const h = [...S.history].reverse().find((x) => canon(x.summary.concept) === canon(c.name) && x.summary.tip);
      return { concept: c.name, pct: c.pct, status: c.status, tip: h ? h.summary.tip : 'Re-explain with a concrete example, then run a short rematch.' };
    });
    const teams = [...snap.teams].sort((a, b) => b.score - a.score);
    const rep = {
      rounds: rounds.length, players: players.length, answered,
      accuracy: answered ? Math.round((100 * right) / answered) : 0,
      participation: rounds.length && players.length ? Math.round((100 * answered) / (rounds.length * players.length)) : 0,
      lost: S.lost.length, teams, top: players.slice(0, 3).map((p) => ({ name: p.name, team: p.team, score: p.score, best: p.best })),
      strong, weak, actions, boss: bossPublic(),
      perRound: rounds.map((r) => ({ id: r.id, concept: r.concept, type: r.type, pctWrong: r.pctWrong, total: r.total })),
    };
    rep.summary = ruleSummary(rep);
    return rep;
  }
  function ruleSummary(r) {
    if (!r.rounds) return 'No rounds were played in this lecture yet.';
    const parts = [`The class answered ${r.answered} questions over ${r.rounds} rounds with ${r.accuracy}% accuracy.`];
    if (r.strong.length) parts.push(`Strong on: ${r.strong.map((c) => c.name).join(', ')}.`);
    if (r.weak.length) parts.push(`Spend a few minutes next lecture on ${r.weak.map((c) => `${c.name} (${c.pct}%)`).join(', ')}.`);
    else parts.push('No weak concepts. The class is ready to move on.');
    return parts.join(' ');
  }
  async function endLecture() {
    if (S.ending) return;
    S.ending = true;
    demoToken++; S.demo = false; epoch++; S.busy = false;
    clearTimeout(S.autoT); clearTimeout(S.idleT);
    S.planned = null; toLecturer('plan', null);
    clearRescue();
    if (S.round && !S.round.ended) endRound(S.round); // score the open round so it counts in the report
    const my = epoch;
    while (S.round?.grading) await sleep(100);
    S.ending = false;
    if (my !== epoch) return; // reset while answers were being graded
    S.lectureEnded = true; S.buffer = '';
    toLecturer('agent', 'done');
    pushState();
    const rep = buildReport();
    toLecturer('report', rep);
    const ranked = [...S.players.values()].sort((a, b) => b.score - a.score);
    ranked.forEach((p, i) => {
      if (!p.sid) return;
      const tRank = rep.teams.findIndex((t) => t.id === p.team) + 1;
      io.to(p.sid).emit('final', { rank: i + 1, of: ranked.length, score: p.score, best: p.best, right: p.right, played: p.played, team: p.team, teamRank: tRank, bossDefeated: S.boss.defeated });
    });
    if (hasAI() && rep.rounds) {
      try {
        const data = JSON.stringify({ accuracy: rep.accuracy, rounds: rep.perRound, strong: rep.strong, weak: rep.actions, lostSignals: rep.lost });
        const txt = await ask('You write a short post-lecture note for a university lecturer from classroom game data. Max 3 sentences, plain text, English, no markdown. Say what landed, what to revisit first, and one concrete next step. Use ONLY the data given.', data, { json: false });
        if (my === epoch) toLecturer('report:summary', txt);
      } catch (e) { console.error('summary error:', e.message); }
    }
  }

  function resetGame() {
    demoToken++; S.demo = false; epoch++; S.busy = false;
    clearTimeout(S.autoT); clearTimeout(S.idleT);
    clearRescue();
    S.lectureEnded = false;
    if (S.round) { S.round.ended = true; S.round.grading = false; clearTimeout(S.round.timer); }
    S.round = null; S.planned = null; S.transcript = []; S.heard = []; S.lastTypes = []; S.buffer = ''; S.concepts = {}; S.lost = []; S.history = []; S.roundN = 0; S.boss = freshBoss();
    for (const [id, p] of S.players) if (!isHere(p)) S.players.delete(id); // last class's students do not stay in the new one
    for (const p of S.players.values()) { p.score = 0; p.combo = 0; p.shields = 3; p.best = 0; p.right = 0; p.played = 0; if (p.sid) io.to(p.sid).emit('me', pub(p)); }
    toAll('reset'); pushState();
  }

  // ---------- Students ----------
  function joinStudent(socket, { pid, name }, ack) {
    pid = String(pid || '').slice(0, 40);
    if (!pid) return ack({ error: 'Reload the page and try again.' });
    let p = S.players.get(pid);
    if (p?.bot) return ack({ error: 'Reload the page and try again.' });
    if (!p) {
      if (S.players.size >= MAX_PLAYERS) return ack({ error: 'This class is full.' });
      p = newPlayer(pid, String(name || '').trim().slice(0, 16) || 'Player');
      S.players.set(pid, p);
    }
    p.sid = socket.id; socket.data.pid = pid;
    socket.join(room);
    if (!socket.data.student) { socket.data.student = true; studentEvents(socket); }
    const r = S.round && !S.round.ended ? S.round : null;
    ack({
      ok: true, player: pub(p), teams: snapshot().teams, round: r ? { ...publicRound(r), answered: r.answers.has(p.id) } : null,
      rescue: publicRescue(), rescueChoice: S.rescue?.ballots.get(p.id) ?? null,
    });
    pushState();
  }
  function studentEvents(socket) {
    socket.on('rescue:vote', (ballot, ack) => {
      if (typeof ack !== 'function') return;
      const { id, choice } = ballot || {};
      const player = S.players.get(socket.data.pid);
      if (!player || player.bot || player.sid !== socket.id) return ack({ error: 'Join the session to vote.' });
      const vote = S.rescue;
      if (!vote || vote.id !== id) return ack({ error: 'This vote has ended.' });
      if (vote.ballots.has(player.id)) return ack({ choice: vote.ballots.get(player.id) });
      if (vote.phase !== 'open') return ack({ error: 'This vote has ended.' });
      if (Date.now() >= vote.endsAt) { closeRescue(vote); return ack({ error: 'This vote has ended.' }); }
      if (choice !== 0 && choice !== 1) return ack({ error: 'Choose a concept on the ballot.' });
      vote.ballots.set(player.id, choice);
      vote.counts[choice]++;
      ack({ choice });
      pushState();
    });
    socket.on('answer', (a) => {
      const r = S.round, p = S.players.get(socket.data.pid);
      if (!r || r.ended || !p || p.sid !== socket.id || r.answers.has(p.id) || !a) return;
      if (a.id != null && a.id !== r.id) return; // a late tap on the previous question
      const text = r.type === 'teach' ? String(a.text || '').trim().slice(0, 300) : '';
      if (r.type === 'teach' ? !text : !(Number.isInteger(a.choice) && r.options[a.choice] !== undefined)) return;
      r.answers.set(p.id, { choice: a.choice, text, t: Date.now() - r.startedAt });
      emitProgress();
      if (allAnswered(r)) setTimeout(() => endRound(r), 700);
    });
    socket.on('lost', () => {
      const now = Date.now();
      if (now - (socket.data.lostAt || 0) < 20000) return;
      socket.data.lostAt = now;
      S.lost.push(now); pushState();
    });
    socket.on('disconnect', () => {
      const p = S.players.get(socket.data.pid);
      if (!p || p.sid !== socket.id) return;
      p.sid = null; // a closed tab no longer holds the round hostage
      const r = S.round;
      if (r && !r.ended && allAnswered(r)) setTimeout(() => endRound(r), 700);
      emitProgress(); pushState();
    });
  }

  // ---------- Lecturer (only sockets that hold this session's token get these events) ----------
  function joinLecturer(socket) {
    socket.join([room, lecturerRoom]);
    lecturerEvents(socket);
    const r = S.round && !S.round.ended ? S.round : null;
    return { transcript: S.transcript, state: snapshot(), plan: publicPlan(), round: r && { ...publicRound(r), progress: { answered: r.answers.size, total: connected() } } };
  }
  function lecturerEvents(socket) {
    const reply = (ack) => (typeof ack === 'function' ? ack : () => {});
    socket.on('mic:start', () => { S.lectureEnded = false; pushState(); });
    socket.on('transcript', (text) => {
      text = String(text || '').trim().slice(0, 500);
      if (!text || S.demo || S.lectureEnded) return;
      addTranscript(text); S.buffer = (S.buffer + ' ' + text).slice(-4000);
      clearTimeout(S.idleT);
      if (!S.busy) toLecturer('agent', 'listening');
      S.idleT = setTimeout(agentTick, 2500);
    });
    socket.on('round:now', (type, ack) => startNow(type, reply(ack)));
    socket.on('round:stop', () => { if (S.round && !S.round.ended) endRound(S.round); });
    socket.on('plan:launch', launchPlanned);
    socket.on('plan:skip', () => { clearTimeout(S.autoT); S.planned = null; toLecturer('plan', null); pushState(); });
    socket.on('plan:hold', () => { // pause the countdown while the lecturer edits
      if (!S.planned) return;
      clearTimeout(S.autoT); S.planned.held = true; toLecturer('plan', publicPlan());
    });
    socket.on('plan:edit', (edit) => {
      if (!S.planned) return;
      const def = { ...S.planned.def }, q = String(edit?.q || '').trim().slice(0, 300);
      if (q) def.q = q;
      if (def.options.length && Array.isArray(edit?.options)) {
        def.options = def.options.map((old, i) => String(edit.options[i] || '').trim().slice(0, 140) || old);
        if (Number.isInteger(edit.correct) && def.options[edit.correct] !== undefined) def.correct = edit.correct;
      }
      S.planned.def = def;
      armPlan();
    });
    socket.on('rematch', async () => {
      const h = S.history[S.history.length - 1];
      if (!h || S.planned || rescuePending()) return;
      const round = S.round;
      try {
        const def = await rematchQuestion(h.def);
        if (S.round !== round || S.planned || rescuePending()) return;
        plan(def, def === h.def ? 'Rematch: same question again.' : 'Rematch: same concept, a different angle.');
      } catch (e) { console.error('rematch error:', e.message); }
    });
    socket.on('rescue:open', (ack) => {
      if (typeof ack !== 'function') return;
      const candidates = rescueCandidates(worldTiles());
      if (!canOpenRescue(candidates)) return ack({ error: 'A rescue vote needs two weak concepts and a break between rounds.' });
      const vote = {
        id: ++rescueId, phase: 'open', endsAt: Date.now() + RESCUE_DURATION,
        options: candidates, ballots: new Map(), counts: [0, 0], winner: null,
      };
      S.rescue = vote;
      vote.timer = setTimeout(() => closeRescue(vote), RESCUE_DURATION);
      ack({ ok: true });
      pushState();
    });
    socket.on('rescue:dismiss', (id, ack) => {
      if (typeof ack !== 'function') return;
      if (!S.rescue || S.rescue.id !== id || S.rescue.phase === 'launching')
        return ack({ error: 'This vote can no longer be dismissed.' });
      clearRescue();
      ack({ ok: true });
      pushState();
    });
    socket.on('rescue:launch', async (id, ack) => {
      if (typeof ack !== 'function') return;
      const vote = S.rescue;
      if (!vote || vote.id !== id || vote.phase !== 'ready' || roundInProgress() || S.planned)
        return ack({ error: 'There is no winning rematch ready to launch.' });
      vote.phase = 'launching';
      pushState();
      const { name, pct, round } = vote.options[vote.winner];
      let def = round;
      try { def = await rematchQuestion(round); }
      catch (e) { console.error('rescue rematch error:', e.message); }
      if (S.rescue !== vote) return ack({ error: 'This vote has ended.' });
      startRound(def, { name, pct });
      ack({ ok: true });
    });
    socket.on('demo:start', () => {
      if (S.demo || S.ending) return;
      if (S.lectureEnded) resetGame(); // a second take starts clean
      runDemo();
    });
    socket.on('demo:stop', () => { demoToken++; S.demo = false; toLecturer('agent', 'idle'); pushState(); });
    socket.on('bots:add', () => addBots(12));
    socket.on('lecture:end', endLecture);
    socket.on('reset', resetGame);
  }

  function destroy() {
    demoToken++; epoch++;
    for (const t of [S.autoT, S.idleT, S.round?.timer]) clearTimeout(t);
    if (S.round) S.round.ended = true;
    clearRescue();
  }

  return { code, room, joinStudent, joinLecturer, destroy };
};
