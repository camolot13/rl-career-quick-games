'use strict';
// Keeps Rocket League open between career series and training drills.
//
// The Hub can already load a match into a game it opened earlier; it just closes
// the game after every series and drill. This sends the game back to its menu
// instead. Whenever that does not work, the Hub's own way of closing it is used.
//
// The Hub's event pictures on the arena ad boards are turned off: the game only
// reads them when it starts, so the Hub restarts it for every event match.
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

const GAME = 'RocketLeague.exe';
const SERVER = 'RLBotServer.exe';
const STOP_TIMEOUT_MS = 4000;

// Added to the end of the Hub's main.js in memory, to reach its own functions.
const TAIL = (file) => `
;try{require(${JSON.stringify(file)}).attachMain({
getState:()=>state,getMachine:()=>machine,env:()=>rlbotEnv(),
isRunning:(n)=>isProcessRunning(n),rcon:(c,t)=>rconSend(c,t),lowerCurtain:()=>lowerCurtain(),
setSession:(v)=>{rlbotSession=v},
wrapClose:(w)=>{closeGameAfterSeries=w(closeGameAfterSeries)},
wrapPlay:(w)=>{playMatchRlbot=w(playMatchRlbot)},
wrapOpen:(w)=>{openGameInMenu=w(openGameInMenu)}})}catch(e){try{require(${JSON.stringify(file)}).attachFailed(e)}catch(x){}}
`;

// Started by the Hub while it is the window in front, which is what lets this
// process hand the front to the game.
const FOCUS = `
Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public static class Q{[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]public static extern bool ShowWindowAsync(IntPtr h,int c);[DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();}'
for($i=0;$i -lt 12;$i++){
  $g=[System.Diagnostics.Process]::GetProcessesByName('RocketLeague')|Select-Object -First 1
  if($g -and $g.MainWindowHandle -ne [IntPtr]::Zero){
    $h=$g.MainWindowHandle
    if([Q]::IsIconic($h)){[void][Q]::ShowWindowAsync($h,9)}
    [void][Q]::SetForegroundWindow($h)
    Start-Sleep -Milliseconds 250
    if([Q]::GetForegroundWindow() -eq $h){exit 0}
  }
  Start-Sleep -Milliseconds 250
}
exit 1`;

const keep = {
  open: false,          // the game is at its menu because of us
  busy: Promise.resolve(),
  log: () => {},
  spawn: null,          // the real child_process.spawn
  cp: null,
  main: null,
  drill: null,
  restoreDisplay: null, // the Hub's own display fix, held until the game closes
  timer: null,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function runStop(python, env) {
  return new Promise((resolve) => {
    let done = false;
    const end = (ok, why) => { if (!done) { done = true; clearTimeout(t); if (!ok) keep.log('keep open: ' + why); resolve(ok); } };
    let child;
    const t = setTimeout(() => { try { child.kill(); } catch (e) { /* gone */ } end(false, 'stopping the match took too long'); }, STOP_TIMEOUT_MS);
    try {
      child = keep.spawn(python, [path.join(__dirname, 'stop.py')], { env: env || process.env, stdio: 'ignore', windowsHide: true });
      child.once('error', (e) => end(false, e.message));
      child.once('exit', (code) => end(code === 0, 'stop.py ended with code ' + code));
    } catch (e) { end(false, e.message); }
  });
}

function nowOpen(after) {
  keep.open = true;
  keep.log('kept Rocket League open after ' + after);
  if (keep.timer) return;
  // Notice when the game really closes, then put the display setting back.
  let missing = 0;
  keep.timer = setInterval(async () => {
    const running = await keep.main.isRunning(GAME);
    missing = running ? 0 : missing + 1;
    if (missing >= 2) gameClosed();
  }, 3000);
  if (keep.timer.unref) keep.timer.unref();
}

function gameClosed() {
  keep.open = false;
  clearInterval(keep.timer);
  keep.timer = null;
  const restore = keep.restoreDisplay;
  keep.restoreDisplay = null;
  if (restore) { try { restore(); } catch (e) { keep.log('display: ' + e.message); } }
}

function focusGame() {
  if (!keep.open || process.platform !== 'win32') return;
  try {
    const c = keep.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', Buffer.from(FOCUS, 'utf16le').toString('base64')], { stdio: 'ignore', windowsHide: true });
    c.once('error', () => {});
  } catch (e) { keep.log('focus: ' + e.message); }
}

// ---- matches ----

// With no arenas to dress, the Hub also clears away any picture left from before.
function eventBoardsOff(boards) {
  const prepare = boards.prepareForMatch;
  if (typeof prepare !== 'function') throw new Error('boards.prepareForMatch is missing');
  boards.prepareForMatch = (match) => prepare(Object.assign({}, match, { upks: [] }));
}

// The game is already open, so RLBot must not try to start one.
function useOpenGame(specFile) {
  if (!keep.open) return;
  try {
    const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
    spec.launcher = 'NoLaunch';
    fs.writeFileSync(specFile, JSON.stringify(spec, null, 1));
    keep.log('loading the match into the open game');
  } catch (e) { keep.log('open game: ' + e.message); }
}

function attachMain(main) {
  keep.main = main;
  main.wrapClose((close) => async function () {
    const state = main.getState();
    if (!state || state.pendingMatch != null) return close();
    const work = (async () => {
      if (!(await main.isRunning(GAME)) || !(await main.isRunning(SERVER))) return false;
      try { await main.rcon(['rlcareer_disarm'], 1500); } catch (e) { /* the match is already recorded */ }
      const now = main.getState();
      if (!now || now.pendingMatch != null) return null;
      const machine = main.getMachine();
      return runStop(machine.python.exe, main.env());
    })().catch((e) => { keep.log('keep open: ' + e.message); return false; });
    keep.busy = work.catch(() => {});
    const ok = await work;
    if (ok === null) return undefined;
    if (!ok) return close();
    main.setSession(true);
    nowOpen('the series');
    await sleep(1000);
    const after = main.getState();
    if (!after || after.pendingMatch == null) main.lowerCurtain();
    return undefined;
  });
  // A new match waits for the last one to finish ending.
  main.wrapPlay((play) => async function (...args) { await keep.busy; return play(...args); });
  // The Hub only opens the game itself when none is running.
  main.wrapOpen((open) => function (...args) { keep.open = false; return open(...args); });
  const { app } = require('electron');
  app.on('will-quit', closeOnQuit);
  keep.log('keep open: ready');
}

function attachFailed(e) { keep.log('keep open: not available (' + e.message + '), the Hub closes the game as usual'); }

// The game was started without anti-cheat, so it cannot play online. Do not
// leave it behind when the Hub closes.
function closeOnQuit() {
  if (!keep.open) return;
  const state = keep.main.getState();
  if (state && state.pendingMatch != null) return; // the Hub can pick a running match up again
  const run = (exe, args) => { try { return String(keep.cp.execFileSync(exe, args, { windowsHide: true, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] })); } catch (e) { return ''; } };
  const running = () => run('tasklist', ['/FI', 'IMAGENAME eq ' + GAME, '/FO', 'CSV', '/NH']).toLowerCase().includes(GAME.toLowerCase());
  const wait = new Int32Array(new SharedArrayBuffer(4));
  run('taskkill', ['/IM', GAME]);
  for (let i = 0; i < 16 && running(); i++) Atomics.wait(wait, 0, 0, 400);
  if (running()) { run('taskkill', ['/F', '/IM', GAME]); Atomics.wait(wait, 0, 0, 800); }
  run('taskkill', ['/F', '/T', '/IM', SERVER]);
  gameClosed();
  keep.log('closed Rocket League with the Hub');
}

