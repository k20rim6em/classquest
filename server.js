// ClassQuest server: Express + Socket.IO, one in-memory session.
require('dotenv').config();
const express = require('express');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Server } = require('socket.io');
const QRCode = require('qrcode');

const PORT = process.env.PORT || 3000;
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const HAS_AI = !!process.env.ANTHROPIC_API_KEY;

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (req, res) => res.redirect('/lecturer.html'));
app.get('/join', (req, res) => res.sendFile(path.join(__dirname, 'public', 'student.html')));

function lanIP() {
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list)
      if ((i.family === 'IPv4' || i.family === 4) && !i.internal) return i.address;
  return 'localhost';
}
const BASE = process.env.PUBLIC_URL || `http://${lanIP()}:${PORT}`;

// ---------- Teams (pan-Arab identity) ----------
const TEAMS = [
  { id: 'sphinx', en: 'Sphinx Squad', ar: 'سفنكس', icon: '🦁', color: '#FFB547' },
  { id: 'falcon', en: 'Falcon Force', ar: 'صقور', icon: '🦅', color: '#5CD6E8' },
  { id: 'oryx', en: 'Oryx Order', ar: 'مها', icon: '🦌', color: '#FF6B8A' },
  { id: 'cedar', en: 'Cedar Clan', ar: 'أرز', icon: '🌲', color: '#9B8CFF' },
];
// Drop your branding in public/img/ named team-sphinx.png, team-falcon.png, team-oryx.png, team-cedar.png
// (png, webp, jpg or svg). They replace the emoji automatically, no code change needed.
for (const t of TEAMS)
  for (const ext of ['png', 'webp', 'jpg', 'svg'])
    if (fs.existsSync(path.join(__dirname, 'public', 'img', `team-${t.id}.${ext}`))) { t.img = `/img/team-${t.id}.${ext}`; break; }

// ---------- Course map (World map tiles). Concepts from rounds light up the matching tile; unknown ones are added. ----------
const COURSE_MAP = ['Learning rate', 'LR schedule', 'Backpropagation', 'Loss functions', 'Gradient descent', 'Activation functions',
  'Overfitting', 'Regularization', 'Batch norm', 'CNN basics', 'Optimizers', 'Dropout'];
const ALIAS = { backprop: 'backpropagation', lrdecay: 'lrschedule', learningrateschedule: 'lrschedule', lr: 'learningrate' };
const ckey = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, '');
const canon = (s) => { const k = ckey(s); return ALIAS[k] || k; };
const HELD = 65, FADING = 45; // mastery thresholds (percent)
const RESCUE_DURATION = 10000;
const BOSS_HP_PER_PLAYER = 120; // sized so a class that plays well finishes the Golem around the last round
const bossSize = () => Math.max(400, connected() * BOSS_HP_PER_PLAYER);
const freshBoss = () => ({ name: 'The Midterm Golem', hp: 0, max: 0, armed: false, lives: 5, byTeam: {}, defeated: false });

