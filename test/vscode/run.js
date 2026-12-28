// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Usage: node test/vscode/run.js <Agent Tower .vsix> [--out <dir>] [--vscode <executable>] [--local] [--look] [--corpus <dir>]
 *        [--shard <index>/<count> [--shard-times <files or folders>]] [--plan-file <plan> --segment <name>] [--reruns <n>]
 *        [--time-limit <minutes>|off]
 *        node test/vscode/run.js --plan (--shard <index>/<count> | --within <minutes>) [--shard-times <files or folders>]
 *
 * Downloads the newest stable VS Code (unless --vscode names one), installs the .vsix into a profile of its own, and
 * runs ui.js against that install: it opens real windows with this extension and the stand-in source in source/,
 * drives them through Playwright and checks what they draw. Exits non-zero if a check fails. Screenshots and VS Code's
 * logs go to --out (by default a folder in the temporary root it makes).
 *
 * HOME (USERPROFILE on Windows), VS Code's user data and extensions folders, the shared folder of every window
 * (~/.agent-work-plan) and the stand-in source's plans all point into a new folder under RUNNER_TEMP or the system's
 * temporary folder. It still refuses to run outside CI unless --local is given. A run changes the request limit in the
 * service-worker.js of the VS Code it uses and puts it back when it ends; after a run that was killed, the next run
 * puts it back as it starts (ui.js putBackLimit), so two runs at the same time must not share a VS Code given with
 * --vscode.
 *
 * After the download the window stage runs as a child of this script, with the proxy of every program it starts set
 * to 127.0.0.1:9, where nothing listens: nothing in that stage needs the network. A child that ends before its summary
 * line fails the run, whatever its exit status (lib/stage.js).
 *
 * AGENT_TOWER_UI_STEPS, a regular expression of step names, runs only the steps it picks (ui.js). One that picks none of
 * them runs nothing and fetches no VS Code, and still passes with its summary line.
 *
 * --shard <index>/<count> (or AGENT_TOWER_UI_SHARD) takes that shard of those steps, split by the step times in the
 * records --shard-times names (or AGENT_TOWER_UI_SHARD_TIMES: files, or folders to search, separated as in PATH), and
 * with no record by their number (lib/shards.js); the window stage is given the shard's steps by name. ui.js writes
 * each step's time into <out>/step-times.json as it ends, a record a later split reads. --plan prints that split, or
 * with --within <minutes> the fewest shards that keep each within that time, and fetches nothing. --plan-file <plan>
 * --segment <name> runs that segment of a plan of a whole run (test/vscode/full-plan.js): its steps, and its options,
 * such as --look.
 *
 * After the summary line each step with a failed check runs once more alone, with the steps it needs, in windows of
 * its own: run.js again with AGENT_TOWER_UI_STEPS naming that step, the run's options (--look, so it keeps its
 * pictures too, and a segment's), the same .vsix and VS Code, and its results in <out>/rerun/<n>-<step>, what it
 * printed beside them in <n>-<step>.txt. Up to --reruns <n> of them run so (AGENT_TOWER_UI_RERUNS; 10, and 0 runs
 * none). The steps are then listed as passed alone, failing alone or not run alone, after the summary line and in
 * <out>/reruns.json (lib/reruns.js). The exit status stays that of the run's own steps.
 *
 * The run and the closing of its windows have time limits (chat/lib/run-deadline.js, as in the chat window test,
 * test/vscode/chat/run.js). A window that has not closed CLOSE_MS (60 s) after it was asked to is ended with every
 * process under it (ui.js), and the run goes on with a note saying so. A run that has not finished its window stage
 * within --time-limit minutes (or AGENT_TOWER_UI_TIME_LIMIT; by default 30 and 2 for each step it takes, lib/time-limit.js;
 * off for none) says which step was under way, ends the window stage with every process under it (and on
 * Linux those with the run's temporary folder in their environment), and exits with 1, its failed steps not run
 * alone; the step times of the steps that ended are in <out>/step-times.json. The runs alone after the window stage
 * are not counted in it: each is a run.js of its own, with its own limit, and lib/reruns.js gives each 45 min at
 * most. A stage still kept alive CLOSE_MS after it ended stops what it started and exits with the status it had.
 *
 * --corpus <folder> (or AGENT_TOWER_TEST_CORPUS) gives a conversation corpus (lib/corpus.js): it is copied into the
 * temporary root as the home folder, and moved to that path, before VS Code starts; Claude Code's, Codex's and Agent
 * Tower's folders are then the corpus's. The folder given is not changed.
 *
 * With --look every step also saves a close view and the whole window at twice the pixel density, listed in look.json.
 * On Linux a look run first makes sure some font draws the marks that Agent Tower puts in text VS Code draws itself,
 * the Conversations view's envelope and the chat tabs' titles (lib/look-fonts.js), and stops if none does.
 *
 * Needs @vscode/test-electron and playwright-core, which the workflow installs; on Linux a display (xvfb-run).
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const steps = require('./lib/steps');
const shards = require('./lib/shards');
const picksNone = require('./lib/picks-none');
const common = require('../lib/shards');
const corpusHome = require('./lib/corpus');
const { windowStage } = require('./lib/stage');
const reruns = require('./lib/reruns');
const { lookFonts } = require('./lib/look-fonts');
const deadline = require('./chat/lib/run-deadline');
const timeLimit = require('./lib/time-limit');

const HERE = __dirname;
const args = process.argv.slice(2);
const flag = (name, d = '') => { const i = args.indexOf(name); if (i < 0) return d; const v = args[i + 1] || ''; args.splice(i, 2); return v; };
const has = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
const NO_PROXY_TO = 'http://127.0.0.1:9';
/* What the time limits stop (lib/time-limit.js): the run's temporary folder, the window stage's child (lib/stage.js) and
   the step it is in, and in the window stage itself the window open now (ui.js). `over` is set once the time is up. */
const LIVE = { root: '', child: null, window: null, over: false, step: () => 'start' };

/* The environment for VS Code and everything it starts, with HOME in the temporary root. When this script runs inside
   VS Code, ELECTRON_RUN_AS_NODE would start the test VS Code as plain Node and VSCODE_IPC_HOOK_CLI would send its
   installs to the outer one, so both go, and so does LD_LIBRARY_PATH: VS Code brings its own libraries.
   AGENT_TOWER_CHAT_TEST_CONTROL has the chat pages hand ui.js their test handle (exports.chat), through which they give
   up their OpenCode source for the stand-in one. Claude Code's and Codex's folders follow HOME too:
   CLAUDE_CONFIG_DIR goes and CODEX_HOME is set, so that a window that registers a plugin, or a codex on PATH, writes
   into the temporary root and not into the folders of the user running this. */
function cleanEnv(root, extra = {}) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^(VSCODE_|ELECTRON_|AGENT_WORK_PLAN_)/.test(k) || k === 'LD_LIBRARY_PATH' || k === 'CLAUDE_CONFIG_DIR') delete env[k];
  const home = path.join(root, 'home');
  Object.assign(env, { HOME: home, CODEX_HOME: path.join(home, '.codex'), AGENT_TOWER_UI_PLANS: path.join(root, 'plans'), AGENT_TOWER_CHAT_TEST_CONTROL: '1', AGENT_TOWER_CHAT_TEST_UNWOKEN_GRACE_MS: '0', AGENT_TOWER_CHAT_TEST_NOTICE_BATCH_MS: '0' }, extra);
  if (process.platform === 'win32') Object.assign(env, { USERPROFILE: home, APPDATA: path.join(home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(home, 'AppData', 'Local') });
  if (process.platform === 'linux') Object.assign(env, { XDG_CONFIG_HOME: path.join(home, '.config'), XDG_CACHE_HOME: path.join(home, '.cache'), XDG_DATA_HOME: path.join(home, '.local', 'share') });
  return env;
}

