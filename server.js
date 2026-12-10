// ClassQuest server: Express + Socket.IO. Each lecture lives in memory in lib/session.js.
require('dotenv').config({ quiet: true });
const express = require('express');
const http = require('http');
const os = require('os');
const path = require('path');
const { randomBytes, randomInt } = require('crypto');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const createSession = require('./lib/session');
const { hasAI, providers } = require('./lib/llm');

const PORT = process.env.PORT || 3000;
const MAX_SESSIONS = 200;
const IDLE_LIMIT = 3 * 60 * 60 * 1000; // an empty class is removed after 3 hours

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 100000 });
const sessions = new Map(); // code -> { session, token, seen }
const page = (name) => (req, res) => res.sendFile(path.join(__dirname, 'public', name));
app.get('/lecturer', page('lecturer.html'));
app.get('/join', page('student.html'));
app.get('/health', (req, res) => res.json({ ok: true, ai: providers(), classes: sessions.size }));
app.use(express.static(path.join(__dirname, 'public')));

// ---------- Address for the QR code ----------
function lanIP() {
  const found = [];
  for (const [name, list] of Object.entries(os.networkInterfaces()))
    for (const i of list)
      if (i.family === 'IPv4' && !i.internal)
        found.push({ ip: i.address, virtual: /virtual|vethernet|vmware|wsl|docker|tailscale|zerotier/i.test(name) });
  return (found.find((f) => !f.virtual) || found[0])?.ip || 'localhost';
}
function baseUrl(socket) {
  const fixed = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL;
  if (fixed) return fixed.replace(/\/$/, '');
  const { host = '', 'x-forwarded-proto': proto = 'http' } = socket.handshake.headers;
  // Phones cannot open "localhost", so use this computer's WiFi address instead.
  return /^(localhost|127\.)/.test(host) ? `http://${lanIP()}:${PORT}` : `${proto.split(',')[0]}://${host}`;
}

// ---------- Classes ----------
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const isEmpty = (s) => !io.sockets.adapter.rooms.get(s.session.room)?.size;

function removeSession(code) {
  sessions.get(code)?.session.destroy();
  sessions.delete(code);
}
function openSession() {
  if (sessions.size >= MAX_SESSIONS) {
    const oldest = [...sessions].filter(([, s]) => isEmpty(s)).sort((a, b) => a[1].seen - b[1].seen)[0];
    if (!oldest) return null;
    removeSession(oldest[0]);
  }
  let code;
  do code = Array.from({ length: 5 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
  while (sessions.has(code));
  const entry = { session: createSession(io, code), token: randomBytes(18).toString('hex'), seen: Date.now() };
  sessions.set(code, entry);
  return entry;
}
setInterval(() => {
  for (const [code, s] of sessions) {
    if (!isEmpty(s)) s.seen = Date.now();
    else if (Date.now() - s.seen > IDLE_LIMIT) removeSession(code);
  }
}, 60000).unref();

// ---------- Sockets ----------
io.on('connection', (socket) => {
  socket.on('join', (data, ack) => {
    if (typeof ack !== 'function') return;
    const code = String(data?.code || '').trim().toUpperCase(), entry = sessions.get(code);
    if (!entry) return ack({ error: 'No live class with this code. / مفيش محاضرة بالكود ده' });
    if (socket.data.code && socket.data.code !== code) return ack({ error: 'Reload the page to join another class.' });
    socket.data.code = code; entry.seen = Date.now();
    entry.session.joinStudent(socket, data, ack);
  });
  // The lecturer's browser keeps a private token. Same token = same class after a reload.
  socket.on('lecturer:hello', async (data, ack) => {
    if (typeof ack !== 'function' || socket.data.code) return;
    const token = String(data?.token || '');
    const entry = [...sessions.values()].find((s) => s.token === token) || openSession();
    if (!entry) return ack({ error: 'The server is full. Try again in a few minutes.' });
    const { code } = entry.session;
    socket.data.code = code; entry.seen = Date.now();
    const url = `${baseUrl(socket)}/join?code=${code}`;
    const qr = await QRCode.toDataURL(url, { margin: 1, width: 320, color: { dark: '#0C0E1F', light: '#F4F2EC' } });
    ack({ url, qr, token: entry.token, hasAI: hasAI(), ...entry.session.joinLecturer(socket) });
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  ClassQuest is running');
  console.log(`  Home            : http://localhost:${PORT}`);
  console.log(`  Lecturer screen : http://localhost:${PORT}/lecturer`);
  console.log(`  AI              : ${hasAI() ? `ON (${providers().join(', then ')})` : 'OFF. The demo lecture still works. Add a free GEMINI_API_KEY to .env for live AI.'}\n`);
});