// ---------- Prepared demo lecture (deterministic rounds for the video) ----------
const DEMO = [
  {
    lines: [
      'النهارده هنتكلم عن الـ learning rate.',
      'الـ learning rate ده حجم الخطوة اللي الموديل بيمشيها في كل update.',
      'لو الخطوة كبيرة أوي، هنعدي الـ minimum، والـ loss ساعتها بيفضل يتنطط، وممكن كمان يعمل diverge ويوصل لـ NaN.',
    ],
    why: 'The lecturer finished explaining a too-large learning rate; a prediction fits a cause and effect.',
    round: {
      type: 'predict', concept: 'Learning rate', botAcc: 0.7,
      q: 'You set the learning rate to 10. What will most likely happen to the loss?',
      options: ['Training becomes very slow', 'It bounces or explodes to NaN', 'It drops smoothly', 'Gradients stop'],
      correct: 1,
      explain: 'Too large a step overshoots the minimum.',
      tip: 'Draw a ball rolling in a valley: big steps jump over the bottom, small steps settle in it.',
      rematch: {
        type: 'quiz', q: "A model's loss keeps jumping up and down between epochs. What is the first thing to try?",
        options: ['Increase the learning rate', 'Lower the learning rate', 'Add more layers', 'Remove the loss function'],
        correct: 1, explain: 'Smaller steps stop the model from overshooting.',
      },
    },
  },
  {
    lines: [
      'طيب الموديل بيتعلم إزاي؟ عن طريق الـ backpropagation.',
      'الـ backprop بتحسب الـ gradient بتاع كل weight باستخدام الـ chain rule، وبنمشي من الـ output راجعين لورا ناحية الـ input.',
    ],
    why: 'المحاضر خلص شرح الـ backprop، وسؤال مباشر يناسب فكرة واضحة.',
    round: {
      type: 'quiz', concept: 'Backpropagation', botAcc: 0.58,
      q: 'الـ backpropagation بتعتمد على أنهي قاعدة علشان تحسب الـ gradients ورا؟',
      options: ['الـ chain rule', 'قاعدة Bayes', 'قاعدة الجمع', 'نظرية فيثاغورث'],
      correct: 0,
      explain: 'الـ chain rule بتفكك المشتقة طبقة طبقة من الـ output للـ input.',
      tip: 'ارسم network صغير من 3 layers وامشي بالـ gradient خطوة خطوة.',
      rematch: {
        type: 'quiz', q: 'During backpropagation, layer A feeds into layer B. How do their local derivatives combine?',
        options: ['Multiply them', 'Add them', 'Average them', 'Use only the first one'],
        correct: 0, explain: 'The chain rule multiplies the local derivatives along the path.',
      },
    },
  },
  {
    lines: [
      'فيه كمان حاجة اسمها learning rate schedule.',
      'بنبدأ بخطوة كبيرة، وكل ما نقرب من الـ minimum بنصغّر الخطوة، علشان نستقر عند القاع.',
    ],
    why: 'The lecturer described a schedule; a plausible wrong statement tests real understanding.',
    round: {
      type: 'spot', concept: 'LR schedule', botAcc: 0.35,
      q: 'Spot the mistake: "Learning rate decay makes the steps bigger over time so the model converges faster."',
      options: [
        'Decay makes steps smaller, to settle near the minimum',
        'Nothing is wrong',
        'Decay only works on CNNs',
        'Decay removes the loss function',
      ],
      correct: 0,
      explain: 'Decay shrinks the step so the model settles at the bottom of the valley.',
      tip: 'Show the ball rolling into a valley with shrinking steps, then run a rematch.',
      rematch: {
        type: 'quiz', q: 'Why do we shrink the learning rate as training goes on?',
        options: ['To settle near the minimum without bouncing', 'To make training slower on purpose', 'To add more data', 'To remove noise from labels'],
        correct: 0, explain: 'Smaller steps near the end let the model settle in the valley.',
      },
    },
  },
  {
    lines: ['السؤال المهم: هل أي learning rate أكبر معناه تدريب أسرع وأحسن؟'],
    why: 'Teach-the-bot reinforces the concept the class just got wrong.',
    round: {
      type: 'teach', concept: 'Learning rate', botAcc: 0.85,
      q: 'كل ما الـ learning rate يكبر يبقى أحسن، عشان الموديل يتعلم أسرع!',
      options: [],
      explain: 'لأ، لو كبير أوي هيعدي الـ minimum والـ loss هيتنطط.',
      keywords: ['minimum', 'overshoot', 'يعدي', 'يتنطط', 'diverge', 'bounce', 'too large', 'too big', 'كبير'],
      botReply: 'آه فهمت! الخطوة الكبيرة بتعدي الـ minimum. شكراً!',
    },
  },
];

// ---------- Session state ----------
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
const S = {
  code: randCode(), players: new Map(), round: null, planned: null, transcript: [], buffer: '',
  concepts: {}, lost: [], history: [], roundN: 0, lastTypes: [], demo: false, busy: false,
  autoT: null, idleT: null, boss: freshBoss(), rescue: null, lectureEnded: false,
};
let demoToken = 0;
let rescueId = 0;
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
  return { name: B.name, hp, max, lives: B.lives, defeated: B.defeated, byTeam: B.byTeam, weak };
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
    code: S.code, players: connected(), teams, top, hasAI: HAS_AI, world, boss: bossPublic(), roundN: S.roundN,
    rescue: publicRescue(), rescueRematch, canOpenRescue: canOpenRescue(rescueCandidates(world)),
    lost5: S.lost.filter((t) => now - t < 300000).length,
    concepts: Object.entries(S.concepts).map(([name, c]) => ({ name, pct: Math.round((100 * c.right) / c.total), total: c.total })),
    last,
  };
}
const pushState = () => io.emit('state', snapshot());

