// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Usage: xvfb-run -a -s "-screen 0 3200x2000x24" node test/vscode/readme-shots.js --pack <dir> --vsix <Agent Tower .vsix>
 *          [--out <dir>] [--cache <dir>] [--vscode-version <version>] [--fonts <fonts.conf>] [--locale <id>] [--list] [--debug]
 *          [<shot> | <prefix>* ...]
 *
 * Takes the handbook's screenshots in a separate VS Code with Agent Tower alone installed, from --vsix, so that a
 * change shows before it is published. With shot names it takes only those; a name that ends in * takes every shot it
 * begins, such as claude-*. Without names it takes every shot but those of a module that takes its pictures alone
 * (`alone` below), whose names it prints. --list prints the shots and takes none. --debug also saves the whole window
 * as each shot is taken, in <out>/debug/<shot>.png, and keeps the demo folder (ROOT) at the end. --fonts gives the
 * window a fontconfig file of its own (FONTCONFIG_FILE), for a machine without a colour emoji font, where the marks the
 * pages put after a title would be drawn as boxes. --locale starts the window in that display language (VS Code's --locale), which
 * vscode.env.language then names. Needs @vscode/test-electron and playwright-core where node finds them (NODE_PATH), as
 * run.js does, python3 and a display (xvfb-run on Linux); the window is 1600 by 1000 CSS pixels at twice the pixel
 * density.
 *
 * The pack is a folder holding a demo project and demo conversations: its pack.json names the Claude Code and Codex
 * ones and, under "opencode", the folder holding OpenCode's database of its own. Each run copies them into a new HOME
 * and workspace under ROOT and rewrites the records to match, so a picture shows only paths under ROOT. Each
 * conversation gets a new id, derived from its own, and its times are moved so that it ended a little while ago, on
 * the clock of a window whose time zone puts the run at noon (noonZone()). No
 * claude, codex or opencode program and no model is used: Claude Code's conversations run on the window test's
 * stand-in claude (chat/helper/claude-stand-in.js), whose turns no picture sends; Codex's on the stand-in app-server
 * (test/fake-codex-app-server.js) with shots/demo-codex.js, which reads the copied rollouts; OpenCode's on the chat
 * window test's fake backend with shots/demo-opencode.js, which holds the pack's OpenCode conversations; Antigravity's
 * part of Account & usage comes from the stand-in agy (test/fake-agy.js) on PATH. Claude Code's
 * channel has a made-up API key and a model address that answers nothing. Whatever Agent Tower looks up on PATH
 * rather than in a channel, such as the claude it installs its work plan plugin with, finds the stand-ins too
 * (demoPath()): no claude, codex, opencode or agy of the machine's runs in the demo HOME, where it would write its own
 * setup. The demo HOME has the fonts of the account running the script (bringFonts()).
 *
 * A run cleans up after itself. Once the window is closed, it stops each process still running with the demo HOME, or
 * started by the run with another (demoProcess(), stopDemo()), such as Agent Tower's background process, which the
 * window starts in a session of its own and which outlives it, and the stand-in app-server that process started; it
 * then removes ROOT. It does the same when SIGINT, SIGHUP or SIGTERM ends it (trapSignals()), and exits with 128 and
 * the signal's number. When a process will not stop or ROOT will not go, it names each process left by pid and command
 * line, leaves ROOT as it is and exits with 1. A run that a signal it cannot catch ended (SIGKILL) leaves them running:
 * the next run stops them as it starts, before it removes ROOT, and says so (clearRoot()). Two runs on one ROOT would
 * remove each other's folders and stop each other's processes, so a run holds a lock beside ROOT (takeLock()) and does
 * not start while another holds it; another TMPDIR gives a run a ROOT of its own. With --debug ROOT is kept, for its
 * logs (vscode-window.log, the background process's host.log), until the next run. Nothing is stopped by its program's
 * name: the user's own VS Code and Agent Tower may run beside a run.
 *
 * The pictures come from the modules in test/vscode/shots/, in this order: shared.js (what the three kinds of
 * conversation share), opencode.js, claude.js and codex.js (each kind's own, named <kind>-<what>), and depgraph.js (the
 * dependency graph tab and the chat pages' agent map view). A module exports
 *
 *   shots     [{ name, file, arrange(t), area(t), restore(t) }, ...], taken in that order. `name` is the picture's file
 *             name without .png. `file`, when a shot has one, is where the picture goes instead, relative to the work
 *             tree, unless --out is given: the walkthrough's pictures go into images/walkthrough/, which the package
 *             ships. `arrange` (async) puts the window as the picture shows it. `area` (async) gives the box to
 *             take in the window's CSS pixels, { x, y, width, height }: t.body(), t.editor(), t.sidebar(), t.panel(),
 *             or a box around elements (t.box(), t.around(), t.union()); null takes none, and says so. `restore`, when
 *             there is one, puts back what `arrange` changed that the next pictures must not show. Before each picture
 *             the script clears the notifications, unless the shot has `notices: true`; after it, it presses Escape,
 *             clears them and moves the pointer away.
 *   prepare   optional, prepare(demo) before the window opens: may write files under demo.home or demo.folder, and
 *             returns nothing or { settings, dev }: VS Code settings the window starts with besides the script's own,
 *             and folders of extensions to load beside Agent Tower (as --extensionDevelopmentPath does). What it
 *             writes, every picture of the run shows.
 *   alone     optional, true for a module whose prepare() writes what no other module's pictures may show, as
 *             depgraph.js's supervisor of the demo conversations, which leaves the Supervisor panel's boxes greyed
 *             out in the README's first picture: its prepare() runs only in a run that takes its shots, and those are
 *             taken in a run of their own (runPlan()).
 *
 * Each function gets the same context t:
 *   t.demo          { root, home, folder, claude, codex, opencode, pack, fix }: the folders, the demo conversations' ids
 *                   in the window in the order the pack lists them, the pack's folder, and fix(text), which rewrites
 *                   the pack's paths and ids in `text` as they are in the window
 *   t.open(kind, n = 0)   opens the n-th demo conversation of `kind` ('claude', 'codex' or 'opencode') in a chat tab and
 *                   resolves with its page's frame once its messages are drawn (null when it did not open in 90 s)
 *   t.chat(id)      the frame of the chat page of conversation `id` shown now, or null
 *   t.list()        the frame of the Conversations side bar, which it shows first
 *   t.exec(command, ...args)   runs a VS Code command and resolves when it has run
 *   t.call(body, arg)          runs `body` in the extension host as an async function of (vscode, require, arg)
 *   t.page          Playwright's page of the window; t.frame(test, ms) the first frame where `test` is true
 *   t.body(), t.editor(), t.sidebar(), t.panel(), t.part(id)   boxes of the window: the whole window less its title
 *                   bar and status bar, the editor area, the side bar, the panel, any part by its element id
 *   t.box(frame, selector)     the box of the first element `selector` finds in `frame`, in the window's pixels
 *   t.around(box, pad = 8), t.union(a, b)   a box with room around it; the box holding both
 *   t.sideTo(px), t.panelTo(px)   drag the side bar to that width, the panel to that height
 *   t.away(), t.quiet(), t.sleep(ms), t.until(test, ms, every), t.log(...)   the pointer to the window's edge, the
 *                   notifications cleared, waits, a line in the output
 *   t.ask           the first Claude Code conversation's newest question for the user, as agentTower.answerQuestionOf
 *                   takes it
 *   t.unpin(frame, on = true, { past, into } = {})   scrolls the log of chat page `frame` to its end and, when a line,
 *                   picture or button shows half under the pinned copy of your message and the fade below it, moves the
 *                   log the least it takes for none to: back up, as far as the room between the last of them and the fade
 *                   over the message box allows; or else up to `past` px (PAST_END unless given) past its end, as if the
 *                   log ended that much lower; or else back up by as much as `into` px more than that room, which takes
 *                   the foot of the log into the fade over the message box; says in the output when none will do. It never
 *                   backs the log up by the page's end line (endLine(), chat/media/chat.js atBottom) or more, which would
 *                   leave the log away from its end and the page's Jump to bottom button on show. With on false it puts
 *                   the log back as the page has it, at its end. Resolves with the pixels it moved the log by, down (> 0)
 *                   or up (< 0).
 *   t.statusBar(shown)   hides the status bar (false), which makes the editor area as much taller, or shows it again
 *                   (true)
 *   t.tabBar(shown)   hides the editors' tab bar (false), which makes a chat page as much taller, or shows it again
 *                   (true)
 *   t.edgeClear(frame, y, dir = 'up')   resolves with window y `y`, an edge of a box to take, moved off every line of
 *                   text the page in `frame` shows across it: 'up' or 'down', to the first place no line crosses, 4 px clear
 *                   of it, so that no line is cut in half by the picture's edge. A line covered at that place by something
 *                   that takes the pointer, as a menu over the page, is not counted.
 *
 * To take them on a machine that has a copy of the work tree but not the pack, copy the pack into .shots-pack/ at the
 * work tree's root, which .gitignore leaves out of git, and give --pack .shots-pack.
 *
 * VS Code is kept in --cache between runs; Agent Tower is installed again on each run. The pictures leave out the title
 * bar, which names the window.
 */
const crypto = require('crypto');
const cp = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const win = require('./lib/window');

const { sleep, until } = win;
const REPO = path.join(__dirname, '..', '..');
const SHOTS_DIR = path.join(__dirname, 'shots');
const MODULES = ['shared', 'opencode', 'claude', 'codex', 'depgraph'];
const ROOT = path.join(os.tmpdir(), 'agent-tower-demo-shots');
const SCALE = 2;
const KINDS = ['claude', 'codex', 'opencode'];
/* A made-up key, so that Claude Code's conversations count as signed in with an API key. */
const KEY = 'sk-ant-made-up-for-the-readme-shots-0000';
const STAND_IN = path.join(__dirname, 'chat', 'helper', 'claude-stand-in.js');
/* The stand-in's profile that lists the rows Claude Code lists (chat/helper/stand-in-profiles/), and the stand-in model
   its Default resolves to, which the copied Claude Code records name (standInModels()). */
const STAND_IN_PROFILE = 'readme-shots';
const STAND_IN_MODEL = require(path.join(__dirname, 'chat', 'helper', 'stand-in-profiles', `${STAND_IN_PROFILE}.js`)).MODEL;
/* A Claude model as a record names it: claude-opus-5-5, global.anthropic.claude-sonnet-5-5[1m],
   claude-3-5-haiku-20241022. */
const CLAUDE_MODEL = /\b(?:[a-z]{2,6}\.anthropic\.)?claude-(?:(?:opus|sonnet|haiku|fable)-\d+(?:-\d{1,2})?|\d+(?:-\d{1,2})?-(?:opus|sonnet|haiku))(?:-\d{8})?(?:\[1m\])?/gi;
/* `text`, a Claude Code record, with each Claude model it names replaced by `model`: the copied demo conversation then
   ran on the model the stand-in resolves Default to, so that neither the model button nor a reply's line of figures
   names the model the demo was recorded on. */
const standInModels = (text, model) => String(text).replace(CLAUDE_MODEL, model);
const FAKE_CODEX = path.join(REPO, 'test', 'fake-codex-app-server.js');
const CODEX_EXTRA = [path.join(SHOTS_DIR, 'demo-codex.js'), path.join(REPO, 'test', 'fake-codex', 'account.js')];
/* The stand-in agy on the demo window's PATH (demoPath()), whose `usage --json` gives Antigravity's block of Account &
   usage. It plays agy 1.5.32: from 1.5.22 on agy reports its quota, and before 1.6.2 it loads the work plan plugin
   with no review of its hooks, which would otherwise show as a notice. */
const FAKE_AGY = path.join(REPO, 'test', 'fake-agy.js');
const AGY_VERSION = '1.5.32';
/* The quota the stand-in agy reports, as FAKE_AGY_USAGE takes it: one group with a weekly limit, part of it left,
   resetting a few days after the run. The names are made up. */
const agyUsage = (now = Date.now()) => JSON.stringify([{ name: 'Gemini Models', description: 'Models within this group: Gemini Pro, Gemini Flash',
  buckets: [{ id: 'gemini-weekly', name: 'Weekly Limit Remaining', window: 'weekly', remaining_fraction: 0.64,
    reset_time: new Date(now + (3 * 24 + 5) * 3600e3).toISOString().replace(/\.\d+Z$/, 'Z') }] }]);
/* The programs Agent Tower looks for on PATH, for an engine whose channel names no program of its own or for its work
   plan plugin's install; the demo window's PATH holds none of them but the stand-ins (demoPath()). */
const AGENT_PROGRAMS = ['claude', 'codex', 'opencode', 'agy'];
/* The font Claude Code's and OpenCode's pages ask for first that a Linux machine may have (chat/src/ui/chat-fonts.js). */
const PAGE_FONT = 'Roboto';
/* How long a process left with the demo HOME has to end once it is asked to, before it is killed. */
const STOP_WAIT_MS = 5000;
/* How many times stopDemo() looks again for the demo's processes, for one started as another ended; and how long after
   none runs it looks once more before it is done. */
const STOP_ROUNDS = 3;
const STOP_SETTLE_MS = 1500;
/* The variable the demo window's environment names ROOT in, which every process the run starts, and every process
   those start, inherits whatever HOME it is given (demoProcess()). */
const RUN_MARK = 'README_SHOTS_ROOT';
/* The lock a run holds on ROOT, beside it (takeLock()): the pid of the run's process and when that began. */
const LOCK = `${ROOT}.lock`;
/* How long before the run each kind's conversations last spoke. */
const AGO = { claude: 20 * 60e3, opencode: 50 * 60e3, codex: 2 * 3600e3 };
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

function options(argv) {
  const args = argv.slice();
  const flag = (name, dflt = '') => { const i = args.indexOf(name); if (i < 0) return dflt; const v = args[i + 1] || ''; args.splice(i, 2); return v; };
  const has = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
  const o = { pack: flag('--pack'), vsix: flag('--vsix'), out: flag('--out', path.join(REPO, 'images', 'shots')),
    cache: flag('--cache', path.join(os.homedir(), '.cache', 'agent-tower-shots')), version: flag('--vscode-version', 'stable'), locale: flag('--locale', ''), list: has('--list'),
    debug: has('--debug'), fonts: flag('--fonts'), outGiven: argv.includes('--out') };
  for (const k of ['pack', 'vsix', 'out', 'cache', 'fonts']) if (o[k]) o[k] = path.resolve(o[k]);
  return { ...o, only: args };
}

/* The shot modules, and each shot with the module it came from. */
function loadShots() {
  const modules = MODULES.map((m) => ({ name: m, mod: require(path.join(SHOTS_DIR, `${m}.js`)) }));
  const shots = [];
  for (const { name, mod } of modules) {
    for (const s of mod.shots || []) {
      if (!s || typeof s.name !== 'string' || typeof s.arrange !== 'function' || typeof s.area !== 'function') throw new Error(`shots/${name}.js: a shot needs a name, arrange() and area()`);
      if (shots.some((x) => x.name === s.name)) throw new Error(`shots/${name}.js: ${s.name} is taken twice`);
      shots.push({ ...s, module: name });
    }
  }
  return { modules, shots };
}
const wanted = (only, name) => !only.length || only.some((w) => (w.endsWith('*') ? name.startsWith(w.slice(0, -1)) : w === name));
/*
 * What a run given the names `only` does, from loadShots()'s `modules` and `shots`: `todo`, the shots it takes;
 * `prepared`, the modules whose prepare() it calls: every one but an `alone` module none of whose shots it takes, since
 * an alone module's pictures use what the others prepare; `left`, the shots of `alone` modules a run without names
 * leaves out; and `refused`, '' or why it does not start: names that take an `alone` module's shots with another
 * module's.
 */
function runPlan(modules, shots, only) {
  const alone = new Set(modules.filter(({ mod }) => mod && mod.alone === true).map(({ name }) => name));
  let todo = shots.filter((s) => wanted(only, s.name));
  let left = [];
  if (!only.length && todo.some((s) => !alone.has(s.module))) {
    left = todo.filter((s) => alone.has(s.module));
    todo = todo.filter((s) => !alone.has(s.module));
  }
  const kinds = [...new Set(todo.map((s) => s.module))];
  const lone = kinds.filter((k) => alone.has(k));
  const refused = lone.length && kinds.length > 1
    ? `the shots of ${lone.map((k) => `shots/${k}.js`).join(', ')} are taken in a run of their own, as what its prepare() writes would show in the others' pictures: ${todo.filter((s) => alone.has(s.module)).map((s) => s.name).join(' ')}`
    : '';
  return { todo, left, refused, prepared: modules.filter(({ name }) => !alone.has(name) || kinds.includes(name)) };
}

/* How far past its end t.unpin may scroll a chat page's log: little enough that the room it leaves under the last
   row is not seen as room. */
const PAST_END = 20;
/*
 * In a chat page: how far its log has to move for nothing in it to show half under the pinned copy of your message.
 * The copy covers what scrolls under it, and the band below it (its ::after) fades out from the copy's foot down, so a
 * line, picture or button that reaches below the copy while it begins above the middle of the band shows cut; one
 * that begins below the middle shows whole, as a line's box runs a few px above its letters. `down` is how far the log
 * has to move down for each of them to show whole and `up` how far up for each to go under the copy; a move can cut
 * another one, which the next round takes. `room` is how far the log can move down before the lowest of them reaches
 * the fade at the top of the message box's bar (#bottom). `near` lists the rows by the band, from the copy's foot.
 */
function pinCut() {
  const log = document.getElementById('log'), pin = document.getElementById('pinned'), bar = document.getElementById('bottom');
  if (!log) return { why: 'no log' };
  if (!pin || !pin.checkVisibility()) return { cut: [] };
  const p = pin.getBoundingClientRect();
  const under = p.bottom, clear = p.bottom + (parseFloat(getComputedStyle(pin, '::after').height) || 0) / 2;
  const foot = bar ? bar.getBoundingClientRect().top : log.getBoundingClientRect().bottom;
  const shown = (e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const rows = [];
  const range = document.createRange();
  const walk = document.createTreeWalker(log, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement;
    if (!n.data.trim() || !e || e.closest('#pinned') || !shown(e)) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (r.width && r.height) rows.push({ top: r.top, bottom: r.bottom, what: n.data.trim().slice(0, 30) });
  }
  for (const e of log.querySelectorAll('img, svg, canvas, video, button')) {
    if (e.closest('#pinned') || (e instanceof SVGElement && e.ownerSVGElement) || !shown(e)) continue;
    const r = e.getBoundingClientRect();
    if (r.width && r.height) rows.push({ top: r.top, bottom: r.bottom, what: `<${e.tagName.toLowerCase()}>` });
  }
  const above = rows.filter((r) => r.top < foot).map((r) => r.bottom);
  const room = Math.floor(foot - (above.length ? Math.max(...above) : foot));
  /* The rows cut with the log moved by `by` px, down when > 0. */
  const cutAt = (by) => rows.filter((r) => r.bottom + by > under && r.top + by < clear);
  const cut = cutAt(0);
  let down = 0, up = 0;
  for (let i = 0, c = cut; c.length && i < 20; i++, c = cutAt(down)) down += Math.ceil(Math.max(...c.map((r) => clear - (r.top + down))));
  for (let i = 0, c = cut; c.length && i < 20; i++, c = cutAt(-up)) up += Math.ceil(Math.max(...c.map((r) => r.bottom - up - under)));
  const near = rows.filter((r) => r.bottom > under - 24 && r.top < clear + 40).map((r) => `${r.what} ${Math.round(r.top - under)}..${Math.round(r.bottom - under)}`);
  return { cut: cut.map((r) => r.what), down, up, room, near };
}

/* The script of the chat page every agent's conversation shows, whose atBottom says how far from the end of its log the
   log may be and still be at its end: chat.js and the files cut from it, in the order the page loads them
   (chat/src/ui/page-files.js chatParts). */
const pageScript = () => require(path.join(REPO, 'chat', 'src', 'ui', 'page-files.js')).chatParts('script')
  .map((e) => fs.readFileSync(path.join(REPO, 'chat', 'media', e[1]), 'utf8')).join('');
const AT_BOTTOM = /const atBottom = \(\) => log\.scrollHeight - log\.scrollTop - log\.clientHeight < (\d+);/;
/* The page's end line, read from its script `source`: a log scrolled back from its end by that many px or more is one
   the user left, which the page marks with its Jump to bottom button and stops following the end of. */
function endLine(source) {
  const m = AT_BOTTOM.exec(String(source));
  if (!m) throw new Error(`chat/media/chat.js has no atBottom of the form ${AT_BOTTOM.source}: t.unpin cannot tell how far back the log may go`);
  return Number(m[1]);
}

/*
 * How t.unpin moves a chat page's log for pinCut()'s answer `c`: { how, by }, with `how` 'back' to scroll the log `by` px
 * back from its end, 'past' to end it `by` px further down than the page has it, or '' when no move will do. It moves
 * back by at most the room under the last row, or by as much as `into` px more when ending it `past` px further down
 * will not do either, and always by less than `line`, the page's end line (endLine()), so that the page still has the
 * log at its end and shows no Jump to bottom button.
 */
function unpinMove(c, { past, into, line }) {
  const back = c.down < line;
  if (back && c.down <= c.room) return { how: 'back', by: c.down };
  if (c.up <= past) return { how: 'past', by: c.up };
  if (back && c.down <= c.room + into) return { how: 'back', by: c.down };
  return { how: '', by: 0 };
}

/*
 * The environment of the demo VS Code. Dropped: what VS Code sets when it runs this script (with ELECTRON_RUN_AS_NODE the
 * demo starts as plain Node, and with VSCODE_IPC_HOOK_CLI an install goes to the VS Code running the script),
 * LD_LIBRARY_PATH, and what steers the agents' programs and Agent Tower's folders, which would otherwise reach the
 * developer's own. HOME and the folders under it go in ROOT.
 */
function cleanEnv(root, more) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^(VSCODE_|ELECTRON_|CLAUDE|ANTHROPIC_|AWS_|OTEL_|XDG_|CODEX_|OPENCODE_|AGENT_TOWER_|AGENT_WORK_PLAN_)/.test(k) || k === 'LD_LIBRARY_PATH') delete env[k];
  const home = path.join(root, 'home');
  Object.assign(env, { HOME: home, USERPROFILE: home });
  if (process.platform === 'linux') {
    Object.assign(env, { XDG_CONFIG_HOME: path.join(home, '.config'), XDG_CACHE_HOME: path.join(home, '.cache'), XDG_DATA_HOME: path.join(home, '.local', 'share'),
      XDG_STATE_HOME: path.join(home, '.local', 'state'), XDG_RUNTIME_DIR: path.join(root, 'run') });
  }
  return { ...env, ...more };
}

/*
 * The PATH of the demo VS Code: `bin` first, where it writes the stand-ins as claude, codex and agy (FAKE_AGY, whose
 * quota is agyUsage()) and a link to this node, then each folder of `from` that holds none of AGENT_PROGRAMS. Agent
 * Tower installs its work plan plugin with the first claude on PATH whatever the channels say, and runs a codex,
 * opencode or agy found there for a channel that names none; the machine's own would set itself up in the demo HOME (a wrapper that sets itself up as it first runs writes
 * configuration naming its own servers and models there), and its folder often holds other such tools. Returns
 * { path, left }: the PATH, and the folders of `from` left out.
 */
function demoPath(bin, home, from = process.env.PATH || process.env.Path || '') {
  const win = process.platform === 'win32';
  const exts = win ? ['.exe', '.cmd', '.bat', '.ps1', ''] : [''];
  const holds = (dir) => AGENT_PROGRAMS.some((n) => exts.some((e) => { try { return fs.statSync(path.join(dir, n + e)).isFile(); } catch (_) { return false; } }));
  fs.mkdirSync(bin, { recursive: true });
  if (!win) {
    const sh = (name, lines) => fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${lines.join('\n')}\n`, { mode: 0o755 });
    sh('claude', [`exec ${JSON.stringify(process.execPath)} ${JSON.stringify(STAND_IN)} "$@"`]);
    sh('codex', [`export CODEX_HOME=${JSON.stringify(path.join(home, '.codex'))}`, `export FAKE_CODEX_EXTRA=${JSON.stringify(CODEX_EXTRA.join(path.delimiter))}`,
      `exec ${JSON.stringify(process.execPath)} ${JSON.stringify(FAKE_CODEX)} "$@"`]);
    sh('agy', [`export FAKE_AGY_USAGE=${JSON.stringify(agyUsage())}`,
      `exec ${JSON.stringify(process.execPath)} ${JSON.stringify(FAKE_AGY)} --fake-version=${AGY_VERSION} "$@"`]);
    /* Agent Tower starts its background process with the first node on PATH, which may have been in a folder left out. */
    fs.symlinkSync(process.execPath, path.join(bin, 'node'));
  }
  const kept = [], left = [];
  for (const dir of String(from).split(path.delimiter)) {
    if (!dir || kept.includes(dir) || left.includes(dir)) continue;
    (holds(dir) ? left : kept).push(dir);
  }
  return { path: [bin, ...kept].join(path.delimiter), left };
}

/*
 * The fonts of the account running the script, linked into `home` where fontconfig looks for a user's fonts:
 * ~/.fonts and ~/.local/share/fonts. Claude Code's and OpenCode's pages ask for PAGE_FONT before sans-serif, which a
 * machine often has only there; without it they fall back to a wider sans-serif and their lines break elsewhere.
 * Says so when the demo window's fontconfig (with `env`, which --fonts may give a file of its own) finds no PAGE_FONT,
 * or finds it without its regular or its bold face (PAGE_FACES, fontWarning()).
 */
function bringFonts(home, env) {
  if (process.platform === 'win32' || process.platform === 'darwin') return;
  const own = os.homedir();
  const data = process.env.XDG_DATA_HOME || path.join(own, '.local', 'share');
  for (const [from, to] of [[path.join(own, '.fonts'), path.join(home, '.fonts')], [path.join(data, 'fonts'), path.join(home, '.local', 'share', 'fonts')]]) {
    if (!fs.existsSync(from) || fs.existsSync(to)) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.symlinkSync(from, to);
  }
  const match = (pattern, format) => cp.spawnSync('fc-match', ['-f', format, pattern], { env, encoding: 'utf8' });
  const r = match(PAGE_FONT, '%{family}');
  if (r.error) { log(`no fc-match to ask whether the demo window has ${PAGE_FONT}`); return; }
  const faces = PAGE_FACES.map((f) => String(match(`${PAGE_FONT}:weight=${f.weight}`, '%{family}\t%{style}\t%{weight}').stdout || ''));
  const said = fontWarning(PAGE_FONT, String(r.stdout || ''), faces);
  if (said) log(said);
}

/* The faces of PAGE_FONT the pages draw their text in, each with the weight fontconfig gives it: regular and bold, which
   text of CSS weight 400 and 700 asks for (FC_WEIGHT_REGULAR and FC_WEIGHT_BOLD). fc-match is asked for each by that
   number, which every fontconfig reads, where a name (weight=regular, :bold) is not read by each. */
const PAGE_FACES = Object.freeze([{ face: 'Regular', weight: 80 }, { face: 'Bold', weight: 200 }]);

/*
 * What the demo window's fontconfig says of `font`, as a line for the output, or '' when the pages have what they ask
 * for: `family` is what fc-match printed as the family it matches for `font`, and `faces` holds, for each of PAGE_FACES,
 * what it printed for `font` at that face's weight as "family<TAB>style<TAB>weight" (family and style lists, weight a
 * number or a variable font's range "[from to]"). A face is there when its family is `font` and its weight the face's.
 * A machine may have the family without them: a Roboto-Regular.ttf that is a broken link leaves Roboto Light to stand
 * for it, and then the pages' text is thin and their bold no bolder.
 */
function fontWarning(font, family, faces) {
  const got = String(family || '').trim();
  if (!got.split(',').some((f) => f.trim() === font)) {
    return `the demo window has no ${font} font: Claude Code's and OpenCode's pages, which ask for it, are drawn in ${got || 'another font'}, so their lines break elsewhere than with it`;
  }
  const lacking = [];
  PAGE_FACES.forEach((want, i) => {
    const [fam = '', style = '', weight = ''] = String(faces[i] || '').trim().split('\t');
    const families = fam.split(',').map((s) => s.trim()).filter(Boolean);
    const w = /^\[?\s*([\d.]+)(?:\s+([\d.]+))?\s*\]?$/.exec(weight.trim());
    const lo = w ? Number(w[1]) : NaN, hi = w ? Number(w[2] || w[1]) : NaN;
    if (families.includes(font) && lo <= want.weight && want.weight <= hi) return;
    const name = families[families.length - 1] || 'no font', first = style.split(',')[0].trim();
    lacking.push({ ...want, got: `${name}${first && !name.endsWith(first) ? ` ${first}` : ''}${weight.trim() ? ` (weight ${weight.trim()})` : ''}`, lighter: hi < want.weight });
  });
  if (!lacking.length) return '';
  const says = lacking.map((f) => (f.face === 'Regular' ? `their text in ${f.got}${f.lighter ? ', thin' : ''}` : `their bold in ${f.got}${f.lighter ? ', so bold text does not come out bold' : ''}`));
  return `the demo window has no ${lacking.map((f) => `${font} ${f.face}`).join(' and no ')}: Claude Code's and OpenCode's pages are drawn with ${says.join(', and ')}; give --fonts a fontconfig file whose fonts hold the whole ${font} family`;
}

/*
 * Whether the process whose environment is `environ`, as /proc/<pid>/environ holds it (NAME=value, each ended by a NUL),
 * is one of the demo's: its HOME is `home`, or it carries RUN_MARK naming `root`. The demo window has both, and so has
 * what it starts: Agent Tower's background process, which it starts in a session of its own with its own environment
 * and whose parent is process 1 once the window is gone, that process's runners and their programs. The mark keeps one
 * started with another HOME; no other HOME counts, whatever else in the environment names the demo folder, so that the
 * user's own Agent Tower and editor, which may run beside a run, are never taken for the demo's. The first HOME is the
 * one, as getenv() reads it. A process gone, or a zombie, has nothing to read and is not one.
 */
function demoProcess(environ, { home, root }) {
  const vars = String(environ || '').split('\0');
  const value = (name) => { const v = vars.find((e) => e.startsWith(`${name}=`)); return v === undefined ? '' : v.slice(name.length + 1); };
  const h = value('HOME'), m = value(RUN_MARK);
  return (!!h && path.resolve(h) === path.resolve(home)) || (!!m && path.resolve(m) === path.resolve(root));
}

/* The demo's processes (demoProcess()) running now, from /proc (Linux; none elsewhere), this one left out:
   [{ pid, command }], `command` its command line. */
function demoProcesses(who) {
  let names = [];
  try { names = fs.readdirSync('/proc'); } catch (_) { return []; }
  const out = [];
  for (const n of names) {
    if (!/^\d+$/.test(n) || Number(n) === process.pid) continue;
    let environ = '';
    try { environ = fs.readFileSync(`/proc/${n}/environ`, 'latin1'); } catch (_) { continue; }
    if (!demoProcess(environ, who)) continue;
    let command = '';
    try { command = fs.readFileSync(`/proc/${n}/cmdline`, 'latin1').split('\0').filter(Boolean).join(' '); } catch (_) { /* gone */ }
    out.push({ pid: Number(n), command });
  }
  return out;
}

/*
 * Stops the demo's processes: in each round, those running are asked to end (SIGTERM), and those of them still there
 * after `wait` ms are killed. One that turns up meanwhile, as a process another started while it ended, under a pid of
 * its own, is asked in the next round, up to STOP_ROUNDS rounds; once none runs, the rounds end when none has turned up
 * either `settle` ms later. Only pids that `list` names are sent a signal. Resolves with { stopped, killed, left }: how
 * many were asked to end, how many of them had to be killed, and those still running ({ pid, command }). `list`, `kill`
 * and the times are test seams.
 */
async function stopDemo(who, { list = () => demoProcesses(who), kill = (pid, sig) => process.kill(pid, sig), wait = STOP_WAIT_MS, settle = STOP_SETTLE_MS, every = 200 } = {}) {
  const asked = new Set(), killed = new Set();
  const send = (pid, sig) => { try { kill(pid, sig); } catch (_) { /* gone */ } };
  for (let round = 0; round < STOP_ROUNDS; round++) {
    const now = list();
    if (!now.length) {
      await sleep(settle);
      if (!list().length) break;
      continue;
    }
    const pids = new Set(now.map((p) => p.pid));
    const there = () => list().filter((p) => pids.has(p.pid));
    for (const pid of pids) { asked.add(pid); send(pid, 'SIGTERM'); }
    await until(async () => !there().length, wait, every);
    for (const p of there()) { killed.add(p.pid); send(p.pid, 'SIGKILL'); }
    await until(async () => !there().length, wait, every);
  }
  return { stopped: asked.size, killed: killed.size, left: list() };
}

/* `what`, then a line for each process of `left` ([{ pid, command }]) with its pid and command line. */
function leftReport(what, left) {
  return [what, ...left.map((p) => `  pid ${p.pid}: ${p.command || '(its command line cannot be read)'}`)].join('\n');
}

/* The start of the process whose /proc/<pid>/stat is `text`, in clock ticks since the machine started (field 22), or
   '': the fields are counted from the end of the program's name, which may hold brackets and spaces of its own. */
function statStart(text) {
  const t = String(text || '');
  const i = t.lastIndexOf(')');
  return i < 0 ? '' : (t.slice(i + 2).split(' ')[19] || '');
}
const startOf = (pid) => { try { return statStart(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch (_) { return ''; } };
/* Whether process `pid` runs and, where /proc gives it (Linux), began at `start`: a pid given again later is another. */
function liveProcess(pid, start) {
  try { process.kill(pid, 0); } catch (e) { if (!e || e.code !== 'EPERM') return false; }
  const now = startOf(pid);
  return !start || !now || now === start;
}

/* The run that holds the lock whose text is `text` ({ pid, start }, as takeLock() writes it), while `alive(pid, start)`
   says it runs; else null, as for a lock half written or left by a run that ended. */
function lockHolder(text, alive = liveProcess) {
  let h = null;
  try { h = JSON.parse(String(text || '')); } catch (_) { return null; }
  if (!h || !Number.isInteger(h.pid) || h.pid <= 0) return null;
  const start = typeof h.start === 'string' ? h.start : '';
  return alive(h.pid, start) ? { pid: h.pid, start } : null;
}

/* Takes LOCK for this run, in place of one a run that ended left. Throws, naming the run that holds it, while another
   run takes pictures in ROOT: each would remove the other's folders and stop the other's processes. */
function takeLock() {
  const me = { pid: process.pid, start: startOf(process.pid) };
  for (let i = 0; i < 3; i++) {
    try { fs.writeFileSync(LOCK, JSON.stringify(me), { flag: 'wx' }); return me; } catch (e) { if (!e || e.code !== 'EEXIST') throw e; }
    let text = '';
    try { text = fs.readFileSync(LOCK, 'utf8'); } catch (_) { /* gone meanwhile */ }
    const h = lockHolder(text);
    if (h) {
      let command = '';
      try { command = fs.readFileSync(`/proc/${h.pid}/cmdline`, 'latin1').split('\0').filter(Boolean).join(' '); } catch (_) { /* not on Linux */ }
      throw new Error(`another run takes pictures in ${ROOT}: process ${h.pid}${command ? ` (${command})` : ''}, which holds ${LOCK}. Wait for it to end, or give this run a folder of its own with another TMPDIR`);
    }
    try { fs.unlinkSync(LOCK); } catch (_) { /* gone meanwhile */ }
  }
  throw new Error(`${LOCK} could not be taken`);
}
/* Removes LOCK while it is still this run's (`me`, takeLock()). */
function dropLock(me) {
  try { const h = JSON.parse(fs.readFileSync(LOCK, 'utf8')); if (h.pid === me.pid && h.start === me.start) fs.unlinkSync(LOCK); } catch (_) { /* gone */ }
}

const demoOf = () => ({ home: path.join(ROOT, 'home'), root: ROOT });

/* Before a run: what an earlier run left running with the demo HOME, as a run ended by a signal it could not catch
   (SIGKILL) leaves Agent Tower's background process, is stopped as at the end of a run, and ROOT is removed. Throws,
   naming each process by pid and command line, when one will not stop or ROOT cannot be removed. */
async function clearRoot() {
  const found = demoProcesses(demoOf());
  if (found.length) {
    const s = await stopDemo(demoOf());
    if (s.left.length) throw new Error(leftReport(`${s.left.length} processes an earlier run left running with the demo HOME will not stop, so ${ROOT} cannot be removed:`, s.left));
    log(`stopped ${s.stopped} processes an earlier run left running with the demo HOME (${found.map((p) => p.pid).join(', ')})${s.killed ? `, ${s.killed} of them killed` : ''}`);
  }
  try { fs.rmSync(ROOT, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch (e) {
    const left = demoProcesses(demoOf());
    throw new Error(left.length ? leftReport(`${ROOT} cannot be removed (${e.message}) while these run with the demo HOME:`, left) : `${ROOT} cannot be removed: ${e.message}`);
  }
}

/* At the end of a run, once the window is closed: stops each of the demo's processes still running, such as Agent
   Tower's background process and the stand-in app-server it started, then removes ROOT, unless `keep`. Returns false,
   having said in the output what is left, each process by pid and command line, when one will not stop or ROOT cannot
   be removed. */
async function leave({ keep = false } = {}) {
  const s = await stopDemo(demoOf());
  log(`stopped ${s.stopped} processes left running with the demo HOME${s.killed ? `, ${s.killed} of them killed` : ''}`);
  if (s.left.length) {
    log(leftReport(`${s.left.length} processes still run with the demo HOME after ${STOP_ROUNDS} rounds of SIGTERM and SIGKILL; ${ROOT} is left as it is:`, s.left));
    return false;
  }
  if (keep) { log(`${ROOT} is kept for --debug; the next run removes it`); return true; }
  try { fs.rmSync(ROOT, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch (e) {
    const left = demoProcesses(demoOf());
    log(left.length ? leftReport(`${ROOT} cannot be removed (${e.message}) while these run with the demo HOME:`, left) : `${ROOT} cannot be removed: ${e.message}`);
    return false;
  }
  return true;
}

/* The signals that end a run from outside, as a terminal's Ctrl-C (SIGINT), a closed terminal (SIGHUP) or a supervisor
   stopping it (SIGTERM) send them, with their numbers. */
const SIGNALS = Object.freeze({ SIGHUP: 1, SIGINT: 2, SIGTERM: 15 });

/* Has each of SIGNALS close the window and stop what the run started (`finish`) before the run exits, with 128 and the
   signal's number as its exit code, as a process the signal ended has: Node would end at once, leaving Agent Tower's
   background process, which runs in a session of its own, with the demo HOME. A second signal ends the run at once.
   Returns the function that takes the handlers off. */
function trapSignals(finish) {
  let caught = '';
  const handlers = Object.entries(SIGNALS).map(([sig, n]) => {
    const on = () => {
      if (caught) { log(`${sig} again: the run ends now, and the next run stops what it left running`); process.exit(128 + n); }
      caught = sig;
      log(`${sig}: closing the demo window and stopping what the run started`);
      finish().then(() => process.exit(128 + n), () => process.exit(128 + n));
    };
    process.on(sig, on);
    return [sig, on];
  });
  return () => { for (const [sig, on] of handlers) process.off(sig, on); };
}

/* The time zone of the demo window: a whole-hour zone in which the run starts between noon and one, so that the demo
   conversations, which end from 20 minutes to 2 hours before the run (AGO), fall on the day of the run whatever time of
   day it is taken. A conversation of an earlier day has the date on its times and a day line in its log, which make its
   rows wider and taller and move what each picture frames. Etc/GMT-N is N hours east of UTC. */
function noonZone(at = new Date()) {
  const east = 12 - at.getUTCHours();
  return east === 0 ? 'UTC' : `Etc/GMT${east > 0 ? '-' : '+'}${Math.abs(east)}`;
}

/* The name Claude Code gives a project's folder under ~/.claude/projects. */
const folderName = (p) => p.replace(/[^a-zA-Z0-9]/g, '-');
const hashOf = (id) => crypto.createHash('sha1').update(`readme-shots:${id}`).digest('hex');
/* The copy's id, derived from the original's so that it is the same on every run, in the shape of the original's: a
   UUID of the same version, or OpenCode's ses_ id. */
function demoId(id) {
  const h = hashOf(id);
  if (/^ses_/.test(id)) return `ses_${h.slice(0, 12)}${Buffer.from(h.slice(12, 32), 'hex').toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 14)}`;
  const v = /^[0-9a-f]{8}-[0-9a-f]{4}-([0-9a-f])/.exec(id);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${v ? v[1] : '4'}${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const ISO = /\b(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(\.\d+)?(Z|[+-]\d\d:\d\d)/g;
/* Every ISO time in `text` moved by `delta` ms, each written as it was: with or without milliseconds, Z or +00:00. */
function shiftTimes(text, delta) {
  return text.replace(ISO, (all, base, ms, zone) => {
    const t = Date.parse(all);
    if (!Number.isFinite(t)) return all;
    const s = new Date(t + delta).toISOString();
    return (ms ? s.slice(0, 19) + s.slice(19, 19 + ms.length) : s.slice(0, 19)) + (zone === 'Z' ? 'Z' : '+00:00');
  });
}
const newest = (text) => Math.max(0, ...[...text.matchAll(ISO)].map((m) => Date.parse(m[0])).filter(Number.isFinite));
/* The owner and group of each line of an `ls -l`, which name the account the pack was recorded on. */
const LS_LINE = /^([-dlcbps][-rwxsStT]{9}[.+@]?\s+\d+\s+)\S+(\s+)\S+(?=\s+\d)/gm;

/* The folder of Claude Code's work plans in `home`: the work plan plugin's data folder, named NAME in
   shared/plugin/hooks/claude_data.js. */
function claudePlans(home) {
  const rule = fs.readFileSync(path.join(REPO, 'shared', 'plugin', 'hooks', 'claude_data.js'), 'utf8');
  return path.join(home, '.claude', 'plugins', 'data', rule.match(/^const NAME = '([^']+)';$/m)[1]);
}

/*
 * Copies the pack into `home` and `folder`. Returns t.demo's ids and what the window's settings need: the Claude Code
 * conversations' new ids, the Codex ones', the OpenCode ones', and the model OpenCode's were recorded with.
 */
function seed(pack, manifest, home, folder) {
  const skip = /(^|\/)(\.git|__pycache__)(\/|$)/;
  fs.cpSync(path.join(pack, 'project'), folder, { recursive: true, filter: (src) => !skip.test(path.relative(pack, src)) });
  const oc = manifest.opencode || null;
  const ids = { claude: (manifest.claude || []).map((id) => [id, demoId(id)]), codex: (manifest.codex || []).map((c) => [c.id, demoId(c.id)]),
    opencode: (oc ? oc.sessions || [] : []).map((id) => [id, demoId(id)]) };
  const pairs = [[manifest.sourceProject, folder], [folderName(manifest.sourceProject), folderName(folder)], ...ids.claude, ...ids.codex, ...ids.opencode,
    [manifest.sourceHome, home]];
  if (manifest.linkedHome) pairs.push([manifest.linkedHome, home]);
  if (oc) pairs.push([`${oc.root}/${oc.workspace}`, folder], [`${oc.root}/home`, home], [oc.root, path.dirname(home)]);
  /* Codex lists the AGENTS.md of every folder above the project, so the original home's parent appears too. */
  pairs.push([`${path.dirname(manifest.sourceHome)}/`, `${path.dirname(home)}/`]);
  const fix = (text) => pairs.reduce((t, [a, b]) => t.split(a).join(b), text).replace(LS_LINE, '$1demo$2demo');
  const write = (file, text, at) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); if (at) fs.utimesSync(file, new Date(at), new Date(at)); };
  const now = Date.now();

  /* Claude Code lists Agent Tower's work plan plugin as installed, as on a machine where Agent Tower installed it:
     the window then finds it there and runs no claude to install it. */
  const workPlan = require(path.join(REPO, 'chat', 'src', 'claude-workplan')).REF;
  const at = new Date(now - AGO.claude).toISOString();
  write(path.join(home, '.claude', 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { [workPlan]: [{ scope: 'user',
    installPath: path.join(home, '.claude', 'plugins', 'cache', ...workPlan.split('@').reverse(), '1.0.0'), version: '1.0.0', installedAt: at, lastUpdated: at }] } }, null, 2));
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ hasCompletedOnboarding: true,
    customApiKeyResponses: { approved: [KEY.slice(-20)], rejected: [] }, projects: { [folder]: { hasTrustDialogAccepted: true } } }, null, 2));
  for (const [id, as] of ids.claude) {
    const src = path.join(pack, 'claude', id);
    const text = standInModels(fix(fs.readFileSync(path.join(src, 'transcript.jsonl'), 'utf8')), STAND_IN_MODEL);
    const delta = now - AGO.claude - newest(text);
    write(path.join(home, '.claude', 'projects', folderName(folder), `${as}.jsonl`), shiftTimes(text, delta), now - AGO.claude);
    if (fs.existsSync(path.join(src, 'plan.json'))) write(path.join(claudePlans(home), `${as}.json`), shiftTimes(fix(fs.readFileSync(path.join(src, 'plan.json'), 'utf8')), delta));
    if (fs.existsSync(path.join(src, 'scratch'))) fs.cpSync(path.join(src, 'scratch'), path.join(home, '.claude', 'scratch', folderName(folder), as), { recursive: true });
  }
  for (const c of manifest.codex || []) {
    const as = demoId(c.id);
    const src = path.join(pack, 'codex', c.id);
    const text = fix(fs.readFileSync(path.join(src, 'rollout.jsonl'), 'utf8'));
    const delta = now - AGO.codex - newest(text);
    /* The rollout's folder and name carry the date it started, which moves with it. */
    const start = new Date(Date.parse(c.rollout.match(/rollout-(\d{4}-\d\d-\d\dT\d\d)-(\d\d)-(\d\d)/).slice(1).join(':') + 'Z') + delta).toISOString();
    const [d, t] = [start.slice(0, 10), start.slice(11, 19).replace(/:/g, '-')];
    /* The conversations list dates a Codex conversation by its file. */
    write(path.join(home, '.codex', 'sessions', ...d.split('-'), `rollout-${d}T${t}-${as}.jsonl`), shiftTimes(text, delta), now - AGO.codex);
    if (fs.existsSync(path.join(src, 'plan.json'))) {
      write(path.join(home, '.codex', 'plugins', 'data', 'agent-work-plan-agent-tower', `${as}.json`), shiftTimes(fix(fs.readFileSync(path.join(src, 'plan.json'), 'utf8')), delta));
    }
  }
  let opencode = null;
  if (oc) {
    const from = path.join(pack, oc.folder);
    const chatHome = path.join(home, '.agent-tower-chat');
    const db = path.join(from, 'home', '.local', 'share', 'opencode', 'opencode.db');
    const modelsFile = path.join(from, 'home', '.opencode-agent-plus', 'opencode-models.json');
    /* The work plans OpenCode Agent Plus kept for them, which shots/shared.js puts where it kept them. */
    const kept = path.join(from, 'home', '.opencode-agent-plus');
    /* OpenCode's times are epoch milliseconds; the newest of all its sessions' is moved to AGO.opencode before now. */
    const last = Number(cp.spawnSync('python3', ['-I', '-c', 'import sqlite3,sys; d=sqlite3.connect("file:"+sys.argv[1]+"?mode=ro&immutable=1", uri=True); print(d.execute("select max(time_updated) from session_v2").fetchone()[0])', db],
      { encoding: 'utf8' }).stdout.trim()) || now;
    const delta = now - AGO.opencode - last;
    /* The pack's models and the conversations' model, as the stand-ins the pictures name in their place. */
    const OC = require(path.join(SHOTS_DIR, 'demo-opencode.js'));
    const stand = OC.standIns(fs.existsSync(modelsFile) ? JSON.parse(fs.readFileSync(modelsFile, 'utf8')) : null, oc.model || '');
    OC.seed({ db, chatHome, folder, fix, shift: (t) => (Number(t) ? Number(t) + delta : 0), models: stand.models, rewrite: stand.rewrite,
      version: oc.opencodeVersion || '', program: path.join(home, '.opencode', 'bin', 'opencode') });
    opencode = { model: stand.model, delta, kept, rewrite: stand.rewrite };
  }
  const demo = { claude: ids.claude.map((x) => x[1]), codex: ids.codex.map((x) => x[1]), opencode: ids.opencode.map((x) => x[1]), fix,
    opencodeShift: opencode ? (text) => shiftTimes(text, opencode.delta) : (text) => text,
    opencodeModels: opencode ? opencode.rewrite : (text) => text };
  return { demo, opencode, question: newestQuestion(path.join(pack, 'claude', (manifest.claude || [])[0] || '', 'plan.json')) };
}

/* The number of the plan row whose question for the user was asked last, or '' when the plan has none. */
function newestQuestion(file) {
  if (!fs.existsSync(file)) return '';
  let best = { at: '', number: '' };
  const walk = (nodes, prefix) => (nodes || []).forEach((n, i) => {
    const number = prefix ? `${prefix}.${i + 1}` : `${i + 1}`;
    if (n.state === 'waiting' && n.waitingOn === 'user' && n.question && String(n.asked || '') > best.at) best = { at: String(n.asked || ''), number };
    walk(n.children, number);
  });
  walk(JSON.parse(fs.readFileSync(file, 'utf8')).nodes, '');
  return best.number;
}

function writeSettings(user, s) {
  fs.mkdirSync(path.join(user, 'User'), { recursive: true });
  fs.writeFileSync(path.join(user, 'User', 'settings.json'), JSON.stringify({
    'telemetry.telemetryLevel': 'off', 'extensions.autoUpdate': false, 'extensions.autoCheckUpdates': false, 'update.mode': 'none',
    'workbench.startupEditor': 'none', 'workbench.tips.enabled': false, 'security.workspace.trust.enabled': false, 'window.restoreWindows': 'none',
    'workbench.colorTheme': 'Default Dark Modern', 'chat.disableAIFeatures': true, 'git.enabled': false,
    /* No npm run by VS Code's own TypeScript support, whose type acquisition fetches typings from the npm registry
       once a .js or .ts file is open (as the chat window test, test/vscode/chat/run.js). */
    'typescript.disableAutomaticTypeAcquisition': true,
    'window.newWindowDimensions': 'maximized', 'window.dialogStyle': 'custom', 'workbench.secondarySideBar.defaultVisibility': 'hidden',
    'agentTower.webviewRequestLimit': 'leave', 'agentTower.tokenMode': 'all',
    /* Turns on the context ring of Codex pages, which the pictures of Codex's page show but which is off in a new
       setup. */
    'agentTower.chat.codex.contextMeter': true,
    ...s,
  }, null, 2));
}

/* A model endpoint that answers nothing: no picture sends a message, and no program may reach a real provider. */
function deadModel() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{}'); });
    server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) }));
  });
}

/* Drags the side bar's sash until the side bar is `to` px wide. */
async function sideTo(page, to) {
  const sb = await page.evaluate(() => { const e = document.getElementById('workbench.parts.sidebar'); if (!e || !e.offsetWidth) return null; const b = e.getBoundingClientRect(); return { x: b.left, width: b.width }; });
  if (!sb || Math.abs(sb.width - to) < 4) return;
  const sash = await page.evaluate((edge) => {
    const b = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect()).find((r) => r.height > 200 && Math.abs(r.left + r.width / 2 - edge) < 6);
    return b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null;
  }, sb.x + sb.width);
  if (!sash) return;
  await page.mouse.move(sash.x, sash.y);
  await sleep(200);
  await page.mouse.down();
  await page.mouse.move(sash.x + (to - sb.width), sash.y, { steps: 10 });
  await page.mouse.up();
  await sleep(500);
}

async function main() {
  const opt = options(process.argv.slice(2));
  const { modules, shots } = loadShots();
  if (opt.list) { for (const s of shots) console.log(`${s.name}\t${s.module}`); return; }
  if (!fs.existsSync(path.join(opt.pack || '', 'pack.json')) || !fs.existsSync(opt.vsix || '')) {
    throw new Error('usage: readme-shots.js --pack <dir with pack.json> --vsix <Agent Tower .vsix> [--out <dir>] [--cache <dir>] [--vscode-version <version>] [--fonts <fonts.conf>] [--list] [--debug] [<shot> | <prefix>* ...]');
  }
  const unknown = opt.only.filter((w) => !shots.some((s) => wanted([w], s.name)));
  if (unknown.length) throw new Error(`no such shot: ${unknown.join(', ')} (--list names them)`);
  const { todo, left, refused, prepared } = runPlan(modules, shots, opt.only);
  if (refused) throw new Error(refused);
  if (left.length) log(`left out, to be taken in a run of their own: ${left.map((s) => s.name).join(' ')}`);
  const endAt = endLine(pageScript());
  const manifest = JSON.parse(fs.readFileSync(path.join(opt.pack, 'pack.json'), 'utf8'));
  const te = require('@vscode/test-electron');
  const playwright = require('playwright-core');
  const lock = takeLock();
  try { await clearRoot(); } catch (e) { dropLock(lock); throw e; }
  let w = null;
  let model = null;
  let failed = 0;
  /* Closes the window and the model endpoint, then stops what the run started and removes ROOT (leave()) and the lock:
     once, whether the run ends, fails or is stopped by a signal. Resolves with whether all of it was done. */
  let finishing = null;
  const finish = () => finishing || (finishing = (async () => {
    if (w) {
      /* A window that went with the run, as a terminal's Ctrl-C ends both, cannot be asked to quit. */
      const gone = !w.proc || w.proc.exitCode !== null || w.proc.signalCode !== null;
      try { if (gone) await w.browser.close(); else await w.close(); } catch (e) { log(`closing the demo window: ${e.message}`); }
    }
    if (model) await model.close().catch(() => {});
    let ok = false;
    try { ok = await leave({ keep: opt.debug }); } catch (e) { log(`stopping what the run started: ${(e && e.stack) || e}`); }
    dropLock(lock);
    return ok;
  })());
  const untrap = trapSignals(finish);
  try {
    const p = { exts: path.join(ROOT, 'exts'), user: path.join(ROOT, 'user'), folder: path.join(ROOT, 'ws', manifest.project),
      control: path.join(ROOT, 'ctl'), home: path.join(ROOT, 'home') };
    for (const d of [p.exts, p.user, p.folder, p.control, p.home, path.join(ROOT, 'run'), opt.out]) fs.mkdirSync(d, { recursive: true });
    const chatHome = path.join(p.home, '.agent-tower-chat');
    const found = demoPath(path.join(ROOT, 'bin'), p.home);
    if (found.left.length) log(`the demo window's PATH leaves out ${found.left.join(', ')}, which hold ${AGENT_PROGRAMS.join(', ')} or some of them`);
    const env = cleanEnv(ROOT, { PATH: found.path, [RUN_MARK]: ROOT, AGENT_TOWER_CHAT_HOME: chatHome, AGENT_TOWER_CHAT_TEST_BACKEND: path.join(SHOTS_DIR, 'demo-opencode.js'), AGENT_TOWER_CHAT_FAKE_DEMO: '1',
      TZ: noonZone(), ...(opt.fonts ? { FONTCONFIG_FILE: opt.fonts } : {}) });
    /* On Windows the environment names it Path, which the PATH given replaces. */
    for (const k of Object.keys(env)) if (k !== 'PATH' && k.toUpperCase() === 'PATH') delete env[k];
    log(`the demo window's time zone: ${env.TZ}`);
    for (const k of ['XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME']) if (env[k]) fs.mkdirSync(env[k], { recursive: true });
    bringFonts(p.home, env);

    const exe = await te.downloadAndUnzipVSCode({ version: opt.version, cachePath: path.join(opt.cache, 'vscode') });
    const tool = te.resolveCliArgsFromVSCodeExecutablePath(exe, { reuseMachineInstall: true })[0];
    const profile = [`--extensions-dir=${p.exts}`, `--user-data-dir=${p.user}`];
    const code = (argv) => {
      const r = cp.spawnSync(tool, [...argv, ...profile], { env, encoding: 'utf8', maxBuffer: 64 << 20 });
      return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}`.trim() };
    };
    const r = code(['--install-extension', opt.vsix, '--force']);
    if (r.status !== 0) throw new Error(`installing ${opt.vsix}: ${r.out}`);
    log('installed', code(['--list-extensions', '--show-versions']).out.replace(/\n/g, ', '));

    const seeded = seed(opt.pack, manifest, p.home, p.folder);
    const demo = { root: ROOT, home: p.home, folder: p.folder, pack: opt.pack, opencodeKept: seeded.opencode ? seeded.opencode.kept : '', ...seeded.demo };
    model = await deadModel();
    let extra = {};
    const dev = [];
    for (const { mod } of prepared) {
      const got = typeof mod.prepare === 'function' ? await mod.prepare(demo) : null;
      if (got && got.settings) extra = { ...extra, ...got.settings };
      if (got && Array.isArray(got.dev)) dev.push(...got.dev);
    }
    writeSettings(p.user, {
      'agentTower.chat.claude.channels': [{ name: 'Claude Code', program: process.execPath, args: [STAND_IN],
        env: { ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: KEY, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1', CLAUDE_STAND_IN_PROFILE: STAND_IN_PROFILE } }],
      'agentTower.chat.codex.channels': [{ name: 'Codex', program: process.execPath, args: [FAKE_CODEX],
        env: { CODEX_HOME: path.join(p.home, '.codex'), FAKE_CODEX_EXTRA: CODEX_EXTRA.join(path.delimiter) } }],
      ...(seeded.opencode && seeded.opencode.model ? { 'agentTower.chat.openCodeNewConversationModel': seeded.opencode.model } : {}),
      ...extra,
    });
    const ask = { sourceId: 'claude-code', sessionId: demo.claude[0], ...(seeded.question ? { row: seeded.question } : {}) };
    w = await win.open({ exe, profile: p, env, playwright, log: path.join(ROOT, 'vscode-window.log'), dev, args: [`--force-device-scale-factor=${SCALE}`, ...(opt.locale ? [`--locale=${opt.locale}`] : [])] });
    const { page, call } = w;
    await w.hostUp();
    await sleep(5000);
    const exec = (command, ...a) => call(`await vscode.commands.executeCommand(${JSON.stringify(command)}, ...arg); return true;`, a);
    const frame = (test, ms = 30000) => until(async () => {
      for (const f of page.frames()) { try { if (await f.evaluate(test)) return f; } catch (_) { /* not ready, or gone */ } }
      return null;
    }, ms, 500);
    const part = (id) => page.evaluate((id) => { const e = document.getElementById(id); if (!e || !e.offsetWidth) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, width: b.width, height: b.height }; }, id);
    const body = async () => {
      const t = await part('workbench.parts.titlebar'), s = await part('workbench.parts.statusbar');
      const top = t ? t.y + t.height : 0, bottom = s ? s.y : await page.evaluate(() => innerHeight);
      return { x: 0, y: top, width: await page.evaluate(() => innerWidth), height: bottom - top };
    };
    /* The frame of a chat page: the page of conversation `id`, the one shown when there are several. */
    const chat = async (id) => {
      for (const f of page.frames()) {
        try {
          if (!(await f.$(`body[data-conversation=${JSON.stringify(String(id))}] #input`))) continue;
          let top = f;
          while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
          const el = top.parentFrame() ? await top.frameElement() : null;
          if (!el || await el.isVisible()) return f;
        } catch (_) { /* detached */ }
      }
      return null;
    };
    const box = async (f, selector) => {
      const b = await f.locator(selector).first().boundingBox().catch(() => null);
      return b ? { x: b.x, y: b.y, width: b.width, height: b.height } : null;
    };
    const t = {
      demo, page, call, exec, frame, chat, box, part, body, log, sleep, until,
      editor: () => part('workbench.parts.editor'),
      sidebar: () => part('workbench.parts.sidebar'),
      panel: () => part('workbench.parts.panel'),
      around: (b, pad = 8) => b && { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: b.width + 2 * pad, height: b.height + 2 * pad },
      union: (a, b) => (!a ? b : !b ? a : { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.max(a.x + a.width, b.x + b.width) - Math.min(a.x, b.x),
        height: Math.max(a.y + a.height, b.y + b.height) - Math.min(a.y, b.y) }),
      sideTo: (px) => sideTo(page, px),
      away: async () => { await page.mouse.move(2, 600); await sleep(400); },
      quiet: () => exec('notifications.clearAll').catch(() => {}),
      ask,
    };
    t.statusBar = async (shown) => {
      await call('await vscode.workspace.getConfiguration().update("workbench.statusBar.visible", arg ? undefined : false, vscode.ConfigurationTarget.Global); return true;', shown);
      await sleep(1000);
    };
    t.tabBar = async (shown) => {
      await call('await vscode.workspace.getConfiguration().update("workbench.editor.showTabs", arg ? undefined : "none", vscode.ConfigurationTarget.Global); return true;', shown);
      await sleep(1000);
    };
    t.unpin = async (f, on = true, { past = PAST_END, into = 0 } = {}) => {
      if (!f) return 0;
      /* The log at its end, `more` px further down than the page has it: as much room under its last row that shows.
         The page sets the log's own padding to the bar's height whenever that changes, so the room is the row's. */
      const toEnd = (more) => f.evaluate((more) => {
        const l = document.getElementById('log');
        if (!l) return;
        for (const e of l.querySelectorAll(':scope > [data-shots-past-end]')) { e.style.marginBottom = ''; delete e.dataset.shotsPastEnd; }
        const last = [...l.children].reverse().find((e) => e.getClientRects().length);
        if (more && last) { last.dataset.shotsPastEnd = ''; last.style.marginBottom = `${parseFloat(getComputedStyle(last).marginBottom) + more}px`; }
        l.scrollTop = l.scrollHeight;
      }, more);
      await toEnd(0);
      await sleep(700);
      if (!on) return 0;
      const c = await f.evaluate(pinCut);
      if (c.why) { log(`unpin: ${c.why}`); return 0; }
      if (!c.cut.length) return 0;
      const m = unpinMove(c, { past, into, line: endAt });
      let moved = 0;
      if (m.how === 'back') {
        /* Less than the end line back, the page still has the log at its end and takes it back there as its rows or
           its size change, as a page just opened still does for a while: the log is put back where it is to be until
           it stays. */
        const back = (px) => f.evaluate((px) => {
          const l = document.getElementById('log');
          l.scrollTop = l.scrollHeight - l.clientHeight - px;
        }, px);
        const atEnd = () => f.evaluate(() => { const l = document.getElementById('log'); return l.scrollHeight - l.scrollTop - l.clientHeight < 1; });
        for (let i = 0; i < 5; i++) {
          await back(m.by);
          await sleep(700);
          if (!(await atEnd())) break;
          if (i === 4) log(`unpin: the page took the log back to its end each time it was moved ${m.by} px back`);
        }
        moved = m.by;
      } else if (m.how === 'past') {
        await toEnd(m.by);
        moved = -m.by;
      } else {
        log(`unpin: ${JSON.stringify(c.cut)} show cut; the log would have to move ${c.down} px down, with ${c.room} px of room and ${into} more into the fade and less than the page's end line of ${endAt}, or ${c.up} px past its end, at most ${past}; by the band: ${JSON.stringify(c.near)}`);
        return 0;
      }
      if (m.how !== 'back') await sleep(700);
      const after = await f.evaluate(pinCut);
      const jump = await f.evaluate(() => { const b = document.getElementById('toBottom'); return !!b && !b.hidden; }).catch(() => false);
      log(`unpin: moved the log ${moved > 0 ? `${moved} px down` : `${-moved} px past its end`} for ${JSON.stringify(c.cut)}${after.cut && after.cut.length ? `; still cut: ${JSON.stringify(after.cut)}` : ''}${jump ? '; the page shows its Jump to bottom button' : ''}`);
      return moved;
    };
    t.panelTo = async (to) => {
      const pb = await part('workbench.parts.panel');
      if (!pb || Math.abs(pb.height - to) < 4) return;
      const sash = await page.evaluate((edge) => {
        const b = [...document.querySelectorAll('.monaco-sash.horizontal')].map((e) => e.getBoundingClientRect()).find((r) => r.width > 200 && Math.abs(r.top + r.height / 2 - edge) < 6);
        return b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null;
      }, pb.y);
      if (!sash) return;
      await page.mouse.move(sash.x, sash.y);
      await sleep(200);
      await page.mouse.down();
      await page.mouse.move(sash.x, sash.y - (to - pb.height), { steps: 10 });
      await page.mouse.up();
      await sleep(600);
    };
    t.edgeClear = async (f, y, dir = 'up') => {
      const o = f && await box(f, 'body');
      if (!o) return y;
      const at = await f.evaluate(([y, dir]) => {
        const lines = [];
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const el = n.parentElement;
          if (!n.nodeValue.trim() || !el || !el.getClientRects().length) continue;
          const r = document.createRange();
          r.selectNodeContents(n);
          for (const b of r.getClientRects()) {
            if (b.height < 4 || b.width < 2 || b.bottom < y - 400 || b.top > y + 400 || b.bottom <= 0 || b.top >= innerHeight) continue;
            /* Only a line that shows: the page at the middle of its first letter is the line itself. */
            const hit = document.elementFromPoint(b.left + Math.min(3, b.width / 2), b.top + b.height / 2);
            if (hit && (hit === el || el.contains(hit) || hit.contains(el))) lines.push([b.top, b.bottom]);
          }
        }
        let edge = y;
        for (let i = 0; i < 20; i++) {
          const across = lines.filter(([top, bottom]) => top < edge - 0.5 && bottom > edge + 0.5);
          if (!across.length) break;
          edge = dir === 'up' ? Math.min(...across.map(([top]) => top)) - 4 : Math.max(...across.map(([, bottom]) => bottom)) + 4;
        }
        return edge;
      }, [y - o.y, dir]).catch(() => y - o.y);
      if (Math.abs(at - (y - o.y)) > 0.5) log(`edgeClear: moved an edge ${dir} by ${Math.round(Math.abs(at - (y - o.y)))} px off a line of text`);
      return o.y + at;
    };
    t.open = async (kind, n = 0) => {
      const id = (demo[kind] || [])[n];
      if (!id) throw new Error(`the pack has no ${kind} conversation ${n}`);
      await exec('agentTower.chat.openConversation', { id, fromList: true });
      const f = await until(async () => {
        const g = await chat(id);
        return g && await g.evaluate(() => document.querySelectorAll('#log .msg.user').length > 0).catch(() => false) ? g : null;
      }, 90000, 500);
      if (!f) log(`${kind} conversation ${n} did not open with its messages in 90 s`);
      await sleep(1500);
      return f || null;
    };
    /* Showing the list moves the focus, which closes a menu open in it, so a list already on screen is left as it is. */
    const shownList = async () => {
      for (const f of page.frames()) {
        try {
          if (!(await f.$('.sl-root .sl-new'))) continue;
          const el = await f.frameElement();
          if (await el.isVisible()) return f;
        } catch (_) { /* detached */ }
      }
      return null;
    };
    t.list = async () => {
      const f = await shownList();
      if (f) return f;
      await exec('workbench.view.extension.agentTowerSessions');
      return until(shownList, 30000, 300);
    };

    /* The window as every picture starts from: no secondary side bar, no panel, the side bar 460 px wide with the
       Conversations list, which lists the demo conversations. */
    await exec('workbench.action.closeAuxiliaryBar').catch(() => {});
    await exec('workbench.action.closePanel').catch(() => {});
    await t.list();
    await sleep(1500);
    await sideTo(page, 460);
    const listed = await frame(() => !!document.querySelector('.sl-root .sl-new') && document.querySelectorAll('.sl-row').length >= 3, 60000);
    if (!listed) log('the Conversations sidebar listed fewer than three conversations in 60 s');
    await t.away();

    for (const s of todo) {
      try {
        if (s.notices !== true) await t.quiet();
        await s.arrange(t);
        const clip = await s.area(t);
        if (opt.debug) {
          fs.mkdirSync(path.join(opt.out, 'debug'), { recursive: true });
          await page.screenshot({ path: path.join(opt.out, 'debug', `${s.name}.png`), animations: 'disabled' }).catch(() => {});
        }
        if (!clip) { log(`${s.name}: nothing to take`); failed++; } else {
          const c = { x: Math.max(0, Math.round(clip.x)), y: Math.max(0, Math.round(clip.y)), width: Math.round(clip.width), height: Math.round(clip.height) };
          const file = s.file && !opt.outGiven ? path.join(REPO, s.file) : path.join(opt.out, `${s.name}.png`);
          fs.mkdirSync(path.dirname(file), { recursive: true });
          await page.screenshot({ path: file, animations: 'disabled', clip: c });
          log('shot', s.name, `${c.width * SCALE}x${c.height * SCALE}`);
        }
      } catch (e) {
        failed++;
        log(`${s.name} failed: ${e && e.stack || e}`);
      } finally {
        if (typeof s.restore === 'function') await s.restore(t).catch((e) => log(`${s.name}: restore failed: ${e.message}`));
        await page.keyboard.press('Escape').catch(() => {});
        await t.quiet();
        await t.away();
      }
    }
  } finally {
    if (!(await finish())) process.exitCode = 1;
    untrap();
  }
  if (failed) { log(`${failed} of ${todo.length} pictures not taken`); process.exitCode = 1; }
}

if (require.main === module) main().catch((e) => { console.error(e && e.stack || e); process.exit(1); });

/* For the unit checks (test/parts/46r-readme-shots.js). */
module.exports = { endLine, unpinMove, fontWarning, PAGE_FONT, PAGE_FACES, demoProcess, stopDemo, leftReport, statStart, lockHolder, RUN_MARK, runPlan, loadShots,
  standInModels, STAND_IN_MODEL };
