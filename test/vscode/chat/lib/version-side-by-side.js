// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two builds of Agent Tower side by side in one VS Code, as a window left open over a closed laptop lid goes on with
 * the build it started with after a newer one is installed, for test/vscode/chat/run.js: steps version-side-by-side
 * and version-side-by-side-close, which run only when AGENT_TOWER_CHAT_UI_STEPS names them. Each step opens the two
 * windows below in a VS Code of its own (STEPS); version-side-by-side then watches both running, for about 14 minutes,
 * and version-side-by-side-close waits for the windows' first passes after they started and watches A close, about 13.
 *
 * A VS Code of its own (run.js ownWindow()) has the released package (lib/host-mix.js oldPackage()) in window A, with
 * agentTower.chat.runInBackground on, Codex on the stand-in app-server and Claude Code on the stand-in claude program;
 * a Claude Code, a Codex and an OpenCode conversation each answer a message and are left idle. The package under test
 * is then installed with --force into the same extensions and user data folders, in that VS Code's environment, window
 * A is not reloaded, and window B opens in the same VS Code (openWindow()): B loads the package under test while A goes
 * on with the release, the two sharing the home folder, the user data folder and its globalStorage. Each window's chat
 * log names the build it activated (src/build-id.js): A's the release's version, B's the version and build id of the
 * installed package. The home, chat home and Codex home are this VS Code's own, not the run's: the run's own window
 * runs Codex's own codex program on the run's Codex home whenever the run also compares with Codex's extension, and
 * that program writes its databases there, which the watch below would count.
 *
 * version-side-by-side: from 2 minutes after B opened, a watcher here, outside VS Code, counts for 12 minutes every
 * time a file or folder is written, made, removed or replaced (a folder of another inode) under what Agent Tower writes
 * outside its extension (watchedRoots()): the home folder's .claude, .claude.json, .agent-tower, .agent-work-plan and
 * Antigravity's .gemini, the chat pages' folder (AGENT_TOWER_CHAT_HOME), Codex's (CODEX_HOME) and the user data's
 * globalStorage/xnervwang.agent-tower. It takes a stat of each every second and keeps fs.watch's events beside them.
 * 12 minutes take in the Claude Code work plan plugin's check every 10 minutes, about 140 of the Codex plugin's 5-second
 * checks and 24 of the hosts' 30-second ones. Then:
 *   - the user's own configuration files are written 0 times (userFiles()): Codex's config.toml, Claude Code's
 *     settings.json, .claude.json, plugins/installed_plugins.json and plugins/known_marketplaces.json, and Antigravity's
 *     config/config.json;
 *   - no copy of the work plan plugin is replaced or written (pluginCopies(): Codex's plugin cache, the Codex and Claude
 *     Code marketplaces under .agent-tower, the chat pages' opencode-plugin, Antigravity's config/plugins/agent-work-plan),
 *     and neither window logs that it installed or copied the plugin (INSTALLED), but for the released build's marks of
 *     this machine's Python record (OLD_MARK below);
 *   - the host's log has no "the program its channel starts changed", at most one "handing the host over", and does
 *     not remove the copy of the build a window claimed;
 *   - any other file is written no more often than HEARTBEATS allows it, and a file HEARTBEATS does not name at most
 *     twice: the list names each file written on a period with that period, so that a file a new build writes over and
 *     over is caught here before it reaches a user.
 * B telling the user that an older window keeps changing the plugin is logged as a note: no build does it yet.
 *
 * version-side-by-side-close: A closes once both windows have made their first pass of the Claude Code work plan since
 * they started, so that B meets the close with what a window left open that long leaves: B's start removes the earlier
 * copy's Python files and this machine's Python record with them, the released build's pass, OLD_PASS_MS after A
 * started, makes the record again (OLD_MARK below), and B's pass after it says that the copy keeps the records a window
 * of an earlier build still rewrites (KEEPS). Once both are seen A closes, and for 3 minutes: within the first minute
 * B may put each copy of the plugin in place once, and after it nothing is written.
 *
 * What each step writes into <out>: <step>.json, with which build each window runs, every path written during each
 * watch with its counts, and the windows' and the host's log lines it read; the host's log, <step>-host.log; and the
 * VS Code's logs (vscode-logs-<own>, STEPS).
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { oldPackage, OLD_VERSION, idleCount } = require('./host-mix');
const { hostProcesses, stopHostFirstOnWindows } = require('./agent-host');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const ID = 'xnervwang.agent-tower';
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const CHAT = `const e = vscode.extensions.getExtension("${ID}"); const ex = e.isActive ? e.exports : await e.activate(); const api = ex && ex.chat;`;
const SETTLE_MS = 2 * 60000;
const WATCH_MS = 12 * 60000;
const AFTER_MS = 3 * 60000;
/* The steps of this file, each with the name of its VS Code (run.js ownWindow()), and `watch` for the one that
   watches both windows running or `close` for the one that watches A close; the first picture of window B's log is
   taken by the one that watches both. */
