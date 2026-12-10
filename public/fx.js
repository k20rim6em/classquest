// ClassQuest shared effects: synthesized sound (no audio files needed), confetti, team icon helper.
// Browsers only allow audio after a click/tap, so call SFX.unlock() from any button handler.
(function () {
  let ctx = null;
  let muted = false;
  try { muted = localStorage.cq_mute === '1'; } catch (e) {}

  function ensure() {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  // one note: frequency (optionally sliding to freq2), start offset, duration
  function tone(freq, at, dur, o = {}) {
    const c = ctx, t = c.currentTime + at;
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    const v = o.vol ?? 0.16;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(c.destination);
    osc.start(t); osc.stop(t + dur + 0.03);
  }
  function noise(at, dur, vol = 0.2, lowpass = 900) {
    const c = ctx, t = c.currentTime + at, n = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.frequency.value = lowpass; src.buffer = buf;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(c.destination); src.start(t);
  }

  const SOUNDS = {
    start() { [392, 523, 659, 784].forEach((f, i) => tone(f, i * 0.07, 0.18, { type: 'triangle' })); },
    ping() { tone(880, 0, 0.12, { type: 'triangle', vol: 0.12 }); tone(1320, 0.1, 0.18, { type: 'triangle', vol: 0.1 }); },
    tick() { tone(1200, 0, 0.05, { type: 'square', vol: 0.05 }); },
    correct() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.07, 0.22, { type: 'triangle' })); },
    wrong() { tone(300, 0, 0.32, { type: 'sawtooth', to: 110, vol: 0.12 }); },
    combo() { [659, 784, 988, 1319, 1568].forEach((f, i) => tone(f, i * 0.05, 0.2, { type: 'square', vol: 0.07 })); },
    reveal() { tone(520, 0, 0.1, { type: 'triangle' }); tone(780, 0.1, 0.22, { type: 'triangle' }); },
    hit() { noise(0, 0.35, 0.35, 700); tone(140, 0, 0.35, { type: 'sine', to: 45, vol: 0.4 }); },
    alarm() { [0, 0.28, 0.56].forEach((t) => { tone(740, t, 0.14, { type: 'square', vol: 0.07 }); tone(554, t + 0.14, 0.14, { type: 'square', vol: 0.07 }); }); },
    heal() { [440, 554, 659].forEach((f, i) => tone(f, i * 0.09, 0.3, { type: 'sine', vol: 0.12 })); },
    victory() {
      [523, 523, 523, 659, 784, 659, 784, 1047].forEach((f, i) =>
        tone(f, i * 0.13 + (i > 3 ? 0.1 : 0), i === 7 ? 0.9 : 0.2, { type: 'triangle', vol: 0.18 }));
      noise(0.05, 0.5, 0.12, 2500);
    },
  };

  window.SFX = {
    unlock: ensure,
    play(name) { if (muted || !ensure() || !SOUNDS[name]) return; try { SOUNDS[name](); } catch (e) {} },
    get muted() { return muted; },
    toggle() { muted = !muted; try { localStorage.cq_mute = muted ? '1' : '0'; } catch (e) {} if (!muted) ensure(); return muted; },
  };

  // ---------- confetti ----------
  let cv = null, parts = [], raf = 0;
  const COLORS = ['#FFB547', '#5CD6E8', '#FF6B8A', '#9B8CFF', '#4ADE9A', '#F4F2EC'];
  window.confetti = function (count = 140, opts = {}) {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!cv) {
      cv = document.createElement('canvas');
      cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999';
      document.body.appendChild(cv);
    }
    const W = (cv.width = innerWidth), H = (cv.height = innerHeight);
    const ox = opts.x ?? W / 2, oy = opts.y ?? H * 0.35;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, sp = 4 + Math.random() * (opts.power || 9);
      parts.push({ x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 5, w: 6 + Math.random() * 6, h: 4 + Math.random() * 5,
        r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: COLORS[i % COLORS.length], life: 0 });
    }
    if (!raf) raf = requestAnimationFrame(frame);
  };
  function frame() {
    const ctx2 = cv.getContext('2d');
    ctx2.clearRect(0, 0, cv.width, cv.height);
    parts = parts.filter((p) => p.life < 150 && p.y < cv.height + 20);
    for (const p of parts) {
      p.life++; p.vy += 0.28; p.vx *= 0.992; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx2.save(); ctx2.translate(p.x, p.y); ctx2.rotate(p.r);
      ctx2.globalAlpha = Math.min(1, (150 - p.life) / 40);
      ctx2.fillStyle = p.c; ctx2.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx2.restore();
    }
    if (parts.length) raf = requestAnimationFrame(frame);
    else { raf = 0; ctx2.clearRect(0, 0, cv.width, cv.height); }
  }

  // ---------- helpers ----------
  window.rescueCountdown = function (element, remainingMs) {
    const end = performance.now() + remainingMs;
    const update = () => {
      const seconds = Math.max(0, Math.ceil((end - performance.now()) / 1000));
      element.textContent = seconds ? `${seconds}s left` : 'Closing…';
      if (!seconds) clearInterval(timer);
    };
    const timer = setInterval(update, 200);
    update();
    return timer;
  };
  // Team badge: uses /img/team-<id>.png when you drop branding in public/img, otherwise the emoji.
  window.teamIcon = function (t, size) {
    if (t && t.img) return `<img src="${t.img}" alt="" style="width:${size || 28}px;height:${size || 28}px;object-fit:contain;border-radius:8px;vertical-align:middle">`;
    return t ? t.icon : '';
  };
  // Smoothly count a number up/down inside an element.
  window.countTo = function (el, to, ms = 700) {
    const from = Number(el.dataset.v ?? 0) || 0; el.dataset.v = to;
    if (from === to || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) { el.textContent = to; return; }
    const t0 = performance.now();
    (function step(t) {
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  };
  // Small toast stack (lecturer screen).
  window.toast = function (msg, kind) {
    let box = document.getElementById('toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
    const d = document.createElement('div'); d.className = 'toast ' + (kind || ''); d.textContent = msg; box.appendChild(d);
    setTimeout(() => d.classList.add('out'), 4200); setTimeout(() => d.remove(), 4800);
  };
})();