function profileOf(root) {
  return { exts: path.join(root, 'exts'), user: path.join(root, 'user'), folder: path.join(root, 'ws'), control: path.join(root, 'ctl'),
    home: path.join(root, 'home'), plans: path.join(root, 'plans'), shared: path.join(root, 'home', '.agent-work-plan') };
}

/* The VS Code command line tool beside `exe`, as @vscode/test-electron finds it; a .cmd on Windows, run through a shell. */
function cli(te, exe) {
  const tool = te.resolveCliArgsFromVSCodeExecutablePath(exe, { reuseMachineInstall: true })[0];
  return (argv, env) => {
    const shell = process.platform === 'win32';
    const r = cp.spawnSync(shell ? `"${tool}"` : tool, shell ? argv.map((a) => `"${a}"`) : argv, { env, encoding: 'utf8', shell, maxBuffer: 64 << 20 });
    return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}`.trim() };
  };
}

async function fetchStage() {
  const vsix = path.resolve(args[0] || '');
  if (!args[0] || !fs.existsSync(vsix)) throw new Error('usage: node test/vscode/run.js <Agent Tower .vsix> [--out <dir>] [--vscode <exe>] [--local] [--look]');
  /* A pattern that picks none of the steps runs nothing. Its summary line is printed all the same, so that the job's
     annotations (test/vscode/annotate.js) read it as a run that ended, not as one cut short before its first step. */
  const only = process.env.AGENT_TOWER_UI_STEPS || '';
  let count = shards.table().names.length;
  if (only || SHARD) {
    const { picked, by, note } = shards.choose({ only, shard: SHARD, paths: timesPaths(), look: LOOK });
    count = picked.size;
    if (note) console.log(`  note  ${note}`);
    if (!picked.size) {
      console.log(`  note  ${by} picks none of the window test's steps; nothing to run`);
      /* A pattern that picks none of the chat page window's steps either names no step at all, and fails
         (lib/picks-none.js). */
      const mine = SHARD && only ? shards.choose({ only, look: LOOK }).picked.size : 0;
      const empty = picksNone.emptyPick({ side: 'core', only, by: `AGENT_TOWER_UI_STEPS (${only})`, mine });
      for (const line of empty.lines) console.log(line);
      console.log(`\n${LOOK ? 'look run' : 'VS Code window'}: 0 passed, ${empty.code ? 1 : 0} failed, 1 notes; nothing to run`);
      if (empty.code) process.exitCode = 1;
      return;
    }
    /* The window stage takes the shard's steps by name, with no records to read. */
    if (SHARD) {
      process.env.AGENT_TOWER_UI_STEPS = shards.exact(picked);
      console.log(`  note  ${by} picks ${[...picked].join(', ')}`);
    }
  }
  const limit = timeLimit.arm({ ms: timeLimit.limitMs(TIME_LIMIT, count), live: LIVE });
  const te = require('@vscode/test-electron');
  const root = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'awp-'));
  LIVE.root = root;
  const out = path.resolve(OUT || path.join(root, 'out'));
  const p = profileOf(root);
  for (const d of [p.exts, p.user, p.folder, p.control, p.home, p.plans, out]) fs.mkdirSync(d, { recursive: true });
  if (LOOK) {
    /* fontconfig's cache goes beside the home folder, which a corpus must find empty. */
    const fonts = lookFonts({ ...cleanEnv(root), XDG_CACHE_HOME: path.join(root, 'look-fonts-cache') });
    if (!fonts.ok) throw new Error(fonts.note);
    if (fonts.note) console.log(`  note  ${fonts.note}`);
  }
  if (CORPUS) console.log(`  note  ${corpusHome.said(CORPUS, corpusHome.install(CORPUS, p.home))}`);
  for (const k of ['APPDATA', 'LOCALAPPDATA', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'XDG_DATA_HOME']) {
    const d = cleanEnv(root)[k];
    if (d && d.startsWith(p.home)) fs.mkdirSync(d, { recursive: true });
  }
  console.log(`temporary root ${root}; results in ${out}`);

  const exe = VSCODE ? path.resolve(VSCODE) : await te.downloadAndUnzipVSCode({ version: 'stable', cachePath: path.join(root, 'vscode') });
  const code = cli(te, exe);
  const env = cleanEnv(root);
  const r = code(['--install-extension', vsix, `--extensions-dir=${p.exts}`, `--user-data-dir=${p.user}`], env);
  console.log(r.out.split('\n').filter((l) => !/DeprecationWarning|trace-deprecation/.test(l)).join('\n'));
  if (r.status !== 0) throw new Error(`installing ${vsix} failed (${r.status})`);
  console.log('installed:\n' + code(['--list-extensions', '--show-versions', `--extensions-dir=${p.exts}`, `--user-data-dir=${p.user}`], env).out);

  const failed = new Map();
  process.exitCode = await windowStage(__filename, ['--stage', 'test', '--root', root, '--exe', exe, '--vsix', vsix, '--out', out, ...(LOOK ? ['--look'] : [])],
    { label: LOOK ? 'look run' : 'VS Code window', shots: path.join(out, 'shots'), failed, live: LIVE });
  limit.disarm();
  /* Each failed step alone, before the root goes: the VS Code fetched into it runs them. What happens there leaves the
     exit status as it is. */
  try {
    /* A step's time alone: this run's record (ui.js writes it as each step ends), else those --shard-times names. A
       segment that runs one step alone (full-plan.js --reruns-from) is itself that step's run alone, and runs none. */
    const timesOf = (paths) => { try { return paths.length ? shards.readTimes(paths, { look: LOOK }).steps : {}; } catch (_) { return {}; } };
    const times = { ...timesOf(timesPaths()), ...timesOf([path.join(out, shards.RECORD)]) };
    const needs = shards.table().needs;
    await reruns.afterStage({ failed, limit: SEGMENT && SEGMENT.alone ? 0 : Number(RERUNS), argv: ARGV, out, exe, script: __filename, look: LOOK,
      say: (line) => console.log(line), seconds: (name) => reruns.aloneSeconds(name, times, needs), elsewhere: () => ({ runner: 'core', args: LOOK ? ['--look'] : [] }) });
  } catch (e) { console.log(`  note  the failed steps were not run alone: ${(e && e.message) || e}`); }
  /* On a developer's machine the root is removed once the results are copied out; a CI runner is thrown away. */
  if (!out.startsWith(root + path.sep) && process.env.CI !== 'true' && !process.env.AGENT_TOWER_UI_KEEP) fs.rmSync(root, { recursive: true, force: true });
}