const STEPS = {
  'version-side-by-side': { own: 'vs', part: 'watch', shot: true },
  'version-side-by-side-close': { own: 'vsc', part: 'close', shot: false },
};

/*
 * The files written on a period of their own, by the path under the watched folders (forward slashes) and how often:
 * one write each `everyMs`, and `extra` more. A window's entry in the session list is rewritten every 30 s
 * (src/session-list.js SHOWN_EVERY_MS); the entries the chat pages keep on every 30-second tick while a page reports in,
 * since their pageAt is rounded to 30 s (chat/index.js PAGE_AT_STEP_MS), and the supervisors' every minute; the focus
 * beat every 20 s; and the reading of /proc the windows share every 10 s while a Codex conversation is open
 * (src/engines/codex/background.js LEFT_EVERY_MS). A host's state and log, the runners' output and the Python byte code
 * the plugins' scripts leave are not counted.
 */
const HEARTBEATS = [
  { what: 'the hosts\' run folder: state, logs, sockets, runners', re: /(^|\/)\.agent-tower\/run\//, everyMs: 0 },
  { what: 'a window\'s entry in the session list', re: /(^|\/)session-list\/windows\/[^/]+\.json$/, everyMs: 30000, extra: 2 },
  { what: 'the windows\' entries the chat pages and the supervisors keep', re: /(^|\/)windows\/[^/]+\.json$/, everyMs: 30000, extra: 2 },
  { what: 'the focus beat', re: /(^|\/)attention\//, everyMs: 20000, extra: 2 },
  { what: 'the reading of /proc the windows share', re: /(^|\/)\.agent-tower\/engines\/codex\/left-running\/[^/]+\/reading\.json$/, everyMs: 10000, extra: 2 },
  { what: 'Python byte code', re: /(^|\/)__pycache__\//, everyMs: 0 },
  { what: 'locks', re: /(^|\/)locks\//, everyMs: 0 },
];
/*
 * A machine's Python record in the Claude Code plugin's copy (chat/src/claude-workplan/pythons.js), and the folder
 * that holds the records, which the released build writes at each of its passes, every OLD_PASS_MS
 * (chat/src/host/claude-work-plan.js EVERY_MS): it makes the record when it is missing and marks it as rewritten, its
 * time changed and nothing else, once it is an hour old. The build under test removes the copy's Python files once no
 * Claude Code conversation that started with an earlier copy runs, the record with them, and then keeps a record
 * something rewrote lately (chat/src/claude-workplan/old-python.js): so the released build makes it again at most once,
 * and nothing removes it. Such writes, the making once and as many marks as the released build's passes in the watch,
 * are its own and are not counted against the copies.
 */
const OLD_MARK = /(^|\/)marketplace\/claude\/agent-work-plan\/hooks\/pythons(\/[^/]+)?$/;
const OLD_PASS_MS = 10 * 60000;
/* The line the build under test logs at its pass once the copy keeps a Python record that a window of an earlier build
   rewrote lately (chat/src/host/claude-work-plan.js saidPython), and how long after B opened version-side-by-side-close
   waits for it and for the record: both windows' first pass after they started, and 5 minutes more. */
const KEEPS = /Python records that a window of an earlier build still rewrites/;
const PASS_WAIT_MS = OLD_PASS_MS + 5 * 60000;
const oldMarks = (rel, c, ms) => OLD_MARK.test(rel) && c.made <= 1 && !c.removed && !c.replaced && c.written <= Math.ceil(ms / OLD_PASS_MS);
const allowed = (rel, ms) => {
  const h = HEARTBEATS.find((x) => x.re.test(rel));
  if (!h) return 2;
  return h.everyMs ? Math.ceil(ms / h.everyMs) + (h.extra || 0) : Infinity;
};

/* The user's own configuration files and the copies of the work plan plugin, by folder. */
const userFiles = ({ home, codexHome }) => [path.join(codexHome, 'config.toml'), path.join(home, '.claude', 'settings.json'), path.join(home, '.claude.json'),
  path.join(home, '.claude', 'plugins', 'installed_plugins.json'), path.join(home, '.claude', 'plugins', 'known_marketplaces.json'),
  path.join(home, '.gemini', 'config', 'config.json')];
const pluginCopies = ({ home, codexHome, agentHome }) => [path.join(codexHome, 'plugins', 'cache', 'agent-tower'),
  path.join(home, '.agent-tower', 'marketplace', 'codex'), path.join(home, '.agent-tower', 'marketplace', 'claude'), path.join(agentHome, 'opencode-plugin'),
  path.join(home, '.gemini', 'config', 'plugins', 'agent-work-plan')];
/* The folders watched: what Agent Tower writes outside its extension, for the home folders `homes` and the user data
   folders `users`. */
const watchedRoots = ({ home, codexHome, agentHome }, users) => [path.join(home, '.claude'), path.join(home, '.claude.json'), path.join(home, '.agent-tower'),
  path.join(home, '.agent-work-plan'), path.join(home, '.gemini'), agentHome, codexHome, ...users.map((u) => path.join(u, 'User', 'globalStorage', ID))];
/* A window's log line for a copy of the work plan plugin it put in place: Codex's, Claude Code's and OpenCode's, and
   Antigravity's (chat/src/host/antigravity-work-plan.js). */
const INSTALLED = /installed the plugin|work plan plugin copied|Antigravity work plan: the plugin \S+ is in /;

/*
 * Counts the writes under `roots` from start() to stop(): a stat of every file and folder each second, by inode, size
 * and modification time, and fs.watch's events where the system gives them for a whole tree. stop() resolves to
 * { [path]: { written, made, removed, replaced, events } }. `watch` stands in for fs.watch in a check.
 */
function watcher(roots, { watch = fs.watch } = {}) {
  let seen = new Map();
  const counts = new Map();
  const bump = (p, kind) => { const c = counts.get(p) || { written: 0, made: 0, removed: 0, replaced: 0, events: 0 }; c[kind] += 1; counts.set(p, c); };
  const walk = (p, out, depth) => {
    let st;
    try { st = fs.lstatSync(p); } catch (_) { return; }
    out.set(p, { ino: st.ino, size: st.size, mtimeMs: st.mtimeMs, dir: st.isDirectory() });
    if (!st.isDirectory() || depth > 16) return;
    let names = [];
    try { names = fs.readdirSync(p); } catch (_) { names = []; }
    for (const n of names) walk(path.join(p, n), out, depth + 1);
  };
  const take = () => { const now = new Map(); for (const r of roots) walk(r, now, 0); return now; };
  const sample = () => {
    const now = take();
    for (const [p, s] of now) {
      const was = seen.get(p);
      if (!was) bump(p, 'made');
      else if (was.ino !== s.ino) bump(p, 'replaced');
      else if (!s.dir && (was.size !== s.size || was.mtimeMs !== s.mtimeMs)) bump(p, 'written');
    }
    for (const p of seen.keys()) if (!now.has(p)) bump(p, 'removed');
    seen = now;
  };
  const watches = [];
  let timer = null;
  return {
    start() {
      seen = take();
      for (const r of roots) {
        try {
          const w = watch(r, { recursive: true }, (_, name) => { if (name) bump(path.join(r, String(name)), 'events'); });
          /* Node's recursive watch on Linux reads each new folder as it comes, and a folder removed before that read, as the
             staging folders of the plugin's copies are, is an 'error' event, which would end the run with nothing to take it. */
          w.on('error', () => { /* the stat each second still counts */ });
          watches.push(w);
        } catch (_) { /* the stat each second still counts */ }
      }
      timer = setInterval(sample, 1000);
    },
    stop() {
      sample();
      clearInterval(timer);
      for (const w of watches.splice(0)) { try { w.close(); } catch (_) { /* gone */ } }
      return Object.fromEntries(counts);
    },
  };
}

/* How many times a path was changed in a watch; fs.watch's events are kept beside the counts and not added, since the
   stat each second sees each change too. */
const times = (c) => (c ? c.written + c.made + c.removed + c.replaced : 0);
const under = (p, dir) => p === dir || p.startsWith(dir + path.sep);

/* Each window's chat log in the user data folder `user`, by its file: VS Code keeps one per window and session,
   logs/<session>/window<N>/exthost/<extension>/Agent Tower Chat.log. */
function chatLogs(user) {
  const out = {};
  const walk = (dir, depth) => {
    let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const e of names) {
      const p = path.join(dir, e.name);
      if (e.isDirectory() && depth < 6) walk(p, depth + 1);
      else if (e.isFile() && e.name === 'Agent Tower Chat.log') { try { out[p] = fs.readFileSync(p, 'utf8').split(/\r?\n/).filter(Boolean); } catch (_) { /* not read */ } }
    }
  };
  walk(path.join(user, 'logs'), 0);
  return out;
}

/* The folder VS Code's extensions.json names for Agent Tower in `exts`, '' for none. */
function installedIn(exts) {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(exts, 'extensions.json'), 'utf8'));
    const e = (Array.isArray(list) ? list : []).find((x) => x && x.identifier && String(x.identifier.id).toLowerCase() === ID);
    const rel = e && (e.relativeLocation || (e.location && path.basename(e.location.path || e.location.fsPath || '')));
    return rel && fs.existsSync(path.join(exts, rel)) ? path.join(exts, rel) : '';
  } catch (_) { return ''; }
}
/*
 * Window `w`'s Output panel on the chat pages' log with its filter box holding `words`, as the user would look for that
 * line, while `take()` takes a picture of it: the host's lines the log takes in after a window starts push the line out
 * of view otherwise. The filter box is emptied after. The box takes a comma as the end of one term and shows each line
 * any term matches, so `words` with a comma in them would show every line holding the words after it as well, and on a
 * short window push the line out of view again: such words are refused.
 */
