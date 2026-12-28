// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * One VS Code window of the downloaded build, started with the profile that run.js created. Playwright drives the page
 * over the DevTools protocol, and helper/ reaches the vscode API (see helper/extension.js).
 * `dev` lists the development extensions to load besides the helper.
 *
 * The DevTools port is 0, so two runs on one machine do not collide; Chromium writes the port it took to
 * DevToolsActivePort in the user data folder. openWindow() opens another window of the same VS Code. kill() ends VS
 * Code and every process under it at once, without asking the window to close: VS Code runs in this process's process
 * group, so it is ended as a process tree (../chat/lib/run-deadline.js stopTree).
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { assertIsolated } = require('../../lib/real-home');
const { proxyFlags } = require('./proxy-flags');
const { stopTree } = require('../chat/lib/run-deadline');
const xd = require('./xdisplay');

const HELPER = path.join(__dirname, '..', 'helper');
const SECRETS = ['--use-inmemory-secretstorage', ...(process.platform === 'linux' ? ['--password-store=basic'] : [])];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* The flags @vscode/test-electron passes, plus secrets kept in memory: HOME is a temporary folder with no keychain or
   keyring. Workspace trust is left on only for a window that asks for it. With AGENT_TOWER_UI_PROXY_SERVER set, VS
   Code's own network goes through that proxy (proxy-flags.js). */
const FLAGS = ['--no-sandbox', '--disable-gpu-sandbox', '--disable-updates', '--skip-welcome', '--skip-release-notes', '--no-cached-data', ...SECRETS,
  ...proxyFlags(process.env)];

async function until(test, ms, every = 250) {
  const end = Date.now() + ms;
  for (;;) {
    let v;
    try { v = await test(); } catch (_) { v = false; }
    if (v || Date.now() > end) return v;
    await sleep(every);
  }
}

/* Calls `fn` every `ms` milliseconds until stop(), which resolves once the loop is out. The wait between two calls does
   not keep Node running, so a run that fails before it stops the loop still exits; stop() ends that wait at once, so a
   caller that awaits it after its last window closed, with nothing else left to wait on, is not ended by Node in the
   middle of its wait. A call that throws (the window is reloading or closed) is the same as one that found nothing. */
function every(fn, ms) {
  let on = true, wake = () => {};
  const loop = (async () => {
    while (on) {
      try { await fn(); } catch (_) { /* the window is reloading or closed */ }
      if (!on) break;
      await new Promise((resolve) => { wake = resolve; setTimeout(resolve, ms).unref(); });
    }
  })();
  return { stop: () => { on = false; wake(); return loop; } };
}

/* The window's pixels per CSS pixel: AGENT_TOWER_UI_SCALE when it is a positive number other than 1, the variable the
   chat window test reads too. */
const SCALE = Number(process.env.AGENT_TOWER_UI_SCALE) > 0 && Number(process.env.AGENT_TOWER_UI_SCALE) !== 1
  ? [`--force-device-scale-factor=${Number(process.env.AGENT_TOWER_UI_SCALE)}`] : [];

/* The screen, in CSS pixels, that a window of the test is laid out on: the one xvfb-run gives the window test on Linux
   (.github/workflows/vscode.yml). */
const SCREEN = { width: 1600, height: 1000 };
/* The pixels per CSS pixel of a window started with `args`: the last --force-device-scale-factor among them, else 1. */
function scaleOf(args) {
  let scale = 1;
  for (const a of args) {
    const m = /^--force-device-scale-factor=([\d.]+)$/.exec(String(a));
    if (m && Number(m[1]) > 0) scale = Number(m[1]);
  }
  return scale;
}
/* The screen in pixels that a window started with `args` is laid out on as many CSS pixels as SCREEN: SCREEN times the
   window's scale. */
function screenFor(args) {
  const scale = scaleOf(args);
  return { width: Math.round(SCREEN.width * scale), height: Math.round(SCREEN.height * scale) };
}
/* The program and arguments that start VS Code `exe` with `args` on `platform`. On Linux a window drawn at a scale other
   than 1, such as a look run's at twice the pixel density (ui.js), needs a screen screenFor(args) large, so that it is
   laid out on as many CSS pixels as a window at no scale is: VS Code fits the window to its screen's pixels, and on a
   screen of SCREEN a window at twice the density would have half as many CSS pixels each way. `shown` is the screen
   the run was given (xdisplay.js screenOf()): when it is that large or larger VS Code starts on it, as it does
   elsewhere and at no scale (readme-shots.js asks for a screen of 3200x2000 itself); otherwise, or when its size is
   not known, it gets a screen of its own under xvfb-run on display `free()`, a number no X server answers on. The
   windows opened after it take its display (openWindow()). */