const publicRound = (r) => ({
  id: r.id, type: r.type, concept: r.concept, q: r.q, options: r.options,
  rescueTarget: r.rescueTarget,
  total: r.seconds, left: Math.max(1, Math.ceil((r.startedAt + r.seconds * 1000 - Date.now()) / 1000)),
});

// ---------- AI (Claude API) ----------
async function callClaude(system, user, maxTokens = 900, signal) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(JSON.stringify(data));
  return data.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
}
const parseJSON = (t) => JSON.parse(t.match(/\{[\s\S]*\}/)[0]);

const ROUND_SYSTEM = `You are the live game-master agent of ClassQuest, a classroom game. You receive a transcript of what a university lecturer just said (Arabic, English, or Egyptian Arabic mixed with English terms).
Rules:
1. Use ONLY what the lecturer actually said. Never invent facts.
2. If the text does not contain one complete, teachable idea yet, answer {"ready":false}.
3. Write the round in the SAME language style as the lecturer (keep English technical terms inside Arabic sentences, as they do).
4. Pick the round type that fits: "quiz" (recall), "predict" (cause and effect), "spot" (find the mistake in a plausible wrong statement), "teach" (a confused robot states a misconception, students fix it; options must be []).
5. Exactly 4 short options for quiz/predict/spot, one correct, plausible distractors.
Reply with JSON only:
{"ready":true,"why":"one sentence on why this round fits","type":"quiz|predict|spot|teach","concept":"2-3 word concept name","q":"question or the robot's wrong claim","options":["","","",""],"correct":0,"explain":"one sentence","tip":"one sentence: how the lecturer could re-explain if most of the class misses it","keywords":["only for teach: words a correct fix would contain"],"botReply":"only for teach: the robot's thankful reply"}`;

async function aiRound(text, extra = '', signal) {
  const avoid = S.lastTypes.length ? `\nRecent round types (vary them): ${S.lastTypes.slice(-3).join(', ')}` : '';
  const out = parseJSON(await callClaude(ROUND_SYSTEM, `Lecturer transcript:\n${text}${avoid}${extra}`, 900, signal));
  if (out.ready === false) return out;
  if (!['quiz', 'predict', 'spot', 'teach'].includes(out.type)) out.type = 'quiz';
  if (out.type === 'teach') out.options = [];
  else if (!Array.isArray(out.options) || out.options.length < 2 || !Number.isInteger(out.correct) || out.correct >= out.options.length)
    throw new Error('Model returned an invalid round');
  return out;
}

async function gradeTeach(r, text) {
  if (!text.trim()) return { score: 0, feedback: 'No answer', botReply: '' };
  if (HAS_AI) {
    try {
      const t = await callClaude(
        'You grade a student who is correcting a confused robot. Grade the MEANING, not spelling or language. Reply JSON only: {"score":0-100,"feedback":"one short sentence to the student, in the student\'s language","botReply":"the robot\'s short thankful reply in the same language"}',
        `Robot's wrong claim: ${r.q}\nCorrect fact from the lecture: ${r.explain}\nStudent answer: ${text}`, 300);
      const g = parseJSON(t);
      return { score: Math.max(0, Math.min(100, Number(g.score) || 0)), feedback: g.feedback || '', botReply: g.botReply || '' };
    } catch (e) { console.error('grade error:', e.message); }
  }
  const low = text.toLowerCase();
  const hits = (r.keywords || []).filter((k) => low.includes(k.toLowerCase())).length;
  const score = Math.min(95, 35 + hits * 30);
  return { score, feedback: score >= 60 ? 'Great fix!' : 'Not quite. Think about the step size.', botReply: r.botReply || 'Ahh, I get it now!' };
}

