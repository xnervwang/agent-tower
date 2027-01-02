// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation leaves running outside its program, for its agent map and its end notices
 * (src/engines/claude/left-running.js, background.js, stop.js, notices.js, follow.js): detached commands and `claude -p`
 * workers found in a made-up /proc, a background subagent that hands back twice, the details of scheduled prompts and
 * `claude --bg` sessions, the turn a conversation is told in, and the Detached sessions row. Ids are made up; the
 * messages are shaped like those of Claude Code 2.1.346.
 */
const fs = require('fs');
const path = require('path');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, tmp, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const L = require(path.join(C, 'left-running.js'));
  const B = require(path.join(C, 'background.js'));
  const M = require(path.join(C, 'mapper.js'));
  const St = require(path.join(C, 'stop.js'));
  const N = require(path.join(C, 'notices.js'));
  const { NOTICE_END } = require(path.join(root, 'chat', 'src', 'notices.js'));
  const F = require(path.join(C, 'follow.js'));
  const S = '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a';
  const W = '0a9b8c7d-6e5f-4a3b-9c2d-1e0f9a8b7c6d';
  const OTHER = '11111111-2222-4333-8444-555555555555';
  const BOOT = 1797000000;
  const T0 = Date.parse('2026-12-14T03:20:00.000Z');
  let clock = T0;
  const now = () => clock;

  /* A made-up /proc and Claude Code folder. */
  const base = tmp('left-running');
  const proc = path.join(base, 'proc');
  const home = path.join(base, 'home', '.claude');
  fs.mkdirSync(path.join(home, 'sessions'), { recursive: true });
  fs.mkdirSync(proc, { recursive: true });
  fs.writeFileSync(path.join(proc, 'stat'), `cpu 1 2 3\nbtime ${BOOT}\n`);
  const ticks = (ms) => String(Math.round(((ms / 1000) - BOOT) * 100));
  const mk = (pid, { comm, ppid = 1, pgrp = pid, sid = pid, start, env = {}, argv = [comm], state = 'S' }) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'stat'), `${pid} (${comm}) ${state} ${ppid} ${pgrp} ${sid} ${'0 '.repeat(15)}${start} 0 0\n`);
    fs.writeFileSync(path.join(d, 'environ'), Object.entries({ HOME: path.dirname(home), ...env }).map(([k, v]) => `${k}=${v}\0`).join(''));
    fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
  };
  const gone = (pid) => fs.rmSync(path.join(proc, String(pid)), { recursive: true, force: true });
  const record = (pid, d) => fs.writeFileSync(path.join(home, 'sessions', `${pid}.json`), JSON.stringify({ pid, ...d }));
  const at = (min) => T0 + min * 60000;

  mk(9000, { comm: 'node', start: ticks(at(-60)) });
  mk(100, { comm: 'claude', start: ticks(at(-10)), argv: ['claude', '--input-format', 'stream-json', '--resume', S] });
  record(100, { sessionId: S, kind: 'interactive', entrypoint: 'sdk-cli', procStart: ticks(at(-10)), status: 'idle', name: 'the conversation' });
  mk(200, { comm: 'python3', start: ticks(at(1)), env: { CLAUDE_CODE_SESSION_ID: S, CLAUDE_PID: '100' }, argv: ['python3', 'job.py'] });
  mk(300, { comm: 'sleep', start: ticks(at(1)), env: { CLAUDE_CODE_SESSION_ID: S }, argv: ['bash', '-c', 'sleep 75'] });
  mk(301, { comm: 'sleep', ppid: 300, pgrp: 300, sid: 300, start: ticks(at(1)), env: { CLAUDE_CODE_SESSION_ID: S }, argv: ['sleep', '75'] });
  mk(400, { comm: 'tool', start: ticks(at(1)), env: { CLAUDE_CODE_SESSION_ID: S }, argv: ['/opt/tool/bin/tool', '__otel-server', '--port', '0'] });
  mk(500, { comm: 'claude', start: ticks(at(2)), env: { CLAUDE_CODE_SESSION_ID: S, CLAUDE_PID: '100' }, argv: ['claude', '-p', 'Run sleep 240', '--session-id', W] });
  record(500, { sessionId: W, kind: 'interactive', entrypoint: 'sdk-cli', procStart: ticks(at(2)), status: 'busy', name: 'worker-one', startedAt: at(2) });
  mk(600, { comm: 'python3', start: ticks(at(1)), env: { CLAUDE_CODE_SESSION_ID: S, CLAUDE_CONFIG_DIR: '/elsewhere/.claude' }, argv: ['python3', 'job.py'] });
  mk(700, { comm: 'tail', start: ticks(at(3)), env: { CLAUDE_CODE_SESSION_ID: W }, argv: ['tail', '-f', 'worker.log'] });
  mk(800, { comm: 'python3', ppid: 100, pgrp: 100, sid: 100, start: ticks(at(1)), env: { CLAUDE_CODE_SESSION_ID: S }, argv: ['python3', 'mcp_server.py'] });
  mk(900, { comm: 'python3', start: ticks(at(1)), env: { CLAUDE_CODE_SESSION_ID: OTHER }, argv: ['python3', 'theirs.py'] });

  /* The conversation's transcript, whose Bash calls name what it detached. */
  const tx = path.join(home, 'projects', 'p', `${S}.jsonl`);
  fs.mkdirSync(path.dirname(tx), { recursive: true });
  const toolUse = (id, command, t) => JSON.stringify({ type: 'assistant', timestamp: new Date(t).toISOString(), message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } });
  const toolResult = (id, text, t) => JSON.stringify({ type: 'user', timestamp: new Date(t).toISOString(), message: { content: [{ type: 'tool_result', tool_use_id: id, content: text }] } });
  fs.writeFileSync(tx, [
    toolUse('b1', 'setsid nohup python3 job.py > /dev/null 2>&1 &', at(1)),
    toolUse('b2', 'setsid nohup bash -c "sleep 75" > /dev/null 2>&1 &', at(1)),
    toolUse('b3', "claude --bg 'Run sleep 100'", at(1)),
    toolResult('b3', 'Starting background service…\nbackgrounded · 3a2b1c0d\n  claude attach 3a2b1c0d    open in this terminal', at(1)),
    toolUse('b4', 'grep -r backgrounded old.log', at(1)),
    toolResult('b4', 'backgrounded · 4b3c2d1e', at(1)),
  ].join('\n') + '\n');
  const wtx = path.join(home, 'projects', 'p', `${W}.jsonl`);
  fs.writeFileSync(wtx, `${toolUse('w1', 'nohup tail -f worker.log &', at(3))}\n`);

  /* The scan */
  {
    const snap = await L.snapshot({ proc, home, now });
    eq(snap.jobs.map((j) => [j.session, j.pid, j.kind, j.title]).sort((a, b) => a[1] - b[1]),
      [[S, 200, 'leader', 'python3 job.py'], [S, 300, 'shell', 'bash -c sleep 75'], [S, 400, 'leader', 'tool __otel-server'], [W, 700, 'leader', 'tail worker.log'], [OTHER, 900, 'leader', 'python3 theirs.py']],
      'the scan lists the tops of the trees outside every claude process that carry a conversation\'s id: a leader, a shell (not the sleep under it), in this Claude Code folder only');
    eq(snap.jobs.find((j) => j.pid === 200).startedAt, at(1), 'a job\'s start time comes from its stat and the boot time');
    eq(snap.workers.map((w) => [w.id, w.pid, w.launcher, w.name, w.status]), [[S, 100, '', 'the conversation', 'idle'], [W, 500, S, 'worker-one', 'busy']],
      'a claude -p worker is found from its session record, and its launcher from the claude process its CLAUDE_PID names');
    eq(L.titleOf('python3\0-c\0import time; time.sleep(200)\0'), 'python3 -c import time; time.sleep(200)', 'a python -c title shows the start of its program text');
    eq(L.titleOf("bash\0-c\0source /h/.claude/shell-snapshots/snap.sh 2>/dev/null || true && eval 'npm run watch' < /dev/null\0"), 'npm run watch', 'a Bash tool shell is titled by the command it was given');
    eq([L.internal('/opt/tool __otel-server'), L.internal('python3 job.py')], [true, false], 'a `__` argument marks a tool\'s own helper');
    eq([L.namedBy(tx, 'python3 job.py', at(1)), L.namedBy(tx, 'node server.js', at(1)), L.namedBy(tx, 'python3 job.py', at(40))], [true, false, false],
      'a program counts as the conversation\'s only when one of its Bash commands from the half hour before named it');
  }

  /* One conversation's tracker */
  const scanner = L.createScanner({ proc, platform: 'linux', keepMs: 0, now });
  const trackerOf = (sid) => L.createTracker({ sessionId: sid, home, now, proc, platform: 'linux', scan: (h) => scanner.scan(h), transcript: (id) => path.join(home, 'projects', 'p', `${id}.jsonl`) });
  let tracked = null;
  {
    const t = tracked = trackerOf(S);
    eq([t.check(), t.watching()], [[], false], 'nothing is scanned before a scan is asked for');
    t.kick(0);
    eq(t.check(), [], 'the first check starts the scan');
    await t.settled();
    const evs = t.check().map((e) => { const x = { ...e }; delete x.at; return x; });
    eq(evs, [
      { type: 'background', id: `worker:${W}`, kind: 'worker', title: 'worker-one', status: 'running', pid: 500, startedAt: at(2), command: `claude -p Run sleep 240 --session-id ${W}`, sessionId: W, state: 'busy' },
      { type: 'background', id: `detached:200:${ticks(at(1))}`, kind: 'detached', title: 'python3 job.py', status: 'running', pid: 200, startedAt: at(1), command: 'python3 job.py', ran: true },
      { type: 'background', id: `detached:300:${ticks(at(1))}`, kind: 'detached', title: 'bash -c sleep 75', status: 'running', pid: 300, startedAt: at(1), command: 'bash -c sleep 75', ran: true },
      { type: 'background', id: `detached:700:${ticks(at(3))}`, kind: 'detached', title: 'tail worker.log', status: 'running', pid: 700, startedAt: at(3), command: 'tail -f worker.log', ran: true, byWorker: W },
    ], 'the conversation\'s worker and detached commands are its own, a command its worker left is listed with the worker, and a tool\'s helper is not');
    eq(t.pending(), [{ kind: 'command', label: 'python3 job.py' }, { kind: 'command', label: 'bash -c sleep 75' }, { kind: 'subagent', label: 'worker-one' }, { kind: 'command', label: 'tail worker.log' }],
      'each is pending: a detached command as a command, a worker as a subagent, oldest first');
    eq(t.stoppable(`detached:200:${ticks(at(1))}`), { kind: 'detached', pid: 200, start: ticks(at(1)), session: S, group: true }, 'a detached leader is stopped with its group');
    eq(t.stoppable(`worker:${W}`), { kind: 'worker', pid: 500, start: ticks(at(2)), sessionId: W, procStart: ticks(at(2)), home }, 'a worker is stopped by its pid once its record is read again');
    gone(301); gone(300);
    t.stopped(`detached:200:${ticks(at(1))}`);
    gone(200);
    clock += 1000;
    t.check(); await t.settled();
    const ended = t.check().map((e) => [e.id.split(':')[1], e.status, e.outcome]);
    eq(ended, [['200', 'done', 'stopped'], ['300', 'done', 'ended']], 'a command no longer running is done: stopped when stopped from here, else ended, its exit code unknown');
    eq(trackerOf(OTHER).pending(), [], 'another conversation\'s tracker lists nothing of this one');
    const off = L.createTracker({ sessionId: S, home, platform: 'darwin', scan: () => { throw new Error('no /proc'); } });
    off.kick(0);
    eq([off.check(), off.watching()], [[], false], 'without /proc nothing is scanned');
  }

  /* Stopping by signal */
  {
    mk(210, { comm: 'python3', start: ticks(at(4)), env: { CLAUDE_CODE_SESSION_ID: S }, argv: ['python3', 'job.py'] });
    mk(310, { comm: 'bash', pgrp: 9000, sid: 9000, start: ticks(at(4)), env: { CLAUDE_CODE_SESSION_ID: S }, argv: ['bash', 'loop.sh'] });
    mk(311, { comm: 'sleep', ppid: 310, pgrp: 9000, sid: 9000, start: ticks(at(4)), env: { CLAUDE_CODE_SESSION_ID: S }, argv: ['sleep', '600'] });
    const sent = [];
    const kill = (pid, sig) => { sent.push([pid, sig]); if (sig === 'SIGTERM' || sig === 'SIGKILL') gone(Math.abs(pid)); };
    const o = { proc, kill, self: 9000, platform: 'linux', wait: async () => {}, pollMs: 100, graceMs: 300, waitMs: 300 };
    eq(await St.stopProcess({ kind: 'detached', pid: 210, start: ticks(at(4)) }, o), { ok: true, said: '' }, 'a detached command is stopped');
    eq(sent.splice(0), [[-210, 'SIGTERM']], 'one that leads its process group is stopped with the group');
    eq(await St.stopProcess({ kind: 'detached', pid: 310, start: ticks(at(4)) }, o), { ok: true, said: '' }, 'one in this process\'s group is stopped too');
    eq(sent.splice(0), [[310, 'SIGTERM'], [311, 'SIGTERM']], 'it and the processes under it get SIGTERM, never the group this process is in');
    eq((await St.stopProcess({ kind: 'detached', pid: 200, start: ticks(at(1)) }, o)).ok, false, 'one that has ended is not stopped');
    mk(220, { comm: 'python3', start: ticks(at(5)), env: { CLAUDE_CODE_SESSION_ID: S }, argv: ['python3', 'job.py'] });
    eq((await St.stopProcess({ kind: 'detached', pid: 220, start: ticks(at(4)) }, o)).ok, false, 'nor is a later process given the same pid');
    eq(sent.splice(0), [], 'and neither gets a signal');
    eq((await St.stopProcess({ kind: 'detached', pid: 9000, start: ticks(at(-60)) }, o)).ok, false, 'this extension\'s own process is never stopped');
    eq(await St.stopProcess({ kind: 'worker', pid: 500, start: ticks(at(2)), sessionId: W, home }, o), { ok: true, said: '' }, 'a worker whose record still names it is stopped');
    eq(sent.splice(0), [[-500, 'SIGTERM']], 'with SIGTERM to its group');
    mk(510, { comm: 'claude', start: ticks(at(6)), argv: ['claude', '-p', 'x'] });
    record(510, { sessionId: W, kind: 'interactive', entrypoint: 'sdk-cli', procStart: ticks(at(5)) });
    eq((await St.stopProcess({ kind: 'worker', pid: 510, start: ticks(at(6)), sessionId: W, home }, o)).ok, false, 'a worker whose record has another start time is not');
    let done = 0;
    mk(230, { comm: 'python3', start: ticks(at(7)), env: { CLAUDE_CODE_SESSION_ID: S }, argv: ['python3', 'job.py'] });
    const r = await St.stopWork('detached:230', { find: () => ({ kind: 'detached', pid: 230, start: ticks(at(7)), done: () => { done++; } }), ...o });
    eq([r.ok, done], [true, 1], 'stopWork stops a detached command and says so to the work that listed it');
    eq((await St.stopProcess({ kind: 'detached', pid: 230, start: '1' }, { ...o, platform: 'darwin' })).said, 'This cannot be stopped from here.', 'elsewhere than Linux nothing is signalled');
    sent.length = 0;
    gone(220);
    tracked.kick(0); tracked.check(); await tracked.settled();
    eq(tracked.check().map((e) => [e.kind, e.pid, e.status]), [['worker', 500, 'done']], 'a worker that ended is done, and a command it left detached stays listed');
    eq(tracked.listed().map((e) => e.pid), [700], 'as the conversation\'s own');
  }

  /* Through the mapper */
  {
    clock = at(10);
    mk(240, { comm: 'python3', start: ticks(at(9)), env: { CLAUDE_CODE_SESSION_ID: S }, argv: ['python3', 'job.py'] });
    fs.mkdirSync(path.join(home, 'jobs', '3a2b1c0d'), { recursive: true });
    fs.writeFileSync(path.join(home, 'jobs', '3a2b1c0d', 'state.json'), JSON.stringify({ state: 'done', name: 'sleep 100', intent: 'Run sleep 100', output: { result: 'BG-DONE' },
      createdAt: new Date(at(1)).toISOString(), lastTerminalAt: new Date(at(3)).toISOString() }));
    const trackers = [];
    const jobs = B.createJobs({ dir: home, now, isAlive: () => false, track: (sid) => { const t = trackerOf(sid); trackers.push(t); return t; } });
    const m = M.createMapper({ now, jobs, durable: (cwd, sid) => B.durableJobs(cwd, sid) });
    m.startTurn('t1');
    const cwd = path.join(base, 'project');
    fs.mkdirSync(cwd, { recursive: true });
    m.feed({ type: 'system', subtype: 'init', session_id: S, cwd, model: 'claude-x', tools: [] });
    eq(trackers.length, 1, 'the work follows the conversation\'s detached commands once the program says which conversation it is');
    const first = m.check().filter((e) => e.type === 'background').map((e) => [e.kind, e.id, e.status, e.outcome, e.toolId]);
    eq(first, [['session', '3a2b1c0d', 'done', 'done', 'b3']], 'a claude --bg session an earlier process launched is found again in the transcript, and an id a grep printed is not');
    await trackers[0].settled();
    const evs = m.check();
    eq(evs.filter((e) => e.type === 'background').map((e) => [e.kind, e.pid]), [['detached', 240]], 'its detached commands come as background events');
    const pending = evs.filter((e) => e.type === 'pending').pop();
    eq(pending && pending.items.map((i) => [i.kind, i.label]), [['command', 'python3 job.py']], 'and are pending');
    const id = `detached:240:${ticks(at(9))}`;
    eq(Object.keys(m.stoppable(id) || {}).sort(), ['done', 'group', 'kind', 'pid', 'session', 'start'], 'and stoppable');
    eq(m.watching(), true, 'the mapper asks to be checked while one runs');
    m.feed({ type: 'assistant', message: { id: 'a1', content: [{ type: 'tool_use', id: 'bx', name: 'Bash', input: { command: 'setsid nohup python3 job.py &' } }] }, session_id: S });
    m.feed({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'bx', content: '' }] }, session_id: S });
    eq(trackers[0].watching(), true, 'a Bash call asks for a scan soon');
  }

  /* A background subagent that hands back while its own command runs, and is started again */
  {
    const sys = (subtype, f) => ({ type: 'system', subtype, session_id: OTHER, ...f });
    const as = (id, content, parent = null) => ({ type: 'assistant', message: { id, content }, parent_tool_use_id: parent, session_id: OTHER });
    const us = (content, parent = null, meta) => ({ type: 'user', message: { content }, parent_tool_use_id: parent, session_id: OTHER, ...(meta ? { tool_use_result: meta } : {}) });
    const ag = 'toolu_ag1';
    const listAgent = { task_id: 'aT', task_type: 'local_agent', description: 'Background checker', start_time: T0 };
    const listChild = { task_id: 'bC', task_type: 'local_bash', description: 'Sleep 30 seconds', start_time: T0, parent_task_id: 'aT' };
    const run = (withParent) => {
      const m = M.createMapper({ now, durable: () => [] });
      m.startTurn('t1');
      const subs = [];
      const pend = [];
      const feed = (msg) => { for (const e of m.feed(msg)) { if (e.type === 'subagent' && !e.event) subs.push([e.status, e.title, e.summary || '']); if (e.type === 'pending') pend.push(e.items.map((i) => i.kind).join(',')); } };
      [as('m1', [{ type: 'tool_use', id: ag, name: 'Agent', input: { description: 'Background checker', prompt: 'x', run_in_background: true } }]),
        sys('background_tasks_changed', { tasks: [listAgent] }),
        sys('task_started', { task_id: 'aT', tool_use_id: ag, task_type: 'local_agent', is_backgrounded: true, description: 'Background checker' }),
        us([{ type: 'tool_result', tool_use_id: ag, content: 'Async agent launched' }], null, { isAsync: true, status: 'async_launched' }),
        { type: 'result', subtype: 'success', stop_reason: 'end_turn', total_cost_usd: 0, usage: {}, session_id: OTHER },
        as('m2', [{ type: 'tool_use', id: 'tb', name: 'Bash', input: { command: 'sleep 30', run_in_background: true } }], ag),
        sys('background_tasks_changed', { tasks: [listAgent, withParent ? listChild : { ...listChild, parent_task_id: undefined }] }),
        sys('task_started', { task_id: 'bC', tool_use_id: 'tb', task_type: 'local_bash', is_backgrounded: true, owned_by_subagent: true }),
        us([{ type: 'tool_result', tool_use_id: 'tb', content: 'running' }], ag),
        as('m3', [{ type: 'text', text: 'The sleep is still running.' }], ag),
        sys('task_notification', { task_id: 'aT', tool_use_id: ag, status: 'completed', summary: 'The sleep is still running.' }),
        sys('background_tasks_changed', { tasks: [withParent ? listChild : { ...listChild, parent_task_id: undefined }] }),
        sys('task_notification', { task_id: 'bC', tool_use_id: 'tb', status: 'completed', summary: 'done (exit code 0)', owned_by_subagent: true }),
        sys('background_tasks_changed', { tasks: [] }),
        sys('background_tasks_changed', { tasks: [listAgent] }),
        sys('task_started', { task_id: 'aT', tool_use_id: ag, task_type: 'local_agent', is_backgrounded: true }),
        as('m4', [{ type: 'text', text: 'REPORT-OK' }], ag),
        sys('task_notification', { task_id: 'aT', tool_use_id: ag, status: 'completed', summary: 'REPORT-OK', summary_is_report: true }),
        sys('background_tasks_changed', { tasks: [] }),
      ].forEach(feed);
      return { subs, last: pend[pend.length - 1] };
    };
    const held = run(true);
    eq(held.subs, [['running', 'Background checker', ''], ['running', 'Background checker', ''], ['running', 'Background checker', ''], ['done', 'Background checker', 'REPORT-OK']],
      'a subagent that hands back while its own command runs stays running (said again as it waits, and as it is started again), and is done with the report of its second notice');
    eq(held.last, '', 'and nothing is pending after it');
    const again = run(false);
    eq(again.subs, [['running', 'Background checker', ''], ['done', 'Background checker', 'The sleep is still running.'], ['running', 'Background checker', ''], ['done', 'Background checker', 'REPORT-OK']],
      'one whose list gives no parent ends at its first notice, runs again under its title once started again, and ends with its report');
    eq(again.last, '', 'and nothing stays pending');
  }

  /* claude --bg sessions: tokens, detail and launches in a transcript */
  {
    const jhome = tmp('bg-tokens');
    const put = (d) => { fs.mkdirSync(path.join(jhome, 'jobs', '6c5d4e3f'), { recursive: true }); fs.writeFileSync(path.join(jhome, 'jobs', '6c5d4e3f', 'state.json'), JSON.stringify(d)); };
    put({ state: 'working', intent: 'Digest', detail: 'Reading logs', tokens: 900, createdAt: new Date(T0).toISOString(), updatedAt: new Date(clock).toISOString() });
    const jobs = B.createJobs({ dir: jhome, now, isAlive: () => true, track: () => null });
    const ev = jobs.add('6c5d4e3f', { toolId: 'q1' });
    eq([ev.startedAt, ev.task, ev.detail, ev.tokens], [T0, 'Digest', 'Reading logs', 900], 'a running session gives when it started, its task, what it is doing and its tokens');
    put({ state: 'working', intent: 'Digest', detail: 'Reading logs', tokens: 1900, createdAt: new Date(T0).toISOString(), updatedAt: new Date(clock).toISOString() });
    eq(jobs.check().map((e) => e.tokens), [1900], 'its tokens going up is a change');
    put({ state: 'working', intent: 'Digest', needs: 'approve Write: notes/x.txt', tokens: 1900, createdAt: new Date(T0).toISOString(), updatedAt: new Date(clock).toISOString() });
    eq(jobs.check().map((e) => [e.state, e.needs]), [['working', 'approve Write: notes/x.txt']], 'a session that waits on a permission prompt keeps working as its state and says what it waits for');
    eq(B.launchesIn('backgrounded · 1234abcd\n'), ['1234abcd'], 'the launch line names the job');
  }

  /* Scheduled prompts: whether they will be delivered */
  {
    clock = T0;
    const m = M.createMapper({ now, durable: () => Object.defineProperty([], 'session', { value: { id: S, cwd: path.join(base, 'project') } }) });
    m.startTurn('t1');
    m.feed({ type: 'system', subtype: 'init', session_id: S, cwd: path.join(base, 'project'), model: 'claude-x', tools: [] });
    m.feed({ type: 'assistant', message: { id: 'a', content: [{ type: 'tool_use', id: 'cc', name: 'CronCreate', input: { cron: '38 0 14 12 *', prompt: 'Say DURABLE-PING\nand nothing else', recurring: false, durable: true } }] }, session_id: S });
    const evs = m.feed({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'cc', content: 'Scheduled one-shot task 9f8e7d6c' }] }, session_id: S,
      tool_use_result: { id: '9f8e7d6c', recurring: false, durable: true, nextFireAt: at(30) } });
    const item = evs.filter((e) => e.type === 'pending').pop().items[0];
    eq(item, { kind: 'timer', until: at(30), label: 'Say DURABLE-PING', id: '9f8e7d6c', prompt: 'Say DURABLE-PING\nand nothing else', cron: '38 0 14 12 *', recurring: false, durable: true, firedAt: 0, armed: true },
      'a scheduled prompt\'s item gives its id, its whole prompt, its schedule, that it never fired and that it will be delivered');
    const after = m.processEnded().filter((e) => e.type === 'pending').pop();
    eq(after.items.map((i) => [i.id, i.armed]), [['9f8e7d6c', false]], 'once the process has ended a durable prompt stays, not to be delivered while nothing runs the conversation or holds its project\'s lock');
  }

  /* The notices */
  {
    clock = T0;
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
    const listeners = new Set();
    const sent = [];
    const conv = { id: S, status: 'idle', letGo: false, on(fn) { listeners.add(fn); return () => listeners.delete(fn); }, async send(text) { sent.push(text); } };
    const emit = (ev) => { for (const fn of [...listeners]) fn({ at: clock, ...ev }); };
    let on = true, rows = 0;
    const n = N.createNotices({ enabled: () => on, now, setTimer, clearTimer, onRows: () => { rows++; } });
    n.follow(conv);
    emit({ type: 'background', kind: 'session', id: '0d0d0d0d', title: 'old one', status: 'done', outcome: 'done', endedAt: T0 - 3600000, costUsd: 0.05 });
    emit({ type: 'background', kind: 'session', id: '1e1e1e1e', title: 'sleep 100 bg-done', status: 'running', state: 'working' });
    emit({ type: 'background', kind: 'detached', id: 'detached:200:5', pid: 200, command: 'python3 job.py', startedAt: T0 - 60000, status: 'running', ran: true });
    emit({ type: 'background', kind: 'detached', id: 'detached:400:5', pid: 400, command: 'tool __otel-server', status: 'running', ran: false });
    await run(1000);
    emit({ type: 'background', kind: 'session', id: '1e1e1e1e', title: 'sleep 100 bg-done', status: 'done', outcome: 'done', result: 'BG-DONE', endedAt: clock });
    await run(5000);
    emit({ type: 'background', kind: 'detached', id: 'detached:200:5', pid: 200, command: 'python3 job.py', startedAt: T0 - 60000, status: 'done', outcome: 'ended', ran: true });
    emit({ type: 'background', kind: 'detached', id: 'detached:400:5', pid: 400, command: 'tool __otel-server', status: 'done', outcome: 'ended', ran: false });
    await run(10000);
    eq(sent.length, 0, 'nothing is told while more may come');
    await run(10000);
    eq(sent.length, 1, 'changes close together are told in one notice once things are quiet');
    eq(sent[0].startsWith(`${N.NOTICE_HEAD} News of a \`claude --bg\` session this conversation started.\n- "sleep 100 bg-done" (1e1e1e1e) finished at 2026-12-14 03:20 UTC. Its result: BG-DONE`), true,
      'the notice says it is not from the user, then the session\'s news');
    eq(/\n\nNo longer running: a command this conversation left running detached\. Its exit code cannot be known[^]*`python3 job\.py` \(pid 200, started 2026-12-14 03:19 UTC, ran for about 1 min/.test(sent[0]), true,
      'and the command that stopped, its exit code unknown');
    /* A notice of commands alone says what happened right after its head: the page folds it to its first sentence,
       and a narrow log cuts that line at its end. */
    const gone = (pid) => ({ type: 'detached', pid, command: `sleep ${pid}`, startedAt: T0 - 60000, goneAt: T0 });
    eq([N.noticeText([gone(201)]), N.noticeText([gone(201), gone(202)])].map((t) => t.split('\n')[0]),
      [`${N.NOTICE_HEAD} No longer running: a command this conversation left running detached. Its exit code cannot be known; look at its output if you need the result.`,
        `${N.NOTICE_HEAD} No longer running: 2 commands this conversation left running detached. Their exit codes cannot be known; look at their output if you need the result.`],
      'a notice of detached commands alone starts, after its head, with "No longer running:" and then which commands, one or how many');
    eq([/old one/.test(sent[0]), /otel/.test(sent[0])], [false, false], 'a session already over when first seen, and a tool\'s helper, are not told');
    eq([sent[0].endsWith(`\n${NOTICE_END}`), sent[0].split(NOTICE_END).length], [true, 2],
      'its last line, once, says where the notice ends, so that words the user typed while it waited are not read as part of it');
    eq(n.rows(), [{ label: 'Detached sessions', value: '2 · $0.05 so far', tooltip: 'old one: $0.05\nsleep 100 bg-done: no cost until its process ends' }],
      'the Detached sessions row counts the sessions and the cost of those that ended');
    eq(rows > 0, true, 'and says when it changed');
    const fresh = N.createNotices({ now });
    fresh.follow({ on: (fn) => { fn({ type: 'background', kind: 'session', id: '5c5c5c5c', title: 'new', status: 'running', state: 'working' }); return () => {}; } });
    eq(fresh.rows().map((r) => r.value), ['1 · no cost yet'], 'before any session has a cost the row says so');
    sent.length = 0;
    conv.status = 'working';
    emit({ type: 'background', kind: 'session', id: '2f2f2f2f', title: 'asks', status: 'running', state: 'working', needs: 'Allow Bash: rm build?' });
    await run(70000);
    eq(sent.length, 0, 'a busy conversation is not told');
    conv.status = 'idle';
    emit({ type: 'turnEnd', turnId: 't' });
    await run(1000);
    eq(sent.map((t) => /\(2f2f2f2f\) is waiting for an answer: Allow Bash: rm build\?/.test(t)), [true], 'it is told once its turn ends; a session waiting for an answer or a permission is news');
    sent.length = 0;
    emit({ type: 'toolCall', id: 'x', name: 'Bash', input: { command: 'claude stop 2f2f2f2f' } });
    emit({ type: 'background', kind: 'session', id: '2f2f2f2f', title: 'asks', status: 'done', outcome: 'stopped', endedAt: clock });
    await run(70000);
    eq(sent, [], 'a session the conversation stopped itself is not news');
    for (const [ids, command, outcome] of [[['6d6d6d6d'], 'CC=/x/claude; "$CC" rm 6d6d6d6d', 'died'],
      [['7e7e7e7e', '8f8f8f8f'], 'for j in 7e7e7e7e 8f8f8f8f; do "$CC" stop $j; "$CC" rm $j; done', 'stopped']]) {
      for (const id of ids) emit({ type: 'background', kind: 'session', id, title: 'own', status: 'running', state: 'working' });
      emit({ type: 'toolCall', id: 'y', name: 'Bash', input: { command } });
      for (const id of ids) emit({ type: 'background', kind: 'session', id, title: 'own', status: 'done', outcome, endedAt: clock });
      await run(70000);
      eq(sent, [], `a session the conversation removed itself, or stopped in a loop over the ids, is not news: ${command}`);
    }
    emit({ type: 'background', kind: 'session', id: '9a9a9a9a', title: 'own', status: 'running', state: 'working' });
    emit({ type: 'toolCall', id: 'z', name: 'PowerShell', input: { command: 'claude stop 9a9a9a9a' } });
    emit({ type: 'background', kind: 'session', id: '9a9a9a9a', title: 'own', status: 'done', outcome: 'stopped', endedAt: clock });
    await run(70000);
    eq(sent, [], 'a session the conversation stopped itself from its PowerShell tool is not news either');
    on = false;
    emit({ type: 'background', kind: 'session', id: '3a3a3a3a', title: 'quiet', status: 'running', state: 'working' });
    emit({ type: 'background', kind: 'session', id: '3a3a3a3a', title: 'quiet', status: 'done', outcome: 'failed', endedAt: clock });
    await run(70000);
    on = true;
    await run(70000);
    eq(sent, [], 'nothing is told, nor kept to be told, while the notices are off');
    conv.letGo = true;
    emit({ type: 'background', kind: 'session', id: '4b4b4b4b', title: 'late', status: 'running', state: 'working' });
    emit({ type: 'background', kind: 'session', id: '4b4b4b4b', title: 'late', status: 'done', outcome: 'died', endedAt: clock });
    await run(70000);
    eq(sent, [], 'a conversation no chat tab has is not told');
    conv.letGo = false;
    n.follow(conv);
    await run(70000);
    eq(sent, [], 'nor once a tab takes it up again: opening a conversation starts no turn');
  }

  /* The nudge after a tool result */
  {
    const listeners = new Set();
    let checked = 0;
    const timers = [];
    const conv = { id: W, status: 'idle', on(fn) { listeners.add(fn); return () => listeners.delete(fn); }, send: async () => {}, checkBackground: () => { checked++; } };
    const followers = new Map();
    F.follow(conv, { followers, setTimer: (fn) => { timers.push(fn); return {}; }, clearTimer: () => {} });
    for (const fn of listeners) fn({ type: 'toolResult', id: 'x', content: '', isError: false });
    timers.splice(0).forEach((fn) => fn());
    eq([checked, followers.has(W)], [1, true], 'a tool result makes the conversation look at what it left running, a moment later');
    F.follow(conv, { followers, ctx: { claudeSettings: () => ({ detachedEndNotices: false }) } });
    eq(followers.size, 1, 'a tab that takes the conversation up again keeps its follower');
  }
};

module.exports = withScansHere(checks, ['claudeLeftRunning']);
