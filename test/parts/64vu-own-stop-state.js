// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation that stops or removes its own `claude --bg` session as its turn's last step has no background work
 * left once the turn ends: the engine ends the session when the call's result comes, as the CLI's `stopped <id>` or
 * `removed <id>` line says, before the turn's end, though the session's record or process lags behind
 * (src/engines/claude/background.js createJobs ownStop(), createWork result()). So the window's state of the
 * conversation goes from working to stopped, never through background, and its lead gets no notice that its background
 * work ended unseen (src/supervisors/notices.js `unwoken`). A Codex conversation's reading leaves out a session the
 * conversation stopped itself, as its rollout says (src/engines/codex/background.js). A session stopped by someone else,
 * one that failed of itself, and one whose stop a wrapper on PATH only asked about run until their record says
 * otherwise, and the lead is told as before.
 */
const fs = require('fs');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');
const { withScansHere } = require('../lib/scan-here');

const S = '64bb0000-0000-4000-8000-0000000000b0';
const M1 = '64bb0000-0000-4000-8000-0000000000b1', M2 = '64bb0000-0000-4000-8000-0000000000b2', M3 = '64bb0000-0000-4000-8000-0000000000b3';
const M4 = '64bb0000-0000-4000-8000-0000000000b4', SUP = '64bb0000-0000-4000-8000-0000000000bf';