function launch(exe, args, platform = process.platform, { shown = null, free = () => xd.freeDisplay() } = {}) {
  if (platform !== 'linux' || scaleOf(args) === 1) return [exe, args];
  const want = screenFor(args);
  if (shown && shown.width >= want.width && shown.height >= want.height) return [exe, args];
  const [prog, pre] = xd.xvfbRun(`${want.width}x${want.height}`, free());
  return [prog, [...pre, exe, ...args]];
}
/* What is wrong with the screen `got` ({ width, height } in pixels) of a window that was given a screen of its own of
   `want`: '' when they are the same size. */
function screenMismatch(want, got) {
  if (got && Math.round(got.width) === want.width && Math.round(got.height) === want.height) return '';
  return `VS Code's screen is ${got ? `${Math.round(got.width)}x${Math.round(got.height)}` : 'of no size it reports'} pixels, not the ${want.width}x${want.height} started for it: another X server answers on its display`;
}

/* `profile` comes from run.js as { exts, user, folder, control }; with `trust` the window's settings decide workspace
   trust. An `env` that leaves the home folder, or Claude Code's or Codex's folder, in the real home folder is refused
   before anything starts (test/lib/real-home.js). */
async function open({ exe, profile, env = process.env, playwright, log, dev = [], trust = false, args: more = [] }) {
  const childEnv = { ...env, AGENT_TOWER_UI_CONTROL: profile.control };
  assertIsolated(childEnv);
  fs.mkdirSync(profile.control, { recursive: true });
  for (const n of fs.readdirSync(profile.control)) if (/^host-\d+\.json$/.test(n)) fs.rmSync(path.join(profile.control, n), { force: true });
  const portFile = path.join(profile.user, 'DevToolsActivePort');
  fs.rmSync(portFile, { force: true });
  const args = [profile.folder, ...FLAGS, ...(trust ? [] : ['--disable-workspace-trust']), `--extensions-dir=${profile.exts}`, `--user-data-dir=${profile.user}`,
    `--extensionDevelopmentPath=${HELPER}`, ...dev.map((d) => `--extensionDevelopmentPath=${d}`), '--remote-debugging-port=0', ...SCALE, ...more];
  const [prog, argv] = launch(exe, args, process.platform, { shown: process.platform === 'linux' ? xd.screenOf(childEnv.DISPLAY) : null });
  const own = prog === 'xvfb-run';
  const proc = spawn(prog, argv, { env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] });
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
  /* A screen of its own is the size it was started at, or the run stops here rather than lay its pictures out on
     another screen. */
  if (own) {
    const got = await page.evaluate(() => ({ width: screen.width * devicePixelRatio, height: screen.height * devicePixelRatio })).catch(() => null);
    const wrong = screenMismatch(screenFor(args), got);
    if (wrong) { await stopTree(proc.pid).catch(() => {}); throw new Error(`${wrong}; see ${log}`); }
  }

  const { call, hostUp } = channel(profile.control);
  /* Quits through VS Code first, which saves the profile's state as a normal exit does, and sends a signal only if
     that does not end it. */
  const close = async () => {
    try { await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.quit"), 100); return true;', undefined, 10000); } catch (_) { /* gone */ }
    await until(() => exited !== null, 20000);
    try { await browser.close(); } catch (_) { /* gone */ }
    if (exited === null) { try { proc.kill('SIGTERM'); } catch (_) { /* gone */ } }
    await until(() => exited !== null, 15000);
    if (exited === null) { try { proc.kill('SIGKILL'); } catch (_) { /* gone */ } }
    await until(() => exited !== null, 5000);
    out.end();
  };
  /*
   * Another window of this VS Code, named `name` (letters, digits and dashes), on `folder`, by default the first
   * window's: the same user data and extensions, as a user's second window. VS Code reloads the window of an extension
   * development path it has already rather than open another, so the window loads its own copy of the helper
   * (helper/control.json names its control folder) and has its own call(). When another window of the run already has
   * the folder open, this one opens it through its own workspace file, <control>/../<name>.code-workspace. Resolves
   * with { name, page, call, hostUp, close, folder, workspace }; close() closes that window alone.
   */
  const taken = new Set([path.resolve(profile.folder)]);
  const openWindow = async ({ name, folder = profile.folder, ms = 90000 } = {}) => {
    if (!/^[A-Za-z0-9-]+$/.test(String(name || ''))) throw new Error(`openWindow: name ${JSON.stringify(name)} must be letters, digits and dashes only`);
    const base = path.dirname(profile.control);
    const control = path.join(base, `ctl-${name}`), helper = path.join(base, `helper-${name}`);
    fs.mkdirSync(control, { recursive: true });
    fs.mkdirSync(helper, { recursive: true });
    for (const f of ['extension.js', 'package.json']) fs.copyFileSync(path.join(HELPER, f), path.join(helper, f));
    fs.writeFileSync(path.join(helper, 'control.json'), JSON.stringify({ control }));
    let target = path.resolve(folder), file = '';
    if (taken.has(target)) {
      file = path.join(base, `${name}.code-workspace`);
      fs.writeFileSync(file, JSON.stringify({ folders: [{ path: target }], settings: {} }, null, 2));
      target = file;
    } else taken.add(target);
    /* The display the first window draws on: xvfb-run gave it to that VS Code alone, and the process that hands the
       arguments over to it does not start without one. */
    const shown = await call('return { DISPLAY: process.env.DISPLAY || "", XAUTHORITY: process.env.XAUTHORITY || "", WAYLAND_DISPLAY: process.env.WAYLAND_DISPLAY || "" };').catch(() => ({}));
    const display = Object.fromEntries(Object.entries(shown || {}).filter(([, v]) => v));
    const had = new Set(browser.contexts().flatMap((c) => c.pages()));
    const argv = [target, '--new-window', ...FLAGS, ...(trust ? [] : ['--disable-workspace-trust']), `--extensions-dir=${profile.exts}`, `--user-data-dir=${profile.user}`,
      `--extensionDevelopmentPath=${helper}`, ...dev.map((d) => `--extensionDevelopmentPath=${d}`), ...SCALE, ...more];
    const two = spawn(exe, argv, { env: { ...childEnv, ...display, AGENT_TOWER_UI_CONTROL: control }, stdio: 'ignore', detached: process.platform !== 'win32' });
    two.on('error', () => {});
    two.unref();
    const pg = await until(() => browser.contexts().flatMap((c) => c.pages()).find((x) => !had.has(x) && !x.isClosed() && /workbench\.html/.test(x.url())), ms);
    if (!pg) throw new Error(`openWindow ${name}: no new workbench page in ${ms / 1000} s`);
    await pg.waitForSelector('.monaco-workbench', { timeout: 90000 });
    const ch = channel(control);
    await ch.hostUp(0);
    const closeIt = async () => {
      await ch.call('setTimeout(() => vscode.commands.executeCommand("workbench.action.closeWindow"), 200); return true;').catch(() => {});
      await until(() => pg.isClosed(), 20000);
      if (!file) taken.delete(path.resolve(folder));
    };
    return { name, page: pg, ...ch, close: closeIt, folder: path.resolve(folder), workspace: file };
  };
  const kill = async () => { const pids = await stopTree(proc.pid); if (!out.writableEnded) out.end(); return pids; };
  return { browser, page, call, hostUp, close, kill, openWindow, proc };
}

