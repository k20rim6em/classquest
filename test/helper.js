// Starts the real server on a spare port, with every AI key switched off.
const { spawn } = require('child_process');
const path = require('path');
const { io } = require('socket.io-client');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sockets = [];

async function startServer(port) {
  const proc = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, PORT: port, PUBLIC_URL: '', RENDER_EXTERNAL_URL: '', GEMINI_API_KEY: '', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' },
  });
  await new Promise((ok, no) => {
    proc.stdout.on('data', (d) => String(d).includes('is running') && ok());
    proc.on('exit', (c) => no(new Error('server exited with code ' + c)));
  });
  const url = 'http://localhost:' + port;
  const open = () => { const s = io(url, { forceNew: true }); sockets.push(s); s.log = []; s.onAny((e, d) => s.log.push([e, d])); return s; };
  const ask = (s, ...args) => s.timeout(8000).emitWithAck(...args);
  return {
    url, open, ask,
    async lecturer(token) { const s = open(); s.hello = await ask(s, 'lecturer:hello', { token }); s.code = s.hello.state?.code; return s; },
    async student(code, pid) { const s = open(); s.joined = await ask(s, 'join', { code, pid, name: pid }); return s; },
    stop() { sockets.forEach((s) => s.close()); proc.removeAllListeners('exit'); proc.kill(); },
  };
}
// Waits for the NEXT event with this name.
const next = (s, event, ms = 15000) => new Promise((ok, no) => {
  const t = setTimeout(() => no(new Error('timed out waiting for ' + event)), ms);
  s.once(event, (d) => { clearTimeout(t); ok(d); });
});

module.exports = { startServer, next, sleep };
