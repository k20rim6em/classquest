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
  // Line icons. In HTML write <span data-i="mic"></span>; in JS call icon('mic').
  const ICONS = {
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    flame: '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-4 2-5 0 2 1 3 2 3 0-4 0-6 2-9z"/>',
    star: '<path d="M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.2L3 9.6l6.3-.8z"/>',
    trophy: '<path d="M7 4h10v6a5 5 0 0 1-10 0zM7 6H4c0 3 1 5 3 5M17 6h3c0 3-1 5-3 5M12 15v4M8 20h8"/>',
    hand: '<path d="M12 21a9 9 0 1 0-9-9c0 1.6.4 3 1.1 4.3L3 21l4.7-1.1A9 9 0 0 0 12 21zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.4M12 16.5v.1"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    chart: '<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/>',
    sound: '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/>',
    mute: '<path d="M4 9v6h4l5 4V5L8 9zM16 10l5 5M21 10l-5 5"/>',
    heart: '<path d="M12 20S4 15 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z"/>',
    warn: '<path d="M12 4l9 16H3zM12 10v4M12 17v.1"/>',
    sword: '<path d="M20 4l-1 5-9 9-4-4 9-9zM5 13l6 6M8 16l-4 4"/>',
  };
  window.icon = (name) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  document.querySelectorAll('[data-i]').forEach((el) => (el.innerHTML = icon(el.dataset.i)));
  // Team badge from public/img/team-<id>.png
  window.teamIcon = function (t, size) {
    if (t && t.img) return `<img src="${t.img}" alt="" style="width:${size || 28}px;height:${size || 28}px;object-fit:contain;border-radius:8px;vertical-align:middle">`;
    return '';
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
  window.toast = function (msg, kind, ic) {
    let box = document.getElementById('toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
    const d = document.createElement('div'); d.className = 'toast ' + (kind || ''); d.textContent = msg; if (ic) d.insertAdjacentHTML('afterbegin', icon(ic) + ' '); box.appendChild(d);
    setTimeout(() => d.classList.add('out'), 4200); setTimeout(() => d.remove(), 4800);
  };
})();
