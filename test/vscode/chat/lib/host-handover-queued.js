// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message queued behind a Codex turn when the turn ends just as the conversation host may hand over to a newer
 * build, for test/vscode/chat/run.js (step host-handover-queued) on the fake backend and the stand-in Codex app-server
 * (test/fake-codex/conv.js, with release-file.js letting the step release the stand-in's held turns through a file). A
 * window of its own, with agentTower.chat.runInBackground on, runs a build of the package under test whose build id
 * differs from the package's own (lib/own-build.js).
 *
 * In its host a Codex conversation runs a turn held until the step releases it, and a second message, sent while it
 * runs, waits in Codex's queue. The package under test is then installed over that build with --force, in the same
 * extensions and user data folders, and the window is only reloaded: the package under test is the newer build, whose
 * host starts beside the older one, and the older host keeps the conversation while its turn runs (host.js retire()).
 * The step releases the turn. Codex starts the queued message as a turn of its own a moment after the turn before it
 * has completed, in the same app-server; that turn too is held, and the step releases it a few seconds later. The
 * queued message has to be answered once, on its page and in Codex's record (the stand-in's saved state), by the
 * app-server that ran from the start. Then the conversation goes to the newer host and the older host exits.
 *
 * The step takes the picture hq1-after-handover of the Codex page once the newer host runs alone.
 *
 * The step prints a timeline of what it did and what the host logged, and copies the host's log and the window's logs
 * into the run's folder.
 */
const fs = require('fs');
const path = require('path');
const { hostProcesses, processesWith, stopHostFirstOnWindows } = require('./agent-host');
const { hostLines } = require('./host-handover');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EDITOR = '#workbench\\.parts\\.editor';
const RELEASE_FILE = path.join(ROOT, 'test', 'fake-codex', 'release-file.js');
/* The first message and the one queued behind it. Both start with "hold", so the stand-in holds each turn until the
   step releases it. */
const FIRST = 'hold';
const QUEUED = 'hold the queued words';
const REPLY = `Done: ${QUEUED}`;
/* How long the host may take to hand over once asked. */
const HANDOVER_MS = 120000;
/* How long the queued message's turn runs before the step releases it. */
const QUEUED_RUNS_MS = 5000;

/* The build id in the path of the host copy a host process runs from (src/agent-host/install.js names each copy after
   its build). */
