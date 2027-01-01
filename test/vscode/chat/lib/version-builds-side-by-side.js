// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two packages of one version side by side, as two candidate packages of a release installed one after the other are,
 * for test/vscode/chat/run.js: steps version-side-by-side-builds and version-side-by-side-builds-reload, which run only
 * when AGENT_TOWER_CHAT_UI_STEPS names them or in a plan for a release. Each step has the two VS Codes below of its own
 * (STEPS); version-side-by-side-builds then watches both running, for about 14 minutes, and
 * version-side-by-side-builds-reload reloads A and closes it, about 8.
 *
 * VS Code A (run.js ownWindow()) has the package under test; VS Code B, started after it, a second package of it
 * (lib/second-package.js): the same version, a build id of its own, and other files in each agent's copy of the work
 * plan plugin and in the conversation host's scripts. VS Code installed B later, so B's is the newer build
 * (src/build-order.js) and the one whose copies stay. Both run their conversations in the conversation host, Codex on
 * the stand-in app-server; A has a Claude Code conversation on the stand-in claude program, which answers and is left
 * idle. The two share a home folder, chat home and Codex home of their own (A's, which B is given), not the run's: the
 * run's own window, with the package under test too, runs Codex's own codex program on the run's Codex home whenever
 * the run also compares with Codex's extension, and that program writes its databases there and copies the plugin the
 * run's window installs into Codex's cache, so the watch and the copies would depend on which steps share the run. Each
 * has its user data and its globalStorage of its own. Then:
 *   - each window's chat log names the build it activated: the same version in both, A's the package's build id and B's
 *     the second package's;
 *   - from 2 minutes after B opened, within 2 more minutes, each copy of the plugin Agent Tower put in place holds B's
 *     files (Claude Code's is staged by a window's pass or, once the host has handed over to B's build, by the host's);
 * and then, in version-side-by-side-builds:
 *   - for 12 minutes after that, watched as version-side-by-side watches (lib/version-side-by-side.js): the user's own
 *     configuration files are not written, no copy of the plugin is replaced or written and neither window logs that it
 *     put one in place, and no other file is written more often than its period allows;
 * or, in version-side-by-side-builds-reload, at once, as those 12 minutes write only the files written on a period of
 * their own, which version-side-by-side-builds checks:
 *   - A reloads, as a window left open is reloaded after a newer candidate was installed, and so runs each of its passes
 *     again over B's copies: for 3 minutes after, neither the copies nor the user's files are written, and A's log says
 *     it left the Antigravity copy, the newer build's, in place;
 *   - A closes: for 3 minutes after, neither the copies nor the user's files are written;
 * and in each, from the copies' check on, the host stops no Claude Code program for a change of how its channel starts,
 * hands over at most once and keeps the copy of the claimed build.
 *
 * What each step writes into <out>: <step>.json, with the builds, every path written during each watch with its
 * counts, and the log lines it read; the host's log, <step>-host.log; and each window's VS Code logs
 * (vscode-logs-<own>-a and vscode-logs-<own>-b, STEPS).
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const vsbs = require('./version-side-by-side');
const second = require('./second-package');
const { hostProcesses, stopHostFirstOnWindows } = require('./agent-host');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const AFTER_RELOAD_MS = 3 * 60000;
const MARK = 'the second package of this version (lib/second-package.js)';
/* The steps of this file, each with the name its two VS Codes (run.js ownWindow(), <own>-a and <own>-b) and its
   Claude Code conversation's stand-in log are named after and the folder its second package is made in, and `watch`
   for the one that watches both running or `reload` for the one that reloads and closes A. */
const STEPS = {
  'version-side-by-side-builds': { own: 'vsb', second: 'second-package', part: 'watch' },
  'version-side-by-side-builds-reload': { own: 'vsr', second: 'second-package-vsr', part: 'reload' },
};
/* The variables that place a window's home, chat home and Codex home (run.js ownWindow()), which B takes from A. */
const HOME_VARS = ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'AGENT_TOWER_CHAT_HOME', 'CODEX_HOME'];
const sharedHome = (env) => Object.fromEntries(HOME_VARS.filter((k) => env && env[k]).map((k) => [k, env[k]]));

/* Every plan_common.py and plan_common.js under `dir`, the scripts lib/second-package.js changes in each copy of the
   plugin: a copy that runs the scripts on Node holds only the .js. */
