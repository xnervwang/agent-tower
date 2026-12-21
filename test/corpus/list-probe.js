// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How long Agent Tower takes to list a corpus (test/corpus/generate.js), for choosing the corpus's default size: the
 * smallest that makes the session list say "<agent> did not list its conversations in time" (src/session-list.js, a
 * page of the list not answered within PAGE_MS).
 *
 *   node test/corpus/list-probe.js --corpus <dir> --out <dir> [--vsix <file>] [--vscode <exe>] [--watch <s>] [--background] [--load <n>]
 *                                  [--cold] [--window-first] [--windows <n>] [--restart-host <s>]
 *                                  [--cold-every <s>]
 *
 * First the Claude Code engine lists the corpus's first folder in a Node process of its own, the way the window's
 * engine does, twice in a row. Then one VS Code window (test/vscode/chat/lib/window.js) opens that folder with the
 * corpus as its home, Agent Tower installed from --vsix (or packed with build/pack.sh), and shows the session list; for
 * --watch seconds (default 150) it notes every 500 ms the rows of each agent and the list's warning lines. --background
 * turns agentTower.chat.runInBackground on, so that the engines run in the conversation host as they do by default;
 * without it they run in the window, as in the window tests. --load <n> keeps n busy programs running while the window
 * is up. With CI=true and no --vscode, the VS Code release VSCODE_VERSION names is downloaded with
 * @vscode/test-electron, found through NODE_PATH like playwright-core. --engine-only stops after the engine's listing.
 * --windows <n> opens n - 1 more windows of the same VS Code first (window.js openWindow), each on another folder of the
 * corpus (its second folder, then the folders conversations start in that no window opens), and then has every window
 * show the list at once, as when VS Code starts again with windows open; each window's rows and warning lines are noted
 * as the first window's are, in probe.json windows.
 * --restart-host <s> restarts the background host (agentTower.chat.restartBackgroundHost) s seconds after the lists
 * were shown, so that the new host, as one that has just started, is asked for every window's list at once
 * (probe.json restartedAt).
 * --cold-every <s> drops the corpus from the file cache again every s seconds while watching, as on a machine whose
 * memory holds only part of the transcripts (probe.json evictedWhileWatching). Each window's `lag` in probe.json is how
 * late its extension host's event loop came round at most, and each time it was 500 ms or more late ([t, ms]).
 *
 * A corpus just made is in the system's file cache, and listing it from there takes a fraction of the time a listing
 * from the disk takes, as on a machine whose transcripts outgrow its memory. --cold (Linux, python3) writes the
 * corpus's files out and drops them from the cache before each listing (evict.js, which needs no root). --window-first
 * lists in the window before the engine's own listing, which would otherwise have read the files into the cache for it.
 *
 * <out>/probe.json: { corpus, engine: { firstMs, secondMs, rows }, window: { warnings: [{ text, firstAt, lastAt }],
 * firstRowAt, settledAt, rows: { <source>: n }, samples: [[t, rows, warnings]] }, codexNet: { path, refused } }, times
 * in ms from when the view was asked for; <out>/list.png, the list at the end; and the window's logs in
 * <out>/vscode-logs. The codex on PATH, which Agent Tower uses to list the corpus's Codex conversations, runs through
 * the guard (test/vscode/lib/codex-net-guard.js) with a model provider on this machine that the corpus's
 * .codex/config.toml points at; codexNet.refused lists the requests the guard refused; the probe fails if there are
 * any.
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const codexNetGuard = require(path.join(ROOT, 'test', 'vscode', 'lib', 'codex-net-guard.js'));
const VSCODE_VERSION = process.env.AGENT_TOWER_CHAT_VSCODE_VERSION || '1.147.0';
const args = process.argv.slice(2);
const flag = (name, d = '') => { const i = args.indexOf(name); if (i < 0) return d; const v = args[i + 1] || ''; args.splice(i, 2); return v; };
const has = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
const CORPUS = path.resolve(flag('--corpus'));
const OUT = path.resolve(flag('--out', path.join(os.tmpdir(), `corpus-probe-${Date.now()}`)));
const VSIX = flag('--vsix');
const EXE = flag('--vscode');
const WATCH = Number(flag('--watch', '150')) * 1000;
const BACKGROUND = has('--background');
const ENGINE_ONLY = has('--engine-only');
const LOAD = Math.max(0, Number(flag('--load', '0')) || 0);
const COLD = has('--cold');
const WINDOW_FIRST = has('--window-first');
const WINDOW_COUNT = Math.max(1, Number(flag('--windows', '1')) || 1);
const RESTART_AT = Math.max(0, Number(flag('--restart-host', '0')) || 0) * 1000;
const COLD_EVERY = Math.max(0, Number(flag('--cold-every', '0')) || 0) * 1000;