async function withLogFilter(w, words, take, sleep) {
  if (String(words).includes(',')) throw new Error(`withLogFilter: the filter box takes "${words}" as more than one term; give words without a comma`);
  await w.call('return vscode.commands.executeCommand("agentTower.chat.showLogs");').catch(() => {});
  const filter = w.page.locator('#workbench\\.parts\\.panel input[placeholder^="Filter"]').first();
  await filter.fill(words).catch(() => {});
  await sleep(1000);
  try { await take(); } finally { await filter.fill('').catch(() => {}); }
}

const versionIn = (dir) => { try { return String(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version || ''); } catch (_) { return ''; } };
const buildIdIn = (dir) => { try { return String(JSON.parse(fs.readFileSync(path.join(dir, 'build-id.json'), 'utf8')).id || ''); } catch (_) { return ''; } };

/* The conversations of window `a` in `opened` that a step still closes as it ends: none once A has closed, since their
   tabs went with it and close() would ask A's extension host, which is gone, twice, each until its time is up. */
const leftOpen = (opened, a) => (a && a.page && a.page.isClosed() ? [] : opened);

/*
 * The part of version-side-by-side-close after both windows are open (run()): waits, up to PASS_WAIT_MS after B opened,
 * for the released build's pass to make this machine's Python record in Claude Code's copy again and for B's log,
 * `bLog`, to say that the copy keeps it (KEEPS); then closes A and watches for 3 minutes: within the first minute B may
 * put each copy of the plugin in place once, and after it none of the copies and none of the user's files are written.
 */
