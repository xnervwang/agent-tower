// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's background work, on what the agent map, the notices and the window show of it:
 *   - a background command's or monitor's name in full and its command (background.js wholeName());
 *   - the `claude -p` workers off Linux, found by the session ids the conversation's Bash commands gave
 *     (background.js workerIdsIn(), left-running.js named() and namedSnapshot()), and stopped on macOS, and on Windows
 *     once its creation time tells it from a later process (stop.js; 96zzz-engine-claude-win-worker.js);
 *   - the background work that stopped with a process another window let go, told to the window that took the
 *     conversation up (background.js stopped(), notices.js recordStopped() and takeStopped());
 *   - the Detached sessions row of Account & usage (notices.js rows());
 *   - the work plan in the window: the notice for a Claude Code switch changed outside Custom, and the token mode
 *     followed as soon as the plugin is installed (chat/src/host/claude-work-plan.js).
 * The messages are shaped like those of Claude Code 2.1.346; ids, pids and times are made up.
 */
const fs = require('fs');
const path = require('path');

const S = '7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d';
const W1 = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const W2 = '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f';
const W3 = '3d4e5f6a-7b8c-4d9e-8f0a-2b3c4d5e6f7a';

module.exports = async ({ eq, tmp, root, wait }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const B = require(path.join(C, 'background.js'));
  const LR = require(path.join(C, 'left-running.js'));
  const ST = require(path.join(C, 'stop.js'));
  const N = require(path.join(C, 'notices.js'));
  const { NOTICE_END } = require(path.join(root, 'chat', 'src', 'notices.js'));
  const T0 = Date.parse('2026-12-14T10:00:00.000Z');
  let clock = T0;
  const now = () => clock;
  const sys = (subtype, fields) => ({ type: 'system', subtype, session_id: S, ...fields });
  const bg = (evs) => evs.filter((e) => e.type === 'background').map((e) => { const x = { ...e }; delete x.at; return x; });

  /* ── A background command's name and command ── */
  {
    const w = B.createWork({ now });
    const long = 'Run the whole unit check suite on the second build machine and keep its log for the report';
    w.call('tu1', 'Bash', { command: 'node test/check.js > check.log 2>&1', description: long, run_in_background: true });
    const listed = w.system(sys('background_tasks_changed', { tasks: [{ task_id: 'b1', task_type: 'local_bash', description: 'Run the whole unit check suite on...', start_time: T0 }] }));
    const started = w.system(sys('task_started', { task_id: 'b1', tool_use_id: 'tu1', description: 'Run the whole unit check suite on...', is_backgrounded: true, task_type: 'local_bash' }));
    w.result('tu1', { meta: { backgroundTaskId: 'b1' }, text: 'Command running in background with ID: b1.' });
    eq([bg(listed), bg(started)], [[], [{ type: 'background', id: 'tu1', kind: 'shell', title: long, status: 'running', taskId: 'b1', command: 'node test/check.js > check.log 2>&1' }]],
      'a background command the program names by the start of its description runs under the whole description, with its command');
    eq(w.pending(), [{ kind: 'command', label: long }], 'and is pending under that name');
    const ended = w.system(sys('task_notification', { task_id: 'b1', tool_use_id: 'tu1', status: 'completed', summary: 'Background command "Run the whole unit check suite on..." completed (exit code 0)' }));
    eq(bg(ended).map((e) => [e.title, e.command, e.outcome, e.exitCode]), [[long, 'node test/check.js > check.log 2>&1', 'completed', 0]], 'its end keeps the name and the command');

    const m = B.createWork({ now });
    m.call('tu2', 'Monitor', { command: 'tail -f app.log | grep ERROR', description: 'Errors in app.log' });
    const own = m.system(sys('task_started', { task_id: 'b2', tool_use_id: 'tu2', description: 'Watch the server', is_backgrounded: true, task_type: 'local_bash' }));
    eq(bg(own).map((e) => [e.kind, e.title, e.command]), [['monitor', 'Watch the server', 'tail -f app.log | grep ERROR']],
      'a name that is not the start of the call\'s description is kept; the command still comes with it');
    const none = m.system(sys('task_started', { task_id: 'b3', tool_use_id: 'tu-unseen', description: 'Something the program named...', is_backgrounded: true, task_type: 'local_bash' }));
    eq(bg(none).map((e) => [e.title, 'command' in e]), [['Something the program named...', false]], 'without the call that started it, the program\'s name stays and no command is given');
    eq([B.wholeName('Run the...', { command: 'Run the job twice' }), B.wholeName('', { description: 'Sleep' }), B.wholeName('Sleep', { description: 'Sleep' }),
      B.wholeName('Run the job…', { description: 'Run the job twice' })],
    ['Run the job twice', 'Sleep', '', 'Run the job twice'], 'without a description the command fills in; a name already whole is kept; both ellipses are understood');
  }

  /* ── The workers a Bash command started, by their session ids ── */
  {
    eq([B.workerIdsIn(`claude -p --session-id ${W1} "check the build"`), B.workerIdsIn(`cd x && claude --print --resume=${W2.toUpperCase()} hello`),
      B.workerIdsIn('claude -p --output-format stream-json "go"', `{"type":"system","subtype":"init","session_id":"${W3}"}\n`),
      B.workerIdsIn(`claude --bg --session-id ${W1} "go"`), B.workerIdsIn(`echo --session-id ${W1}`)],
    [[W1], [W2], [W3], [], []],
    'a worker\'s session id comes from --session-id or --resume in a claude -p command, or from its stream-json lines; a --bg launch and another command give none');

    const named = [];
    const left = { needsNames: true, named: (ids) => named.push(...ids), kick() {}, check: () => [], watching: () => false, pending: () => [], stoppable: () => null };
    const jobs = { tracker: () => left, fromTranscript: () => [], home: () => '', check: () => [], watching: () => false, running: () => [], known: () => false, add: () => null };
    const w = B.createWork({ now, jobs });
    w.system(sys('init', { cwd: '/tmp' }));
    w.call('tu1', 'Bash', { command: `claude -p --session-id ${W1} "check the build"` });
    w.result('tu1', { text: 'done' });
    const out = path.join(tmp('worker-out'), 'b9.output');
    fs.writeFileSync(out, '');
    w.call('tu2', 'Bash', { command: 'claude -p --output-format stream-json "watch the logs" > w.log', run_in_background: true });
    w.result('tu2', { meta: { backgroundTaskId: 'b9', backgroundOutputPath: out }, text: 'Command running in background with ID: b9.' });
    w.check();
    fs.writeFileSync(out, `{"type":"system","subtype":"init","session_id":"${W2}"}\n{"type":"assistant","session_id":"${W2}"}\n`);
    w.check();
    w.check();
    eq(named, [W1, W2], 'the work passes on the id a worker command named, and the one a background worker printed, read until found');

    const lin = [];
    const w2 = B.createWork({ now, jobs: { ...jobs, tracker: () => ({ ...left, needsNames: false, named: (ids) => lin.push(...ids) }) } });
    w2.system(sys('init', { cwd: '/tmp' }));
    w2.call('tu1', 'Bash', { command: `claude -p --session-id ${W1} "x"` });
    w2.result('tu1', { text: '' });
    eq(lin, [], 'on Linux, where /proc finds the workers, no ids are passed');

    named.length = 0;
    const ps = B.createWork({ now, jobs });
    ps.system(sys('init', { cwd: 'C:\\w' }));
    ps.call('tp1', 'PowerShell', { command: `claude -p --session-id ${W1} "check the build"` });
    ps.result('tp1', { text: 'done' });
    eq(named, [W1], 'a worker a PowerShell call started is passed on by the id it named, as a Bash call\'s is');
  }

  /* ── The workers' records off Linux ── */
  {
    const home = tmp('named-home');
    const sessions = path.join(home, 'sessions');
    fs.mkdirSync(sessions, { recursive: true });
    const rec = (pid, fields) => fs.writeFileSync(path.join(sessions, `${pid}.json`), JSON.stringify({ pid, entrypoint: 'sdk-cli', kind: 'interactive', status: 'busy', ...fields }));
    rec(501, { sessionId: W1, procStart: '1765706400', startedAt: T0, name: 'build checker' });
    rec(502, { sessionId: W2, procStart: '1765706400', startedAt: T0 });
    rec(503, { sessionId: W3, procStart: '1765700000', startedAt: T0 });
    rec(504, { sessionId: S, entrypoint: 'cli', procStart: '1765706400', startedAt: T0 });
    const mac = await LR.namedSnapshot({ home, ids: [W1, W3, S], launcher: S, platform: 'darwin', alive: () => true, start: () => '1765706400', args: (pid) => `claude -p worker ${pid}`, now });
    eq(mac.workers.map((x) => [x.id, x.pid, x.launcher, x.name, x.command]), [[W1, 501, S, 'build checker', 'claude -p worker 501']],
      'macOS: a named worker whose process runs with its record\'s start is listed with its command; one with another start, one not named and one that is not a worker are not');
    rec(505, { sessionId: W2, procStart: 'Mon Dec 14 10:00:00 2026', startedAt: T0 });
    fs.unlinkSync(path.join(sessions, '502.json'));
    const lstart = await LR.namedSnapshot({ home, ids: [W2], launcher: S, platform: 'darwin', alive: () => true, start: () => String(T0 / 1000 + 1), args: () => '', now });
    eq(lstart.workers.map((x) => x.pid), [505], 'a start kept in ps\'s lstart form is read as a time');
    eq([LR.startsMatch(String(T0 / 1000), 'Mon Dec 14 10:00:00 2026', 'darwin'), LR.startsMatch(String(T0 / 1000 + 60), 'Mon Dec 14 10:00:00 2026', 'darwin'),
      LR.startsMatch('1765706400', 'whenever', 'darwin')], [true, false, null], 'the lstart form matches within two seconds, and a form it cannot read tells nothing');
    {
      const tz = process.env.TZ;
      process.env.TZ = 'America/Los_Angeles';
      try {
        eq([LR.startsMatch(String(T0 / 1000 + 1), 'Mon Dec 14 10:00:00 2026', 'darwin'), LR.startsMatch(String(T0 / 1000), 'Mon Dec 14 02:00:00 2026', 'darwin')],
          [true, false], 'the lstart form is read in UTC, the zone Claude Code writes it in, even on a machine in another time zone');
      } finally {
        if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
      }
    }
    const table = (infos) => ({ fetch: async () => true, peek: (pid) => (pid in infos ? infos[pid] : undefined) });
    const win = await LR.namedSnapshot({ home, ids: [W1, W2, W3], launcher: S, platform: 'win32', alive: () => true, now,
      table: table({ 501: { args: 'claude.exe  -p  "check"', created: String(T0 - 2000) }, 503: { args: 'notepad.exe', created: String(T0 + 3600000) }, 505: null }) });
    eq(win.workers.map((x) => [x.pid, x.command]), [[501, 'claude.exe -p "check"']],
      'Windows: PowerShell\'s answer decides: a process created long after the record is another one, and a pid it does not list runs nothing');

    let scans = 0;
    const tr = LR.createTracker({ sessionId: S, home: () => home, now, platform: 'darwin', scanNamed: async (h, ids, launcher) => { scans++; return LR.namedSnapshot({ home: h, ids, launcher, platform: 'darwin', alive: () => true, start: () => '1765706400', args: () => 'claude -p x', now }); } });
    eq([tr.needsNames, tr.watching(), (tr.check(), scans)], [true, false, 0], 'off Linux the tracker waits for a worker to be named before it looks');
    tr.named([W1, S]);
    clock += 2000;
    tr.check();
    await tr.settled();
    const evs = tr.check();
    eq(evs.map((e) => [e.kind, e.id, e.status, e.pid, e.title]), [['worker', `worker:${W1}`, 'running', 501, 'build checker']], 'then lists it as a worker of the conversation');
    eq(tr.stoppable(`worker:${W1}`), { kind: 'worker', pid: 501, start: '1765706400', sessionId: W1, procStart: '1765706400', home }, 'with what stopping it needs');
    eq(tr.pending(), [{ kind: 'subagent', label: 'build checker' }], 'and it is pending as the others are');
    fs.unlinkSync(path.join(sessions, '501.json'));
    clock += LR.RECHECK_MS;
    tr.check();
    await tr.settled();
    eq(tr.check().map((e) => [e.id, e.status, e.outcome]), [[`worker:${W1}`, 'done', 'ended']], 'once its record is gone it has ended');
    clock += LR.NAMED_WAIT_MS;
    eq(tr.watching(), false, 'and nothing more is looked for after a while');
  }

  /* ── Stopping a worker off Linux ── */
  {
    const home = tmp('stop-home');
    fs.mkdirSync(path.join(home, 'sessions'), { recursive: true });
    fs.writeFileSync(path.join(home, 'sessions', '601.json'), JSON.stringify({ pid: 601, sessionId: W1, entrypoint: 'sdk-cli', procStart: '1765706400' }));
    const w = { kind: 'worker', pid: 601, start: '1765706400', sessionId: W1, procStart: '1765706400', home };
    eq(await ST.stopProcess(w, { platform: 'win32', win: { alive: () => true } }), { ok: false, said: 'Its process cannot be told from a later one with the same pid, so it is not stopped.' },
      'Windows: a worker whose record gives no startedAt is not signalled, and the reason is said (the rest in 96zzz-engine-claude-win-worker.js)');
    eq((await ST.stopProcess({ kind: 'detached', pid: 601 }, { platform: 'darwin' })).said, 'This cannot be stopped from here.', 'a detached command is still not stopped off Linux');
    let alive = true;
    const kills = [];
    const ps = (start, group = 0) => ({ start: () => start, parent: () => 1, group: (pid) => (pid === 601 ? group : 7), alive: () => alive });
    const opts = (p) => ({ platform: 'darwin', self: 4242, kill: (pid, sig) => { kills.push([pid, sig]); alive = false; }, wait: async () => {}, ps: p });
    eq([await ST.stopProcess(w, opts(ps('1765706400'))), kills], [{ ok: true, said: '' }, [[601, 'SIGTERM']]], 'macOS: a worker whose start is its record\'s gets SIGTERM and is stopped once gone');
    alive = true; kills.length = 0;
    eq([await ST.stopProcess(w, opts(ps('1765706400', 601))), kills], [{ ok: true, said: '' }, [[-601, 'SIGTERM']]], 'one that leads its own process group is ended with the group');
    alive = true; kills.length = 0;
    eq([(await ST.stopProcess(w, opts(ps('1765709999')))).said, kills], ['It has already ended.', []], 'a pid that now has another start is not signalled');
    fs.writeFileSync(path.join(home, 'sessions', '601.json'), JSON.stringify({ pid: 601, sessionId: W1, entrypoint: 'sdk-cli' }));
    eq([(await ST.stopProcess(w, opts(ps('1765706400')))).said, kills], ['Its process cannot be told from a later one with the same pid, so it is not stopped.', []],
      'nor one whose record gives no start');
  }

  /* ── The work that stopped with another window's process ── */
  {
    const w = B.createWork({ now });
    w.call('tu1', 'Bash', { command: 'sleep 600', description: 'Wait for the deploy', run_in_background: true });
    w.system(sys('task_started', { task_id: 'b1', tool_use_id: 'tu1', description: 'Wait for the deploy', is_backgrounded: true, task_type: 'local_bash' }));
    w.call('tu2', 'Monitor', { command: 'tail -f deploy.log', description: 'Deploy errors' });
    w.system(sys('task_started', { task_id: 'b2', tool_use_id: 'tu2', description: 'Deploy errors', is_backgrounded: true, task_type: 'local_bash' }));
    w.call('ag1', 'Agent', { description: 'Read the notes' });
    w.system(sys('task_started', { task_id: 'a1', tool_use_id: 'ag1', description: 'Read the notes', is_backgrounded: true, task_type: 'local_agent' }));
    w.call('tu3', 'Bash', { command: 'make', description: 'Build' });
    w.system(sys('task_started', { task_id: 'b3', tool_use_id: 'tu3', description: 'Build', is_backgrounded: false, task_type: 'local_bash' }));
    w.system(sys('task_notification', { task_id: 'b2', tool_use_id: 'tu2', status: 'completed', summary: 'Deploy errors' }));
    w.ended();
    eq(w.stopped(), [{ id: 'b1', type: 'command', description: 'Wait for the deploy', command: 'sleep 600' }, { id: 'a1', type: 'subagent', description: 'Read the notes', command: '' }],
      'what the process\'s end stopped: the background command and subagent still running, not the one that had ended nor a command in the foreground');

    const dir = tmp('stopped-dir');
    eq([N.recordStopped({ dir, session: S, pid: 9001, work: [], now: T0 }), N.recordStopped({ dir, session: 'nope', pid: 9001, work: w.stopped(), now: T0 })], [false, false],
      'nothing is written without work or for a malformed id');
    eq(N.recordStopped({ dir, session: S, pid: 9001, work: w.stopped(), window: 'deploy', host: 111, now: T0 }), true, 'the window letting the conversation go writes what stopped');
    N.recordStopped({ dir, session: S, pid: 9002, work: w.stopped(), host: 222, now: T0 });
    N.recordStopped({ dir, session: S, pid: 9003, work: w.stopped(), host: 111, now: T0 - N.STOPPED_KEEP_MS - 1 });
    const taken = N.takeStopped({ dir, session: S, host: 222, now: T0 + 1000 });
    eq([taken.map((t) => [t.pid, t.window, t.work.length]), fs.readdirSync(path.join(dir, N.STOPPED_DIR))], [[[9001, 'deploy', 2]], []],
      'the window that takes it up gets another host\'s recent record, once; its own and a stale one are dropped');

    const listeners = new Set();
    const sent = [];
    const conv = { id: S, status: 'idle', letGo: false, on(fn) { listeners.add(fn); return () => listeners.delete(fn); }, async sendNotice(text) { sent.push(text); } };
    const timers = [];
    const setTimer = (fn, ms) => { const t = { fn, at: clock + ms }; timers.push(t); return t; };
    const clearTimer = (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
    const run = async (ms) => {
      const end = clock + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        const t = timers[0];
        if (!t || t.at > end) break;
        timers.shift();
        clock = t.at;
        await t.fn();
      }
      clock = end;
    };
    clock = T0;
    let on = true;
    const n = N.createNotices({ enabled: () => on, now, setTimer, clearTimer, stoppedDir: dir, host: 333 });
    n.follow(conv);
    await run(1000);
    eq(sent.length, 0, 'no record, nothing told');
    clock = T0 + 2000;
    N.recordStopped({ dir, session: S, pid: 9001, work: w.stopped(), window: 'deploy', host: 111, now: clock });
    await run(80000);
    eq(sent.length, 1, 'a record written as the other process exits, after the conversation was taken up, is found on a later look and told');
    eq(sent[0], `${N.NOTICE_HEAD} Another process was also running this conversation and has been stopped. The background work below was running in it and stopped `
      + 'with it; this process does not have it. Start again whatever is still needed.\nProcess 9001 in window "deploy", stopped 2026-12-14 10:00 UTC:\n'
      + '- command b1 - Wait for the deploy: `sleep 600`\n- subagent a1 - Read the notes\n' + NOTICE_END, 'naming the process, its window and the work stopped with it, then the line that ends a notice');
    on = false;
    N.recordStopped({ dir, session: S, pid: 9004, work: w.stopped(), host: 111, now: clock });
    for (const fn of [...listeners]) fn({ type: 'turnEnd' });
    await run(200000);
    eq([sent.length, fs.readdirSync(path.join(dir, N.STOPPED_DIR)).length], [1, 1], 'with the notices off nothing is taken or told');
    n.dispose();
    const later = N.createNotices({ enabled: () => true, now, setTimer, clearTimer, stoppedDir: tmp('stopped-none'), host: 333 });
    later.follow(conv);
    const looks = timers.length;
    later.dispose();
    eq([looks, timers.length], [4, 0], 'a follower looks again four times after it follows, and no more once it is disposed');
  }

  /* ── The Detached sessions row ── */
  {
    const n = N.createNotices({ now: () => T0, setTimer: () => null, clearTimer: () => {} });
    const feed = [];
    n.follow({ on: (fn) => { feed.push(fn); return () => {}; } });
    const say = (ev) => { for (const fn of feed) fn(ev); };
    say({ type: 'background', kind: 'session', id: 'aaaaaaa1', title: 'one', status: 'done', outcome: 'done', endedAt: T0, costUsd: 0.25 });
    say({ type: 'background', kind: 'session', id: 'aaaaaaa2', title: 'two', status: 'done', outcome: 'done', endedAt: T0, costUsd: 0.5 });
    eq(n.rows().map((r) => r.value), ['2 · $0.75'], 'once every session has its cost, the total is not "so far"');
    say({ type: 'background', kind: 'session', id: 'aaaaaaa3', title: 'three', status: 'running', state: 'working' });
    eq(n.rows().map((r) => r.value), ['3 · $0.75 so far'], 'while one has none yet it is');
    for (let i = 4; i <= 13; i++) say({ type: 'background', kind: 'session', id: `aaaaaa${String(i).padStart(2, '0')}`, title: `s${i}`, status: 'done', outcome: 'done', endedAt: T0, costUsd: 0.01 });
    const tip = n.rows()[0].tooltip.split('\n');
    eq([tip.length, tip[0], tip[9], tip[10]], [11, 'one: $0.25', 's10: $0.01', 'and 3 more'], 'the hover names ten sessions and counts the rest');
  }

  /* ── The work plan in the window ── */
  {
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    const cw = require(path.join(root, 'chat', 'src', 'claude-workplan'));
    const { createClaudeWorkPlan, OWN_SWITCHES } = require(path.join(root, 'chat', 'src', 'host', 'claude-work-plan.js'));
    eq(OWN_SWITCHES, ['agentTower.chat.tellClaudeYourTimeZone', 'agentTower.chat.claude.detachedEndNotices'], 'the Claude Code switches only Custom reads');
    const { vscode, control } = fake.create();
    control.state.config['agentTower.tokenMode'] = 'essential';
    const kept = { load: cw.load, follow: cw.follow, copiesLoaded: cw.copiesLoaded };
    const follows = [];
    cw.load = async () => ({ ok: true, enabled: true, said: `Claude Code loads ${cw.REF} again` });
    cw.follow = async (o) => { follows.push(o.unload); return o.unload ? 'unloaded' : 'left'; };
    cw.copiesLoaded = () => [];
    const plan = createClaudeWorkPlan({ vscode, storage: tmp('cwp-storage'), claude: '/no/claude', env: { CLAUDE_CONFIG_DIR: tmp('cwp-config') }, home: tmp('cwp-home'),
      find: async () => null, installed: () => false });
    try {
      control.changeConfig(['agentTower.chat.claude.detachedEndNotices']);
      control.changeConfig(['agentTower.chat.tellClaudeYourTimeZone']);
      control.changeConfig(['agentTower.chat.claude.detachedEndNotices']);
      await wait(5);
      const said = control.state.said.filter((m) => /has no effect until the mode is Custom/.test(m.message));
      eq(said.map((m) => [m.message, m.buttons]), [
        ['The token mode is Essential features, so agentTower.chat.claude.detachedEndNotices has no effect until the mode is Custom.', ['Switch to Custom']],
        ['The token mode is Essential features, so agentTower.chat.tellClaudeYourTimeZone has no effect until the mode is Custom.', ['Switch to Custom']]],
      'outside Custom, changing either Claude Code switch says once that it has no effect, with Switch to Custom');

      const essential = await plan.load();
      control.state.config['agentTower.tokenMode'] = 'interface';
      const iface = await plan.load();
      eq([follows, essential.ok, essential.unloaded === true, iface.ok, iface.unloaded, iface.enabled], [[false, true], true, false, true, true, false],
        'installing the plugin follows the token mode at once: in Interface features what was installed is not loaded');
      control.state.said.length = 0;
      await vscode.commands.executeCommand('agentTower.chat.installClaudeWorkPlanPlugin');
      eq(control.state.said.map((m) => m.message), ['The work plan plugin is installed in Claude Code. The token mode is Interface features, so Claude Code does not load it until the mode changes.'],
        'and the command says so');
    } finally {
      Object.assign(cw, kept);
      plan.dispose();
    }
  }

  /* ── A copy of the work plan plugin that no installed extension keeps up to date ── */
  {
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    const cw = require(path.join(root, 'chat', 'src', 'claude-workplan'));
    const { createClaudeWorkPlan, strayText, STRAY_OK } = require(path.join(root, 'chat', 'src', 'host', 'claude-work-plan.js'));
    const { vscode, control } = fake.create();
    const kept = { dropStrays: cw.dropStrays, register: cw.register, follow: cw.follow, copiesLoaded: cw.copiesLoaded };
    cw.dropStrays = async () => ({ dropped: ['agent-work-plan@claude-code-plus'], left: [] });
    cw.register = async () => ({ ok: true, changed: false });
    cw.follow = async () => 'left';
    cw.copiesLoaded = () => [];
    const plan = createClaudeWorkPlan({ vscode, storage: tmp('cwp-stray-storage'), claude: '/no/claude', env: { CLAUDE_CONFIG_DIR: tmp('cwp-stray-config') }, home: tmp('cwp-stray-home'),
      find: async () => null, installed: () => false });
    try {
      await plan.sync();
      await plan.sync();
      const said = control.state.said.filter((m) => /work plan plugin/.test(m.message));
      eq(said.map((m) => [m.message.replace(/^\[[^\]]*\] /, ''), m.buttons]), [[strayText(['agent-work-plan@claude-code-plus']), [STRAY_OK]]],
        'the window says once that it disabled the copy, in a notice with a button so VS Code does not cut it to one line');
      eq(strayText(['a@x', 'b@y']).includes('a@x and b@y in Claude Code, since no installed extension keeps those work plan plugins up to date'), true,
        'two copies are named in one plural sentence');
    } finally {
      Object.assign(cw, kept);
      plan.dispose();
    }
  }
};