function scriptsIn(dir) {
  const out = [];
  const walk = (d, depth) => {
    let names = [];
    try { names = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const e of names) {
      const p = path.join(d, e.name);
      if (e.isDirectory() && depth < 8) walk(p, depth + 1);
      else if (e.isFile() && (e.name === 'plan_common.py' || e.name === 'plan_common.js')) out.push(p);
    }
  };
  walk(dir, 0);
  return out;
}
const marked = (f) => { try { return fs.readFileSync(f, 'utf8').trimEnd().endsWith(`${f.endsWith('.js') ? '//' : '#'} ${MARK}`); } catch (_) { return false; } };

/* t: { check, shot, until, sleep, ownWindow, root, folder, vsix, out }; `step` one of STEPS. */
async function run(t, step = 'version-side-by-side-builds') {
  const { check, until, sleep } = t;
  const shot = t.shot || (async () => {});
  const at = STEPS[step];
  if (!at) throw new Error(`version-side-by-side-builds: no step ${JSON.stringify(step)}; the steps are ${Object.keys(STEPS).join(', ')}`);
  const msg = (what) => `${step}: ${what}`;
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const { readClaim } = require(path.join(ROOT, 'src', 'agent-host', 'handoff.js'));

  const report = { step, tested: t.vsix, second: null, running: null, placed: {}, watched: {}, afterReload: {}, afterClose: {}, logs: {} };
  let made = null;
  const later = path.join(t.root, at.second, path.basename(t.vsix));
  try { made = second.make(t.vsix, later, { mark: MARK }); } catch (e) { check(false, msg('a second package of the package under test is made'), e.message); return; }
  report.second = { file: later, ...made };
  const settings = { 'agentTower.chat.runInBackground': true,
    'agentTower.chat.codex.channels': [{ name: 'Codex stand-in', program: process.execPath, args: [FAKE_CODEX], env: { FAKE_CODEX_LOG: path.join(t.root, `${step}-codex.jsonl`) } }] };
  /* A's home, chat home and Codex home, which B is given too. */
  const own = { a: t.ownWindow(`${at.own}-a`, { settings, vsix: t.vsix }) };
  own.b = t.ownWindow(`${at.own}-b`, { settings, vsix: later, env: sharedHome(own.a.env) });
  const homes = { home: own.a.home, agentHome: own.a.env.AGENT_TOWER_CHAT_HOME, codexHome: own.a.env.CODEX_HOME };
  const base = own.a.base;
  const d = dirs(base);
  const copies = vsbs.pluginCopies(homes);
  const users = vsbs.userFiles(homes);
  const user = { a: own.a.user, b: own.b.user };
  const exts = { a: path.join(t.root, `exts-${at.own}-a`), b: path.join(t.root, `exts-${at.own}-b`) };
  const logsOf = () => ({ ...vsbs.chatLogs(user.a), ...vsbs.chatLogs(user.b) });
  let a = null, b = null;
  const opened = [];
  try {
    // B1. VS Code A on the package under test, with an idle Claude Code conversation in the host.
    a = await own.a.start();
    check(await a.ext('return api.test.usesHost();') === true, msg('window A runs its conversations in the conversation host'));
    const cc = await common.open({ page: a.page, call: a.call, check, until, folder: t.folder, root: t.root }, at.own);
    if (cc) { opened.push(cc); await cc.send('Say the single word twobuilds'); }
    check(!!cc && !!(await cc.ended('twobuilds')), msg('in window A a Claude Code conversation answers and is idle'));

    // B2. VS Code B on the second package, installed after A's. Each window's chat log names its build.
    b = await own.b.start();
    const dirA = vsbs.installedIn(exts.a), dirB = vsbs.installedIn(exts.b);
    const builds = { a: { version: vsbs.versionIn(dirA), id: vsbs.buildIdIn(dirA) }, b: { version: vsbs.versionIn(dirB), id: vsbs.buildIdIn(dirB) } };
    const activated = await until(() => {
      const of = (u, want) => Object.values(vsbs.chatLogs(u)).flat().some((l) => l.includes(`activated ${want.version}, build ${want.id}`));
      return of(user.a, builds.a) && of(user.b, builds.b) ? true : null;
    }, 60000);
    report.running = { builds, dirA, dirB };
    check(!!builds.a.id && builds.b.id === made.id && builds.a.id !== builds.b.id && builds.a.version === builds.b.version && !!builds.a.version,
      msg('A runs the package under test and B the second package: one version, two build ids'), report.running);
    check(!!activated, msg('each window\'s chat log names its version and its build id as it activates'), report.running);
    if (at.part === 'watch') {
      await vsbs.withLogFilter(b, `activated ${builds.b.version}`, () => shot('vsb1-second-build', { on: b.page, part: '#workbench\\.parts\\.panel', features: ['version side by side builds'],
        expect: `Window B's Output panel at the bottom shows the channel "Agent Tower Chat", its filter box holding "activated ${builds.b.version}", and a line "activated ${builds.b.version}, build ${builds.b.id}": the version of the package under test and the build id of the second package, not the package under test's ${builds.a.id}.` }), sleep);
    }

    // B3. Settle; every copy of the plugin holds B's files. Then 12 minutes of both windows running, or A's reload and
    // close.
    const roots = vsbs.watchedRoots(homes, [user.a, user.b]);
    const rel = (p) => { const r0 = roots.find((x) => vsbs.under(p, x)); return r0 ? `${path.basename(r0)}/${path.relative(r0, p).split(path.sep).join('/')}` : p; };
    await sleep(vsbs.SETTLE_MS);
    const needed = [rel(path.join(homes.agentHome, 'opencode-plugin')), rel(path.join(homes.home, '.gemini', 'config', 'plugins', 'agent-work-plan'))];
    const look = () => {
      const placed = Object.fromEntries(copies.map((c) => [rel(c), scriptsIn(c).map((f) => [rel(f), marked(f)])]));
      const there = Object.entries(placed).filter(([, l]) => l.length);
      const ok = there.flatMap(([, l]) => l).every(([, m]) => m) && needed.every((n) => there.some(([c]) => c === n));
      return { placed, ok };
    };
    const settled = await until(() => (look().ok ? true : null), 120000);
    const { placed } = look();
    report.placed = placed;
    check(!!settled,
      msg('each copy of the work plan plugin in place holds the newer build\'s files, B\'s, OpenCode\'s and Antigravity\'s among them'), placed);
    const hostLog = path.join(d.run, 'host.log');
    const sizeOf = (f) => { try { return fs.statSync(f).size; } catch (_) { return 0; } };
    const hostAt = sizeOf(hostLog);
    const linesAt = () => Object.fromEntries(Object.entries(logsOf()).map(([f, l]) => [f, l.length]));
    const since = (from) => Object.fromEntries(Object.entries(logsOf()).map(([f, l]) => [f, l.slice(from[f] || 0)]));
    const logsAt = linesAt();
    if (at.part === 'watch') {
      const w1 = vsbs.watcher(roots);
      w1.start();
      await sleep(vsbs.WATCH_MS);
      const got = w1.stop();
      report.watched = Object.fromEntries(Object.entries(got).map(([p, c]) => [rel(p), c]));
      const userWrites = users.map((f) => [rel(f), vsbs.times(got[f])]).filter(([, n]) => n > 0);
      check(userWrites.length === 0, msg('in 12 minutes of both windows running, the user\'s own configuration files are not written'), userWrites);
      const copyWrites = Object.entries(got).filter(([p, c]) => copies.some((dir) => vsbs.under(p, dir)) && vsbs.times(c) > 0).map(([p, c]) => [rel(p), c]);
      check(copyWrites.length === 0, msg('and no copy of the work plan plugin is replaced or written'), copyWrites.slice(0, 40));
      const said = since(logsAt);
      const installs = Object.entries(said).map(([f, l]) => [f, l.filter((x) => vsbs.INSTALLED.test(x))]).filter(([, l]) => l.length);
      check(installs.length === 0, msg('neither window logs that it put a copy of the work plan plugin in place'), installs);
      const loud = Object.entries(got).filter(([p]) => !copies.some((dir) => vsbs.under(p, dir)) && !users.includes(p))
        .map(([p, c]) => ({ p: rel(p), n: vsbs.times(c), max: vsbs.allowed(rel(p), vsbs.WATCH_MS) })).filter((x) => x.n > x.max);
      check(loud.length === 0, msg('no other file is written more often than its period allows, and a file with no period at most twice'), loud.slice(0, 40));
    } else {
      a = await reloadAndClose({ check, until, sleep, msg, shot, a, opened, roots, rel, copies, users, builds, linesAt, since, report });
    }

    let hostLines = [];
    try { hostLines = fs.readFileSync(hostLog, 'utf8').slice(hostAt).split(/\r?\n/); } catch (_) { hostLines = []; }
    report.logs = { windows: Object.fromEntries(Object.entries(since(logsAt)).map(([f, l]) => [f, l.slice(-200)])), host: hostLines.slice(-300) };
    const claim = readClaim(d);
    const claimed = claim && claim.main ? path.dirname(path.dirname(path.dirname(claim.main))) : '';
    const relaunched = hostLines.filter((l) => l.includes('the program its channel starts changed'));
    const handovers = hostLines.filter((l) => l.includes('handing the host over'));
    const removedClaimed = claimed ? hostLines.filter((l) => l.includes(`removed ${claimed},`)) : [];
    check(relaunched.length === 0 && handovers.length <= 1 && removedClaimed.length === 0,
      msg('the host stops no Claude Code program for a change of how its channel starts, hands over at most once, and keeps the copy of the claimed build'),
      { relaunched: relaunched.slice(0, 5), handovers, removedClaimed, claimed });
  } finally {
    try { fs.writeFileSync(path.join(t.out, `${step}.json`), JSON.stringify(report, null, 2)); } catch (_) { /* not kept */ }
    try { fs.copyFileSync(path.join(d.run, 'host.log'), path.join(t.out, `${step}-host.log`)); } catch (_) { /* none */ }
    for (const c of opened) await c.close().catch(() => {});
    await stopHostFirstOnWindows({ askHost, d, base, until });
    if (b) await b.close().catch(() => {});
    if (a) await a.close().catch(() => {});
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
    own.a.logs();
    own.b.logs();
  }
}