const checks = async ({ eq, tmp, root }) => {
  const MP = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const B = require(path.join(root, 'src', 'engines', 'claude', 'background.js'));
  const { createSessionManager } = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
  const notices = require(path.join(root, 'src', 'supervisors', 'notices.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));

  let clock = Date.parse('2026-12-01T10:00:00.000Z');
  const now = () => clock;
  const msg = {
    call: (id, input) => ({ type: 'assistant', message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input }] }, parent_tool_use_id: null, session_id: S }),
    answer: (id, text) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error: false }] }, parent_tool_use_id: null, session_id: S }),
    result: () => ({ type: 'result', subtype: 'success', stop_reason: 'end_turn', total_cost_usd: 0, usage: {}, session_id: S }),
  };

  /* One conversation: its own Claude Code folder with one session, the engine's mapper, and the window's session
     manager fed with the mapper's events. */
  const home = tmp('own-state-claude');
  fs.mkdirSync(path.join(home, 'sessions'), { recursive: true });
  const record = (job, d) => { fs.mkdirSync(path.join(home, 'jobs', job), { recursive: true }); fs.writeFileSync(path.join(home, 'jobs', job, 'state.json'), JSON.stringify(d)); };
  const proc = (pid, job) => fs.writeFileSync(path.join(home, 'sessions', `${pid}.json`), JSON.stringify({ pid, kind: 'bg', jobId: job, status: 'busy' }));
  const alive = new Set();
  const iso = (ms) => new Date(ms).toISOString();
  const conversation = async (key, job, pid) => {
    record(job, { state: 'working', intent: `Job ${job}`, createdAt: iso(clock), updatedAt: iso(clock) });
    proc(pid, job);
    alive.add(pid);
    const m = MP.createMapper({ now, durable: () => [], jobs: B.createJobs({ dir: home, now, isAlive: (p) => alive.has(p) }) });
    let fire = null;
    const manager = createSessionManager({
      info: async (id) => ({ id, cwd: '/work/folder', status: 'idle' }),
      makeConversation: async ({ id }) => ({ id, engine: 'claude', on(fn) { fire = fn; return { dispose() {} }; }, send: () => Promise.resolve(), abort() {}, dispose() {} }),
      now,
    });
    await manager.open(key);
    const events = [];
    const feed = (evs) => { for (const ev of evs) { events.push(ev); fire(ev); } return evs; };
    /* The turn that launched the session. */
    fire({ type: 'turnStart', turnId: 't0', at: clock });
    m.startTurn('t0');
    feed(m.feed(msg.call('l1', { command: `claude --bg "Job ${job}"` })));
    feed(m.feed(msg.answer('l1', `backgrounded · ${job}\n`)));
    feed(m.feed(msg.result()));
    return { key, job, pid, m, manager, events, feed, activity: () => manager.snapshot(key).activity };
  };

  /* ── The engine ends a session its conversation stopped itself as the call's result comes ── */
  const own = await conversation(M1, 'a0a0a0a0', fakePid(510));
  const removed = await conversation(M2, 'b1b1b1b1', fakePid(511));
  const other = await conversation(M3, 'c2c2c2c2', fakePid(512));
  const asked = await conversation(M4, 'd3d3d3d3', fakePid(513));
  const all = [own, removed, other, asked];
  eq(all.map((c) => c.activity()), ['background', 'background', 'background', 'background'], 'each conversation\'s turn left its session running in the background');

  /* The last turn: `own` stops its session by an id from a file, `removed` removes it, `asked` stops it through a
     wrapper that only asks; `other` does something else. The records lag behind the CLI's answer. */
  const lastTurn = (c, command, output) => {
    c.events.length = 0;
    c.feed([{ type: 'turnStart', turnId: 't1', at: clock }]);
    c.m.startTurn('t1');
    c.feed(c.m.feed(msg.call('s1', { command })));
    const atAnswer = c.feed(c.m.feed(msg.answer('s1', output)));
    c.feed(c.m.feed(msg.result()));
    return atAnswer;
  };
  /* A few minutes after the launches: long enough for the engine to take a session with no record and no process for
     one whose process died. */
  clock += 3 * 60000;
  const atOwn = lastTurn(own, 'J=$(jq -r .job job.json); "$CC" stop "$J"', 'stopped a0a0a0a0\n');
  fs.rmSync(path.join(home, 'jobs', 'b1b1b1b1'), { recursive: true, force: true });
  const atRemoved = lastTurn(removed, '"$CC" rm "$(cat job.id)"', 'removed b1b1b1b1\n');
  lastTurn(other, 'git status --short', ' M README.md\n');
  lastTurn(asked, 'claude stop d3d3d3d3', 'Should I stop the session d3d3d3d3? Reply yes to go on.\n');
  const ended = (evs, job) => evs.filter((e) => e.type === 'background' && e.kind === 'session' && e.id === job && e.status === 'done').map((e) => e.outcome);
  const order = (c) => c.events.filter((e) => (e.type === 'background' && e.status === 'done') || e.type === 'turnEnd').map((e) => e.type);
  eq([ended(atOwn, 'a0a0a0a0'), ended(atRemoved, 'b1b1b1b1')], [['stopped'], ['died']],
    'a session the conversation stopped, or removed, ends with the call\'s result, while its record still says it works or its process still runs');
  eq([order(own), order(removed)], [['background', 'turnEnd'], ['background', 'turnEnd']], 'so before the turn\'s end');
  const pendingAfter = (c) => { const p = c.events.filter((e) => e.type === 'pending'); return p.length ? p[p.length - 1].items.length : null; };
  eq([pendingAfter(own), pendingAfter(removed)], [0, 0], 'and the conversation waits on nothing once its turn ends');
  eq(all.map((c) => c.activity()), ['stopped', 'stopped', 'background', 'background'],
    'the window counts no background work for them; one stopped by nobody yet, and one whose stop a wrapper only asked about, still run');

  /* ── The lead's notice that background work ended unseen ── */
  {
    const dir = tmp('own-state-sup');
    const sent = [];
    const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true }];
    const managed = [own, removed, other, asked];
    for (const c of managed) rows.push({ key: c.key, title: `Run ${c.job}`, activity: 'working', running: true, open: true, lastActiveAt: clock, endedAt: 0 });
    const rowOf = (c) => rows.find((r) => r.key === c.key);
    const svc = notices.create({ dir, now, sessions: () => rows, actsFor: (k) => k === SUP, started: () => ({ s: SUP, at: clock - 1000 }),
      send: async (k, text) => { sent.push([k, text]); return true; } });
    table.setManaged(SUP, managed.map((c) => c.key), Object.fromEntries(managed.map((c) => [c.key, `Run ${c.job}`])), { dir, title: 'Lead', now: clock });
    const step = async (ms) => { clock += ms; await svc.pass(); };
    const show = () => { for (const c of managed) { rowOf(c).activity = c.activity(); rowOf(c).endedAt = clock - 500; } };
    await step(0);
    await step(3000);
    /* The turns above have ended: the rows show the conversations as the window now has them. */
    show();
    await step(3000);
    await step(1000);
    /* About two seconds after the turn: the engine looks at the records again. `other`'s session was stopped from the
       agent map; `asked`'s failed of itself; the daemon has caught up with the two the conversations stopped. */
    record('a0a0a0a0', { state: 'stopped', intent: 'Job a0a0a0a0', updatedAt: iso(clock), lastTerminalAt: iso(clock) });
    record('c2c2c2c2', { state: 'stopped', intent: 'Job c2c2c2c2', updatedAt: iso(clock), lastTerminalAt: iso(clock) });
    record('d3d3d3d3', { state: 'failed', intent: 'Job d3d3d3d3', detail: 'exit 2', updatedAt: iso(clock), lastTerminalAt: iso(clock) });
    for (const c of managed) { alive.delete(c.pid); fs.rmSync(path.join(home, 'sessions', `${c.pid}.json`), { force: true }); c.feed(c.m.check()); }
    for (const c of managed) rowOf(c).activity = c.activity();
    for (let i = 0; i < 4; i++) await step(3000);
    /* Past the grace and the lead's batch of notices (notice-batch.js), ten minutes after its last notice. */
    for (let i = 0; i < 15; i++) await step(61000);
    const told = sent.filter(([k]) => k === SUP).map(([, t]) => t).join('\n');
    const unseen = (c) => new RegExp(`\\(${c.key}\\): its background work has ended and no turn has run since`).test(told);
    eq(managed.map(unseen), [false, false, true, true],
      'the lead hears that background work ended unseen of a session stopped from the agent map, and of one that failed of itself, '
      + 'not of one its conversation stopped or removed as its turn\'s last step');
  }

  /* ── A Codex conversation's reading ── */
  {
    const bg = require(path.join(root, 'src', 'engines', 'codex', 'background.js'));
    const FP = fakePid;
    const BOOT = 1797000000;
    const flush = () => new Promise((r) => setImmediate(r));
    const procDir = tmp('own-state-proc');
    fs.writeFileSync(path.join(procDir, 'stat'), `cpu 0 0 0\nbtime ${BOOT}\n`);
    const put = (pid, start) => {
      const d = path.join(procDir, String(pid));
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, 'stat'), `${pid} (claude) S 1 ${pid} ${pid} 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${start} 0 0\n`);
      fs.writeFileSync(path.join(d, 'cmdline'), 'claude\0daemon-session\0');
      fs.writeFileSync(path.join(d, 'environ'), 'PATH=/usr/bin\0');
    };
    const claudeHome = tmp('own-state-codex-claude');
    fs.mkdirSync(path.join(claudeHome, 'sessions'), { recursive: true });
    const T = '01a2eeee-0000-7000-8000-000000000001';
    const rollout = path.join(tmp('own-state-rollouts'), `rollout-${T}.jsonl`);
    let at = BOOT * 1000 + 3600e3;
    const line = (payload) => `${JSON.stringify({ timestamp: new Date(at++).toISOString(), type: 'response_item', payload })}\n`;
    const pair = (call, cmd, output) => line({ type: 'function_call', name: 'exec_command', call_id: call, arguments: JSON.stringify({ cmd }) })
      + line({ type: 'function_call_output', call_id: call, output });
    const jobs = ['5a5b5c5d', '6a6b6c6d', '7a7b7c7d'];
    fs.writeFileSync(rollout, jobs.map((id, i) => pair(`l${i}`, `claude --bg 'task ${i}'`, `backgrounded · ${id}\n`)).join(''));
    jobs.forEach((id, i) => {
      put(FP(600 + i), 6000 + i);
      fs.writeFileSync(path.join(claudeHome, 'sessions', `${FP(600 + i)}.json`), JSON.stringify({ pid: FP(600 + i), procStart: String(6000 + i), kind: 'bg', status: 'busy', jobId: id, name: `task ${i}` }));
      fs.mkdirSync(path.join(claudeHome, 'jobs', id), { recursive: true });
      fs.writeFileSync(path.join(claudeHome, 'jobs', id, 'state.json'), JSON.stringify({ state: 'working', name: `task ${i}`, createdAt: new Date(at).toISOString(), updatedAt: new Date(at).toISOString() }));
    });
    const t = { id: T, title: 'Codex runner', status: 'idle', turnRunning: false, on: () => () => {}, backgroundWork: () => [], rolloutPath: () => rollout, hasThread: () => true,
      sendNotice: async () => ({ type: 'turnEnd' }) };
    const part = bg.create({
      ctx: { proc: procDir, now: () => at, storageDir: tmp('own-state-codex-storage'), claudeHome, codexSettings: () => ({ detachedEndNotices: true }),
        timers: { setInterval: () => ({ unref() {} }), clearInterval: () => {} }, kill: () => {}, run: async () => ({ code: 0, stdout: '', stderr: '' }) },
      log: () => {}, open: new Map([[T, t]]), ownServers: () => [], codexHomeOf: () => '', fireSessions: () => {}, features: [] });
    const tConv = part.conversation(t);
    try {
      await part.engine.scanLeftRunning();
      await flush();
      const listed = async () => ((await tConv.detached()).sessions || []).map((s) => s.job);
      eq(await listed(), jobs, 'the reading lists the three busy sessions the Codex conversation launched');
      /* Its last turn stops the first by an id from a file and asks a wrapper to stop the third; the second is left as
         it is. Every record still says busy. */
      fs.appendFileSync(rollout, pair('s1', 'J=$(cat job.id); claude stop "$J"', 'Chunk ID: 1\nWall time: 0.4 seconds\nProcess exited with code 0\nOutput:\nstopped 5a5b5c5d\n')
        + pair('s3', 'claude stop 7a7b7c7d', 'Output:\nShall I stop 7a7b7c7d? Say yes.\n'));
      at += 1000;
      await part.engine.scanLeftRunning();
      await flush();
      eq([await listed(), part.pending(T).map((p) => p.label.split(' ')[3])], [['6a6b6c6d', '7a7b7c7d'], ['6a6b6c6d', '7a7b7c7d']],
        'once the conversation stopped a session itself the reading no longer counts it, though its record still says busy; '
        + 'one nobody stopped yet, and one whose stop a wrapper only asked about, still count');
    } finally {
      part.dispose();
    }
  }
};

module.exports = withScansHere(checks, ['codexThreads']);
