// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message queued behind a Codex turn as an update is installed, for test/vscode/chat/run.js (step
 * host-handover-queued) on the fake backend and the stand-in Codex app-server (test/fake-codex/conv.js, with
 * release-file.js letting the step release the stand-in's held turns through a file). A window of its own, with
 * agentTower.chat.runInBackground on, runs a build of the package under test whose build id differs from the
 * package's own (lib/own-build.js).
 *
 * In its host a Codex conversation runs a turn held until the step releases it, and a second message, sent while it
 * runs, waits in Codex's queue. The package under test is then installed over that build with --force, in the same
 * extensions and user data folders, and the window is only reloaded: the package under test is the newer build, whose
 * host has the older one stop all it has (host.js stopEarlier()). With nothing released:
 *
 *   - the older host stops the turn, once, on its app-server and exits, and the newer host runs alone; that
 *     app-server has gone;
 *   - the stopped turn has no reply, on its page or in Codex's record (the stand-in's saved state);
 *   - with nothing done, the queued message starts one turn of its own in the newer host, its queue empty; held too,
 *     the step releases it, and it is answered once, on its page and in Codex's record, counted again a few seconds on.
 *
 * The step takes the picture hq1-after-handover of the Codex page once the queued message is answered.
 *
 * The step prints a timeline of what it did and what the host logged, and copies the host's log and the window's logs
 * into the run's folder.
 */
const fs = require('fs');
const path = require('path');
const { hostProcesses, processesWith, stopHostFirstOnWindows } = require('./agent-host');
const { hostLines } = require('./host-handover');
const { idleCount } = require('./host-mix');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EDITOR = '#workbench\\.parts\\.editor';
const RELEASE_FILE = path.join(ROOT, 'test', 'fake-codex', 'release-file.js');
/* The first message and the one queued behind it. Both start with "hold", so the stand-in holds each turn until the
   step releases it. */
const FIRST = 'hold';
const QUEUED = 'hold the queued words';
const REPLY = `Done: ${QUEUED}`;
/* How long the older host may take to stop its conversations and exit, and the queued message's turn to begin in the
   newer one. */
