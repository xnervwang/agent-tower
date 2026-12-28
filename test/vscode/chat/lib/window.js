// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * One VS Code window for test/vscode/chat/run.js, under xvfb-run on Linux: started with its own user data and
 * extensions folders, driven through Playwright over the DevTools protocol to read and click what is drawn, and through
 * helper/ to call the vscode API. The DevTools port is 0, so two runs on one machine do not collide; Chromium writes
 * the port it took to DevToolsActivePort in the user data folder. On Linux and macOS the process started for the window
 * (xvfb-run, when it is used) leads a process group of its own, which close() ends as a whole; on Windows close() ends
 * the window's process tree. kill() ends them at once, without asking the window to close.
 *
 * openWindow() opens another window in the same VS Code: the same user data and extensions, so the same global state
 * and the same installed Agent Tower, as in a user's second window. VS Code reloads the window of an extension
 * development path it already has rather than open another, so each such window loads its own copy of the helper
 * (helper/control.json names that copy's control folder), and through it its own call(). VS Code does not open a folder
 * or workspace that a window has open already, so a window on the first window's folder opens it through a workspace
 * file of its own that lists just that folder. Each window's control folder has a window.json naming the folder or
 * workspace file the window was opened on: a window that an extension opens from it loads the same copy of the helper,
 * which on another folder leaves that control folder's requests alone (helper/extension.js forThisWindow).
 */
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { assertIsolated } = require('../../../lib/real-home');
const { proxyFlags } = require('../../lib/proxy-flags');
const { holdFrames } = require('./shot-place');
const xd = require('../../lib/xdisplay');

const HELPER = path.join(__dirname, '..', 'helper');
/* For the body of a call(): Agent Tower active, with the chat pages' test handle in `api` (its members in api.test).
   Agent Tower's exports carry it as `chat` while AGENT_TOWER_CHAT_TEST_CONTROL is set (extension.js). */
const CHAT = 'const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ex = e.isActive ? e.exports : await e.activate();'
  + ' const api = ex && ex.chat;'
  + ' if (!api) throw new Error("Agent Tower\'s exports have no chat test handle: is AGENT_TOWER_CHAT_TEST_CONTROL set in the window?");';
/* For the body of a call(): a new conversation in the chat sidebar, made whatever the sidebar shows (chat/index.js
   api.test.newInSidebar), as New Conversation in the Sidebar made one before it kept the sidebar's own page for a new
   conversation; resolves to its id, or ''. For the steps that need a conversation of their own there. */
const NEW_IN_SIDEBAR = `${CHAT} return api.test.newInSidebar();`;
/* With AGENT_TOWER_UI_PROXY_SERVER set, VS Code's own network goes through that proxy (../../lib/proxy-flags.js). */
const FLAGS = ['--no-sandbox', '--disable-gpu-sandbox', '--disable-updates', '--skip-welcome', '--skip-release-notes',
  '--disable-workspace-trust', '--use-inmemory-secretstorage', ...(process.platform === 'linux' ? ['--password-store=basic'] : []),
  ...proxyFlags(process.env)];
const WINDOWS = process.platform === 'win32';
/* How long close() waits for Playwright to close the browser before it ends the window's processes. */
const BROWSER_CLOSE_MS = 20000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(test, ms, every = 250) {
  const end = Date.now() + ms;
  for (;;) {
    let v;
    try { v = await test(); } catch (_) { v = false; }
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}

/* `exe` VS Code's executable; `profile` { exts, user, folder, control }; `env` the window's environment; `trust` leaves
   Workspace Trust on, which the user settings then decide; `scale` the window's pixels per CSS pixel, with the screen
   of `size` CSS pixels made that much larger under xvfb-run. AGENT_TOWER_UI_SCALE sets it for every window of a run
   that does not pass one, so a Linux run can draw at another system's ratio (0.6944 for a window that maps 1.44 CSS
   pixels to a screen pixel, as a zoomed-out macOS window does). An `env` that leaves the home folder, or Claude
   Code's or Codex's folder, in the real home folder is refused before anything starts (test/lib/real-home.js). */
const SCALE = Number(process.env.AGENT_TOWER_UI_SCALE) > 0 ? Number(process.env.AGENT_TOWER_UI_SCALE) : 1;
async function open({ exe, profile, env = process.env, playwright, log, size = '1600x1000', trust = false, scale = SCALE }) {
  const childEnv = { ...env, AGENT_TOWER_CHAT_UI_CONTROL: profile.control };
  assertIsolated(childEnv);
  fs.mkdirSync(profile.control, { recursive: true });
  fs.writeFileSync(path.join(profile.control, 'window.json'), JSON.stringify({ folder: path.resolve(profile.folder) }));
  const portFile = path.join(profile.user, 'DevToolsActivePort');
  fs.rmSync(portFile, { force: true });
  const args = [profile.folder, ...FLAGS.filter((f) => !trust || f !== '--disable-workspace-trust'), `--extensions-dir=${profile.exts}`, `--user-data-dir=${profile.user}`,
    `--extensionDevelopmentPath=${HELPER}`, '--remote-debugging-port=0', ...(scale !== 1 ? [`--force-device-scale-factor=${scale}`] : [])];
  const screen = size.split('x').map((n) => Math.round(Number(n) * scale)).join('x');
  /* A screen of its own on a display number no X server answers on (../../lib/xdisplay.js): xvfb-run -a can take a
     number an old server still answers on, whose screen is of another size. */
  const own = process.platform === 'linux' && !env.DISPLAY ? xd.xvfbRun(screen, xd.freeDisplay()) : null;
  const [prog, argv] = own ? [own[0], [...own[1], exe, ...args]] : [exe, args];
  const proc = spawn(prog, argv, { env: childEnv, stdio: ['ignore', 'pipe', 'pipe'], detached: !WINDOWS });
  const out = fs.createWriteStream(log);
  proc.stdout.pipe(out);
  proc.stderr.pipe(out);
  let exited = null;
  proc.on('exit', (code, signal) => { exited = code === null ? signal : code; });

  const port = await until(() => {
    if (exited !== null) throw new Error(`VS Code exited (${exited}) before it opened a DevTools port; see ${log}`);
    const text = fs.existsSync(portFile) ? fs.readFileSync(portFile, 'utf8') : '';
    return /^\d+/.test(text) ? Number(text.split('\n')[0]) : 0;
  }, 90000);
  if (!port) throw new Error(`VS Code wrote no DevToolsActivePort in 90 s; see ${log}`);
  const browser = await playwright.chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const workbench = () => browser.contexts().flatMap((c) => c.pages()).find((p) => /workbench\.html/.test(p.url()));
  const page = await until(workbench, 60000);
  if (!page) throw new Error('no workbench page among the DevTools targets');
  await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
  /* Nothing a step does scrolls VS Code's holders of the webviews, in this page or any loaded after (shot-place.js
     holdFrames). */
  await holdFrames(page);

  const { call, callNext, hostUp } = channel(profile.control);
  const reload = async () => {
    const before = Date.now();
    await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
    await sleep(2000);
    await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
    return hostUp(before);
  };
  const stop = (signal) => {
    if (WINDOWS) spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true });
    else { try { process.kill(-proc.pid, signal); } catch (_) { /* gone */ } }
  };
  /* One more window in this VS Code, opened as `code <folder>` in a terminal opens it: a second process with the same
     arguments hands them to the running one and exits. On macOS VS Code goes on running with no window once its last
     window closes, and this is how a window comes back. Resolves with the new window's workbench page. */
  const another = async (ms = 90000) => {
    const had = new Set(browser.contexts().flatMap((c) => c.pages()));
    const two = spawn(exe, args, { env: childEnv, stdio: 'ignore', detached: !WINDOWS });
    two.on('error', () => {});
    two.unref();
    const next = await until(() => browser.contexts().flatMap((c) => c.pages()).find((x) => !had.has(x) && !x.isClosed() && /workbench\.html/.test(x.url())), ms);
    if (!next) throw new Error(`no new workbench page in ${ms / 1000} s after a second VS Code process was started`);
    await next.waitForSelector('.monaco-workbench', { timeout: 90000 });
    return next;
  };
  /* A window that does not close, such as one a modal dialog holds open, can leave browser.close() waiting without end:
     after BROWSER_CLOSE_MS the window's processes are ended all the same. */
  const close = async () => {
    let timer = null;
    await Promise.race([browser.close().catch(() => {}), new Promise((r) => { timer = setTimeout(r, BROWSER_CLOSE_MS); })]);
    clearTimeout(timer);
    stop('SIGTERM');
    await until(() => exited !== null, 10000);
    if (exited === null) stop('SIGKILL');
    if (!out.writableEnded) out.end();
  };
  /* Ends the window's processes at once, without asking it to close (test/vscode/chat/lib/run-deadline.js stopRun). */
  const kill = () => { stop('SIGKILL'); if (!out.writableEnded) out.end(); };
  /*
   * Another window of this VS Code, named `name` (letters, digits and dashes), on `folder`, by default the first
   * window's. When another window of the run already has the folder open, this one opens it through its own workspace
   * file, <control>/../<name>.code-workspace, with that one folder in it; with `workspace` false, a window on that
   * folder fails. Resolves with { name, page, call, callNext, hostUp, reload, close, folder, workspace }, its own
   * handles; close() closes that window alone.
   */
  const taken = new Set([path.resolve(profile.folder)]);
  const openWindow = async ({ name, folder = profile.folder, workspace = true, ms = 90000 } = {}) => {
    if (!/^[A-Za-z0-9-]+$/.test(String(name || ''))) throw new Error(`openWindow: name ${JSON.stringify(name)} must be letters, digits and dashes only`);
    const base = path.dirname(profile.control);
    const control = path.join(base, `ctl-${name}`);
    const helper = path.join(base, `helper-${name}`);
    fs.mkdirSync(control, { recursive: true });
    fs.mkdirSync(helper, { recursive: true });
    for (const f of ['extension.js', 'package.json']) fs.copyFileSync(path.join(HELPER, f), path.join(helper, f));
    fs.writeFileSync(path.join(helper, 'control.json'), JSON.stringify({ control }));
    let target = path.resolve(folder), file = '';
    if (taken.has(target)) {
      if (!workspace) throw new Error(`openWindow: ${target} is open in another window of this run`);
      file = path.join(base, `${name}.code-workspace`);
      fs.writeFileSync(file, JSON.stringify({ folders: [{ path: target }], settings: {} }, null, 2));
      target = file;
    } else taken.add(target);
    fs.writeFileSync(path.join(control, 'window.json'), JSON.stringify(file ? { workspace: file } : { folder: target }));
    /* The display the first window draws on: xvfb-run gave it to that VS Code alone, and the process that hands the
       arguments over to it does not start without one. */
    const shown = await call('return { DISPLAY: process.env.DISPLAY || "", XAUTHORITY: process.env.XAUTHORITY || "", WAYLAND_DISPLAY: process.env.WAYLAND_DISPLAY || "" };').catch(() => ({}));
    const display = Object.fromEntries(Object.entries(shown || {}).filter(([, v]) => v));
    const had = new Set(browser.contexts().flatMap((c) => c.pages()));
    const argv = [target, '--new-window', ...FLAGS.filter((f) => !trust || f !== '--disable-workspace-trust'), `--extensions-dir=${profile.exts}`,
      `--user-data-dir=${profile.user}`, `--extensionDevelopmentPath=${helper}`, ...(scale !== 1 ? [`--force-device-scale-factor=${scale}`] : [])];
    const more = spawn(exe, argv, { env: { ...childEnv, ...display, AGENT_TOWER_CHAT_UI_CONTROL: control }, stdio: 'ignore', detached: !WINDOWS });
    more.on('error', () => {});
    more.unref();
    const pg = await until(() => browser.contexts().flatMap((c) => c.pages()).find((x) => !had.has(x) && !x.isClosed() && /workbench\.html/.test(x.url())), ms);
    if (!pg) throw new Error(`openWindow ${name}: no new workbench page in ${ms / 1000} s`);
    await pg.waitForSelector('.monaco-workbench', { timeout: 90000 });
    const ch = channel(control);
    await ch.hostUp(0);
    const reloadIt = async () => {
      const before = Date.now();
      await ch.call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
      await sleep(2000);
      await pg.waitForSelector('.monaco-workbench', { timeout: 90000 });
      return ch.hostUp(before);
    };
    const closeIt = async () => {
      await ch.call('setTimeout(() => vscode.commands.executeCommand("workbench.action.closeWindow"), 200); return true;').catch(() => {});
      await until(() => pg.isClosed(), 20000);
      if (!file) taken.delete(path.resolve(folder));
    };
    return { name, page: pg, ...ch, reload: reloadIt, close: closeIt, folder: path.resolve(folder), workspace: file };
  };
  return { browser, page, call, callNext, reload, hostUp, close, kill, another, openWindow, proc };
}

