'use strict';
// Starts RL Career Hub and loads hook.js into it before the Hub's own code runs.
// Runs with the Hub's own exe in Node mode, so nothing has to be installed.
const { spawn, execFileSync } = require('child_process');
const path = require('path');
const http = require('http');
const net = require('net');
const crypto = require('crypto');

const exe = process.env.QUICK3_HUB || process.execPath;
const extra = process.env.QUICK3_ARGS ? JSON.parse(process.env.QUICK3_ARGS) : [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fail(text) {
  console.error('\n  ' + text + '\n');
  process.exit(1);
}

function running() {
  if (process.platform !== 'win32') return false;
  try {
    // This launcher is the same exe, so it is one of the processes listed.
    const name = path.basename(exe);
    const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq ' + name, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true });
    return out.split('\n').filter((l) => l.toLowerCase().startsWith('"' + name.toLowerCase() + '"') && !l.includes('"' + process.pid + '"')).length > 0;
  } catch (e) { return false; }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

function target(port) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/json/list' }, (res) => {
      let d = '';
      res.on('data', (c) => { d += c; });
      res.on('end', () => { try { resolve(JSON.parse(d)[0] || null); } catch (e) { resolve(null); } });
    });
    req.on('error', () => resolve(null));
    req.setTimeout(1000, () => req.destroy());
  });
}

// The few WebSocket pieces the debugger protocol needs.
function connect(url, onMessage) {
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: u.hostname, port: u.port, path: u.pathname,
      headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': 13, 'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64') },
    });
    req.once('error', reject);
    req.once('upgrade', (res, socket, head) => {
      let buf = Buffer.from(head);
      let parts = [];
      const read = () => {
        for (;;) {
          if (buf.length < 2) return;
          let len = buf[1] & 127, off = 2;
          if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
          else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
          if (buf.length < off + len) return;
          const op = buf[0] & 15, fin = buf[0] & 128, body = buf.subarray(off, off + len);
          buf = buf.subarray(off + len);
          if (op === 1 || op === 0) {
            parts.push(body);
            if (fin) { const t = Buffer.concat(parts).toString('utf8'); parts = []; onMessage(JSON.parse(t)); }
          }
        }
      };
      socket.on('data', (c) => { buf = Buffer.concat([buf, c]); read(); });
      socket.on('error', () => {});
      resolve({
        send(obj) {
          const data = Buffer.from(JSON.stringify(obj));
          const mask = crypto.randomBytes(4);
          const head2 = data.length < 126 ? Buffer.from([129, 128 | data.length]) : Buffer.from([129, 128 | 126, data.length >> 8, data.length & 255]);
          const body = Buffer.alloc(data.length);
          for (let i = 0; i < data.length; i++) body[i] = data[i] ^ mask[i & 3];
          socket.write(Buffer.concat([head2, mask, body]));
        },
        close() { socket.destroy(); },
      });
      read();
    });
    req.end();
  });
}

async function main() {
  if (running()) fail('RL Career Hub is already open. Close it, then start Quick Games again.');
  const port = await freePort();
  const env = { ...process.env };
  for (const k of ['ELECTRON_RUN_AS_NODE', 'QUICK3_HUB', 'QUICK3_ARGS']) delete env[k];
  const child = spawn(exe, ['--inspect-brk=127.0.0.1:' + port, ...extra], { detached: true, stdio: 'ignore', env, cwd: path.dirname(exe) });
  child.once('error', (e) => fail('Could not start RL Career Hub: ' + e.message));

  let t = null;
  for (let i = 0; i < 150 && !t; i++) { t = await target(port); if (!t) await sleep(200); }
  if (!t) fail('RL Career Hub did not answer. Start it with its normal icon instead.');

  let id = 0;
  const waiting = new Map();
  let paused;
  const firstPause = new Promise((r) => { paused = r; });
  const ws = await connect(t.webSocketDebuggerUrl, (m) => {
    if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
    else if (m.method === 'Debugger.paused') paused(m.params);
  });
  const call = (method, params = {}) => new Promise((r) => { const n = ++id; waiting.set(n, r); ws.send({ id: n, method, params }); });

  await call('Runtime.enable');
  await call('Debugger.enable');
  await call('Runtime.runIfWaitingForDebugger');
  const pause = await Promise.race([firstPause, sleep(20000).then(() => null)]);
  let answer = 'failed: the Hub did not pause at its start';
  if (pause) {
    // Paused on the first line of the Hub's own start file: require and __dirname are its own.
    const hook = JSON.stringify(path.join(__dirname, 'hook.js'));
    const out = await call('Debugger.evaluateOnCallFrame', {
      callFrameId: pause.callFrames[0].callFrameId,
      expression: 'require(' + hook + ').start(__dirname)', returnByValue: true,
    });
    const r = out.result || {};
    answer = r.exceptionDetails ? 'failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) : String(r.result && r.result.value);
    await call('Debugger.resume');
  }
  await call('Debugger.disable');
  ws.close();
  child.unref();
  if (answer !== 'ok') {
    console.error('\n  RL Career Hub is open, but Quick Games could not load (' + answer + ').\n  The Hub works as normal. It may have been updated.\n');
    process.exitCode = 2;
    return;
  }
  console.log('\n  Quick Games is loaded. Pick "Quick 3" under Series Length.\n');
}

main().catch((e) => fail(e.stack || e.message));