/* Drops the corpus's files from the system's file cache. */
const evictCorpus = (dir) => require('./evict').evict(dir);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* Lists `folder` with the Claude Code engine in a process of its own; returns { firstMs, secondMs, rows }. */
function engineListing(folder) {
  const code = `
    const path = require('path');
    const { createEngine } = require(${JSON.stringify(path.join(ROOT, 'src', 'engines', 'claude', 'index.js'))});
    const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(process.argv[1], '.claude') };
    const engine = createEngine({ env, storageDir: path.join(process.argv[2], 'engine-storage'), channels: () => [{ name: 'Default', program: process.execPath, args: [], env: {} }], log: () => {} });
    (async () => {
      let t = Date.now(); const a = await engine.listSessions({ folders: [process.argv[3]] }); const firstMs = Date.now() - t;
      t = Date.now(); await engine.listSessions({ folders: [process.argv[3]] }); const secondMs = Date.now() - t;
      console.log(JSON.stringify({ firstMs, secondMs, rows: a.length, background: a.filter((r) => r.kind === 'background').length }));
      process.exit(0);
    })();`;
  const r = cp.spawnSync(process.execPath, ['-e', code, CORPUS, OUT, folder], { encoding: 'utf8', timeout: 600000, env: { ...process.env, HOME: CORPUS } });
  try { return JSON.parse(r.stdout.trim().split('\n').pop()); } catch (_) { return { error: `${r.stderr || r.stdout}`.slice(0, 2000) }; }
}

