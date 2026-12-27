// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The long run: whether Agent Tower, open for hours with conversations running all the while, grows slower or bigger.
 *
 *   CI=true node test/longhaul/run.js --out <folder> [--vsix <.vsix>] [--minutes 240] [--warmup 60] [--every 5]
 *     [--reload-every 60] [--snapshot-at <minutes>] [--limit <minutes>] [--seed 1] [--vscode <executable>]
 *     [--corpus <folder>] [--corpus-size <claude>,<codex>,<opencode>] [--profile-seconds 300]
 *     [--profile-interval <microseconds>] [--page-heap on|off] [--steady <turns>]
 *
 * Not a test of a step, and no runner runs it by itself: the nightly job starts it on a Linux test machine. It packs
 * Agent Tower (build/pack.sh, without the unit checks first) unless --vsix gives the package, downloads the VS Code the
 * chat window test uses, makes a conversation corpus with test/corpus/generate.js (or takes --corpus) as the window's
 * home, installs the package, and opens one window under xvfb-run (test/vscode/chat/lib/window.js) with
 * agentTower.chat.runInBackground on and the stand-in agents' channels set (load.js channels()). Then load.js opens its
 * conversations and runs its load for --minutes, the window reloading every --reload-every minutes, and every --every
 * minutes probes.js takes a sample, written as a line of <out>/samples.jsonl; just before and after each reload the
 * process and heap figures are taken again (kind before-reload and after-reload). At --snapshot-at minutes (the end of
 * the warm-up by default) and at the end the conversation host's heap is kept as a snapshot,
 * <out>/heap-warmup.heapsnapshot.gz and heap-end.heapsnapshot.gz, for a later comparison; nothing reads them here.
 * Right after them the renderer of the typing probe's page (probes.js; it stays open all the run) is kept the same way,
 * pages-heap-warmup and pages-heap-end, unless --page-heap is off: a snapshot of the whole renderer, so of every page
 * that renderer holds.
 *
 * CPU profiles (unless --profile-seconds is 0): right after the warm-up's snapshots, and again --profile-seconds and 20
 * more before the load's end, V8's sampling profiler runs for --profile-seconds (300 by default, long enough that the
 * turns streaming in that time even out; a sample every --profile-interval microseconds, 1000 by default) in the
 * conversation host and in the renderer the page snapshots are taken of, both at once and while the load goes on:
 * <out>/cpu-host-warmup.cpuprofile.gz, cpu-host-end, cpu-pages-warmup and cpu-pages-end (gzipped .cpuprofile files,
 * which Chrome DevTools opens once unpacked). The report lists the functions that took the most time in them
 * (cpuprofile.js). The samples taken meanwhile count the profiler's own cost in their CPU. A reload due while the
 * profiles run waits for their end: the page renderer being profiled goes with the reload, and the host would take in
 * the windows' reconnecting; the reloads after it keep their times, and one that would come in the last minute is left
 * out as the others are.
 *
 * --steady <turns> runs the steady load instead (load.js): the conversations replaced every <turns> turns and kept out
 * of the session list, and the 300-turn copies deleted, so that the conversations and the list stay as long as they
 * start; what still grows then is not more data.
 *
 * --limit (by default --minutes and 35) is the time from this script's start after which the load stops wherever it
 * is, the last sample and snapshot are taken and the report is written from what was sampled; run.json says it stopped
 * early. Ten minutes after the limit the script ends whatever it is doing, with what it has.
 *
 * At the end the window is closed, the processes still running with the run's temporary root in their command line
 * are ended, and report.js writes <out>/REPORT.md, summary.json and charts/. Also in <out>: run.json (what ran: commit,
 * package, VS Code, the load's counts, why it stopped), events.jsonl (each action of the load, each error), driver.log,
 * vscode.log and maps/ (the source maps of the installed package's chat/bundle/, which name the page bundle's functions). Exits 0 when the run reached its planned end with samples, 1 otherwise. Linux only: the figures come
 * from /proc.
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const { open, until, sleep, frameWith, CHAT } = require('../vscode/chat/lib/window');
const corpusHome = require('../vscode/lib/corpus');
const load = require('./load');
const probes = require('./probes');
const report = require('./report');

const args = process.argv.slice(2);
const flag = (name, d = '') => { const i = args.indexOf(name); if (i < 0) return d; const v = args[i + 1] || ''; args.splice(i, 2); return v; };
const has = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
const LOCAL = has('--local');
const OUT = path.resolve(flag('--out', ''));
const VSIX = flag('--vsix');
const EXE = flag('--vscode');
const MINUTES = Number(flag('--minutes', '240'));
const WARMUP = Number(flag('--warmup', '60'));
const EVERY = Number(flag('--every', '5'));
const RELOAD = Number(flag('--reload-every', '60'));
const SNAPSHOT_AT = Number(flag('--snapshot-at', String(WARMUP)));
const LIMIT = Number(flag('--limit', String(MINUTES + 35)));
const SEED = flag('--seed', '1');
const CORPUS = flag('--corpus');
const CORPUS_SIZE = flag('--corpus-size', '3000,300,100').split(',').map(Number);
const PROFILE_SECONDS = Number(flag('--profile-seconds', '300'));
const PROFILE_INTERVAL = Number(flag('--profile-interval', '1000'));
const PAGE_HEAP = flag('--page-heap', 'on') !== 'off';
const STEADY = Number(flag('--steady', '0'));
const STARTED = Date.now();

/* The VS Code version the chat window test downloads, read from its runner so that the two stay the same. */
function vscodeVersion() {
  if (process.env.AGENT_TOWER_CHAT_VSCODE_VERSION) return process.env.AGENT_TOWER_CHAT_VSCODE_VERSION;
  const m = /AGENT_TOWER_CHAT_VSCODE_VERSION \|\| '([0-9]+\.[0-9]+\.[0-9]+)'/.exec(fs.readFileSync(path.join(ROOT, 'test', 'vscode', 'chat', 'run.js'), 'utf8'));
  if (!m) throw new Error('the VS Code version of test/vscode/chat/run.js was not found');
  return m[1];
}

/* The user settings of the window, as the chat window test writes them (test/vscode/chat/run.js writeSettings()), with
   the conversations in the conversation host and the stand-ins' channels. */
function writeSettings(user, extra) {
  fs.mkdirSync(path.join(user, 'User'), { recursive: true });
  fs.writeFileSync(path.join(user, 'User', 'settings.json'), JSON.stringify({
    'telemetry.telemetryLevel': 'off', 'extensions.autoUpdate': false, 'extensions.autoCheckUpdates': false, 'update.mode': 'none',
    'workbench.startupEditor': 'none', 'workbench.tips.enabled': false, 'security.workspace.trust.enabled': false,
    'workbench.colorTheme': 'Default Dark Modern', 'chat.disableAIFeatures': true, 'git.enabled': false,
    'window.dialogStyle': 'custom', 'workbench.editor.wrapTabs': true, 'agentTower.webviewRequestLimit': 'leave',
    'workbench.secondarySideBar.defaultVisibility': 'hidden', 'typescript.disableAutomaticTypeAcquisition': true, 'window.menuStyle': 'custom',
    'agentTower.chat.dailyTip': false, 'agentTower.chat.openCodeNewConversationModel': 'fake/fake-small', 'agentTower.chat.engine': 'opencode', 'agentTower.chat.runInBackground': true,
    ...extra,
  }, null, 2));
}

function main() {
  if (!OUT || OUT === path.resolve('')) throw new Error('--out <folder> is needed');
  if (!LOCAL && process.env.CI !== 'true') throw new Error('runs only where CI=true, or with --local: it starts VS Code and installs extensions');
  if (process.platform !== 'linux') throw new Error('the long run reads /proc: Linux only');
  for (const [name, v] of [['--minutes', MINUTES], ['--warmup', WARMUP], ['--every', EVERY], ['--reload-every', RELOAD], ['--limit', LIMIT]]) {
    if (!(v >= 0) || !Number.isFinite(v)) throw new Error(`${name} takes a number of minutes`);
  }
  if (!(PROFILE_SECONDS >= 0) || !Number.isFinite(PROFILE_SECONDS)) throw new Error('--profile-seconds takes a number of seconds');
  if (!(PROFILE_INTERVAL >= 50) || !Number.isFinite(PROFILE_INTERVAL)) throw new Error('--profile-interval takes a number of microseconds, 50 or more');
  if (!(STEADY >= 0) || !Number.isInteger(STEADY)) throw new Error('--steady takes a number of turns');
  fs.mkdirSync(OUT, { recursive: true });
  const logFile = fs.createWriteStream(path.join(OUT, 'driver.log'), { flags: 'a' });
  const say = (line) => { const l = `[longhaul] ${new Date().toISOString()} ${line}`; console.log(l); logFile.write(`${l}\n`); };
  const eventsFile = path.join(OUT, 'events.jsonl');
  const event = (e) => fs.appendFileSync(eventsFile, `${JSON.stringify({ at: Date.now(), ...e })}\n`);
  const samplesFile = path.join(OUT, 'samples.jsonl');
  const run = { night: path.basename(OUT), started: new Date(STARTED).toISOString(), seed: SEED, minutes: MINUTES, warmupMinutes: WARMUP, everyMinutes: EVERY,
    reloadMinutes: RELOAD, limitMinutes: LIMIT, commit: '', vsix: VSIX, vscode: '', machine: `${os.cpus().length} x ${(os.cpus()[0] || {}).model || '?'}, ${Math.round(os.totalmem() / 2 ** 30)} GB, ${os.release()}`,
    loadMinutes: 0, stoppedEarly: '', snapshots: [], profiles: [], profileSeconds: PROFILE_SECONDS, profileIntervalUs: PROFILE_INTERVAL, pageHeap: PAGE_HEAP,
    steadyTurns: STEADY, load: {}, conversations: [] };
  const saveRun = () => fs.writeFileSync(path.join(OUT, 'run.json'), `${JSON.stringify(run, null, 1)}\n`);
  try { run.commit = cp.execFileSync('git', ['-C', ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch (_) { run.commit = process.env.LONGHAUL_COMMIT || ''; }
  if (process.env.LONGHAUL_COMMIT) run.commit = process.env.LONGHAUL_COMMIT;
  saveRun();
  let stopping = '';
  const limitTimer = setTimeout(() => { stopping = `the limit of ${LIMIT} minutes from the start was reached`; say(stopping); }, LIMIT * 60000);
  const hardTimer = setTimeout(() => {
    run.stoppedEarly = run.stoppedEarly || `ended ten minutes after the limit of ${LIMIT} minutes`;
    run.ended = new Date().toISOString();
    saveRun();
    try { report.write(OUT); } catch (_) { /* what there is stays */ }
    say(run.stoppedEarly);
    process.exit(1);
  }, (LIMIT + 10) * 60000);
  hardTimer.unref();

  return (async () => {
    let root = '', w = null, P = null, L = null, reloads = 0;
    try {
      /* The package. */
      let vsix = VSIX ? path.resolve(VSIX) : '';
      if (!vsix) {
        const skip = path.join(ROOT, 'build', 'pack-skip-check.js');
        const pack = cp.spawnSync('bash', [path.join(ROOT, 'build', 'pack.sh')], { encoding: 'utf8', maxBuffer: 64 << 20,
          env: { ...process.env, NODE_OPTIONS: `--require=${skip} ${process.env.NODE_OPTIONS || ''}`.trim() } });
        if (pack.status !== 0) throw new Error(`packing failed: ${(pack.stderr || '').slice(-1500)}`);
        vsix = pack.stdout.trim().split('\n').pop();
      }
      run.vsix = vsix;
      say(`Agent Tower from ${vsix}`);
      const playwright = require('playwright-core');
      const exe = EXE || await require('@vscode/test-electron').downloadAndUnzipVSCode({ version: vscodeVersion(),
        cachePath: path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'agent-tower-longhaul-vscode') });
      root = fs.realpathSync.native(fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'agent-tower-longhaul-')));
      say(`temporary root ${root}; results in ${OUT}`);
      const p = { exts: path.join(root, 'exts'), user: path.join(root, 'user'), control: path.join(root, 'ctl'), home: path.join(root, 'home'), folder: '' };
      for (const d of [p.exts, p.user, p.control]) fs.mkdirSync(d, { recursive: true });

      /* The corpus, as the window's home. */
      let corpusDir = CORPUS ? path.resolve(CORPUS) : '';
      if (!corpusDir) {
        corpusDir = path.join(root, 'corpus-made');
        const [claude, codex, opencode] = CORPUS_SIZE;
        const t0 = Date.now();
        const g = cp.spawnSync(process.execPath, [path.join(ROOT, 'test', 'corpus', 'generate.js'), '--out', corpusDir, '--seed', String(SEED),
          '--claude', String(claude), '--codex', String(codex), '--opencode', String(opencode), '--mix', 'claude:long=0.003'], { encoding: 'utf8', maxBuffer: 64 << 20 });
        if (g.status !== 0) throw new Error(`the corpus could not be made: ${`${g.stderr || ''}${g.stdout || ''}`.slice(-1500)}`);
        say(`made the corpus (${claude} Claude Code, ${codex} Codex, ${opencode} OpenCode conversations) in ${Math.round((Date.now() - t0) / 1000)} s`);
      }
      const corpus = corpusHome.install(corpusDir, p.home);
      say(corpusHome.said(corpusDir, corpus));
      p.folder = corpus.folders[0] || path.join(root, 'ws');
      fs.mkdirSync(p.folder, { recursive: true });
      const agentHome = path.join(p.home, '.agent-tower-chat');
      const logs = path.join(root, 'stand-in-logs');
      const gates = path.join(root, 'gates');
      for (const d of [agentHome, logs, gates]) fs.mkdirSync(d, { recursive: true });

      /* The window's environment: as the chat window test's on a corpus, with the fake OpenCode backend. */
      const env = { ...process.env };
      for (const k of Object.keys(env)) if (/^(VSCODE_|ELECTRON_|AGENT_WORK_PLAN_)/.test(k) || k === 'LD_LIBRARY_PATH' || k === 'NODE_OPTIONS') delete env[k];
      const homes = corpusHome.envOf(p.home);
      for (const k of homes.unset) delete env[k];
      Object.assign(env, homes.set, {
        AGENT_TOWER_CHAT_TEST_CONTROL: '1', AGENT_TOWER_CHAT_TEST_BACKEND: path.join(ROOT, 'chat', 'test', 'vscode', 'fake-backend.js'),
        AGENT_TOWER_CHAT_FAKE_DEMO: '1', AGENT_TOWER_CHAT_FAKE_PLAIN: '1',
      });
      const cli = path.join(path.dirname(exe), 'bin', 'code');
      const inst = cp.spawnSync(cli, ['--install-extension', vsix, `--extensions-dir=${p.exts}`, `--user-data-dir=${p.user}`, '--force'], { env, encoding: 'utf8' });
      if (inst.status !== 0) throw new Error(`installing ${vsix} failed: ${`${inst.stdout || ''}${inst.stderr || ''}`.slice(-1500)}`);
      say(keepMaps(p.exts));
      writeSettings(p.user, load.channels({ gates, logs }));
      w = await open({ exe, profile: p, env, playwright, log: path.join(OUT, 'vscode.log') });
      const { page, call } = w;
      if (!await until(() => call(`${CHAT} return !!(api && api.test);`).catch(() => false), 120000)) throw new Error('Agent Tower did not start in the window');
      run.vscode = await call('return vscode.version;').catch(() => '');
      say(`VS Code ${run.vscode} open on ${p.folder}`);
      saveRun();

      const ctx = { page, call, until, sleep, frameWith, folder: p.folder, home: p.home, agentHome, root, out: OUT, seed: SEED, gates, event,
        steady: STEADY > 0 ? { turns: STEADY } : null,
        note: (l) => say(l), check: (c, what) => { if (!c) say(`note: ${what}`); return !!c; } };
      L = load.create(w, ctx);
      const set = await L.setup();
      run.conversations = set.conversations;
      say(`opened ${set.conversations.length} conversations and the lead`);
      P = probes.create({ ...ctx, windowPid: () => w.proc.pid, load: L, claudeLog: path.join(logs, 'claude-stand-in.jsonl') });
      await P.setup();
      say('the probes are ready');
      saveRun();

      /* The load, the samples, the reloads and the snapshots. */
      const t0 = Date.now();
      const sampleOf = async (kind) => {
        const at = Date.now();
        const parts = kind === 'sample' ? await P.sample() : await P.quick();
        const line = { at, t: Math.round((at - t0) / 1000), kind, reload: kind === 'sample' ? 0 : reloads, ...parts, load: JSON.parse(JSON.stringify(L.stats)) };
        fs.appendFileSync(samplesFile, `${JSON.stringify(line)}\n`);
        say(`${kind} at ${Math.round((at - t0) / 60000)} min: host ${parts.procs && parts.procs.host ? Math.round(parts.procs.host.rssKb / 1024) : '?'} MB, extension host ${parts.procs && parts.procs.extHost ? Math.round(parts.procs.extHost.rssKb / 1024) : '?'} MB, renderers ${parts.procs && parts.procs.renderers ? parts.procs.renderers.count : '?'} in ${Math.round((Date.now() - at) / 1000)} s`);
      };
      const keep = async (name, minute) => {
        const file = path.join(OUT, `${name}.heapsnapshot.gz`);
        const r = await P.snapshot(file);
        run.snapshots.push({ file: path.basename(file), who: 'host', minute: Math.round(minute), ...r });
        say(`heap snapshot ${name}: ${r.error ? r.error : `${Math.round(r.bytes / 1048576)} MB`}`);
        saveRun();
      };
      /* The renderer of the typing probe's page, which stays open all the run (the churn never closes it), else of the
         chat page with the most DOM nodes; the same page's for every page snapshot and profile. */
      let pageOf = P.probeId || '';
      const keepPage = async (name, minute) => {
        if (!PAGE_HEAP) return;
        const file = path.join(OUT, `${name}.heapsnapshot.gz`);
        const t1 = Date.now();
        const r = await P.pageSnapshot(file, pageOf);
        if (r.conversation && !pageOf) pageOf = r.conversation;
        run.snapshots.push({ file: path.basename(file), who: 'pages', minute: Math.round(minute), seconds: Math.round((Date.now() - t1) / 1000), ...r });
        say(`page renderer heap snapshot ${name}: ${r.error ? r.error : `${Math.round(r.bytes / 1048576)} MB in ${Math.round((Date.now() - t1) / 1000)} s`}`);
        saveRun();
      };
      /* The two CPU profiles of one moment, at once; resolves when both are written. `profilingNow` says they run. */
      let profilingNow = false;
      const profileNow = (name) => {
        const minute = Math.round((Date.now() - t0) / 60000);
        const opts = { seconds: PROFILE_SECONDS, intervalUs: PROFILE_INTERVAL };
        const one = (who, file, p) => p.then((r) => ({ file, who, name, minute, seconds: PROFILE_SECONDS, intervalUs: PROFILE_INTERVAL, ...r }),
          (e) => ({ file, who, name, minute, error: String(e.message || e).slice(0, 300) }));
        say(`CPU profiles ${name}: ${PROFILE_SECONDS} s of the conversation host and of a page renderer`);
        profilingNow = true;
        return Promise.all([
          one('host', `cpu-host-${name}.cpuprofile.gz`, P.profile(path.join(OUT, `cpu-host-${name}.cpuprofile.gz`), opts)),
          one('pages', `cpu-pages-${name}.cpuprofile.gz`, P.pageProfile(path.join(OUT, `cpu-pages-${name}.cpuprofile.gz`), opts, pageOf)),
        ]).then((list) => {
          run.profiles.push(...list);
          saveRun();
          say(`CPU profiles ${name}: ${list.map((x) => `${x.who} ${x.error ? x.error : `${x.samples} samples`}`).join(', ')}`);
        }).finally(() => { profilingNow = false; });
      };
      let reloadWaits = false;
      let profiling = null, endProfiling = null;
      const profileEndAt = MINUTES * 60000 - (PROFILE_SECONDS + 20) * 1000;
      let nextSample = t0, nextReload = RELOAD > 0 ? t0 + RELOAD * 60000 : Infinity, snapped = !(SNAPSHOT_AT < MINUTES);
      while (!stopping && Date.now() - t0 < MINUTES * 60000) {
        /* The snapshot before the sample due at the same time: taking one raises the host's resident memory for a
           while, and the samples the fit reads (from the end of the warm-up on) are then all taken after it. The
           profiles start after the snapshots and run on beside the load. */
        if (!snapped && Date.now() - t0 >= SNAPSHOT_AT * 60000) {
          snapped = true;
          await keep('heap-warmup', (Date.now() - t0) / 60000);
          await keepPage('pages-heap-warmup', (Date.now() - t0) / 60000);
          if (PROFILE_SECONDS > 0) profiling = profileNow('warmup');
        }
        /* The end's profiles, once the warm-up's are written, so that they end before the load does. */
        if (PROFILE_SECONDS > 0 && profiling && !endProfiling && Date.now() - t0 >= profileEndAt) {
          await profiling;
          endProfiling = profileNow('end');
        }
        if (Date.now() >= nextSample) {
          await sampleOf('sample');
          while (nextSample <= Date.now()) nextSample += EVERY * 60000;
        }
        if (Date.now() >= nextReload && profilingNow && Date.now() - t0 < MINUTES * 60000 - 60000 && !reloadWaits) {
          reloadWaits = true;
          say(`the reload due at ${Math.round((nextReload - t0) / 60000)} min waits for the CPU profiles to end`);
        }
        if (Date.now() >= nextReload && !profilingNow && Date.now() - t0 < MINUTES * 60000 - 60000) {
          reloads++;
          await sampleOf('before-reload');
          event({ type: 'reload', n: reloads, due: Math.round((nextReload - t0) / 1000) });
          await w.reload();
          await until(() => call(`${CHAT} return !!(api && api.test);`).catch(() => false), 120000);
          await sleep(60000);
          await sampleOf('after-reload');
          reloadWaits = false;
          while (nextReload <= Date.now()) nextReload += RELOAD * 60000;
        }
        await L.due(Date.now());
        await sleep(2000);
      }
      run.loadMinutes = Math.round((Date.now() - t0) / 6000) / 10;
      if (stopping) run.stoppedEarly = stopping;
      /* A run that stopped before the end's profiles had their time takes them now, after its load. */
      if (profiling) await profiling;
      if (PROFILE_SECONDS > 0 && profiling && !endProfiling) endProfiling = profileNow('end');
      if (endProfiling) await endProfiling;
      await sampleOf('sample');
      await keep('heap-end', (Date.now() - t0) / 60000);
      await keepPage('pages-heap-end', (Date.now() - t0) / 60000);
    } catch (e) {
      run.stoppedEarly = run.stoppedEarly || `failed: ${e.message}`;
      say(`failed: ${e.stack || e.message}`);
    } finally {
      clearTimeout(limitTimer);
      if (L) run.load = { ...L.stats, reloads };
      if (P) P.close();
      if (w) await w.close().catch(() => {});
      if (root) say(stopLeftovers(root));
      run.ended = new Date().toISOString();
      saveRun();
      try { const r = report.write(OUT); say(`report: ${r.verdict.line}`); } catch (e) { say(`the report was not written: ${e.message}`); }
      logFile.end();
    }
    const samples = fs.existsSync(samplesFile) ? fs.readFileSync(samplesFile, 'utf8').split('\n').filter(Boolean).length : 0;
    return run.stoppedEarly || !samples ? 1 : 0;
  })();
}

/* The source maps of the installed package's chat/bundle/, copied to <out>/maps/chat/bundle/, for the report to name the
   functions of the page renderer's profile by the files they came from; returns a line saying what it kept. */
function keepMaps(exts) {
  const ext = (fs.readdirSync(exts).find((n) => n.startsWith('xnervwang.agent-tower-')) || '');
  const from = ext ? path.join(exts, ext, 'chat', 'bundle') : '';
  let kept = [];
  try { kept = fs.readdirSync(from).filter((n) => n.endsWith('.map')); } catch (_) { return `no source maps in ${from || exts}`; }
  const to = path.join(OUT, 'maps', 'chat', 'bundle');
  fs.mkdirSync(to, { recursive: true });
  for (const n of kept) fs.copyFileSync(path.join(from, n), path.join(to, n));
  return `kept the source maps ${kept.join(', ') || '(none)'} of chat/bundle`;
}

/* Ends the processes still running with `root` in their command line or environment, as the conversation host the
   window started goes on after the window closes; returns a line saying what it ended. */
function stopLeftovers(root) {
  const left = [];
  for (const pid of fs.readdirSync('/proc').filter((n) => /^\d+$/.test(n) && Number(n) !== process.pid)) {
    let cmd = '', environ = '';
    try { cmd = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8'); } catch (_) { continue; }
    try { environ = fs.readFileSync(`/proc/${pid}/environ`, 'utf8'); } catch (_) { environ = ''; }
    if (!cmd.includes(root) && !environ.includes(root)) continue;
    left.push(`${pid} ${cmd.split('\0').join(' ').slice(0, 60)}`);
    try { process.kill(Number(pid), 'SIGKILL'); } catch (_) { /* gone */ }
  }
  return left.length ? `ended ${left.length} processes the run left: ${left.slice(0, 8).join('; ')}${left.length > 8 ? '; ...' : ''}` : 'no process of the run was left running';
}

Promise.resolve().then(main).then((code) => { process.exitCode = code; setTimeout(() => process.exit(code), 2000).unref(); },
  (e) => { console.error(`test/longhaul/run.js: ${e.message}`); process.exit(2); });