// ---------- Plan -> launch -> end ----------
function plan(def, why) {
  clearTimeout(S.autoT);
  S.planned = { def, why };
  io.emit('plan', { type: def.type, concept: def.concept, q: def.q, why, auto: 6 });
  S.autoT = setTimeout(launchPlanned, 6000);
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
  io.emit('plan', null);
  io.emit('round:start', publicRound(r));
  r.timer = setTimeout(() => endRound(r), r.seconds * 1000);
  scheduleBots(r);
  emitProgress();
  pushState();
}
const emitProgress = () => S.round && io.emit('round:progress', { answered: S.round.answers.size, total: connected() });

async function endRound(r) {
  if (r.ended) return;
  r.ended = true;
  clearTimeout(r.timer);
  const order = [...S.players.values()].map((p) => ({ p, a: r.answers.get(p.id) }))
    .sort((x, y) => (x.a ? x.a.t : 1e9) - (y.a ? y.a.t : 1e9));
  const grades = {};
  if (r.type === 'teach') {
    r.grading = true;
    await Promise.all(order.filter((o) => o.a).map(async (o) => { grades[o.p.id] = await gradeTeach(r, o.a.text); }));
    r.grading = false;
  }
  if (S.round !== r) return;

  const counts = r.options.map(() => 0);
  let right = 0, total = 0, teachSum = 0, teachN = 0;
  const results = [], teamDmg = {};
  for (const { p, a } of order) {
    let ok = false, pts = 0, fb = '', botReply = '';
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
    else { p.combo = 0; if (a && p.shields > 0) p.shields--; pts = r.type === 'teach' ? Math.round(pts) : 0; }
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
    results.push({ p, a, ok, pts, mult, fb, botReply, dmg });
  }
  const pctWrong = total ? Math.round((100 * (total - right)) / total) : 0;

  // concept mastery leans on the latest round, so a good rematch visibly heals a weak tile
  if (total) { const c = S.concepts[r.concept], pct = Math.round((100 * right) / total); c.recent = c.recent == null ? pct : Math.round(0.35 * c.recent + 0.65 * pct); }

  // boss fight: damage from the whole class, hearts lost on a bad round, healed on a great one
  const B = S.boss, dmgTotal = Object.values(teamDmg).reduce((x, y) => x + y, 0);
  let defeatedNow = false;
  if (!B.defeated) {
    B.hp = Math.max(0, B.hp - dmgTotal);
    for (const [t, d] of Object.entries(teamDmg)) B.byTeam[t] = (B.byTeam[t] || 0) + d;
    if (r.type !== 'teach' && total >= 2) {
      if (pctWrong >= 50) B.lives = Math.max(0, B.lives - 1);
      else if (pctWrong < 30 && B.lives < 5) B.lives++;
    }
    if (B.hp <= 0) { B.defeated = true; defeatedNow = true; }
  }

  for (const x of results) {
    if (!x.p.sid) continue;
    io.to(x.p.sid).emit('round:result', {
      answered: !!x.a, ok: x.ok, pts: x.pts, mult: x.mult, combo: x.p.combo, shields: x.p.shields, score: x.p.score,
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
  io.emit('round:end', summary);
  io.emit('boss:hit', { dmg: dmgTotal, teamDmg, defeated: defeatedNow, boss: bossPublic() });
  pushState();
}

// ---------- Demo bots (so one laptop + one phone still looks like a full class) ----------
const BOT_NAMES = ['Salma', 'Youssef', 'Malak', 'Omar', 'Nour', 'Karim', 'Haneen', 'Laila', 'Hamza', 'Rana', 'Tariq', 'Dina'];
function addBots(n = 12) {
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
  io.emit('transcript', text);
}
async function agentTick() {
  const words = S.buffer.trim().split(/\s+/).filter(Boolean).length;
  if (words < 20) { io.emit('agent', 'waiting'); return; }
  if (S.planned || S.busy || roundInProgress() || rescuePending()) { S.idleT = setTimeout(agentTick, 3000); return; }
  if (!HAS_AI) { io.emit('agent', 'noai'); return; }
  S.busy = true; io.emit('agent', 'thinking');
  try {
    const def = await aiRound(S.buffer);
    if (def.ready !== false) { S.buffer = ''; plan(def, def.why); io.emit('agent', 'planned'); }
    else io.emit('agent', 'waiting');
  } catch (e) { console.error('agent error:', e.message); io.emit('agent', 'error'); }
  S.busy = false;
  pushState();
}

async function runDemo() {
  const my = ++demoToken;
  S.demo = true;
  for (const ch of DEMO) {
    for (const line of ch.lines) {
      if (my !== demoToken) return;
      addTranscript(line); io.emit('agent', 'listening');
      await sleep(1800 + line.length * 22);
    }
    if (my !== demoToken) return;
    io.emit('agent', 'waiting'); await sleep(1500);
    io.emit('agent', 'thinking'); await sleep(1200);
    while (my === demoToken && (rescuePending() || roundInProgress())) await sleep(400);
    if (my !== demoToken) return;
    plan(ch.round, ch.why); io.emit('agent', 'planned');
    while (my === demoToken && (S.planned || roundInProgress() || rescuePending())) await sleep(400);
    await sleep(4500);
  }
  while (my === demoToken && (roundInProgress() || rescuePending())) await sleep(400);
  if (my === demoToken) { S.demo = false; io.emit('agent', 'done'); endLecture(); }
}

async function rematchQuestion(round) {
  if (round.rematch) return { ...round.rematch, concept: round.concept, botAcc: 0.85 };
  if (!HAS_AI) return round;
  const def = await aiRound(`Concept: ${round.concept}. Lecturer's explanation: ${round.explain}`,
    '\nWrite an EASIER rematch question on the same concept from a different angle. Earlier question: ' + round.q,
    AbortSignal.timeout(12000));
  if (def.ready === false || typeof def.q !== 'string' || !def.q.trim()) throw new Error('Model did not provide a rematch question');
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
  clearTimeout(S.autoT);
  if (rescuePending()) {
    clearTimeout(S.idleT);
    if (S.demo) { demoToken++; S.demo = false; }
  }
  clearRescue();
  S.lectureEnded = true;
  pushState();
  const rep = buildReport();
  io.emit('report', rep);
  const ranked = [...S.players.values()].sort((a, b) => b.score - a.score);
  ranked.forEach((p, i) => {
    if (!p.sid) return;
    const tRank = rep.teams.findIndex((t) => t.id === p.team) + 1;
    io.to(p.sid).emit('final', { rank: i + 1, of: ranked.length, score: p.score, best: p.best, right: p.right, played: p.played, team: p.team, teamRank: tRank, bossDefeated: S.boss.defeated });
  });
  if (HAS_AI && rep.rounds) {
    try {
      const data = JSON.stringify({ accuracy: rep.accuracy, rounds: rep.perRound, strong: rep.strong, weak: rep.actions, lostSignals: rep.lost });
      const txt = await Promise.race([
        callClaude('You write a short post-lecture note for a university lecturer from classroom game data. Max 3 sentences, plain text, English, no markdown. Say what landed, what to revisit first, and one concrete next step. Use ONLY the data given.', data, 250),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 9000)),
      ]);
      io.emit('report:summary', txt.trim());
    } catch (e) { console.error('summary error:', e.message); }
  }
}

function resetGame() {
  demoToken++; S.demo = false;
  clearTimeout(S.autoT); clearTimeout(S.idleT);
  clearRescue();
  S.lectureEnded = false;
  if (S.round) { S.round.ended = true; clearTimeout(S.round.timer); }
  S.round = null; S.planned = null; S.transcript = []; S.buffer = ''; S.concepts = {}; S.lost = []; S.history = []; S.roundN = 0; S.boss = freshBoss();
  for (const p of S.players.values()) { p.score = 0; p.combo = 0; p.shields = 3; p.best = 0; p.right = 0; p.played = 0; if (p.sid) io.to(p.sid).emit('me', pub(p)); }
  io.emit('reset'); pushState();
}

// ---------- Sockets ----------
io.on('connection', (socket) => {
  // student
  socket.on('join', ({ pid, name, code } = {}, ack) => {
    if (String(code || '').toUpperCase() !== S.code) return ack && ack({ error: 'Wrong session code' });
    pid = String(pid || '').slice(0, 40) || 'p' + Math.random().toString(36).slice(2);
    let p = S.players.get(pid);
    if (!p) { p = newPlayer(pid, String(name || 'Player').slice(0, 16)); S.players.set(pid, p); }
    p.sid = socket.id; socket.data.pid = pid;
    ack && ack({
      ok: true, player: pub(p), round: S.round && !S.round.ended ? publicRound(S.round) : null,
      rescue: publicRescue(), rescueChoice: S.rescue?.ballots.get(p.id) ?? null,
    });
    pushState();
  });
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
  socket.on('answer', (a = {}) => {
    const r = S.round, p = S.players.get(socket.data.pid);
    if (!r || r.ended || !p || r.answers.has(p.id)) return;
    r.answers.set(p.id, { choice: a.choice, text: String(a.text || '').slice(0, 300), t: Date.now() - r.startedAt });
    emitProgress();
    if (allAnswered(r)) setTimeout(() => endRound(r), 700);
  });
  socket.on('lost', () => { S.lost.push(Date.now()); pushState(); });
  socket.on('disconnect', () => {
    const p = S.players.get(socket.data.pid);
    if (!p || p.sid !== socket.id) return;
    p.sid = null; // a closed tab no longer holds the round hostage
    const r = S.round;
    if (r && !r.ended && allAnswered(r)) setTimeout(() => endRound(r), 700);
    emitProgress(); pushState();
  });
  socket.on('lecture:end', endLecture);

  // lecturer
  socket.on('lecturer:hello', async (_, ack) => {
    if (typeof ack !== 'function') return;
    socket.data.lecturer = true;
    const url = `${BASE}/join?code=${S.code}`;
    const qr = await QRCode.toDataURL(url, { margin: 1, width: 320, color: { dark: '#0C0E1F', light: '#F4F2EC' } });
    const round = S.round?.rescueTarget && !S.round.ended ? publicRound(S.round) : null;
    ack({ url, qr, hasAI: HAS_AI, transcript: S.transcript, state: snapshot(), demo: S.demo, round });
    if (round) socket.emit('round:progress', { answered: S.round.answers.size, total: connected() });
  });
  socket.on('transcript', (text) => {
    text = String(text || '').trim().slice(0, 500);
    if (!text || S.demo) return;
    addTranscript(text); S.buffer += ' ' + text;
    clearTimeout(S.idleT); io.emit('agent', 'listening');
    S.idleT = setTimeout(agentTick, 2500);
  });
  socket.on('plan:launch', launchPlanned);
  socket.on('plan:skip', () => { clearTimeout(S.autoT); S.planned = null; io.emit('plan', null); pushState(); });
  socket.on('plan:edit', (q) => {
    if (!S.planned) return;
    S.planned.def = { ...S.planned.def, q: String(q).slice(0, 300) };
    clearTimeout(S.autoT); S.autoT = setTimeout(launchPlanned, 6000);
    io.emit('plan', { type: S.planned.def.type, concept: S.planned.def.concept, q: S.planned.def.q, why: S.planned.why, auto: 6 });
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
    if (!socket.data.lecturer || typeof ack !== 'function') return;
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
    if (!socket.data.lecturer || typeof ack !== 'function') return;
    if (!S.rescue || S.rescue.id !== id || S.rescue.phase === 'launching')
      return ack({ error: 'This vote can no longer be dismissed.' });
    clearRescue();
    ack({ ok: true });
    pushState();
  });
  socket.on('rescue:launch', async (id, ack) => {
    if (!socket.data.lecturer || typeof ack !== 'function') return;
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
  socket.on('demo:start', () => { if (!S.demo) runDemo(); });
  socket.on('demo:stop', () => { demoToken++; S.demo = false; io.emit('agent', 'idle'); });
  socket.on('bots:add', () => addBots(12));
  socket.on('reset', resetGame);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  ClassQuest is running');
  console.log(`  Lecturer screen : http://localhost:${PORT}`);
  console.log(`  Students join   : ${BASE}/join?code=${S.code}`);
  console.log(`  AI mode         : ${HAS_AI ? 'ON (' + MODEL + ')' : 'OFF (demo lecture only, add ANTHROPIC_API_KEY to .env)'}\n`);
});