async function closeOlder({ check, until, sleep, msg, a, homes, user, bLog, bOpenedAt, roots, rel, copies, users, report }) {
  // C1. Both windows' first pass since they started.
  const pythons = path.join(homes.home, '.agent-tower', 'marketplace', 'claude', 'agent-work-plan', 'hooks', 'pythons');
  const records = () => { try { return fs.readdirSync(pythons); } catch (_) { return []; } };
  const keeps = () => (chatLogs(user)[bLog] || []).filter((l) => KEEPS.test(l));
  const passed = bLog ? await until(() => (records().length && keeps().length ? true : null), Math.max(0, bOpenedAt + PASS_WAIT_MS - Date.now()), 2000) : null;
  report.passes = { records: records(), keeps: keeps(), bLog, afterMs: Date.now() - bOpenedAt };
  check(!!passed, msg('before A closes, the released build\'s pass has made this machine\'s Python record in Claude Code\'s copy again, and B\'s log says the copy keeps it'),
    report.passes);

  // V4. A closes; in the first minute B may put each copy of the plugin in place once, and after it nothing of
  // those is written.
  const w2 = watcher(roots);
  w2.start();
  const closedAt = Date.now();
  await a.call('setTimeout(() => vscode.commands.executeCommand("workbench.action.closeWindow"), 200); return true;').catch(() => {});
  check(!!(await until(() => a.page.isClosed() || null, 30000)), msg('window A closes, and B goes on'));
  await sleep(Math.max(0, 60000 - (Date.now() - closedAt)));
  const first = w2.stop();
  const w3 = watcher(roots);
  w3.start();
  await sleep(AFTER_MS - 60000);
  const rest = w3.stop();
  report.after = { firstMinute: Object.fromEntries(Object.entries(first).map(([p, c]) => [rel(p), c])), rest: Object.fromEntries(Object.entries(rest).map(([p, c]) => [rel(p), c])) };
  /* A copy put in place once gives each of its files one write or one replacement, or one removal and one making. */
  const twice = Object.entries(first).filter(([p, c]) => copies.some((dir) => under(p, dir)) && Math.max(c.written + c.replaced, c.made, c.removed) > 1).map(([p, c]) => [rel(p), c]);
  check(twice.length === 0, msg('once A is gone, in the first minute B puts each copy of the plugin in place at most once'), twice.slice(0, 40));
  const later = Object.entries(rest).filter(([p, c]) => (copies.some((dir) => under(p, dir)) || users.includes(p)) && times(c) > 0).map(([p, c]) => [rel(p), c]);
  check(later.length === 0, msg('and after it neither the plugin\'s copies nor the user\'s configuration files are written'), later.slice(0, 40));
}

