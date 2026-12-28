// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tasks that run a command in the core of the scheduled tasks (src/schedules/scheduler.js), with a stand-in for the
 * host's commands (src/agent-host/schedule-commands.js) and a clock the checks move: what a request may make of one
 * (the user's only, waking no conversation, its command checked) and what it may change (not its kind); the switch of
 * command tasks; a run handed to the commands, with the claim's owner and the fingerprint of the run before, its
 * record keeping the command's result and the tail of its output as it came; no conversation's place taken, a limit of
 * their own; the slots skipped while the command still runs counted on one record; which failures in a row pause the
 * task and which do not; a folder that changed pausing it at once; a run another host took on writing nothing; an
 * earlier host's run taken on at start, counted before any other starts; stopping one, every one, and all of them
 * once the switch is off; a task removed while its command runs keeping its claim folder for the keeper; a one-time
 * task done after its run; the host held for a task that runs with VS Code closed.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const S = (f) => require(path.join(__dirname, '..', '..', 'src', 'schedules', f));
  const { createStore, writeJson, readJson } = S('store.js');
  const { createScheduler } = S('scheduler.js');
  const MIN = 60e3;
  const START = Date.parse('2026-12-01T00:00:00Z');
  const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
  function fakeClock(start) {
    let t = start, seq = 0;
    const timers = new Map();
    return {
      now: () => t,
      timers: { setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { at: t + Math.max(0, Number(ms) || 0), fn }); return id; }, clearTimeout: (id) => { timers.delete(id); } },
      async advance(ms) {
        const end = t + ms;
        for (;;) {
          await flush();
          let next = null;
          for (const [id, x] of timers) if (x.at <= end && (!next || x.at < next[1].at || (x.at === next[1].at && id < next[0]))) next = [id, x];
          if (!next) break;
          t = Math.max(t, next[1].at); timers.delete(next[0]); next[1].fn();
        }
        t = end; await flush();
      },
    };
  }
  /* A stand-in for the host's commands: each run waits until the check ends it. */
  function fakeCommands() {
    const runs = [], stops = [], adopts = [];
    return {
      runs, stops, adopts,
      run: (task, run) => new Promise((resolve) => runs.push({ id: task.id, task, run, end: resolve })),
      adopt: (task, o, owner) => new Promise((resolve) => { Object.assign(owner, o, { pid: 4242, gen: (o.gen || 1) + 1 }); adopts.push({ id: task.id, o, owner, end: resolve }); }),
      stop: (id, reason) => { stops.push([id, reason]); const r = runs.find((x) => x.id === id) || adopts.find((x) => x.id === id); return r ? `${id}-run` : ''; },
      sweep: () => {},
    };
  }
  function make(opts = {}) {
    const clock = fakeClock(opts.start || START);
    const base = opts.base || tmp('sched-cmd');
    const store = createStore({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
    store.ready();
    const sw = (on) => writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true, commands: on });
    sw(opts.commands !== false);
    const cmds = opts.cmds || fakeCommands();
    const dispatched = [];
    const held = [];
    const emitted = [];
    const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine: 'test-machine', machineLabel: 'test', pid: 4242, alive: () => true, platform: opts.platform || 'linux',
      targetGone: async () => false, log: () => {}, onHold: (h) => held.push(h), commands: cmds, emit: (id) => emitted.push(id),
      dispatch: async (task) => { dispatched.push(task.id); return { outcome: 'done', reason: 'ok' }; }, limits: opts.limits });
    return { clock, base, store, sched, cmds, dispatched, held, sw, emitted };
  }
  const every = (m) => ({ type: 'every', minutes: m });
  const cmd = (over = {}) => Object.assign({ kind: 'command', name: 'Check', command: { line: './check.sh --since 1d', cwd: '/work/project', timeoutMinutes: 30 }, schedule: every(10), tz: 'UTC' }, over);
  const records = (m, id) => m.store.runs(id).map((r) => r.doc);
  const done = (x, more = {}) => x.end(Object.assign({ outcome: 'done', reason: null, summary: 'line 4\nline 5', command: { exitCode: 0, tail: 'line 4\nline 5\n', news: true, log: '/x.log' } }, more));

  /* ── What a request may make ── */
  {
    const m = make();
    m.sched.start();
    const refused = (task, by) => (m.sched.create({ task }, by) || {}).refused || '';
    eq([refused(cmd(), { kind: 'model', key: 'claude:abc' }).split(':')[0], refused(cmd({ target: { kind: 'conversation', key: 'claude:x', engine: 'claude', sessionId: 'x', cwd: '/w' } })).split(':')[0],
      refused(cmd({ prompt: 'Look' })).split(':')[0], refused(cmd({ kind: 'job' })).split(':')[0]],
    ['command-unsupported', 'wake-unsupported', 'prompt', 'kind'], 'a model cannot ask for one, it wakes no conversation and has no message, and there is no other kind');
    eq([refused(cmd({ command: { line: ' ', cwd: '/w' } })), refused(cmd({ command: { line: 'x'.repeat(4001), cwd: '/w' } })), refused(cmd({ command: { line: 'ls', cwd: 'rel' } })),
      refused(cmd({ command: { line: 'ls', cwd: '/w', timeoutMinutes: 0 } })), refused(cmd({ command: { line: 'ls', cwd: '/w', timeoutMinutes: 1441 } }))].map((r) => r.split(':')[0]),
    ['command', 'command', 'command', 'command', 'command'], 'its line, folder and time limit are checked');
    eq(refused({ name: 'P', prompt: 'hi', command: { line: 'ls', cwd: '/w' }, target: { kind: 'conversation', key: 'claude:x', engine: 'claude', sessionId: 'x', cwd: '/w' }, schedule: every(10), tz: 'UTC' }).split(':')[0],
      'command', 'a prompt task does not run a command');
    const { id } = m.sched.create({ task: cmd({ command: { line: 'ls', cwd: '/work/project/' } }) });
    const t = m.store.task(id);
    eq([t.kind, t.target, t.prompt, t.command, t.whenClosed, t.format, t.createdBy, t.approval.state], ['command', { kind: 'none' }, '', { line: 'ls', cwd: '/work/project', timeoutMinutes: 30, origin: 'user' }, true, 2, { kind: 'user' }, 'approved'],
      'a user\'s command task wakes no conversation, its time limit 30 minutes by default, it runs while VS Code is closed, in format 2');
    const l = m.sched.list({});
    eq([l.kinds, l.commands, l.tasks[0].readOnly, l.tasks[0].next.length], [['prompt', 'command'], true, null, 3], 'the list says the kinds this host makes and that command tasks run');
    eq([m.sched.update({ id, revision: 1, patch: { kind: 'prompt' } }).refused.split(':')[0], m.sched.update({ id, revision: 1, patch: { prompt: 'x' } }).refused.split(':')[0]], ['kind-fixed', 'prompt'], 'its kind cannot be changed');
    const u = m.sched.update({ id, revision: 1, patch: { command: { line: 'ls -la' } } });
    eq([u.revision, m.store.task(id).command], [2, { line: 'ls -la', cwd: '/work/project', timeoutMinutes: 30, origin: 'user' }], 'changing its command is a new revision, its other fields kept');
    eq([m.held[m.held.length - 1], m.sched.holdsHost()], [true, true], 'it holds the host, as a task that runs with VS Code closed');
    m.sched.stop();
  }
  {
    const m = make({ platform: 'win32' });
    m.sched.start();
    eq([m.sched.create({ task: cmd({ command: { line: 'a\r\nb', cwd: 'C:\\w' } }) }).refused.split(':')[0], /network path/.test(m.sched.create({ task: cmd({ command: { line: 'dir', cwd: '\\\\srv\\share' } }) }).refused)],
      ['command', true], 'on Windows a command is one line, and its folder no network path');
    m.sched.stop();
  }

  /* ── The switch ── */
  {
    const m = make({ commands: false });
    m.sched.start();
    await flush();
    const { id } = m.sched.create({ task: cmd() });
    eq([m.sched.list({}).commands, m.sched.runNow({ id }).refused.split(':')[0]], [false, 'commands-off'], 'while command tasks are off, the list says so and Run now is refused');
    await m.clock.advance(11 * MIN);
    eq([m.cmds.runs.length, records(m, id).length], [0, 0], 'and none runs');
    const told = m.emitted.length;
    m.sw(true);
    await m.sched.tick();
    eq([m.emitted.slice(told).includes(''), m.sched.list({}).commands], [true, true], 'the pass that reads the switch turned on tells the windows of every task, and the list says so');
    const quiet = m.emitted.length;
    await m.sched.tick();
    eq(m.emitted.slice(quiet).includes(''), false, 'a pass with the switches as they were tells nothing of them');
    await m.clock.advance(10 * MIN);
    eq(m.cmds.runs.length, 1, 'turned on, it runs');
    m.sw(false);
    await m.sched.tick();
    eq(m.cmds.stops, [[id, 'switch-off']], 'turned off again, the command under way is asked to stop');
    m.sched.stop();
  }

  /* ── A run ── */
  {
    const m = make();
    m.sched.start();
    const { id } = m.sched.create({ task: cmd() });
    await m.clock.advance(11 * MIN);
    const x = m.cmds.runs[0];
    eq([m.dispatched.length, x.run.runId.startsWith(`${id}-`), x.run.n, x.run.owner.pid, x.run.owner.runId === x.run.runId, x.run.previousFingerprint], [0, true, 1, 4242, true, null],
      'the run goes to the commands, not to dispatch, with the claim\'s owner');
    eq(records(m, id).map((r) => r.outcome), ['dispatched'], 'its record is written as dispatched first');
    done(x, { command: { exitCode: 0, tail: 'line 4\nline 5\n', news: true, log: '/x.log', fingerprint: { files: [{ real: '/a', size: 1, sha256: 'ab' }], changed: false } } });
    await flush();
    const rec = records(m, id)[0];
    eq([rec.outcome, rec.summary, rec.command.exitCode, rec.command.tail, fs.existsSync(m.store.paths.runningOf(id))], ['done', 'line 4\nline 5', 0, 'line 4\nline 5\n', false],
      'the result goes into the record, the tail of the output as it came, and the claim is let go');
    await m.clock.advance(10 * MIN);
    eq(m.cmds.runs[1].run.previousFingerprint, [{ real: '/a', size: 1, sha256: 'ab' }], 'the next run is told the fingerprint of the files at the run before');
    m.sched.stop();
  }

  /* ── No conversation's place, limits of their own ── */
  {
    const m = make();
    m.sched.start();
    const p = m.sched.create({ task: { name: 'Ask', prompt: 'Hi', target: { kind: 'conversation', key: 'claude:c1', engine: 'claude', sessionId: 'c1', cwd: '/w' }, schedule: every(10), tz: 'UTC' } });
    const ids = [0, 1, 2, 3].map((i) => m.sched.create({ task: cmd({ name: `C${i}` }) }).id);
    await m.clock.advance(11 * MIN);
    eq([m.dispatched, m.cmds.runs.length, m.sched.queued().length], [[p.id], 3, 1], 'a prompt task runs beside the commands; three commands run at once, the fourth waits');
    await m.clock.advance(31 * MIN);
    const fourth = ids.find((i) => !m.cmds.runs.some((x) => x.id === i));
    const r4 = records(m, fourth);
    eq([r4[0].reason.split(':')[0], r4.slice(1).every((r) => r.reason.split(':')[0] === 'command-busy'), r4.length <= 2], ['queue-timeout', true, true],
      'and is skipped after 30 minutes, the slots that came while it waited counted on one record');
    m.sched.stop();
  }

  /* ── Slots that come while the command runs ── */
  {
    const m = make();
    m.sched.start();
    const { id } = m.sched.create({ task: cmd({ schedule: every(1) }) });
    await m.clock.advance(1.8 * MIN);
    await m.clock.advance(5 * MIN);
    const recs = records(m, id);
    eq([recs.length, recs[0].outcome, recs[1].outcome, recs[1].reason.split(':')[0], recs[1].command.count], [2, 'dispatched', 'skipped', 'command-busy', 5],
      'the slots that come while its command runs are skipped, counted on one record');
    done(m.cmds.runs[0]);
    await m.clock.advance(1 * MIN);
    await m.clock.advance(1 * MIN);
    const skips = records(m, id).filter((r) => r.outcome === 'skipped');
    eq([skips.length, skips[1] && skips[1].command.count], [2, 1], 'a skip after a run that went starts a record of its own');
    m.sched.stop();
  }

  /* ── Failures in a row ── */
  async function streak(results) {
    const m = make();
    m.sched.start();
    const { id } = m.sched.create({ task: cmd() });
    await m.clock.advance(1 * MIN);
    for (const r of results) {
      await m.clock.advance(10 * MIN);
      const x = m.cmds.runs[m.cmds.runs.length - 1];
      if (!x || x.ended) break;
      x.ended = true;
      x.end(r);
      await flush();
    }
    const st = m.store.state(id);
    m.sched.stop();
    return [st.status, st.pausedReason];
  }
  const f = (reason, outcome = 'failed') => ({ outcome, reason, summary: '', command: {} });
  eq(await streak(Array.from({ length: 10 }, () => f('exit: code 1'))), ['active', null], 'ten exit codes other than 0 in a row do not pause it');
  eq(await streak([f('timeout: x', 'timeout'), f('timeout: x', 'timeout'), f('timeout: x', 'timeout')]), ['paused', 'failures: timeout'], 'three time limits in a row do');
  eq(await streak([f('not-found: exit code 127'), f('not-found: exit code 127'), f('not-found: exit code 127')]), ['paused', 'failures: not-found'], 'so do three programs not found');
  eq(await streak([f('signal: SIGSEGV'), f('signal: SIGSEGV'), f('signal: SIGSEGV')]), ['paused', 'failures: signal SIGSEGV'], 'and three ends by the same signal');
  eq(await streak([f('signal: SIGSEGV'), f('signal: SIGABRT'), f('signal: SIGSEGV')]), ['active', null], 'but not three by different ones');
  eq(await streak([f('cannot-start: x'), f('cannot-start: x'), f('env-failed: y'), f('env-failed: y'), f('env-failed: y')]), ['paused', 'failures: env-failed'], 'each kind is counted apart');
  eq(await streak([f('timeout: x', 'timeout'), f('timeout: x', 'timeout'), f('exit: code 2'), f('timeout: x', 'timeout')]), ['active', null], 'an exit code starts the count again');
  eq(await streak([f('timeout: x', 'timeout'), f('timeout: x', 'timeout'), f('stopped: you stopped it'), f('timeout: x', 'timeout')]), ['paused', 'failures: timeout'], 'a run stopped on purpose leaves the count as it was');
  eq(await streak([f('folder-changed: its folder /work/project is not there', 'skipped')]), ['paused', 'folder-changed'], 'a folder that changed pauses it at once');

  /* ── A run another host took on ── */
  {
    const m = make();
    m.sched.start();
    const { id } = m.sched.create({ task: cmd() });
    await m.clock.advance(11 * MIN);
    m.cmds.runs[0].end({ lost: true });
    await flush();
    eq([records(m, id).map((r) => r.outcome), m.sched.commandRuns()], [['dispatched'], []], 'a run another host took on writes nothing here');
    m.sched.stop();
  }

  /* ── Runs an earlier host left ── */
  {
    const base = tmp('sched-adopt');
    const m0 = make({ base });
    m0.sched.start();
    const ids = [0, 1, 2].map((i) => m0.sched.create({ task: cmd({ name: `A${i}` }) }).id);
    const extra = m0.sched.create({ task: cmd({ name: 'Extra' }) }).id;
    await m0.clock.advance(11 * MIN);
    const left = m0.cmds.runs.map((x) => ({ id: x.id, runId: x.run.runId }));
    /* The host stops without a word: the three claims and records stay as they are. */
    const m = make({ base, start: START + 12 * MIN });
    m.sched.start();
    await flush();
    eq([m.cmds.adopts.map((a) => a.id).sort(), m.sched.commandRuns().sort(), m.sched.holdsHost()], [left.map((x) => x.id).sort(), left.map((x) => x.id).sort(), true],
      'at start the runs an earlier host left under way are handed to be taken on, and count as under way');
    await m.clock.advance(1 * MIN);
    /* The one of the four the earlier host had not started. */
    const waiting = [...ids, extra].find((i) => !left.some((x) => x.id === i));
    const rn = m.sched.runNow({ id: waiting });
    eq([typeof rn.runId, m.sched.queued().map((q) => q.id), m.cmds.runs.length], ['string', [waiting], 0], 'while three are taken on, a fourth command waits');
    m.cmds.adopts[0].end({ outcome: 'done', reason: null, summary: 'ok', command: { exitCode: 0 } });
    await flush();
    const rec = records(m, m.cmds.adopts[0].id).find((r) => r.runId === left.find((x) => x.id === m.cmds.adopts[0].id).runId);
    eq([rec.outcome, readJson(path.join(m.store.paths.runningOf(m.cmds.adopts[0].id), 'owner.json'))], ['done', null], 'one taken on ends into the record it had, and lets the claim go');
    await flush();
    eq(m.cmds.runs.map((x) => x.id), [waiting], 'then the one waiting starts');
    m.sched.stop(); m0.sched.stop();
  }

  /* ── Stopping, removing ── */
  {
    const m = make();
    m.sched.start();
    const a = m.sched.create({ task: cmd({ name: 'A' }) }).id;
    const b = m.sched.create({ task: cmd({ name: 'B' }) }).id;
    await m.clock.advance(11 * MIN);
    eq([m.sched.stopRun({ id: a }).stopping, m.sched.stopRun({ id: 'ffffffffffff' }).refused.split(':')[0]], [`${a}-run`, 'not-running'], 'one run is asked to stop; a task with none running is refused');
    eq([m.sched.stopCommands({ reason: 'user-stop' }).stopping, m.cmds.stops.map((x) => x.join(' ')).sort()], [2, [`${a} stop-run`, `${a} user-stop`, `${b} user-stop`].sort()], 'and every run, for the reason given');
    m.sched.remove({ id: b });
    const claim = m.store.paths.runningOf(b);
    eq([fs.existsSync(m.store.paths.fileOf(b)), fs.existsSync(path.join(claim, 'deleted.json')), fs.existsSync(path.join(claim, 'owner.json'))], [false, true, true],
      'a task removed while its command runs keeps its claim folder, marked, for the keeper to end in');
    done(m.cmds.runs.find((x) => x.id === b));
    await flush();
    eq([fs.existsSync(claim), m.sched.commandRuns()], [false, [a]], 'once the run ends the claim folder goes');
    m.sched.stop();
  }

  /* ── A one-time task ── */
  {
    const m = make();
    m.sched.start();
    const { id } = m.sched.create({ task: cmd({ schedule: { type: 'at', at: '2026-12-01T00:30' } }) });
    await m.clock.advance(31 * MIN);
    m.cmds.runs[0].end(f('exit: code 4'));
    await flush();
    eq(m.store.state(id).status, 'done', 'a one-time task is done after its run, whatever its exit code');
    m.sched.stop();
  }
};
