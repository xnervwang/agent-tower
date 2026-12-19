// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A hand-over one conversation at a time (src/agent-host/host.js retire(), relay.js), for test/vscode/chat/run.js
 * (step host-handover-each) on the stand-in claude program. A window of its own, with agentTower.chat.runInBackground
 * on, runs a build of its own of the package under test (lib/own-build.js), so that both hosts are of builds that hand
 * over this way.
 *
 * In its host two Claude Code conversations: one runs a turn whose command is held until the step writes a file, one is
 * idle. The package under test is installed over that build with --force and the window only reloaded. Then:
 *
 *   - the idle conversation goes to the newer host at once, while the busy one stays in the earlier host, both hosts
 *     running;
 *   - a message is sent to each: the idle one answers it through the newer host; the busy one queues it behind its
 *     turn in the earlier host;
 *   - the step ends the held command: the turn ends with its reply, then the queued message's turn, and the busy
 *     conversation goes to the newer host; the earlier host exits;
 *   - each message reached a claude program once (the stand-in's log of what it read), and the busy conversation
 *     answers one more message through the newer host.
 *
 * While both hosts run, and before and after, it prints the hosts', runners' and claude programs' count and resident
 * memory (on Linux, from /proc), for what the overlap costs. It takes the picture he1-after-handover of the busy
 * conversation's page once the newer host runs alone.
 *
 * The step prints a timeline of what it did and what the hosts logged, and copies the host log and the window's logs
 * into the run's folder.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { hostProcesses, processesWith, stopHostFirstOnWindows } = require('./agent-host');
const { hostLines } = require('./host-handover');
const { HOLD } = require('../helper/stand-in-turns/host-mix');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const EDITOR = '#workbench\\.parts\\.editor';
const TRANSCRIPT = { CLAUDE_STAND_IN_TRANSCRIPT: '1' };
/* How long the hosts may take to move a conversation, and the earlier host to exit once the last one has gone. */
const MOVE_MS = 90000;

/* The build id in the path of the host copy a host process runs from (src/agent-host/install.js names each copy after
   its build). */
const buildOfProc = (proc) => { const m = /[\\/]host[\\/][^\\/\s"]+-([0-9a-f]{12})[\\/]+src[\\/]+agent-host[\\/]+main\.js/.exec(proc ? proc.args : ''); return m ? m[1] : ''; };

/* Resident memory of process `pid` in KB, from /proc on Linux; 0 elsewhere or once it is gone. */
function rssOf(pid) {
  try { const m = /VmRSS:\s+(\d+)\s+kB/.exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8')); return m ? Number(m[1]) : 0; } catch (_) { return 0; }
}

/* t: { check, shot, until, sleep, frameWith, second, root, folder, home, vsix, code, env, out } */
async function run(t) {
  const { check, until, sleep } = t;
  const label = 'host-handover-each';
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const { readClaim } = require(path.join(ROOT, 'src', 'agent-host', 'handoff.js'));
  const base = path.join(t.home, '.agent-tower');
  const d = dirs(base);
  const hostLog = path.join(d.run, 'host.log');
  await askHost('stop', { d }).catch(() => null);
  await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  for (const f of [path.join(d.run, 'build.json'), d.stopped]) { try { fs.rmSync(f, { force: true }); } catch (_) { /* none */ } }
  let logFrom = 0;
  try { logFrom = fs.statSync(hostLog).size; } catch (_) { logFrom = 0; }
  const marks = [];
  const mark = (what) => { marks.push({ at: Date.now(), what }); };
  const name = 'he';
  const exts = path.join(t.root, `exts-${name}`);
  const user = path.join(t.root, `user-${name}`);
  const hold = path.join(t.root, `${name}-release`);
  const w = await t.second({ 'agentTower.chat.runInBackground': true }, name, { ownBuild: true });
  const install = (pkg) => t.code(['--install-extension', pkg, `--extensions-dir=${exts}`, `--user-data-dir=${user}`, '--force'], t.env);
  const reloaded = async () => { await w.reload(); return until(() => w.ext('return !!(api && api.test);').catch(() => false), 60000); };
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
  /* Brings the tab of `id` to the front and waits until its page is idle with `text` in its replies at least `times`
     times: the count, or null. */
  const replied = async (id, text, times = 1, ms = 60000) => { await front(id, 15000); return until(async () => {
    const f = await t.frameWith(w.page, '#input', 2000, id);
    const k = f ? await f.evaluate((x) => (document.body.dataset.status === 'idle'
      ? [...document.querySelectorAll('#log .msg.reply')].map((r) => r.textContent).join('\n').split(x).length - 1 : -1), text).catch(() => -1) : -1;
    return k >= times ? k : null;
  }, ms); };
  const working = async (id) => { const f = await front(id, 15000); return !!f && !!(await until(() => f.evaluate(() => document.body.dataset.status === 'working' || null).catch(() => null), 10000)); };
  const hostLogLines = () => hostLines(hostLog, logFrom);
  /* What the overlap costs: the hosts', runners' and claude programs' count and resident memory now. */
  const cost = () => {
    const hosts = hostProcesses(base);
    const runners = processesWith(path.join(base, 'runner')).filter((p) => /runner\.js/.test(p.args));
    const programs = processesWith(common.STAND_IN);
    const sum = (list) => list.reduce((n, p) => n + rssOf(p.pid), 0);
    return { hosts: hosts.length, hostsKB: sum(hosts), hostKB: hosts.map((p) => rssOf(p.pid)), runners: runners.length, runnersKB: sum(runners), programs: programs.length, programsKB: sum(programs) };
  };
  const opened = [];
  let out = null;
  try {
    // E1. In the host of the window's own build: a turn held, and an idle conversation.
    check(await w.ext('return api.test.usesHost();') === true, `${label}: the window runs its conversations in the conversation host`);
    const tOf = { page: w.page, call: w.call, check, until, folder: t.folder, root: t.root };
    const busy = await common.open(tOf, name, TRANSCRIPT);
    if (busy) { opened.push(busy); await busy.send(`[turn:host-mix] hold ${hold}`); }
    check(!!busy && !!(await until(() => busy.f.evaluate(() => /Running a long command/.test(document.getElementById('log').textContent) || null), 30000)),
      `${label}: a Claude Code conversation runs a command that has not ended`);
    const idle = await common.open(tOf, name, TRANSCRIPT);
    if (idle) { opened.push(idle); await idle.send('Say the single word idlebefore'); }
    check(!!idle && !!(await idle.ended('idlebefore')), `${label}: another answers and is idle`);
    const first = hostProcesses(base);
    const oldBuild = buildOfProc(first[0]);
    const oldPid = first.length ? first[0].pid : 0;
    check(first.length === 1 && !!oldBuild, `${label}: one host runs, from the copy of the window's own build`, first);
    const before = cost();
    mark(`before the update: ${JSON.stringify(before)}`);

    // E2. The package under test installed over it, the window only reloaded: the idle one goes at once.
    mark('installing the package under test');
    const r1 = install(t.vsix);
    check(r1.status === 0, `${label}: the package under test installs over the window's own build, in the same folders`, r1.out);
    await reloaded();
    mark('the window is up again');
    const claim = await until(() => { const c = readClaim(d); return c && c.build && c.build !== oldBuild ? c : null; }, 30000) || readClaim(d);
    const newBuild = (claim && claim.build) || '';
    check(!!newBuild && newBuild !== oldBuild, `${label}: the newer build is claimed`, { claim, oldBuild });
    const both = await until(() => { const now = hostProcesses(base); return now.length === 2 && now.some((p) => p.pid === oldPid) && now.some((p) => buildOfProc(p) === newBuild) ? now : null; }, MOVE_MS);
    const idleKey = `claude:${idle ? idle.id : ''}`;
    const busyKey = `claude:${busy ? busy.id : ''}`;
    const movedOut = (key) => hostLogLines().some((l) => l.pid === oldPid && l.text.startsWith(`${key} moves to the newer host`));
    const idleWent = await until(() => movedOut(idleKey) || null, MOVE_MS);
    mark(`two hosts run ${!!both}; the idle conversation went ${!!idleWent}`);
    check(!!both, `${label}: the host of the newer build runs beside the earlier one`, { hosts: hostProcesses(base), newBuild });
    check(!!idleWent && !movedOut(busyKey) && !!(await working(busy.id)),
      `${label}: the idle conversation goes to the newer host at once, and the busy one stays in the earlier host with its turn running`, { idleWent: !!idleWent });
    const during = cost();
    mark(`while both hosts run: ${JSON.stringify(during)}`);
    console.log(`  note  ${label} overlap cost: before ${JSON.stringify(before)}; while both hosts run ${JSON.stringify(during)}`);

    // E3. A message to each meanwhile.
    check(!!(await say(idle.id, 'Say the single word idlenew')) && !!(await replied(idle.id, 'idlenew', 1)), `${label}: the idle conversation answers a message through the newer host`);
    check(!!(await say(busy.id, 'Say the single word busyqueued')), `${label}: a message is sent to the busy one while its turn runs`);
    await sleep(2000);
    check(!movedOut(busyKey) && !!(await working(busy.id)), `${label}: the busy one is still in the earlier host, its turn running`);

    // E4. The command ends: its turn and the queued message's turn end there, then it goes, and the earlier host exits.
    mark('ending the held command');
    fs.writeFileSync(hold, 'go');
    const heldEnded = !!(await replied(busy.id, HOLD.done, 1, 60000));
    const queuedEnded = !!(await replied(busy.id, 'busyqueued', 1, 60000));
    check(heldEnded && queuedEnded, `${label}: the held turn ends with its reply, then the queued message's turn`, { heldEnded, queuedEnded });
    const busyWent = await until(() => movedOut(busyKey) || null, MOVE_MS);
    const alone = await until(() => { const now = hostProcesses(base); return now.length === 1 && buildOfProc(now[0]) === newBuild ? now : null; }, MOVE_MS);
    mark(`the busy conversation went ${!!busyWent}; the newer host runs alone ${!!alone}`);
    check(!!busyWent && !!alone, `${label}: then the busy conversation goes to the newer host, and the earlier host exits`, { hosts: hostProcesses(base) });
    const after = cost();
    mark(`after the earlier host exits: ${JSON.stringify(after)}`);
    console.log(`  note  ${label} after the earlier host exits: ${JSON.stringify(after)}`);
    check(!!(await say(busy.id, 'Say the single word busyafter')) && !!(await replied(busy.id, 'busyafter', 1)), `${label}: the busy conversation answers a message through the newer host`);

    // E5. Each message reached a claude program once.
    await sleep(1500);
    const read = (busy ? busy.received() : []).filter((x) => typeof x.received === 'string');
    const times = (words) => read.filter((x) => x.received.includes(words)).length;
    const counts = { idlenew: times('Say the single word idlenew'), busyqueued: times('Say the single word busyqueued'), busyafter: times('Say the single word busyafter'), hold: times('[turn:host-mix] hold') };
    mark(`messages read by the claude programs: ${JSON.stringify(counts)}`);
    check(counts.idlenew === 1 && counts.busyqueued === 1 && counts.busyafter === 1 && counts.hold === 1, `${label}: each message reached a claude program once`, counts);
    const repliesOnce = { idle: await replied(idle.id, 'idlenew', 1, 15000), busy: await replied(busy.id, 'busyqueued', 1, 15000) };
    check(repliesOnce.idle === 1 && repliesOnce.busy === 1, `${label}: and each was answered once on its page`, repliesOnce);
    await front(busy.id);
    await w.page.mouse.move(2, 450);
    await t.shot('he1-after-handover', { on: w.page, part: EDITOR, features: ['host handover each'],
      expect: `A Claude Code chat tab in front: its page has the message "[turn:host-mix] hold" and a path, the reply "Running a long command.", a Bash call of "${HOLD.command}" shown finished, the reply "${HOLD.done}", then the message "Say the single word busyqueued" with the reply "busyqueued", then "Say the single word busyafter" with the reply "busyafter", each reply once; its message box at the foot is empty and idle. No blank page, no error notice, no note that a turn was stopped.` });
    out = { before, during, after, counts };
  } finally {
    const lines = hostLogLines();
    for (const l of lines.filter((x) => /hands its conversations over|handing the conversations over|moves to the newer host|takes the conversations over|goes on here|relaying|every conversation has gone|listening on|stopped/.test(x.text))) {
      marks.push({ at: l.at, what: `host ${l.pid}: ${l.text.replace(/ on \S+host\.sock/, '')}` });
    }
    const t0 = marks.length ? Math.min(...marks.map((m) => m.at)) : 0;
    for (const m of marks.sort((a, b) => a.at - b.at)) console.log(`  note  ${label} ${new Date(m.at).toISOString().slice(11, 23)} (+${((m.at - t0) / 1000).toFixed(1)} s) ${m.what}`);
    if (w && w.page) await w.page.screenshot({ path: path.join(t.out, `${name}-last.png`) }).catch(() => {});
    try { fs.writeFileSync(path.join(t.out, `${name}-host.log`), fs.readFileSync(hostLog).subarray(logFrom)); } catch (_) { /* none */ }
    for (const c of opened) { try { fs.copyFileSync(c.log, path.join(t.out, `${name}-stand-in.jsonl`)); } catch (_) { /* none */ } }
    for (const c of opened) await c.close().catch(() => {});
    await stopHostFirstOnWindows({ askHost, d, base, until });
    await w.close().catch(() => {});
    try { fs.cpSync(path.join(user, 'logs'), path.join(t.out, `${name}-window-logs`), { recursive: true }); } catch (_) { /* none */ }
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
    for (const f of [path.join(d.run, 'build.json'), d.stopped]) { try { fs.rmSync(f, { force: true }); } catch (_) { /* none */ } }
  }
  return out;
}

module.exports = { run };