/*
 * The calls into the extension host through the helper's control folder `control` (helper/extension.js): call(body,
 * arg, ms) runs `body` there as an async function of (vscode, require, arg) and resolves with its result; callNext(body,
 * arg) leaves it for the next extension host to run as it activates and returns a function of `ms` that resolves with
 * its result; hostUp(after) resolves with the newest host-<pid>.json written after `after`.
 */
let nextRequest = 0;
function channel(control) {
  const hosts = () => fs.readdirSync(control).filter((n) => /^host-\d+\.json$/.test(n))
    .map((n) => JSON.parse(fs.readFileSync(path.join(control, n), 'utf8')));
  const hostUp = async (after = 0) => {
    const h = await until(() => hosts().filter((x) => x.at > after).sort((a, b) => b.at - a.at)[0], 120000);
    if (!h) throw new Error('the helper extension did not start in the extension host in 120 s');
    return h;
  };
  const answer = async (id, body, ms, what) => {
    const res = path.join(control, `${id}.res.json`);
    const got = await until(() => fs.existsSync(res), ms, 100);
    if (!got) throw new Error(`no answer from the ${what} in ${ms / 1000} s to: ${body.slice(0, 120)}`);
    const r = JSON.parse(fs.readFileSync(res, 'utf8'));
    fs.rmSync(res, { force: true });
    if (!r.ok) throw new Error(`in the extension host: ${r.error}`);
    return r.value;
  };
  const leave = (id, kind, body, arg) => {
    const tmp = path.join(control, `.${id}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify({ body, arg }));
    fs.renameSync(tmp, path.join(control, `${id}.${kind}.json`));
  };
  const call = async (body, arg, ms = 60000) => {
    const id = `r${process.pid}-${++nextRequest}`;
    leave(id, 'req', body, arg);
    return answer(id, body, ms, 'extension host');
  };
  const callNext = (body, arg) => {
    const id = `n${process.pid}-${++nextRequest}`;
    leave(id, 'next', body, arg);
    return (ms = 120000) => answer(id, body, ms, 'next extension host');
  };
  return { call, callNext, hostUp };
}

/* Whether frame `f` is, or lies in, a page a webview has been given but does not show yet. A webview's own page
   (VS Code's webview/browser/pre/index.html) writes each page it is given into a new frame of its own with the id
   'pending-frame', hidden, beside the frame of the page it shows, whose id is 'active-frame'; on the new page's load
   event, or 200 ms after it is written, that frame takes the id 'active-frame' and is shown, and the one before is
   removed. A page that stays in the pending frame gets none of the extension's messages, and once the extension builds
   it again in another frame that one is removed, so a step must not act on it. Frames outside a webview are not. */
async function pendingFrame(f) {
  let inner = f;
  while (inner.parentFrame() && inner.parentFrame().parentFrame() && inner.parentFrame().parentFrame().parentFrame()) inner = inner.parentFrame();
  if (!inner.parentFrame() || !inner.parentFrame().parentFrame()) return false;
  const el = await inner.frameElement();
  return (await el.getAttribute('id')) === 'pending-frame';
}

/* Finds the webview frame on screen whose page has `selector`. A hidden tab's page stays loaded, so the first frame
   with `selector` may be one the user cannot see. When the editor area shows more than one such page, as chat tabs in
   two editor groups do, the one in the active group is taken; otherwise the first one on screen. With `conversation`,
   only the chat page of that conversation (its body's data-conversation) counts: after a reload the pages of two
   groups load in no set order, and the first one on screen may be the other group's while the one wanted still loads.
   A page its webview has not shown yet (pendingFrame) does not count: with only such a page, this waits until the
   webview shows it or the page is built again in its place. */
async function frameWith(page, selector, ms = 30000, conversation = '') {
  const own = conversation ? `body[data-conversation=${JSON.stringify(String(conversation))}]` : '';
  const placed = async (f) => {
    let top = f;
    while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
    const el = top.parentFrame() ? await top.frameElement() : null;
    if (!el) return { shown: true, box: null };
    return { shown: await el.isVisible(), box: await el.boundingBox() };
  };
  const boxOf = (css) => page.locator(css).first().boundingBox().catch(() => null);
  const holds = (outer, b) => !!outer && !!b && b.x + b.width / 2 >= outer.x && b.x + b.width / 2 <= outer.x + outer.width
    && b.y + b.height / 2 >= outer.y && b.y + b.height / 2 <= outer.y + outer.height;
  return until(async () => {
    const found = [];
    for (const f of page.frames()) {
      try {
        if (!(await f.$(selector))) continue;
        if (own && !(await f.$(own))) continue;
        if (await pendingFrame(f)) continue;
        const p = await placed(f);
        if (p.shown) found.push({ f, box: p.box });
      } catch (_) { /* detached */ }
    }
    if (found.length < 2) return found.length ? found[0].f : null;
    const editor = await boxOf('#workbench\\.parts\\.editor');
    const inEditor = found.filter((x) => holds(editor, x.box));
    if (inEditor.length < 2) return found[0].f;
    const active = await boxOf('#workbench\\.parts\\.editor .editor-group-container.active');
    return (inEditor.find((x) => holds(active, x.box)) || found[0]).f;
  }, ms, 300);
}

/* Reads the model picker of the chat page in frame `f`: its two actions and the model ids of each group. The list
   is drawn whether or not the picker is open. */
function modelChoices(f) {
  return f.evaluate(() => ({
    actions: [...document.querySelectorAll('#modelMenu .model-action')].map((r) => [r.dataset.action, r.querySelector('.menu-name').textContent]),
    groups: [...document.querySelectorAll('#modelMenu .model-group')].map((g) => ({ label: g.dataset.label, ids: [...g.querySelectorAll('[data-model-id]')].map((r) => r.dataset.modelId) })),
  }));
}

/* Picks `id` in the model picker of frame `f`, or the action 'connect' or 'reload': opens the picker from the pill,
   unfolds the model's row if its geographies are folded, and clicks the model. */
async function pickModel(f, id) {
  if (await f.evaluate(() => document.getElementById('modelMenu').hidden)) await f.click('#model');
  const sel = id === 'connect' || id === 'reload' ? `#modelMenu [data-action="${id}"]` : `#modelMenu [data-model-id="${id}"]`;
  await f.waitForSelector(sel, { state: 'attached', timeout: 10000 });
  if (!(await f.isVisible(sel))) {
    const family = await f.evaluate((s) => { const box = document.querySelector(s).closest('.model-family'); return box ? box.dataset.key : ''; }, sel);
    if (family) await f.click(`#modelMenu .model-row[data-family="${family}"]`);
  }
  await f.click(sel);
}

/*
 * The steps' ways of changing a setting and running a command, for `call` of a window, written as test/vscode/ui.js
 * writes them so that test/parts/77-ui-features.js finds them in the steps' source:
 *   setting('<section.name>', value)   sets it in the user settings; undefined removes it
 *   exec('<command>', ...args)         runs a command through the API
 *   viaUi('<command>', act)            does `act`, something done in the window that runs that command
 * A command a step runs with executeCommand("<command>") in the body it gives call() counts as exec.
 */
function helpers(call) {
  const setting = (key, value) => call(`const i = arg[0].indexOf('.');
    await vscode.workspace.getConfiguration(arg[0].slice(0, i)).update(arg[0].slice(i + 1), arg[1] === null ? undefined : arg[1], vscode.ConfigurationTarget.Global);
    return true;`, [key, value === undefined ? null : value]);
  const exec = (command, ...a) => call(`return vscode.commands.executeCommand(${JSON.stringify(command)}, ...arg);`, a);
  const viaUi = async (command, act) => { console.log(`  ui    ${command}`); return act(); };
  return { setting, exec, viaUi };
}

/* A request's diff opens beside the conversation (openDiff in chat/src/ui/chat-panel.js), and VS Code draws an
   editor's title bar buttons only in the active group while workbench.editor.alwaysShowEditorActions is off, as it is
   by default. This makes the diff's group the active one, as a click into the diff would; false when no diff is open. */
const GROUP_FOCUS = ['First', 'Second', 'Third', 'Fourth'].map((n) => `workbench.action.focus${n}EditorGroup`);
async function focusDiffGroup(call) {
  const column = await until(() => call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => /proposed change/.test(x.label)); return t ? t.group.viewColumn : null;'), 15000);
  if (!column || !GROUP_FOCUS[column - 1]) return false;
  await call(`await vscode.commands.executeCommand(${JSON.stringify(GROUP_FOCUS[column - 1])}); return true;`).catch(() => {});
  return true;
}

/* The steps are written for the window VS Code opens on Linux, 1440 by 900 CSS pixels, its size for a new window on
   any screen there. fitZoom(width, height) is the zoom level, 0 or below, that brings a window of that many CSS pixels
   nearest to that size, each level down showing 1.2 times as many: 0 for a window of 1440 by 900 or larger, -2 for the
   1024 by 677 a macOS runner gives VS Code. */
const FIT = [1440, 900];
function fitZoom(width, height) {
  const short = Math.max(FIT[0] / width, FIT[1] / height);
  if (!(short > 1) || !Number.isFinite(short)) return 0;
  return -Math.round(Math.log(short) / Math.log(1.2)) || 0;
}

module.exports = { NEW_IN_SIDEBAR, open, until, sleep, frameWith, pendingFrame, modelChoices, pickModel, helpers, focusDiffGroup, fitZoom, CHAT, FLAGS };
