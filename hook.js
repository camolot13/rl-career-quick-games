'use strict';
// RL Career Quick Games - runs inside RL Career Hub's main process, in memory only.
// Nothing on disk in the Hub's folder is changed.
//
// 1. Adds a "Quick 3" entry to the Series Length list:
//    Bo1 everywhere, Bo3 semi-finals, Bo5 finals.
// 2. Keeps Rocket League open between series and training drills (keep.js).
// 3. After a career match loads on a Quick 3 save, starts clock.py, which sets
//    the match clock to 3:00.
const path = require('path');
const fs = require('fs');
const keeper = require('./keep.js');

const ID = 'quick3';
const OPTION = {
  id: ID,
  name: 'Quick 3',
  label: '3-minute games',
  blurb: 'Every game is 3 minutes. Single games until the semi-finals, then Bo3 semis and Bo5 finals at every event.',
  group: 1, regional: 1, international: 1, worldsFinal: 5,
};

function bestOfStage(stage) {
  if (stage === 'final') return 5;
  if (stage === 'semi') return 3;
  return 1;
}

// A four-team double elimination has no round called "semi": the upper final and
// the lower final are the two series that send a team to the final.
function bestOfSlot(slot) {
  if (/-(ubf|lbf)$/.test(String(slot.id))) return 3;
  return bestOfStage(slot.stage);
}

function started(fx) {
  return Boolean(fx && (fx.played || (fx.games || []).length || fx.homeWins || fx.awayWins));
}

function fixSlots(slots, fixtures, pendingId) {
  for (const slot of slots || []) {
    if (slot.winner != null || slot.score != null) continue;
    const fx = slot.fixtureId != null && fixtures ? fixtures.get(slot.fixtureId) : null;
    if (slot.fixtureId != null && (!fx || started(fx) || fx.id === pendingId)) continue;
    slot.bestOf = bestOfSlot(slot);
    if (fx) fx.bestOf = slot.bestOf;
  }
}

function install(root, log) {
  const ev = require(path.join(root, 'engine', 'events.js'));
  const need = ['SERIES_LENGTHS', 'bestOfFor', 'openSlots', 'buildPlayoff', 'buildSeasonPlan', 'seriesLengthOf'];
  for (const k of need) if (ev[k] === undefined) throw new Error('events.' + k + ' is missing');
  const sample = ev.SERIES_LENGTHS[0];
  for (const k of ['id', 'name', 'label', 'blurb', 'group', 'regional', 'international', 'worldsFinal']) {
    if (!sample || sample[k] === undefined) throw new Error('series length field ' + k + ' is missing');
  }
  if (ev.SERIES_LENGTHS.some((s) => s.id === ID)) return { ev, current: () => null };

  // The career the engine is working on right now.
  let current = null;
  let matchOption = null;
  const on = () => current === ID;

  // Last in the list: the Hub falls back to entry 1 for an option it does not know.
  ev.SERIES_LENGTHS.push(OPTION);

  const bestOfFor = ev.bestOfFor;
  ev.bestOfFor = (kind, stage, option) => (option === ID ? bestOfStage(stage) : bestOfFor(kind, stage, option));

  const buildSeasonPlan = ev.buildSeasonPlan;
  ev.buildSeasonPlan = function (start, nextId, option, ...rest) {
    const plan = buildSeasonPlan.call(this, start, nextId, option, ...rest);
    if (option === ID) for (const e of plan) e.finalBestOf = bestOfStage('final');
    return plan;
  };

  for (const name of ['buildPlayoff', 'buildDoubleElim', 'buildDoubleElim4', 'buildFinalOnly']) {
    const build = ev[name];
    if (!build) continue;
    ev[name] = function (...args) {
      const slots = build.apply(this, args);
      if (on()) fixSlots(slots);
      return slots;
    };
  }

  // Every series in the Hub is created from the list this returns, so this is the
  // one place that also catches the World Cup and the 1v1/2v2 finals.
  const openSlots = ev.openSlots;
  ev.openSlots = function (...args) {
    const open = openSlots.apply(this, args);
    if (on()) for (const slot of open) slot.bestOf = bestOfSlot(slot);
    return open;
  };

  const league = require(path.join(root, 'engine', 'league.js'));
  for (const k of ['generateLeague', 'editCareerSettings', 'userSideId']) {
    if (typeof league[k] !== 'function') throw new Error('league.' + k + ' is missing');
  }
  for (const name of Object.keys(league)) {
    const fn = league[name];
    if (typeof fn !== 'function') continue;
    league[name] = function (...args) {
      const first = args[0];
      const option = first && typeof first === 'object' && typeof first.seriesLength === 'string' ? first.seriesLength : null;
      if (option === null) return fn.apply(this, args);
      const before = current;
      current = name === 'editCareerSettings' && args[1] && args[1].seriesLength ? args[1].seriesLength : option;
      try {
        const out = fn.apply(this, args);
        if (name === 'editCareerSettings' && out && out.ok && first.seriesLength === ID) normalise(first);
        // The Hub asks whose side the user is on right before it starts a match.
        if (name === 'userSideId') matchOption = first.seriesLength;
        return out;
      } finally {
        current = before;
      }
    };
  }

  function normalise(state) {
    const fixtures = new Map((state.fixtures || []).map((f) => [f.id, f]));
    const events = [].concat(state.events || [], (state.intl && state.intl.cups) || [], (state.duels && state.duels.events) || []);
    for (const e of events) {
      if (!e || e.stage === 'done' || (e.season != null && e.season < state.season)) continue;
      fixSlots(e.slots, fixtures, state.pendingMatch);
    }
  }

  log('Quick 3 added to the Series Length list');
  return { ev, league, matchOption: () => matchOption };
}