function cliOf(exe) {
  const cli = path.join(path.dirname(exe), 'bin', 'code');
  return (argv, env) => { const r = cp.spawnSync(cli, argv, { env, encoding: 'utf8', maxBuffer: 64 << 20 }); return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}`.trim() }; };
}

async function main() {
  if (!CORPUS || !fs.existsSync(path.join(CORPUS, 'manifest.json'))) throw new Error('--corpus <dir> must name a folder test/corpus/generate.js made');
  fs.mkdirSync(OUT, { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(CORPUS, 'manifest.json'), 'utf8'));
  const folder = m.folders[0];
  const result = { corpus: { dir: CORPUS, claude: m.agents.claude.conversations, codex: m.agents.codex.conversations, opencode: m.agents.opencode.conversations,
    bytes: m.agents.claude.bytes + m.agents.codex.bytes + m.agents.opencode.bytes, seconds: m.seconds }, background: BACKGROUND };
  result.cold = COLD;
  result.evicted = [];
  const engineNow = () => {
    if (COLD) result.evicted.push(evictCorpus(CORPUS));
    result.engine = engineListing(folder);
    console.log(`engine listing of ${folder}: ${JSON.stringify(result.engine)}`);
  };
  if (!WINDOW_FIRST || ENGINE_ONLY) engineNow();
  if (ENGINE_ONLY) { fs.writeFileSync(path.join(OUT, 'probe.json'), JSON.stringify(result, null, 1)); return; }

  const playwright = require('playwright-core');
  const exe = EXE || await require('@vscode/test-electron').downloadAndUnzipVSCode({ version: VSCODE_VERSION,
    cachePath: path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'agent-tower-chat-vscode') });
  let vsix = VSIX ? path.resolve(VSIX) : '';
  if (!vsix) {
    const pack = cp.spawnSync('bash', [path.join(ROOT, 'build', 'pack.sh')], { encoding: 'utf8' });
    if (pack.status !== 0) throw new Error(`packing failed: ${pack.stderr}`);
    vsix = pack.stdout.trim().split('\n').pop();
  }
  const { open } = require(path.join(ROOT, 'test', 'vscode', 'chat', 'lib', 'window.js'));
  const root = fs.realpathSync(fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'corpus-probe-')));
  const profile = { exts: path.join(root, 'exts'), user: path.join(root, 'user'), folder, control: path.join(root, 'ctl') };
  for (const d of [profile.exts, profile.user, profile.control]) fs.mkdirSync(d, { recursive: true });
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^(VSCODE_|ELECTRON_|AGENT_WORK_PLAN_)/.test(k) || k === 'LD_LIBRARY_PATH' || k === 'CLAUDE_CONFIG_DIR') delete env[k];
  Object.assign(env, { HOME: CORPUS, CODEX_HOME: path.join(CORPUS, '.codex'), AGENT_TOWER_CHAT_TEST_CONTROL: '1' });
  const netGuard = await codexNetGuard.start({ dir: path.join(root, 'codex-net-guard') });
  result.codexNet = { path: codexNetGuard.guardPath(env, netGuard), refused: [] };
  if (result.codexNet.path) codexNetGuard.writeLocalConfig(env.CODEX_HOME);
  /* On Windows no stand-in replaces the codex on PATH: its configuration is checked here and the window gets the
     guard's proxy (test/vscode/lib/codex-net-guard.js, "On Windows"). */
  const bare = process.platform === 'win32' && !!result.codexNet.path;
  if (bare) codexNetGuard.refuseIfFar({ codexHome: env.CODEX_HOME, cwd: folder, env }, netGuard);
  const code = cliOf(exe);
  const inst = code(['--install-extension', vsix, `--extensions-dir=${profile.exts}`, `--user-data-dir=${profile.user}`, '--force'], env);
  if (inst.status !== 0) throw new Error(`installing ${vsix} failed: ${inst.out}`);
  fs.mkdirSync(path.join(profile.user, 'User'), { recursive: true });
  fs.writeFileSync(path.join(profile.user, 'User', 'settings.json'), JSON.stringify({ 'telemetry.telemetryLevel': 'off', 'extensions.autoUpdate': false,
    'extensions.autoCheckUpdates': false, 'update.mode': 'none', 'workbench.startupEditor': 'none', 'security.workspace.trust.enabled': false, 'chat.disableAIFeatures': true,
    'git.enabled': false, 'window.dialogStyle': 'custom', 'agentTower.webviewRequestLimit': 'leave', 'agentTower.chat.runInBackground': BACKGROUND,
    ...(bare ? { 'http.proxySupport': 'off' } : {}) }, null, 2));
  if (COLD) result.evicted.push(evictCorpus(CORPUS));
  const busy = [];
  for (let i = 0; i < LOAD; i++) busy.push(cp.spawn(process.execPath, ['-e', 'for (;;) {}'], { stdio: 'ignore' }));
  result.load = LOAD;
  const w = await open({ exe, profile, env: bare ? { ...env, ...netGuard.env() } : env, playwright, log: path.join(OUT, 'window.log') });
  const win = { warnings: [], samples: [], firstRowAt: 0, settledAt: 0, rows: {} };
  try {
    await w.hostUp();
    /* The other windows, opened before any window shows its list, each on a folder of its own as far as the corpus has
       folders: the corpus's other folders after its own, made when missing. */
    const spare = [...m.folders.slice(1), ...(Array.isArray(m.others) ? m.others : [])];
    const watched = [{ name: 'main', folder, page: w.page, call: w.call, state: win }];
    for (let i = 1; i < WINDOW_COUNT; i++) {
      const f = spare.length ? spare[(i - 1) % spare.length] : folder;
      fs.mkdirSync(f, { recursive: true });
      const o = await w.openWindow({ name: `w${i}`, folder: f });
      watched.push({ name: o.name, folder: f, page: o.page, call: o.call, state: { warnings: [], samples: [], firstRowAt: 0, settledAt: 0, rows: {} } });
    }
    /* How long each window's extension host, where the list and its OpenCode source run, went without turning its event
       loop: a timer every 100 ms notes each turn that came 500 ms or more late. */
    const LAG = 'const g = globalThis; if (!g.__probeLag) { g.__probeLag = { max: 0, over: [] }; let last = Date.now();'
      + ' setInterval(() => { const n = Date.now(), lag = n - last - 100; last = n; if (lag > g.__probeLag.max) g.__probeLag.max = lag;'
      + ' if (lag >= 500 && g.__probeLag.over.length < 500) g.__probeLag.over.push([n, lag]); }, 100); } return true;';
    await Promise.all(watched.map((x) => x.call(LAG).catch(() => false)));
    const t0 = Date.now();
    await Promise.all(watched.map((x) => x.call('await vscode.commands.executeCommand("workbench.view.extension.agentTowerSessions"); return true;')));
    const listFrame = async (page) => { for (const f of page.frames()) { try { if (await f.evaluate(() => !!document.querySelector('.sl-root'))) return f; } catch (_) { /* not it */ } } return null; };
    for (const x of watched) Object.assign(x, { sl: null, last: '', seen: new Map() });
    let evicting = null, evictedAt = Date.now();
    result.evictedWhileWatching = 0;
    while (Date.now() - t0 < WATCH) {
      if (COLD_EVERY && !evicting && Date.now() - evictedAt >= COLD_EVERY) {
        evicting = cp.spawn(process.execPath, ['-e', `require(${JSON.stringify(path.join(__dirname, 'evict.js'))}).evict(process.argv[1])`, CORPUS], { stdio: 'ignore' });
        evicting.on('exit', () => { evicting = null; evictedAt = Date.now(); result.evictedWhileWatching++; });
      }
      if (RESTART_AT && !result.restartedAt && Date.now() - t0 >= RESTART_AT) {
        result.restartedAt = Date.now() - t0;
        console.log(`  ${result.restartedAt} ms restarting the background host`);
        w.call('await vscode.commands.executeCommand("agentTower.chat.restartBackgroundHost"); return true;', undefined, 120000)
          .catch((e) => console.log(`  restarting the background host: ${(e && e.message) || e}`));
      }
      for (const x of watched) {
        if (!x.sl || x.sl.isDetached()) x.sl = await listFrame(x.page);
        const s = x.sl ? await x.sl.evaluate(() => {
          const rows = [...document.querySelectorAll('.sl-row')].filter((r) => !r.closest('.sl-section[data-key="closed"]'));
          const by = {};
          for (const r of rows) { let src = '?'; try { src = JSON.parse(r.dataset.key)[0]; } catch (_) { /* not a key */ } by[src] = (by[src] || 0) + 1; }
          return { rows: by, warn: [...document.querySelectorAll('.sl-warn')].map((y) => y.textContent.trim()) };
        }).catch(() => null) : null;
        const t = Date.now() - t0;
        if (!s) continue;
        const st = x.state;
        const n = Object.values(s.rows).reduce((a, b) => a + b, 0);
        if (n && !st.firstRowAt) st.firstRowAt = t;
        for (const text of s.warn) { const e = x.seen.get(text) || { text, firstAt: t, lastAt: t }; e.lastAt = t; x.seen.set(text, e); }
        const sig = JSON.stringify(s);
        if (sig !== x.last) { st.samples.push([t, s.rows, s.warn]); x.last = sig; st.settledAt = t; st.rows = s.rows; console.log(`  ${t} ms ${watched.length > 1 ? `${x.name} ` : ''}${sig}`); }
      }
      await sleep(500);
    }
    for (const x of watched) x.state.warnings = [...x.seen.values()];
    for (const x of watched) {
      const lag = await x.call('return globalThis.__probeLag || null;').catch(() => null);
      x.state.lag = lag ? { max: lag.max, over: lag.over.map(([at, ms]) => [at - t0, ms]) } : null;
    }
    if (watched.length > 1) result.windows = watched.slice(1).map((x) => ({ name: x.name, folder: x.folder, ...x.state }));
    await w.page.screenshot({ path: path.join(OUT, 'list.png') }).catch(() => {});
  } finally {
    await w.close();
    for (const b of busy) { try { b.kill('SIGKILL'); } catch (_) { /* gone */ } }
    try { fs.cpSync(path.join(profile.user, 'logs'), path.join(OUT, 'vscode-logs'), { recursive: true }); } catch (_) { /* none */ }
    netGuard.stop();
    result.codexNet.refused = netGuard.events().filter((e) => e.kind !== 'local' && e.kind !== 'window');
    fs.rmSync(root, { recursive: true, force: true });
  }
  result.window = win;
  if (WINDOW_FIRST) engineNow();
  fs.writeFileSync(path.join(OUT, 'probe.json'), JSON.stringify(result, null, 1));
  console.log(`window: first row at ${win.firstRowAt} ms, settled at ${win.settledAt} ms, rows ${JSON.stringify(win.rows)}, warnings ${JSON.stringify(win.warnings)}, event loop late at most ${win.lag ? win.lag.max : '?'} ms`);
  for (const x of result.windows || []) console.log(`window ${x.name} (${x.folder}): first row at ${x.firstRowAt} ms, settled at ${x.settledAt} ms, rows ${JSON.stringify(x.rows)}, warnings ${JSON.stringify(x.warnings)}, event loop late at most ${x.lag ? x.lag.max : '?'} ms`);
  for (const e of result.codexNet.refused) console.log(`codex-net-guard: ${codexNetGuard.describe(e)}`);
  if (result.codexNet.refused.length) process.exitCode = 1;
}

main().catch((e) => { console.error(`list-probe.js: ${e && e.stack || e}`); process.exitCode = 1; });