// ---- training drills ----

function attachDrills(drills) {
  const create = drills.create;
  if (typeof create !== 'function') throw new Error('drills.create is missing');
  drills.create = function (deps) {
    const watchGame = deps.watchGame || require(path.join(keep.root, 'setup', 'drill-game-watch.js')).watchGame;
    let tell = null;
    const own = Object.assign({}, deps, {
      watchGame: (onState, onError) => { tell = onState; return watchGame(onState, onError); },
    });
    if (deps.display) {
      own.display = Object.assign({}, deps.display, {
        // Rocket League writes its settings when it closes, so putting the display
        // mode back while it is open would be lost.
        restore() {
          if (!keep.open) return deps.display.restore();
          keep.restoreDisplay = () => deps.display.restore();
          return false;
        },
      });
    }
    const api = create.call(this, own);
    const start = api.start;
    api.start = async (...args) => { await keep.busy; return start(...args); };
    keep.drill = {
      closing: () => api.status().phase === 'closing',
      python: () => { const m = deps.getMachine(); return m && m.python && m.python.exe; },
      // What the Hub hears when the game has closed after a drill.
      finished: () => { if (tell) tell({ running: false, exited: false, bounds: null }); },
    };
    return api;
  };
}

// The Hub asks Windows to close the game after a finished drill. Returns a stand-in
// process when the game is kept open instead, or null to let it through.
function interceptClose(exe, args) {
  if (exe !== 'taskkill' || !Array.isArray(args) || args.length !== 2 || args[0] !== '/IM' || args[1] !== GAME) return null;
  if (!keep.main || !keep.drill || !keep.drill.closing()) return null;
  const python = keep.drill.python();
  if (!python) return null;
  const child = new EventEmitter();
  keep.busy = runStop(python, process.env).then((ok) => {
    if (!ok) { keep.spawn(exe, args, { windowsHide: true, stdio: 'ignore' }).once('error', () => {}); return; }
    nowOpen('training');
    keep.drill.finished();
  }).catch((e) => keep.log('keep open: ' + e.message));
  return child;
}

function install(root, log, cp, realSpawn) {
  keep.root = root;
  keep.log = log;
  keep.cp = cp;
  keep.spawn = realSpawn;
  const Module = require('module');
  const compile = Module.prototype._compile;
  const mainFile = path.join(root, 'main.js');
  Module.prototype._compile = function (source, file, ...rest) {
    if (file === mainFile) {
      Module.prototype._compile = compile;
      for (const name of ['async function closeGameAfterSeries()', 'async function playMatchRlbot(', 'function rlbotEnv(', 'async function openGameInMenu(']) {
        if (!source.includes(name)) { log('keep open: the Hub changed (' + name + '), left off'); return compile.call(this, source, file, ...rest); }
      }
      source += TAIL(__filename);
    }
    return compile.call(this, source, file, ...rest);
  };
  attachDrills(require(path.join(root, 'drills.js')));
  try { eventBoardsOff(require(path.join(root, 'boards'))); } catch (e) { log('event boards: left on (' + e.message + ')'); }
}

module.exports = { install, attachMain, attachFailed, interceptClose, focusGame, useOpenGame, keep, TAIL };