const buildOfProc = (proc) => { const m = /[\\/]host[\\/][^\\/\s"]+-([0-9a-f]{12})[\\/]+src[\\/]+agent-host[\\/]+main\.js/.exec(proc ? proc.args : ''); return m ? m[1] : ''; };

/* t: { check, shot, until, sleep, frameWith, second, root, home, vsix, code, env, out } */
async function run(t) {
  const { check, until, sleep } = t;
  const label = 'host-handover-queued';
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const { readClaim } = require(path.join(ROOT, 'src', 'agent-host', 'handoff.js'));
  const base = path.join(t.home, '.agent-tower');
  const d = dirs(base);
  const hostLog = path.join(d.run, 'host.log');
  /* No host of an earlier step on this home, nor a build.json in d.run, the record of the build an earlier window asked
     the host to run. */
  await askHost('stop', { d }).catch(() => null);
  await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  for (const f of [path.join(d.run, 'build.json'), d.stopped]) { try { fs.rmSync(f, { force: true }); } catch (_) { /* none */ } }
  let logFrom = 0;
  try { logFrom = fs.statSync(hostLog).size; } catch (_) { logFrom = 0; }
  const marks = [];
  const mark = (what) => { marks.push({ at: Date.now(), what }); };

  const name = 'hq';
  const exts = path.join(t.root, `exts-${name}`);
  const user = path.join(t.root, `user-${name}`);
  const codexLog = path.join(t.root, `${name}-codex.jsonl`);
  const state = path.join(t.root, `${name}-codex-state.json`);
  const release = path.join(t.root, `${name}-release`);
  let released = 0;
  const releaseNow = () => { released += 1; fs.writeFileSync(release, String(released)); };
  /* On the stand-in's command line, so that this step finds its own app-server among the machine's processes. */
  const runMark = `--hq-run=${process.pid}-${Date.now()}`;
  const appServers = () => processesWith(runMark).filter((p) => p.args.includes('fake-codex-app-server.js')).map((p) => p.pid).sort((a, b) => a - b);
  const w = await t.second({ 'agentTower.chat.runInBackground': true,
    'agentTower.chat.codex.channels': [{ name: 'Codex stand-in', program: process.execPath, args: [FAKE_CODEX, runMark],
      env: { FAKE_CODEX_LOG: codexLog, FAKE_CODEX_EXTRA: RELEASE_FILE, FAKE_CONV_STATE: state, FAKE_CODEX_RELEASE: release } }] }, name, { ownBuild: true });
  const install = (pkg) => t.code(['--install-extension', pkg, `--extensions-dir=${exts}`, `--user-data-dir=${user}`, '--force'], t.env);
  const reloaded = async () => { await w.reload(); return until(() => w.ext('return !!(api && api.test);').catch(() => false), 60000); };
  const tabs = () => w.call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => x.input.uri.path.split("/")[1]);`).catch(() => []);
  const front = async (id, ms = 30000) => {
    await w.call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
      if (t) await vscode.commands.executeCommand("vscode.openWith", t.input.uri, "agentTower.chat.chat", { viewColumn: t.group.viewColumn, preview: false }); return !!t;`, id).catch(() => {});
    return t.frameWith(w.page, '#input', ms, id);
  };
  const say = async (id, words) => {
    for (let k = 0; k < 2; k++) {
      const f = await front(id);
      const ready = f ? await until(() => f.evaluate(() => { const i = document.getElementById('input'); return !!i && !i.disabled && !i.readOnly || null; }).catch(() => null), 20000) : null;
      if (!ready) continue;
      try { await f.fill('#input', words, { timeout: 10000 }); await f.press('#input', 'Enter'); return f; } catch (_) { await sleep(1000); }
    }
    return null;
  };
  /* How many times `text` is in the page of `id`, brought to the front, once it is idle; -1 while it is not. */
  const countIdle = async (id, text) => {
    const f = await t.frameWith(w.page, '#input', 2000, id);
    return f ? f.evaluate((x) => (document.body.dataset.status === 'idle' ? (document.body.innerText.split(x).length - 1) : -1), text).catch(() => -1) : -1;
  };
  /* The turns of Codex's record of `id` that hold the queued message, and how many of them have a reply. */
  const record = (id) => {
    let s = {};
    try { s = JSON.parse(fs.readFileSync(state, 'utf8')); } catch (_) { s = {}; }
    const turns = ((s[id] || {}).turns || []).filter((x) => (x.items || []).some((i) => i.type === 'userMessage' && JSON.stringify(i.content || []).includes(QUEUED)));
    return { turns: turns.length, replied: turns.filter((x) => (x.items || []).some((i) => i.type === 'agentMessage')).length };
  };
  const hostLogLines = () => hostLines(hostLog, logFrom);
  let out = null;
  try {
    // Q1. In the host of the window's own build: a Codex turn held, a message queued behind it.
    check(await w.ext('return api.test.usesHost();') === true, `${label}: the window runs its conversations in the conversation host`);
    const known = (await tabs()) || [];
    await w.call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const cxStart = await until(async () => ((await tabs()) || []).find((x) => !known.includes(x)) || null, 20000) || '';
    const fc = cxStart ? await say(cxStart, FIRST) : null;
    const cx = fc ? await until(async () => { const id = await fc.evaluate(() => document.body.dataset.conversation || '').catch(() => ''); return id && id !== cxStart ? id : null; }, 30000) || cxStart : '';
    const working = !!cx && !!(await until(async () => { const f = await t.frameWith(w.page, '#input', 2000, cx); return f ? f.evaluate(() => document.body.dataset.status === 'working' || null).catch(() => null) : null; }, 30000));
    check(working, `${label}: a Codex conversation has a turn running, held by the stand-in`, { cxStart, cx });
    mark('the Codex turn runs');
    const fq = cx ? await say(cx, QUEUED) : null;
    const queued = !!fq && !!(await until(() => hostLogLines().some((l) => /: the conversation took a message \(queued\)/.test(l.text)) || null, 30000));
    check(queued, `${label}: a message sent while it runs waits in Codex's queue`);
    mark('a message is queued behind the turn');
    const first = hostProcesses(base);
    const oldBuild = buildOfProc(first[0]);
    check(first.length === 1 && !!oldBuild, `${label}: exactly one host runs, from the copy of the window's own build`, first);
    const servers = appServers();
    check(servers.length === 1, `${label}: one stand-in app-server runs the conversation`, servers);

    // Q2. Install the package under test over it and only reload the window: the host of the newer build starts beside
    // the older one, which keeps the conversation while its turn runs.
    mark('installing the package under test');
    const r1 = install(t.vsix);
    check(r1.status === 0, `${label}: the package under test installs over the window's own build, in the same folders`, r1.out);
    mark('reloading the window');
    await reloaded();
    mark('the window is up again');
    /* The reloaded window claims its build once it has connected, a moment after it is up on a slower machine. */
    const claim = await until(() => { const c = readClaim(d); return c && c.build && c.build !== oldBuild ? c : null; }, 30000) || readClaim(d);
    check(!!claim && !!claim.build && claim.build !== oldBuild, `${label}: the newer build is claimed`, { claim, oldBuild });
    const newBuild = (claim && claim.build) || '';
    const oldPid = first[0] ? first[0].pid : 0;
    const both = await until(() => { const now = hostProcesses(base); return now.length === 2 && now.some((p) => p.pid === oldPid) && newBuild && now.some((p) => buildOfProc(p) === newBuild) ? now : null; }, HANDOVER_MS);
    mark(`the host of the newer build runs beside the older one ${!!both}`);
    check(!!both, `${label}: with the Codex turn running, the host of the newer build starts beside the older one`, { newBuild, hosts: hostProcesses(base) });
    const runningThere = !!(await until(async () => { const f = await t.frameWith(w.page, '#input', 2000, cx); return f ? f.evaluate(() => document.body.dataset.status === 'working' || null).catch(() => null) : null; }, 30000));
    /* The newer host starts an app-server of its own for its listings. */
    check(runningThere && servers.every((pid) => appServers().includes(pid)), `${label}: the turn still runs, in the same app-server`, { runningThere, before: servers, now: appServers() });

    // Q3. The turn released: Codex starts the queued message at once in the same app-server, which is held too.
    mark('releasing the first turn');
    releaseNow();
    await sleep(QUEUED_RUNS_MS);
    const during = hostProcesses(base);
    mark(`${QUEUED_RUNS_MS / 1000} s on, the hosts run builds ${during.map((p) => buildOfProc(p) || 'none').join(', ')}`);
    const stillThere = !hostLogLines().some((l) => l.pid === oldPid && l.text.startsWith(`codex:${cx} moves to the newer host`));
    check(stillThere && servers.every((pid) => appServers().includes(pid)), `${label}: while the queued message's turn runs, the conversation is still in the older host, on the app-server that ran from the start`,
      { stillThere, before: servers, now: appServers() });
    mark('releasing the queued message\'s turn');
    releaseNow();

    // Q4. The queued message answered once, on its page and in Codex's record.
    await front(cx, 30000);
    const replies = await until(async () => { const k = await countIdle(cx, REPLY); return k >= 1 ? k : null; }, 30000);
    await sleep(2000);
    const words = await countIdle(cx, QUEUED);
    const kept = record(cx);
    mark(`its page has the reply ${replies || 0} time(s) and the message's words ${words} time(s); Codex's record has ${kept.turns} turn(s) of it, ${kept.replied} with a reply`);
    check(replies === 1 && words === 2, `${label}: the queued message gets exactly one reply on its page`, { replies, words });
    check(kept.turns === 1 && kept.replied === 1, `${label}: Codex's record holds one turn for the queued message, with its reply`, kept);
    // Q5. Then the conversation goes to the newer host, and the older host exits.
    const alone = await until(() => { const now = hostProcesses(base); return now.length === 1 && buildOfProc(now[0]) === newBuild ? now : null; }, HANDOVER_MS);
    const wentOut = hostLogLines().some((l) => l.pid === oldPid && l.text.startsWith(`codex:${cx} moves to the newer host`));
    mark(`the conversation went to the newer host ${wentOut}; the newer host runs alone ${!!alone}`);
    check(!!alone && wentOut, `${label}: once its turns are over the conversation goes to the newer host, and the older host exits`, { hosts: hostProcesses(base), wentOut });
    await front(cx);
    await w.page.mouse.move(2, 450);
    await t.shot('hq1-after-handover', { on: w.page, part: EDITOR, features: ['host handover queued'],
      expect: `A Codex chat tab in front: its page has the message "${FIRST}" with the reply "Done: ${FIRST}", then the message "${QUEUED}" with the reply "${REPLY}", each reply once; its message box at the foot is empty and idle, with no queued message above it. No blank page, no error notice, no note that a turn was stopped or interrupted.` });
    out = { handedOver: wentOut, replies, words, kept };
  } finally {
    const lines = hostLogLines();
    for (const l of lines.filter((x) => /handing the host over|handing the conversations over|moves to the newer host|goes on here|asks the host to hand|took a message|carried|stdin: write after end|app-server exited|listening on|took on .* program/.test(x.text))) {
      marks.push({ at: l.at, what: `host ${l.pid}: ${l.text.replace(/ on \S+host\.sock/, '')}` });
    }
    const t0 = marks.length ? Math.min(...marks.map((m) => m.at)) : 0;
    for (const m of marks.sort((a, b) => a.at - b.at)) console.log(`  note  ${label} ${new Date(m.at).toISOString().slice(11, 23)} (+${((m.at - t0) / 1000).toFixed(1)} s) ${m.what}`);
    if (out) console.log(`  note  ${label} result: ${out.handedOver ? 'handed over' : 'no hand-over in the log'}; the reply on the page ${out.replies} time(s)`);
    if (w && w.page) await w.page.screenshot({ path: path.join(t.out, `${name}-last.png`) }).catch(() => {});
    try { fs.writeFileSync(path.join(t.out, `${name}-host.log`), fs.readFileSync(hostLog).subarray(logFrom)); } catch (_) { /* none */ }
    try { fs.copyFileSync(codexLog, path.join(t.out, `${name}-codex.jsonl`)); } catch (_) { /* none */ }
    try { fs.copyFileSync(state, path.join(t.out, `${name}-codex-state.json`)); } catch (_) { /* none */ }
    await stopHostFirstOnWindows({ askHost, d, base, until });
    await w.close().catch(() => {});
    try { fs.cpSync(path.join(user, 'logs'), path.join(t.out, `${name}-window-logs`), { recursive: true }); } catch (_) { /* none */ }
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
    /* Again, with how the last host ended. */
    try { fs.writeFileSync(path.join(t.out, `${name}-host.log`), fs.readFileSync(hostLog).subarray(logFrom)); } catch (_) { /* none */ }
    for (const pid of appServers()) { try { process.kill(pid, 'SIGTERM'); } catch (_) { /* gone */ } }
    for (const f of [path.join(d.run, 'build.json'), d.stopped]) { try { fs.rmSync(f, { force: true }); } catch (_) { /* none */ } }
  }
  return out;
}

module.exports = { run };