/*
 * The part of version-side-by-side-builds-reload after the copies hold B's files (run()): window A reloads and runs
 * its passes again over them, then closes, each watched for 3 minutes. Resolves to null, A being closed by then;
 * `opened` is emptied as A closes, its conversation's tab going with the window.
 */
async function reloadAndClose({ check, until, sleep, msg, shot, a, opened, roots, rel, copies, users, builds, linesAt, since, report }) {
  // B4. A reloads and runs its passes again over the newer build's copies.
  const reloadAt = linesAt();
  const w2 = vsbs.watcher(roots);
  w2.start();
  await a.reload();
  const back = await until(() => a.ext('return !!(api && api.test);').catch(() => false), 90000);
  check(!!back, msg('window A reloads, still on the package under test'));
  const leftLine = await until(() => {
    const l = Object.values(since(reloadAt)).flat().find((x) => x.includes('Antigravity work plan: the copy a newer build of Agent Tower put in'));
    return l || null;
  }, 60000);
  await sleep(AFTER_RELOAD_MS);
  const re = w2.stop();
  report.afterReload = Object.fromEntries(Object.entries(re).map(([p, c]) => [rel(p), c]));
  const reWrites = Object.entries(re).filter(([p, c]) => (copies.some((dir) => vsbs.under(p, dir)) || users.includes(p)) && vsbs.times(c) > 0).map(([p, c]) => [rel(p), c]);
  check(reWrites.length === 0, msg('once A has reloaded, neither the plugin\'s copies nor the user\'s configuration files are written'), reWrites.slice(0, 40));
  check(!!leftLine && leftLine.includes(builds.b.id), msg('and A\'s log says it left the Antigravity copy, B\'s build, in place'), leftLine || since(reloadAt));
  await vsbs.withLogFilter(a, 'Antigravity work plan: the copy a newer build', () => shot('vsb2-older-left-copy', { on: a.page, part: '#workbench\\.parts\\.panel', features: ['version side by side builds'],
    expect: `Window A's Output panel at the bottom shows the channel "Agent Tower Chat", its filter box holding "Antigravity work plan: the copy a newer build", and a line "Antigravity work plan: the copy a newer build of Agent Tower put in" a folder ending in config/plugins/agent-work-plan, naming build ${builds.b.id}, "is left in place".` }), sleep);
  const leftOthers = Object.values(since(reloadAt)).flat().filter((x) => /newer build of Agent Tower/.test(x));
  console.log(`  note  ${msg(`after its reload window A said: ${JSON.stringify(leftOthers.slice(0, 6))}`)}`);

  // B5. A closes; B goes on, and writes none of those.
  const w3 = vsbs.watcher(roots);
  w3.start();
  /* Its conversation's tab goes with the window: closing it here would write A's settings during the watch. */
  opened.length = 0;
  await a.close().catch(() => {});
  await sleep(vsbs.AFTER_MS);
  const rest = w3.stop();
  report.afterClose = Object.fromEntries(Object.entries(rest).map(([p, c]) => [rel(p), c]));
  const restWrites = Object.entries(rest).filter(([p, c]) => (copies.some((dir) => vsbs.under(p, dir)) || users.includes(p)) && vsbs.times(c) > 0).map(([p, c]) => [rel(p), c]);
  check(restWrites.length === 0, msg('once A is gone, neither the plugin\'s copies nor the user\'s configuration files are written'), restWrites.slice(0, 40));
  return null;
}

module.exports = { run, scriptsIn, sharedHome, HOME_VARS, MARK, STEPS };