/* t: { check, shot, until, sleep, frameWith, ownWindow, root, folder, vsix, code, out }; `step` one of STEPS. */
async function run(t, step = 'version-side-by-side') {
  const { check, until, sleep } = t;
  const at = STEPS[step];
  if (!at) throw new Error(`version-side-by-side: no step ${JSON.stringify(step)}; the steps are ${Object.keys(STEPS).join(', ')}`);
  const msg = (what) => `${step}: ${what}`;
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const { readClaim } = require(path.join(ROOT, 'src', 'agent-host', 'handoff.js'));

  let older = '';
  try { older = await oldPackage(path.join(t.root, 'old-package')); } catch (e) { check(false, msg(`the released package ${OLD_VERSION} is available`), e.message); return; }
  const own = t.ownWindow(at.own, { vsix: older, settings: { 'agentTower.chat.runInBackground': true,
    'agentTower.chat.codex.channels': [{ name: 'Codex stand-in', program: process.execPath, args: [FAKE_CODEX], env: { FAKE_CODEX_LOG: path.join(t.root, `${step}-codex.jsonl`) } }] } });
  const homes = { home: own.home, agentHome: own.env.AGENT_TOWER_CHAT_HOME, codexHome: own.env.CODEX_HOME };
  const base = own.base;
  const d = dirs(base);
  const exts = path.join(t.root, `exts-${at.own}`);
  const user = own.user;
  const report = { step, old: older, tested: t.vsix, running: null, watched: {}, passes: null, after: {}, logs: {} };
  const copies = pluginCopies(homes);
  const users = userFiles(homes);
  let a = null, b = null;
  const opened = [];
  try {
    // V1. Window A, on the released package, with an idle conversation of each agent in its host.
    a = await own.start();
    const oldDir = installedIn(exts);
    const oldVersion = versionIn(oldDir);
    check(await a.ext('return api.test.usesHost();') === true, msg('window A, on the released package, runs its conversations in the conversation host'));
    const tabs = () => a.call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
      .map((x) => x.input.uri.path.split("/")[1]);`).catch(() => []);
    const fresh = async (command) => {
      const known = (await tabs()) || [];
      await a.call(`await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand(${JSON.stringify(command)});`).catch(() => {});
      return until(async () => ((await tabs()) || []).find((x) => !known.includes(x)) || null, 20000) || '';
    };
    const say = async (id, words) => {
      const f = await t.frameWith(a.page, '#input', 30000, id);
      const ready = f ? await until(() => f.evaluate(() => { const i = document.getElementById('input'); return (!!i && !i.disabled && !i.readOnly) || null; }).catch(() => null), 20000) : null;
      if (!ready) return null;
      try { await f.fill('#input', words, { timeout: 10000 }); await f.press('#input', 'Enter'); return f; } catch (_) { return null; }
    };
    const answered = (id, text, n = 1) => until(async () => {
      const f = await t.frameWith(a.page, '#input', 2000, id);
      const c = f ? await f.evaluate(idleCount, text).catch(() => -1) : -1;
      return c >= n ? c : null;
    }, 60000);
    const cc = await common.open({ page: a.page, call: a.call, check, until, folder: t.folder, root: t.root }, at.own);
    if (cc) { opened.push(cc); await cc.send('Say the single word sidebyside'); }
    check(!!cc && !!(await cc.ended('sidebyside')), msg('in window A a Claude Code conversation answers and is idle'));
    const oc = await fresh('agentTower.chat.newConversation');
    check(!!oc && !!(await say(oc, 'Say: side by side')) && !!(await answered(oc, 'side by side', 2)), msg('an OpenCode conversation answers and is idle'));
    const cxStart = await fresh('agentTower.chat.newCodexConversation');
    const fc = cxStart ? await say(cxStart, 'Hello from the side-by-side step') : null;
    const cx = fc ? await until(async () => { const id = await fc.evaluate(() => document.body.dataset.conversation || '').catch(() => ''); return id && id !== cxStart ? id : null; }, 30000) || cxStart : '';
    check(!!cx && !!(await answered(cx, 'Running it.')), msg('a Codex conversation answers and is idle'));

    // V2. The package under test into the same folders, A not reloaded, and window B in the same VS Code. Each
    // window's chat log names the build it activated.
    const r = t.code(['--install-extension', t.vsix, `--extensions-dir=${exts}`, `--user-data-dir=${user}`, '--force'], own.env);
    check(r.status === 0, msg('the package under test installs into window A\'s folders, A not reloaded'), r.out);
    b = await a.openWindow({ name: `${at.own}-new` });
    const bOpenedAt = Date.now();
    const bExt = (body, arg, ms) => b.call(`${CHAT} ${body}`, arg, ms);
    check(!!(await until(() => bExt('return !!(api && api.test);').catch(() => false), 90000)), msg('window B opens in the same VS Code with Agent Tower in it'));
    const running = (w) => w.call(`const e = vscode.extensions.getExtension("${ID}"); return e ? { version: e.packageJSON.version, dir: e.extensionPath } : null;`).catch(() => null);
    const ra = await running(a), rb = await running(b);
    const newDir = installedIn(exts);
    const built = buildIdIn(newDir);
    const newVersion = versionIn(newDir);
    const activated = (want) => until(() => {
      const hit = Object.entries(chatLogs(user)).map(([f, lines]) => [f, lines.filter((l) => /\bactivated\b/.test(l))]).filter(([, l]) => l.length);
      return want(hit) ? hit : null;
    }, 30000);
    const ofB = (hit) => hit.filter(([, l]) => l.some((x) => x.includes(`activated ${newVersion}, build ${built}`)));
    const ofA = (hit) => hit.filter(([, l]) => l.some((x) => new RegExp(`activated ${oldVersion.replace(/[.]/g, '\\.')}$`).test(x)) && !l.some((x) => x.includes(built)));
    const hit = await activated((h) => ofA(h).length > 0 && ofB(h).length > 0) || [];
    report.running = { oldDir, oldVersion, newDir, newVersion, built, a: ra, b: rb, activated: hit };
    check(!!ra && !!rb && ra.version === oldVersion && rb.dir === newDir && !!built,
      msg('A runs the released package and B the installed package under test, which holds its build id'), report.running);
    check(ofA(hit).length > 0 && ofB(hit).length > 0 && ofA(hit)[0][0] !== ofB(hit)[0][0],
      msg('B\'s chat log names that build id as it activates, and A\'s names the released version and no build id'), hit);
    if (at.shot) {
      await withLogFilter(b, `activated ${newVersion}`, () => t.shot('vs1-new-window-build', { on: b.page, part: '#workbench\\.parts\\.panel', features: ['version side by side'],
        expect: `Window B's Output panel at the bottom shows the channel "Agent Tower Chat", its filter box holding "activated ${newVersion}", and a line "activated ${newVersion}, build ${built}": the version and the build id of the package under test.` }), sleep);
    }
    const roots = watchedRoots(homes, [user]);
    const rel = (p) => { const r0 = roots.find((x) => under(p, x)); return r0 ? `${path.basename(r0)}/${path.relative(r0, p).split(path.sep).join('/')}` : p; };
    if (at.part === 'close') {
      await closeOlder({ check, until, sleep, msg, a, homes, user, bLog: (ofB(hit)[0] || [])[0] || '', bOpenedAt, roots, rel, copies, users, report });
      return;
    }

    // V3. Settle, then watch both windows for 12 minutes.
    await sleep(SETTLE_MS);
    const hostLog = path.join(d.run, 'host.log');
    const hostAt = (() => { try { return fs.statSync(hostLog).size; } catch (_) { return 0; } })();
    const logsAt = Object.fromEntries(Object.entries(chatLogs(user)).map(([f, l]) => [f, l.length]));
    const w1 = watcher(roots);
    w1.start();
    await sleep(WATCH_MS);
    const got = w1.stop();
    report.watched = Object.fromEntries(Object.entries(got).map(([p, c]) => [rel(p), c]));
    const userWrites = users.map((f) => [f, times(got[f])]).filter(([, n]) => n > 0);
    check(userWrites.length === 0, msg('in 12 minutes of both windows running, the user\'s own configuration files are not written'), userWrites);
    const copyAll = Object.entries(got).filter(([p, c]) => copies.some((dir) => under(p, dir)) && times(c) > 0).map(([p, c]) => [rel(p), c]);
    const marks = copyAll.filter(([r, c]) => oldMarks(r, c, WATCH_MS));
    const copyWrites = copyAll.filter((x) => !marks.includes(x));
    if (marks.length) console.log(`  note  ${msg(`the released build marked this machine's Python record as rewritten: ${JSON.stringify(marks)}`)}`);
    check(copyWrites.length === 0, msg('and no copy of the work plan plugin is replaced or written'), copyWrites.slice(0, 40));
    const said = Object.fromEntries(Object.entries(chatLogs(user)).map(([f, l]) => [f, l.slice(logsAt[f] || 0)]));
    const installs = Object.entries(said).map(([f, l]) => [f, l.filter((x) => INSTALLED.test(x))]).filter(([, l]) => l.length);
    check(installs.length === 0, msg('neither window logs that it installed or copied the work plan plugin'), installs);
    let hostLines = [];
    try { hostLines = fs.readFileSync(hostLog, 'utf8').slice(hostAt).split(/\r?\n/); } catch (_) { hostLines = []; }
    report.logs = { windows: Object.fromEntries(Object.entries(said).map(([f, l]) => [f, l.slice(-200)])), host: hostLines.slice(-300) };
    const claim = readClaim(d);
    const claimed = claim && claim.main ? path.dirname(path.dirname(path.dirname(claim.main))) : '';
    const relaunched = hostLines.filter((l) => l.includes('the program its channel starts changed'));
    const handovers = hostLines.filter((l) => l.includes('handing the host over'));
    const removedClaimed = claimed ? hostLines.filter((l) => l.includes(`removed ${claimed},`)) : [];
    check(relaunched.length === 0 && handovers.length <= 1 && removedClaimed.length === 0,
      msg('the host stops no Claude Code program for a change of how its channel starts, hands over at most once, and keeps the copy of the claimed build'),
      { relaunched: relaunched.slice(0, 5), handovers, removedClaimed, claimed });
    const loud = Object.entries(got).filter(([p]) => !copies.some((dir) => under(p, dir)) && !users.includes(p))
      .map(([p, c]) => ({ p: rel(p), n: times(c), max: allowed(rel(p), WATCH_MS) })).filter((x) => x.n > x.max);
    check(loud.length === 0, msg('no other file is written more often than its period allows, and a file with no period at most twice'), loud.slice(0, 40));
    const told = Object.values(said).flat().filter((l) => /plugin/i.test(l) && /older (build|window)|another build/i.test(l));
    console.log(`  note  ${msg(`window B ${told.length ? 'told' : 'did not tell'} the user that an older window keeps changing the work plan plugin (no build does this yet)`)}`);
  } finally {
    try { fs.writeFileSync(path.join(t.out, `${step}.json`), JSON.stringify(report, null, 2)); } catch (_) { /* not kept */ }
    try { fs.copyFileSync(path.join(d.run, 'host.log'), path.join(t.out, `${step}-host.log`)); } catch (_) { /* none */ }
    for (const c of leftOpen(opened, a)) await c.close().catch(() => {});
    if (b) await b.close().catch(() => {});
    await stopHostFirstOnWindows({ askHost, d, base, until });
    if (a) await a.close().catch(() => {});
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
    own.logs();
  }
}

module.exports = { run, watcher, allowed, oldMarks, chatLogs, HEARTBEATS, userFiles, pluginCopies, watchedRoots, INSTALLED, times, under, installedIn, versionIn, buildIdIn,
  withLogFilter, SETTLE_MS, WATCH_MS, AFTER_MS, STEPS, KEEPS, PASS_WAIT_MS, closeOlder, leftOpen };