const HANDOVER_MS = 120000;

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
    return f ? f.evaluate(idleCount, text).catch(() => -1) : -1;
  };
  /* The turns of Codex's record of `id` that hold the queued message, how many of them have a reply, what waits in its
     queue, and whether its first turn (the held one) has a reply. */
  const record = (id) => {
    let s = {};
    try { s = JSON.parse(fs.readFileSync(state, 'utf8')); } catch (_) { s = {}; }
    const all = (s[id] || {}).turns || [];
    const turns = all.filter((x) => (x.items || []).some((i) => i.type === 'userMessage' && JSON.stringify(i.content || []).includes(QUEUED)));
    const replied = (x) => !!x && (x.items || []).some((i) => i.type === 'agentMessage');
    return { turns: turns.length, replied: turns.filter(replied).length, queue: ((s[id] || {}).queue || []).length, firstReplied: replied(all[0]) };
  };
  const logged = () => { try { return fs.readFileSync(codexLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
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

    // Q2. Install the package under test over it and only reload the window: the older host stops all it has and
    // exits, and the newer one runs alone.
    const linesBefore = logged().length;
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
    const alone = await until(() => { const now = hostProcesses(base); return now.length === 1 && now[0].pid !== oldPid && newBuild && buildOfProc(now[0]) === newBuild ? now : null; }, HANDOVER_MS);
    const newPid = alone ? alone[0].pid : 0;
    const stops = hostLogLines().some((l) => l.pid === newPid && /it stops its 1 conversation\(s\) and lets go of them/.test(l.text));
    mark(`the newer host runs alone ${!!alone}`);
    check(!!alone && stops, `${label}: with the Codex turn running, the older host stops its conversation and exits, and the host of the newer build runs alone`, { newBuild, hosts: hostProcesses(base), stops });

    // Q3. The turn stopped, once, on the app-server that ran it, which has gone.
    const interrupts = logged().slice(linesBefore).filter((l) => l.method === 'turn/interrupt' && l.params && l.params.threadId === cx).length;
    const gone = await until(() => (servers.every((pid) => !appServers().includes(pid)) ? true : null), 30000);
    check(interrupts === 1 && !!gone, `${label}: the turn is stopped once on the app-server that ran it, and that app-server has gone`, { interrupts, before: servers, now: appServers() });

    // Q4. With nothing done, the queued message starts one turn of its own in the newer host; the stopped turn has no reply.
    const began = await until(() => { const k = record(cx); return k.turns >= 1 && k.queue === 0 ? k : null; }, HANDOVER_MS);
    await front(cx, 30000);
    const stoppedReply = await until(async () => { const f = await t.frameWith(w.page, '#input', 2000, cx); return f ? f.evaluate((x) => (document.getElementById('log') || {}).textContent.split(x).length - 1, `Done: ${FIRST}`).catch(() => null) : null; }, 15000);
    mark(`the queued message's turn began ${!!began}; Codex's record: ${JSON.stringify(record(cx))}`);
    check(!!began && began.turns === 1 && stoppedReply === 0 && !record(cx).firstReplied,
      `${label}: with nothing done, the queued message starts one turn of its own in the newer host, its queue empty, and the stopped turn has no reply`, { record: record(cx), stoppedReply });

    // Q5. Released, it is answered once, on its page and in Codex's record, and still once 3 s on.
    mark('releasing the queued message\'s turn');
    releaseNow();
    const replies = await until(async () => { const k = await countIdle(cx, REPLY); return k >= 1 ? k : null; }, 60000);
    await sleep(3000);
    const again = await countIdle(cx, REPLY);
    const words = await countIdle(cx, QUEUED);
    const kept = record(cx);
    const bar = await until(async () => { const f = await t.frameWith(w.page, '#input', 2000, cx); return f ? f.evaluate(() => ({ paused: /Queue paused/.test(document.body.innerText) })).catch(() => null) : null; }, 10000);
    mark(`its page has the reply ${replies || 0} time(s), ${again} 3 s on, and the message's words ${words} time(s); Codex's record has ${kept.turns} turn(s) of it, ${kept.replied} with a reply`);
    check(replies === 1 && again === 1 && words === 2 && !!bar && !bar.paused, `${label}: the queued message gets exactly one reply on its page, counted again 3 s on, with no word that the queue is paused`, { replies, again, words, bar });
    check(kept.turns === 1 && kept.replied === 1 && kept.queue === 0, `${label}: Codex's record holds one turn for the queued message, with its reply`, kept);
    await front(cx);
    await w.page.mouse.move(2, 450);
    await t.shot('hq1-after-handover', { on: w.page, part: EDITOR, features: ['host handover queued'],
      expect: `A Codex chat tab in front, after an update stopped the conversation of the earlier version: its page has the message "${FIRST}" with no reply "Done: ${FIRST}" (that turn was stopped), then the message "${QUEUED}" with the reply "${REPLY}", once; its message box at the foot is empty and idle, with no queued message above it and no word that the queue is paused. No blank page, no error notice.` });
    out = { replies, again, words, kept };
  } finally {
    const lines = hostLogLines();
    for (const l of lines.filter((x) => /handing the host over|handing the conversations over|moves to the newer host|goes on here|asks the host to hand|took a message|carried|stdin: write after end|app-server exited|listening on|took on .* program|stops its|queue|stopped/.test(x.text))) {
      marks.push({ at: l.at, what: `host ${l.pid}: ${l.text.replace(/ on \S+host\.sock/, '')}` });
    }
    const t0 = marks.length ? Math.min(...marks.map((m) => m.at)) : 0;
    for (const m of marks.sort((a, b) => a.at - b.at)) console.log(`  note  ${label} ${new Date(m.at).toISOString().slice(11, 23)} (+${((m.at - t0) / 1000).toFixed(1)} s) ${m.what}`);
    if (out) console.log(`  note  ${label} result: the reply on the page ${out.replies} time(s), ${out.again} 3 s on`);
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