/* call(body, arg, ms) and hostUp(after) through the helper's control folder `control` (helper/extension.js): call runs
   `body` in the extension host as an async function of (vscode, require, arg); hostUp resolves with the newest
   host-<pid>.json written after `after`. */
let nextRequest = 0;
function channel(control) {
  const hosts = () => fs.readdirSync(control).filter((n) => /^host-\d+\.json$/.test(n))
    .map((n) => JSON.parse(fs.readFileSync(path.join(control, n), 'utf8')));
  const hostUp = async (after = 0) => {
    const h = await until(() => hosts().filter((x) => x.at > after).sort((a, b) => b.at - a.at)[0], 120000);
    if (!h) throw new Error('the helper extension did not start in the extension host in 120 s');
    return h;
  };
  const call = async (body, arg, ms = 60000) => {
    const id = `r${process.pid}-${++nextRequest}`;
    const tmp = path.join(control, `.${id}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify({ body, arg }));
    fs.renameSync(tmp, path.join(control, `${id}.req.json`));
    const res = path.join(control, `${id}.res.json`);
    const got = await until(() => fs.existsSync(res), ms, 100);
    if (!got) throw new Error(`no answer from the extension host in ${ms / 1000} s to: ${body.slice(0, 120)}`);
    const r = JSON.parse(fs.readFileSync(res, 'utf8'));
    fs.rmSync(res, { force: true });
    if (!r.ok) throw new Error(`in the extension host: ${r.error}`);
    return r.value;
  };
  return { call, hostUp };
}

module.exports = { open, until, sleep, every, launch, scaleOf, screenFor, screenMismatch, SCREEN, SECRETS, FLAGS };