function hookClock(api, log) {
  const cp = require('child_process');
  const spawn = cp.spawn;
  cp.spawn = function (exe, args, options) {
    try {
      const standIn = keeper.interceptClose(exe, args);
      if (standIn) return standIn;
    } catch (e) { log('keep open: ' + e.message); }
    if (Array.isArray(args) && args.length >= 2 && path.basename(String(args[0])) === 'start_match.py') keeper.useOpenGame(args[1]);
    const child = spawn.apply(this, arguments);
    try {
      if (Array.isArray(args) && /^start_(match|drill)\.py$/.test(path.basename(String(args[0])))) keeper.focusGame();
      if (Array.isArray(args) && args.length >= 2 && path.basename(String(args[0])) === 'start_match.py') {
        child.once('exit', (code) => {
          try {
            if (code !== 0 || api.matchOption() !== ID) return;
            const spec = JSON.parse(fs.readFileSync(args[1], 'utf8'));
            // Training drills use their own clock and scripts.
            if (spec.matchLength !== 'FiveMinutes' || spec.freeplay || (spec.scripts || []).length) return;
            const helper = spawn(exe, [path.join(__dirname, 'clock.py'), path.join(__dirname, 'quick-games-clock.log')], {
              env: (options && options.env) || process.env, stdio: 'ignore', windowsHide: true,
            });
            helper.on('error', (e) => log('clock helper failed: ' + e.message));
            log('clock helper started');
          } catch (e) { log('clock helper skipped: ' + e.message); }
        });
      }
    } catch (e) { log('spawn hook: ' + e.message); }
    return child;
  };
  return { cp, spawn };
}

function backupSaves(app, log) {
  const saves = path.join(app.getPath('userData'), 'saves');
  const dest = path.join(__dirname, 'save-backup');
  if (!fs.existsSync(saves) || fs.existsSync(dest)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const f of fs.readdirSync(saves)) {
    if (f.endsWith('.json')) fs.copyFileSync(path.join(saves, f), path.join(dest, f));
  }
  log('copied your saves to ' + dest);
}

function start(root) {
  const logFile = path.join(__dirname, 'quick-games.log');
  const log = (m) => { try { fs.appendFileSync(logFile, new Date().toISOString() + ' ' + m + '\n'); } catch (e) { /* never stop the Hub */ } };
  try {
    const { app } = require('electron');
    try { backupSaves(app, log); } catch (e) { log('save backup failed: ' + e.message); throw e; }
    const api = install(root, log);
    if (api.matchOption) {
      const { cp, spawn } = hookClock(api, log);
      // Separate from the rest: if it cannot load, 3-minute games still work.
      try { keeper.install(root, log, cp, spawn); } catch (e) { log('keep open: left off (' + e.message + ')'); }
    }
    return 'ok';
  } catch (e) {
    log('not loaded: ' + (e.stack || e.message));
    return 'failed: ' + e.message;
  } finally {
    // Close the port the launcher used to get in.
    setTimeout(() => { try { require('inspector').close(); } catch (e) { /* already closed */ } }, 1500);
  }
}

module.exports = { start, install, hookClock, ID };