/* ── the window stage, in the child ── */
async function testStage() {
  const root = flag('--root'), exe = flag('--exe'), vsix = flag('--vsix'), out = OUT;
  LIVE.root = root;
  const p = profileOf(root);
  const playwright = require('playwright-core');
  const ui = require('./ui');
  const proxy = { HTTP_PROXY: NO_PROXY_TO, HTTPS_PROXY: NO_PROXY_TO, ALL_PROXY: NO_PROXY_TO, http_proxy: NO_PROXY_TO, https_proxy: NO_PROXY_TO,
    NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
  const env = cleanEnv(root, proxy);

  let failed = 0, passed = 0, notes = 0;
  const check = (cond, what, detail) => {
    if (cond) { passed++; console.log(`  ok    ${what}`); return true; }
    failed++;
    console.log(`  FAIL  ${what}${detail === undefined ? '' : `: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
    return false;
  };
  const note = (what) => { notes++; console.log(`  note  ${what}`); };

  fs.writeFileSync(path.join(p.folder, 'notes.txt'), 'A file to have an editor open that is not a conversation.\n');
  fs.mkdirSync(path.join(p.user, 'User'), { recursive: true });
  fs.writeFileSync(path.join(p.user, 'User', 'settings.json'), JSON.stringify(Object.assign({
    'telemetry.telemetryLevel': 'off', 'extensions.autoUpdate': false, 'extensions.autoCheckUpdates': false, 'update.mode': 'none',
    'workbench.startupEditor': 'none', 'workbench.tips.enabled': false, 'security.workspace.trust.enabled': false, 'window.restoreWindows': 'none',
    'workbench.colorTheme': 'Default Dark Modern', 'chat.disableAIFeatures': true, 'git.enabled': false,
    /* No npm run by VS Code's own TypeScript support, whose type acquisition fetches typings from the npm registry
       once a .js or .ts file is open (as the chat window test, test/vscode/chat/run.js). */
    'typescript.disableAutomaticTypeAcquisition': true,
    'http.proxy': NO_PROXY_TO, 'http.proxySupport': 'override', 'http.noProxy': ['127.0.0.1', 'localhost'],
    /* Draw modal dialogs, such as a work plan row's description, inside the window so Playwright can read them and
       click their buttons. VS Code's default is the system dialog on every platform. */
    /* No day's Agent Tower tip under an empty chat page's wordmark (chat/media/tower-tips.js), as in the chat window
       test (test/vscode/chat/run.js writeSettings). */
    'agentTower.chat.dailyTip': false,
    'window.dialogStyle': 'custom',
    'window.newWindowDimensions': 'maximized',
    'window.menuStyle': 'custom',
    'window.confirmBeforeClose': 'never',
    /* Breadcrumbs would put this machine's temporary folders in the screenshots. */
    'breadcrumbs.enabled': false,
    /* A terminal put back in the panel of an untrusted window makes VS Code ask for trust. */
    'terminal.integrated.hideOnStartup': 'always',
    'terminal.integrated.enablePersistentSessions': false,
    'workbench.secondarySideBar.defaultVisibility': 'hidden',
  }, LOOK ? ui.LOOK_SETTINGS : {}), null, 2));

  try {
    await ui.run({ exe, vsix, profile: p, env, playwright, out, check, note, look: LOOK, root, live: LIVE });
  } catch (e) {
    check(false, 'the window stage ran to its end', (e && e.stack) || String(e));
  }
  keepLogs(p.user, path.join(out, 'logs'));
  if (LOOK) fs.copyFileSync(path.join(HERE, '..', '..', 'shared', 'test', 'vscode', 'LOOK.md'), path.join(out, 'LOOK.md'));
  console.log(`\n${LOOK ? 'look run' : 'VS Code window'}: ${passed} passed, ${failed} failed, ${notes} notes; screenshots in ${path.join(out, 'shots')}`);
  process.exitCode = failed ? 1 : 0;
}

/* Copies the logs of every window this run opened into the results, and prints Agent Tower's own log. */
function keepLogs(user, to) {
  const from = path.join(user, 'logs');
  if (!fs.existsSync(from)) return;
  fs.cpSync(from, to, { recursive: true });
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((n) => (n.isDirectory() ? walk(path.join(d, n.name)) : [path.join(d, n.name)]));
  for (const f of walk(to).filter((f) => /Agent Tower\.log$/.test(f))) {
    console.log(`\n--- ${path.relative(to, f)}`);
    console.log(fs.readFileSync(f, 'utf8'));
  }
}

/* --plan: prints the split of the steps --shard or --within asks for, by the records of --shard-times. A command line it
   cannot read is said in one line, with exit status 2. */
function printPlan() {
  try { plainPlan(); } catch (e) { console.error(`test/vscode/run.js: ${e.message}`); process.exitCode = 2; }
}
function plainPlan() {
  const only = process.env.AGENT_TOWER_UI_STEPS || '';
  const t = shards.table();
  const subset = steps.chosen({ names: t.names, only: only ? new RegExp(only) : null, needs: t.needs });
  const read = shards.readTimes(timesPaths(), { look: LOOK });
  const times = Object.keys(read.steps).length ? read.steps : null;
  if (WITHIN) {
    const minutes = Number(WITHIN);
    if (!(minutes > 0)) throw new Error(`--within takes a number of minutes, not ${WITHIN}`);
    if (!times) throw new Error('--within needs records of step times: name them with --shard-times');
    const f = shards.fewest({ limit: minutes * 60, times, subset, t, outside: read.outside || 0 });
    const top = common.longest(f.plan.shards) + (read.outside || 0);
    const fits = top <= minutes * 60;
    console.log(fits ? `${f.count} shard${f.count === 1 ? ' keeps' : 's keep'} each within ${WITHIN} min: the longest is about ${(Math.round(top / 6) / 10).toFixed(1)} min with the time outside the steps`
      : `no number of shards keeps each within ${WITHIN} min: with ${f.count} the longest is about ${(Math.round(top / 6) / 10).toFixed(1)} min with the time outside the steps, which no more shards make shorter`);
    for (const line of shards.describe(f.plan, { read })) console.log(line);
    return;
  }
  if (!SHARD) throw new Error('--plan needs --shard <index>/<count>, or --within <minutes>');
  const { index, count } = common.parse(SHARD);
  for (const line of shards.describe(shards.plan({ count, times, subset, t }), { index, read })) console.log(line);
}

/* --plan-file <plan> --segment <name>: the segment's options in their place on the command line, and its steps in
   AGENT_TOWER_UI_STEPS (test/lib/shards.js withSegment()). */
const SEGMENT = (() => {
  try {
    const { argv, segment } = common.withSegment(args, 'core');
    if (!segment) return null;
    args.splice(0, args.length, ...argv);
    if (segment.pattern) process.env.AGENT_TOWER_UI_STEPS = segment.pattern;
    else delete process.env.AGENT_TOWER_UI_STEPS;
    return segment;
  } catch (e) { console.error(`test/vscode/run.js: ${e.message}`); process.exit(2); }
})();
/* The command line with a segment's options in it, which a failed step run alone is given (lib/reruns.js). */
const ARGV = [...args];
const CORPUS = corpusHome.given(args);
const STAGE = flag('--stage');
const OUT = flag('--out');
const VSCODE = flag('--vscode');
const LOCAL = has('--local');
const LOOK = has('--look');
/* The shard of the steps this run takes, and the records of step times its split reads (lib/shards.js). */
const SHARD = flag('--shard', process.env.AGENT_TOWER_UI_SHARD || '');
const SHARD_TIMES = flag('--shard-times', process.env.AGENT_TOWER_UI_SHARD_TIMES || '');
const PLAN = has('--plan');
const WITHIN = flag('--within');
/* How many failed steps run alone after the summary line (lib/reruns.js). */
const RERUNS = flag('--reruns', process.env.AGENT_TOWER_UI_RERUNS || '10');
/* The run's time limit in minutes, or off (lib/time-limit.js). */
const TIME_LIMIT = flag('--time-limit', process.env.AGENT_TOWER_UI_TIME_LIMIT || '');
const timesPaths = () => SHARD_TIMES.split(path.delimiter).filter(Boolean);
(async () => {
  if (STAGE === 'test') return testStage();
  if (PLAN) return printPlan();
  if (SEGMENT && SHARD) throw new Error('--segment names its steps itself: it takes no --shard');
  if (SEGMENT) console.log(`  note  segment ${SEGMENT.name} of the plan: ${SEGMENT.pattern ? `steps ${SEGMENT.pattern}` : 'every step'}${SEGMENT.args.length ? `, with ${SEGMENT.args.join(' ')}` : ''}${SEGMENT.alone ? ': the run alone of a step that failed in another run, so its failed steps do not run alone again' : ''}`);
  if (process.env.CI !== 'true' && !LOCAL) throw new Error('runs only where CI=true, or with --local: it starts VS Code and installs extensions');
  return fetchStage();
})().catch((e) => { console.error(e && e.stack || e); process.exitCode = 1; })
  .finally(() => deadline.exitWithin({ stop: () => deadline.stopRun({ window: STAGE === 'test' ? LIVE.window : timeLimit.stageWindow(LIVE), root: LIVE.root }),
    say: (line) => console.log(line) }));
