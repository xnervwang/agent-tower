// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's stopProcess() (src/engines/claude/process-stop.js), which the Supervisor panel's Stop the old
 * process and the supervisors' stop of an old process need (src/supervisors/process-stop.js): with the engine's own
 * program of a conversation running (the stand-in program of 96b-engine-claude.js) and stand-ins for other claude
 * processes that have the conversation open (each named by a session record), the stop is offered, stops only the old
 * process it is given and the Bash tool shell it had, says the background work that ran in it, and leaves a process
 * alone once its pid has another start, a `claude --bg` session, another machine's record and this process. Then the
 * engine's own program is stopped as the conversation stops it. Linux only, as it reads /proc. Ids are made up.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, note, tmp, wait, root }) => {
  if (process.platform !== 'linux') { note('the Claude Code engine\'s stopProcess(): these checks read /proc, so they run on Linux only'); return; }
  const C = path.join(root, 'src', 'engines', 'claude');
  const S = require(path.join(C, 'sessions.js'));
  const { createEngine } = require(path.join(C, 'index.js'));
  const { startOf } = require(path.join(C, 'processes.js'));
  const { pidDomain } = require(path.join(C, 'machine.js'));
  const PS = require(path.join(root, 'src', 'supervisors', 'process-stop.js'));
  const { offerClaudeStop } = require(path.join(root, 'chat', 'src', 'host', 'claude-process-stop.js'));
  const { fakePid } = require('../lib/fake-pids');
  const { fakeProgram } = require('./96b-engine-claude.js');
  const ID = '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b';
  const line = (o) => JSON.stringify(o) + '\n';
  const kids = [];
  /* Processes under the stand-ins, by pid and start, stopped at the end if a check failed before they were. */
  const strays = [];
  const plainEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !['TERM_PROGRAM', 'TMUX', 'TMUX_PANE', 'STY'].includes(k)));
  const until = async (f, ms = 15000, step = 25) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await wait(step); } };
  const alive = (pid) => { try { const s = fs.readFileSync(`/proc/${pid}/stat`, 'latin1'); return s.slice(s.lastIndexOf(')') + 2)[0] !== 'Z'; } catch (_) { return false; } };
  /* The children of `pid`, from /proc. */
  const childrenOf = (pid) => fs.readdirSync('/proc').filter((n) => /^\d+$/.test(n)).filter((n) => {
    try { const s = fs.readFileSync(`/proc/${n}/stat`, 'latin1'); return Number(s.slice(s.lastIndexOf(')') + 2).split(' ')[1]) === pid; } catch (_) { return false; }
  }).map(Number);

  const fakeDir = tmp('stopproc-fake');
  const fake = path.join(fakeDir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake' } };
  const config = tmp('stopproc-config');
  const sdir = path.join(config, 'sessions');
  fs.mkdirSync(sdir, { recursive: true });
  const cwd = tmp('stopproc-cwd');
  const pdir = path.join(config, 'projects', S.projectName(cwd));
  fs.mkdirSync(pdir, { recursive: true });
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  /* The transcript: a typed message, a Bash command started in the background (task bsleep1), a monitor (task bmon2)
     and a command the transcript reports completed (task bdone3). */
  const U = (n) => `5e6f7a8b-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`;
  const at = '2026-12-05T10:00:00.000Z';
  const use = (n, toolId, input) => line({ type: 'assistant', sessionId: ID, uuid: U(n), timestamp: at, message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'tool_use', id: toolId, name: 'Bash', input }] } });
  const started = (n, toolId, task) => line({ type: 'user', sessionId: ID, uuid: U(n), timestamp: at, toolUseResult: { backgroundTaskId: task },
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: `Command running in background with ID: ${task}.` }] } });
  fs.writeFileSync(path.join(pdir, `${ID}.jsonl`), line({ parentUuid: null, cwd, sessionId: ID, version: '2.1.346', entrypoint: 'cli', type: 'user', message: { role: 'user', content: 'Hello' },
    uuid: U(1), timestamp: at, origin: { kind: 'human' } })
    + use(2, 'toolu_sleep', { command: 'sleep 300; true', description: 'Wait five minutes', run_in_background: true }) + started(3, 'toolu_sleep', 'bsleep1')
    + use(4, 'toolu_watch', { command: 'tail -f build.log', description: 'Watch the build log', run_in_background: true }) + started(5, 'toolu_watch', 'bmon2')
    + use(6, 'toolu_done', { command: 'make lint', description: 'Lint', run_in_background: true }) + started(7, 'toolu_done', 'bdone3')
    + line({ type: 'user', sessionId: ID, uuid: U(8), timestamp: at, message: { role: 'user', content: '<task-notification>\n<task-id>bdone3</task-id>\n<status>completed</status>\n</task-notification>' } }));

  /* A stand-in for another claude process with the conversation open: a session record names it, with its start; with
     `shell`, it runs a Bash tool shell as Claude Code runs one, the snapshot of the user's shell sourced first. */
  const snapshot = path.join(config, 'shell-snapshots', 'snapshot-sh-1.sh');
  /* A POSIX shell exits when `.` cannot read its file. */
  fs.mkdirSync(path.dirname(snapshot), { recursive: true });
  fs.writeFileSync(snapshot, '');
  const standIn = ({ shell = false, record = {} } = {}) => {
    const script = shell
      ? `require('child_process').spawn('sh', ['-c', ${JSON.stringify(`. ${snapshot} 2>/dev/null || true && eval 'sleep 300; true' && pwd -P >| /dev/null`)}], { stdio: 'ignore' }); setTimeout(() => {}, 120000);`
      : 'setTimeout(() => {}, 120000);';
    const k = childProcess.spawn(process.execPath, ['-e', script], { stdio: 'ignore', env: plainEnv });
    kids.push(k);
    const startedAt = Date.now() - 60000;
    fs.writeFileSync(path.join(sdir, `${k.pid}.json`), JSON.stringify({ pid: k.pid, sessionId: ID, cwd, kind: 'interactive', entrypoint: 'cli', status: 'idle', startedAt,
      procStart: startOf(k.pid), pidDomain: pidDomain(), statusUpdatedAt: Date.now() - 10 * 60000, ...record }));
    return { pid: k.pid, startedAt };
  };

  const logged = [];
  /* The engine's clock for idle times, moved on to tell an idle process from one that has just done something. */
  let shift = 0;
  const e = createEngine({ env, storageDir: tmp('stopproc-store'), channels: () => [chan], log: (l) => logged.push(l), now: () => Date.now() + shift });
  let offered = null;
  try {
    const c = await e.session(ID, { cwd });
    await c.send('hi');
    const own = c.pid();
    eq([typeof e.stopProcess, e.remoteCalls.includes('stopProcess'), own > 0 && alive(own)], ['function', true, true],
      'the engine has stopProcess(), which a window calls through the conversation host, and its own program runs');

    /* The window offers the stop as chat/index.js does, the engine's answer passed on as it is. */
    {
      const glue = fs.readFileSync(path.join(root, 'chat', 'index.js'), 'utf8');
      const stand = { work: [{ id: 'b9', type: 'command', description: 'Tail the log', command: 'tail -f x.log' }] };
      const sub = offerClaudeStop({ engine: () => ({ stopProcess: async (id, p) => ({ stopped: p.pid === 4242, work: stand.work }) }) });
      const yes = await PS.stop(ID, { pid: 4242 }), no = await PS.stop(ID, { pid: 4343 });
      sub.dispose();
      const none = offerClaudeStop({ engine: () => null });
      const without = PS.available();
      none.dispose();
      const bare = offerClaudeStop({ engine: () => ({}) });
      const noMethod = PS.available();
      bare.dispose();
      eq([/offerClaudeStop\(\{ engine: \(\) => backend\.engine\('claude'\) \}\)/.test(glue), /stopProcess\(id, p\)\) === true/.test(glue), yes, no.stopped, without, noMethod],
        [true, false, { stopped: true, reason: '', work: stand.work }, false, false, false],
        'chat/index.js offers the stop through offerClaudeStop(), which passes on the engine\'s { stopped, work }, and offers none without an engine that has stopProcess()');
    }
    offered = offerClaudeStop({ engine: () => e });
    eq(PS.available(), true, 'with the engine\'s stopProcess() offered, the Supervisor panel can stop a process (its Stop the old process button shows)');

    const old = standIn({ shell: true });
    const shell = await until(() => childrenOf(old.pid)[0]);
    const sleeper = await until(() => (shell ? childrenOf(shell)[0] : 0));
    for (const q of [shell, sleeper]) if (q) strays.push([q, startOf(q)]);
    const rows = await e.listSessions({ folders: [cwd] });
    const row = rows.find((r) => r.id === ID) || {};
    const procs = row.procs || [];
    const windows = [{ pid: process.pid }];
    const pick = PS.oldOne(procs, windows);
    eq([procs.map((p) => [p.pid, p.kind, p.idle === true]), pick && pick.pid, !!shell && !!sleeper], [[[old.pid, 'terminal', false], [own, 'here', false]], old.pid, true],
      'the row lists the old process and the engine\'s own, neither idle yet, and the button stops the old one, which runs a Bash tool shell');

    /* Idle: two minutes on, the record that has said idle for ten and the transcript no
       one has written since are idle, and so is the engine's own program, which ran its last turn then; a record busy,
       or one whose status changed a minute ago, is not. */
    {
      const busy = standIn({ record: { status: 'busy' } });
      const recent = standIn({ record: { statusUpdatedAt: Date.now() + 2 * 60000 } });
      const idleOf = async () => {
        const list = ((await e.listSessions({ folders: [cwd] })).find((x) => x.id === ID) || {}).procs || [];
        return [old.pid, own, busy.pid, recent.pid].map((pid) => (list.find((x) => x.pid === pid) || {}).idle === true);
      };
      const now = await idleOf();
      shift = 3 * 60000;
      const later = await idleOf();
      shift = 0;
      eq([now, later], [[false, false, false, false], [process.platform !== 'linux', true, false, false]],
        'idle after two quiet minutes: a process whose record says idle and whose transcript has not changed, and the engine\'s own program with no turn run; not idle: a busy record, a status changed a minute ago, and (where processes can be read) the first process too, whose Bash shell still runs in the background');
      for (const k of kids.filter((x) => x.pid === busy.pid || x.pid === recent.pid)) { try { k.kill('SIGKILL'); } catch (_) { /* gone */ } }
      await until(() => !alive(busy.pid) && !alive(recent.pid));
    }

    /* Where the conversation host runs the engine, the window that shows the conversation: its own process is in the
       window that took it up last, and once no window shows it, in the last that showed it. The button then stops the
       old process in the terminal while that window is there, and the engine's own once its window is gone. */
    {
      const SHOWN = fakePid(31), EARLIER = fakePid(32), GONE = fakePid(33);
      const ownRow = async () => {
        const list = ((await e.listSessions({ folders: [cwd] })).find((x) => x.id === ID) || {}).procs || [];
        return { list, own: list.find((x) => x.kind === 'here') || {} };
      };
      c.setShownIn([EARLIER, SHOWN]);
      const two = await ownRow();
      c.setShownIn([]);
      const nowhere = await ownRow();
      const shownWindows = [{ pid: SHOWN }];
      c.setShownIn([SHOWN]);
      const open = await ownRow();
      c.setShownIn([GONE]);
      const gone = await ownRow();
      eq([two.own.host, nowhere.own.host, PS.oldOne(nowhere.list, shownWindows).pid, PS.oldOne(nowhere.list, []).pid, open.own.host, PS.oldOne(open.list, shownWindows).pid,
        PS.windowless(open.own, shownWindows), PS.oldOne(gone.list, shownWindows).pid],
      [SHOWN, SHOWN, old.pid, own, SHOWN, old.pid, false, own],
      'the engine\'s own process is in the window that took the conversation up last, and in the last that showed it once none does; while that window is there the button stops the old process in the terminal, and once that window is gone the engine\'s own');
      c.setShownIn([process.pid]);
    }

    /* The same pid with another start, as when the process has ended and a later one was given its pid. */
    const later = await PS.stop(ID, { ...pick, startedAt: pick.startedAt + 1000 });
    const rec = path.join(sdir, `${old.pid}.json`);
    const kept = fs.readFileSync(rec, 'utf8');
    fs.writeFileSync(rec, JSON.stringify({ ...JSON.parse(kept), procStart: String(Number(startOf(old.pid)) + 7) }));
    const reused = await PS.stop(ID, pick);
    fs.writeFileSync(rec, kept);
    eq([later.stopped, reused.stopped, alive(old.pid), alive(shell)], [false, false, true, true],
      'a process is not stopped when the row\'s start is not its record\'s, nor when its record\'s procStart is not the start its pid has now');

    const r = await PS.stop(ID, pick);
    eq([r.stopped, r.work, alive(old.pid)], [true, [{ id: 'bsleep1', type: 'command', description: 'Wait five minutes', command: 'sleep 300; true' }], false],
      'the old process is stopped, with the Bash command that ran in it, its task and description from the transcript');
    eq([await until(() => !alive(shell) && !alive(sleeper)), alive(own), c.running(), c.pid()], [true, true, true, own],
      'the shell it had is stopped too, and the engine\'s own program goes on');

    const told = [], sent = [];
    await PS.tellAbout('button', { key: `claude:${ID}`, title: 'Release notes', proc: pick, windows, work: r.work,
      leadOf: () => 'lead-key', tell: (lead, text) => told.push([lead, text]), send: (key, text) => sent.push([key, text]) });
    eq([told.length, told[0] && told[0][1].includes(`pid ${old.pid}`), sent.length, sent[0] && sent[0][1].includes('- command bsleep1 - Wait five minutes: `sleep 300; true`')],
      [1, true, 1, true], 'its lead is told which process was stopped, and the conversation which background work stopped with it');

    /* The work its Stop hook recorded beside the plan, when that names it: the running tasks, less one the transcript
       reports finished. */
    const second = standIn();
    const data = path.join(config, 'plugins', 'data', 'agent-work-plan-agent-tower');
    fs.mkdirSync(data, { recursive: true });
    fs.writeFileSync(path.join(data, `${ID}.tasks`), JSON.stringify({ at: Date.now(), pid: second.pid, domain: pidDomain(), event: 'Stop', crons: [],
      tasks: [{ id: 'bmon2', type: 'monitor', status: 'running', description: 'Watch the build log' }, { id: 'bdone3', type: 'local_bash', status: 'running', description: 'Lint' },
        { id: 'bgone4', type: 'local_bash', status: 'completed', description: 'Old one' }] }));
    const r2 = await PS.stop(ID, { pid: second.pid, startedAt: second.startedAt, kind: 'terminal', label: 'a terminal', host: 0 });
    eq([r2.stopped, r2.work, alive(second.pid), alive(own)], [true, [{ id: 'bmon2', type: 'monitor', description: 'Watch the build log', command: 'tail -f build.log' }], false, true],
      'a process whose Stop hook recorded its work is stopped with that work, its command from the transcript');

    /* What is not stopped. */
    const bg = standIn({ record: { kind: 'bg', jobId: '6a6a6a6a' } });
    const away = standIn({ record: { pidDomain: 'linux:00000000000000000000000000000000:pid:[1]' } });
    const other = standIn({ record: { sessionId: '7f7f7f7f-1111-4222-8333-444444444444' } });
    const stop = (p) => e.stopProcess(ID, { pid: p.pid, startedAt: p.startedAt, kind: 'terminal', label: 'a terminal', host: 0 });
    const refused = [await stop(bg), await stop(away), await stop(other), await e.stopProcess(ID, { pid: process.pid, startedAt: 0, kind: 'other' }),
      await e.stopProcess('not-a-session', { pid: own, startedAt: 0, kind: 'here' })];
    eq([refused.map((x) => x.stopped), [bg, away, other].map((p) => alive(p.pid)), alive(own)], [[false, false, false, false, false], [true, true, true], true],
      'a claude --bg session, another machine\'s record, a process of another conversation, this process and an id that is not a conversation\'s are not stopped');

    /* The engine's own program, as the conversation stops it. */
    const mine = procs.find((p) => p.kind === 'here');
    const r3 = await PS.stop(ID, mine);
    eq([r3.stopped, alive(own), c.running(), [bg, away, other].map((p) => alive(p.pid))], [true, false, false, [true, true, true]],
      'the engine\'s own program is stopped through its conversation, and nothing else');
  } finally {
    if (offered) offered.dispose();
    try { await e.dispose(); } catch (_) { /* gone */ }
    for (const k of kids) { try { k.kill('SIGKILL'); } catch (_) { /* gone */ } }
    for (const [q, start] of strays) { if (alive(q) && startOf(q) === start) { try { process.kill(q, 'SIGKILL'); } catch (_) { /* gone */ } } }
  }
};

module.exports = withScansHere(checks, ['shells', 'claudeLeftRunning']);
