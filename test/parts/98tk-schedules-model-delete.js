// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A model's delete of a scheduled task (src/schedules/scheduler.js remove, src/agent-host/schedules.js,
 * schedule-requests.js, shared/plugin/hooks/scheduling.js). A task its conversation made goes as the user's Delete
 * removes it: its state and runs go, its number is free again, the conversations it started are handed to be archived,
 * and a run under way writes nothing once it ends. A task that only sends to it, as one the user made does, is paused
 * for its conversation, and the user is asked once, in one window, whether to delete it or keep it; the ask waits in the
 * task's state until a window shows it. Keep puts the task back as it was, running or waiting for approval. A task of
 * another conversation is refused as before, and one the user paused is left as it is. The tools say which of these
 * happened. Ids, keys and folders are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const S = (f) => require(path.join(root, 'src', 'schedules', f));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler } = S('scheduler.js');
  const schedules = require(path.join(root, 'src', 'agent-host', 'schedules.js'));
  const Z = (s) => Date.parse(s);
  const MIN = 60e3, HOUR = 60 * MIN;
  const START = Z('2026-12-01T00:00:00Z');
  const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  function fakeClock(start) {
    let t = start, seq = 0;
    const timers = new Map();
    return {
      now: () => t,
      timers: {
        setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { at: t + Math.max(0, Number(ms) || 0), fn }); return id; },
        clearTimeout: (id) => { timers.delete(id); },
      },
      async advance(ms) {
        const end = t + ms;
        for (;;) {
          let next = null;
          for (const [id, x] of timers) if (x.at <= end && (!next || x.at < next[1].at || (x.at === next[1].at && id < next[0]))) next = [id, x];
          if (!next) break;
          t = Math.max(t, next[1].at);
          timers.delete(next[0]);
          next[1].fn();
          await flush();
        }
        t = end;
        await flush();
      },
    };
  }

  const sid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const key = (n) => `claude:${sid(n)}`;
  const target = (n = 1) => ({ kind: 'conversation', key: key(n), engine: 'claude', sessionId: sid(n), cwd: '/work/project' });
  const spec = (over = {}) => Object.assign({ name: 'Task', prompt: 'Look at the queue.', target: target(1), schedule: { type: 'every', minutes: 10 }, tz: 'UTC' }, over);
  const by = (n) => ({ kind: 'model', key: key(n) });
  const word = (r) => (r && typeof r.refused === 'string' ? r.refused.split(':')[0] : '');

  function make({ dispatch } = {}) {
    const clock = fakeClock(START);
    const store = createStore({ base: tmp('sched-model-delete'), info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
    store.ready();
    writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true, newConversations: true });
    const calls = [], asks = [], retired = [], removed = [];
    const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine: 'test-machine', machineLabel: 'test', pid: 4242,
      alive: () => true, targetGone: async () => false, log: () => {}, limits: { tickMs: HOUR },
      onAsk: (id) => asks.push(id), onRetire: (task, keys) => retired.push([task.id, keys]), onRemoved: (task, o) => removed.push([task.id, o.archive]),
      dispatch: dispatch || (async (task) => { calls.push(task.id); return { outcome: 'done', reason: 'ok' }; }) });
    return { clock, store, sched, calls, asks, retired, removed };
  }
  const started = async (m) => { m.sched.start(); await flush(); return m; };

  /* ── A task its conversation made goes ── */
  {
    const m = await started(make());
    const own = m.sched.create({ task: spec({ name: 'Own' }) }, by(1)).id;
    m.sched.create({ task: spec({ name: 'Second' }) });
    m.sched.approve({ id: own, revision: 1 });
    await flush();
    await m.clock.advance(25 * MIN);
    const ran = m.calls.filter((x) => x === own).length;
    eq([ran > 0, m.store.runs(own).length === ran], [true, true], 'the model\'s own task ran, and its runs are recorded');
    const number = m.store.task(own).number;
    eq(m.sched.remove({ id: own }, by(1)), { deleted: true }, 'a model\'s delete of a task its conversation made removes it');
    eq([m.store.task(own), m.store.state(own), m.store.runs(own).length, fs.existsSync(m.store.paths.runsOf(own)), fs.existsSync(m.store.paths.historyOf(own))],
      [null, null, 0, false, false], 'with its state, its runs and its history');
    eq([m.removed, m.asks], [[[own, true]], []], 'as the user\'s Delete removes it, the host told, and nothing is asked of the user');
    await m.clock.advance(30 * MIN);
    eq(m.calls.filter((x) => x === own).length, ran, 'it does not run again');
    const next = m.sched.create({ task: spec({ name: 'Next' }) }, by(1)).id;
    eq(m.store.task(next).number, number, 'and its number goes to the next new task');
    m.sched.stop();
  }

  /* ── The conversations it started are archived, as the user's Delete hands them ── */
  {
    const m = await started(make());
    const id = m.sched.create({ task: spec() }, by(1)).id;
    const moved = m.sched.update({ id, revision: 1, patch: { target: { kind: 'new', engine: 'claude', cwd: '/work/project', settings: {} } } });
    eq(Number.isInteger(moved.revision), true, 'the user moves a model\'s task to start a new conversation each time');
    const k1 = `claude:${sid(11)}`, k2 = `claude:${sid(12)}`;
    for (const [slot, k] of [[1000, k1], [2000, k2]]) {
      m.store.putRun(id, slot, 1, { runId: `${id}-${slot}`, slot, catchUp: false, claimedAt: slot, dispatchedAt: slot, endedAt: slot + 1, outcome: 'done', reason: 'ok', conversationKey: k, summary: '', seen: true });
    }
    eq(m.sched.remove({ id }, by(1)), { deleted: true }, 'its model still deletes it');
    eq(m.retired, [[id, [k1, k2]]], 'and every conversation it started is handed to be archived');
    m.sched.stop();
  }

  /* ── A run under way ── */
  {
    let release = null;
    const m = await started(make({ dispatch: () => new Promise((r) => { release = r; }) }));
    const id = m.sched.create({ task: spec() }, by(1)).id;
    m.sched.approve({ id, revision: 1 });
    eq(typeof m.sched.runNow({ id }).runId, 'string', 'the user runs it now');
    await flush();
    eq(m.sched.running(), [id], 'its run is under way');
    eq(m.sched.remove({ id }, by(1)), { deleted: true }, 'a model\'s delete removes it while that run is under way');
    if (release) release({ outcome: 'done', reason: 'ok', summary: 'Too late.' });
    await flush();
    eq([m.store.task(id), m.store.runs(id).length, m.sched.running()], [null, 0, []], 'and what the run ends with is not written, as for the user\'s Delete');
    m.sched.stop();
  }

  /* ── A task that only sends to it is paused, and the user asked ── */
  {
    const m = await started(make());
    const id = m.sched.create({ task: spec({ name: 'Morning triage' }) }).id;
    const r = m.sched.remove({ id }, by(1));
    eq([r.stopped, r.waitsForUser, r.state && r.state.status, r.state && r.state.pausedReason], [true, true, 'paused', 'model'],
      'a model\'s delete of a task the user made for its conversation pauses it and waits for the user');
    const st = m.store.state(id);
    eq([!!m.store.task(id), st.ask && st.ask.by, st.ask && st.ask.from, Number(st.ask && st.ask.at) > 0], [true, key(1), 'active', true],
      'the task is kept, its state saying which conversation asked and how the task was');
    eq(m.asks, [id], 'the host is told that the user is to be asked');
    const due = m.sched.asks();
    eq(due.map((a) => [a.id, a.number, a.name, a.key, a.from, a.target && a.target.key]), [[id, 1, 'Morning triage', key(1), 'active', key(1)]],
      'asks() gives what a window needs to ask it');
    const again = m.sched.remove({ id }, by(1));
    eq([again.stopped, again.waitsForUser, m.asks.length, m.sched.asks().length], [true, true, 1, 1], 'a second delete changes nothing and asks nothing more');
    await m.clock.advance(30 * MIN);
    eq(m.calls.length, 0, 'it does not run while it waits');
    eq(m.sched.asked(id, due[0].at), true, 'a window showed it');
    eq([m.sched.asks().length, m.store.state(id).status, m.store.state(id).pausedReason], [0, 'paused', 'model'], 'it is asked no more, and stays paused until the user chooses');
    eq(m.sched.asked(id, due[0].at), false, 'it is marked shown once');
    const k = m.sched.keep({ id });
    eq([k.state && k.state.status, k.state && k.state.pausedReason, !!(k.state && 'ask' in k.state)], ['active', null, false], 'Keep puts it back running');
    await flush();
    await m.clock.advance(25 * MIN);
    eq(m.calls.includes(id), true, 'and it runs on its schedule again');
    m.sched.stop();
  }

  /* ── One that waited for approval waits again ── */
  {
    const m = await started(make());
    const id = m.sched.create({ task: spec() }).id;
    eq(m.sched.update({ id, revision: 1, patch: { prompt: 'Look at the queue and the inbox.' } }, by(1)), { revision: 2 }, 'the model changes the user\'s task');
    eq(m.store.state(id).status, 'pending', 'which waits for the user\'s approval');
    m.sched.remove({ id }, by(1));
    eq([m.store.state(id).status, m.store.state(id).ask && m.store.state(id).ask.from], ['paused', 'pending'], 'its delete pauses that one too');
    const k = m.sched.keep({ id });
    eq([k.state && k.state.status, k.state && k.state.pausedReason], ['pending', 'approval-needed'], 'Keep puts it back to wait for approval');
    m.sched.remove({ id }, by(1));
    eq(m.sched.remove({ id }), { deleted: true }, 'the user\'s Delete removes it');
    eq([m.store.task(id), m.sched.asks()], [null, []], 'and the ask goes with it');
    m.sched.stop();
  }

  /* ── What stays as it was ── */
  {
    const m = await started(make());
    const other = m.sched.create({ task: spec({ name: 'Other', target: target(2) }) }, by(2)).id;
    const users = m.sched.create({ task: spec({ name: 'Users', target: target(3) }) }).id;
    eq([word(m.sched.remove({ id: other }, by(1))), word(m.sched.remove({ id: users }, by(1)))], ['there is no such task', 'there is no such task'],
      'a model still cannot delete another conversation\'s task, nor one that neither it made nor sends to it');
    eq([!!m.store.task(other), !!m.store.task(users), m.store.state(other).status, m.store.state(users).status, m.asks], [true, true, 'pending', 'active', []], 'both stay as they were');
    const paused = m.sched.create({ task: spec({ name: 'Paused' }) }).id;
    m.sched.pause({ id: paused });
    const r = m.sched.remove({ id: paused }, by(1));
    eq([r.stopped, r.waitsForUser, r.state && r.state.status, r.state && r.state.pausedReason, m.asks], [true, false, 'paused', 'user', []],
      'one the user paused is left as it is, and nothing is asked');
    eq((m.sched.keep({ id: paused }).state || {}).pausedReason, 'user', 'Keep leaves a task not paused at its conversation\'s request as it is');
    eq(word(m.sched.keep({ id: 'ffffffffffff' })), 'there is no such task', 'and refuses one that is not there');
    m.sched.stop();
  }

  /* ── In the host: one window asked, once a window is there; the tools' answers ── */
  {
    const base = tmp('sched-model-delete-host');
    fs.mkdirSync(path.join(base, 'schedules'), { recursive: true, mode: 0o700 });
    writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true });
    const handlers = new Map(), listeners = new Set(), asked = [];
    let windows = 0;
    let answer = () => ({ outcome: 'shown', reason: '' });
    const api = {
      log: () => {}, emit: () => {}, relist: async () => {}, open: async () => {},
      handle(name, fn) { handlers.set(name, fn); return { dispose: () => handlers.delete(name) }; },
      onEvent(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
      conversations: () => [{ id: sid(1), engine: 'claude' }],
      windows: () => windows,
      record: (k) => (k === key(1) ? { key: k, id: sid(1), engine: 'claude', title: 'Build watch', cwd: '/work/project' } : null),
      sessions: () => [],
      hostKeyOf: (sourceId, id) => `${sourceId === 'claude-code' ? 'claude' : sourceId}:${id}`,
      sourceIdOf: (e) => (e === 'claude' ? 'claude-code' : e),
      windowAction: async (name, args) => { asked.push([name, args]); return answer(name, args); },
    };
    const part = schedules.create({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, log: () => {}, archiveMs: 3600e3, askMs: 20, askRetryMs: 300,
      confirmMs: 300, pollMs: 20, requestPollMs: 50, trustOf: () => ({ state: 'trusted', of: '/work/project' }), permissionOf: () => 'default' })(api);
    const call = (name, a) => Promise.resolve(handlers.get(name) ? handlers.get(name)(a || {}, { pid: 1 }) : { missing: name });
    try {
      const made = await call('schedules.create', { task: spec({ name: 'Morning triage' }) });
      eq(typeof made.id, 'string', 'the user makes a task for the conversation');
      eq(part.scheduler.remove({ id: made.id }, by(1)).waitsForUser, true, 'its model deletes it');
      await wait(150);
      eq(asked.length, 0, 'with no window connected, no window is asked yet');
      windows = 1;
      await until(() => asked.length > 0, 3000);
      const a = asked[0] ? asked[0][1] : {};
      eq([asked[0] && asked[0][0], a.id, a.number, a.name, a.key, a.title, a.from, a.target && a.target.key], ['scheduleAsk', made.id, 1, 'Morning triage', key(1), 'Build watch', 'active', key(1)],
        'once a window connects, one is asked to show it: the task by its number and name, and the conversation that asked by its title');
      await wait(450);
      eq([asked.length, part.scheduler.asks().length], [1, 0], 'shown, it is asked once only');
      eq(((await call('schedules.keep', { id: made.id })).state || {}).status, 'active', 'schedules.keep keeps it');

      answer = () => ({ outcome: 'noWindow', reason: 'no VS Code window connected to the conversation host could do it' });
      part.scheduler.remove({ id: made.id }, by(1));
      await until(() => asked.length >= 2, 3000);
      eq([asked.length, part.scheduler.asks().length], [2, 1], 'asked again, no window could show it, and it waits');
      answer = () => ({ outcome: 'shown', reason: '' });
      await until(() => asked.length >= 3, 3000);
      await wait(50);
      eq(part.scheduler.asks().length, 0, 'a while later the windows are asked again, and one shows it');

      /* The tools' answers, for a request its conversation made (src/agent-host/schedule-requests.js). */
      const dir = path.join(base, 'schedules', 'requests');
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      let n = 0;
      const request = async (op, callArgs) => {
        for (const fn of [...listeners]) fn({ id: sid(1), engine: 'claude', ev: { type: 'toolCall', id: `b${++n}`, name: 'Bash', input: { command: `python3 "/plugin/hooks/schedule-task.py" ${op} <<'EOF'\n${JSON.stringify(callArgs)}\nEOF` } } });
        const id = `0000000${n}-0000-4000-8000-000000000000`;
        writeJson(path.join(dir, `${id}.json`), { format: 1, id, op, caller: key(1), via: 'command', call: callArgs, at: Date.now() });
        part.requests.pump();
        const file = path.join(dir, `${id}.result.json`);
        return (await until(() => fs.existsSync(file), 5000)) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
      };
      const own = part.scheduler.create({ task: spec({ name: 'Own' }) }, by(1)).id;
      eq(await request('delete', { id: own }), { outcome: 'deleted', id: own }, 'the tool hears that a task its conversation made was deleted');
      eq(part.scheduler.list({}).tasks.some((x) => x.task.id === own), false, 'and it is gone');
      const said = await request('delete', { id: made.id });
      eq(said, { outcome: 'stopped', id: made.id, status: 'paused', waitsForUser: true }, 'and that the user\'s task was paused, for the user to decide');
    } finally {
      part.dispose();
    }
  }

  /* ── What the tools say ── */
  {
    const SCH = require(path.join(root, 'shared', 'plugin', 'hooks', 'scheduling.js'));
    const ID = 'abcdef012345';
    const gone = SCH.describe({ outcome: 'deleted', id: ID }, 'delete');
    eq([gone.startsWith(`Deleted: the task (id ${ID})`), SCH.succeeded({ outcome: 'deleted', id: ID })], [true, true], 'a deleted task is said so, and the call succeeded');
    const waits = SCH.describe({ outcome: 'stopped', id: ID, status: 'paused', waitsForUser: true }, 'delete');
    eq([waits.startsWith(`Paused: the task (id ${ID})`), /notification/.test(waits), /delete it or keep it/.test(waits)], [true, true, true],
      'a paused one says that the user decides in a notification whether to delete it or keep it');
    eq(SCH.describe({ outcome: 'stopped', id: ID, status: 'paused', waitsForUser: false }, 'delete').startsWith(`Not changed: the task (id ${ID}) is paused`), true,
      'one left as it was says so');
    eq(SCH.describe({ outcome: 'stopped', id: ID }, 'delete').startsWith('Stopped: '), true, 'an earlier host\'s answer reads as it did');
    const listed = SCH.describe({ outcome: 'listed', tasks: [{ id: ID, number: 3, name: 'Triage', revision: 1, status: 'paused', pausedReason: 'model', approval: 'approved',
      madeBy: 'the user', schedule: 'every 10 minutes', tz: 'UTC', prompt: 'Look.' }] }, 'list');
    const lines = listed.split('\n');
    eq([/paused at this conversation's request until the user deletes it or keeps it/.test(lines[1] || ''), lines[lines.length - 1]],
      [true, 'delete removes a task made by this conversation; any other it pauses, and Agent Tower asks the user whether to delete it.'],
      'the list says a task paused at the conversation\'s request waits for the user, and what delete does');

    const read = (p) => fs.readFileSync(path.join(root, ...p.split('/')), 'utf8');
    const skill = read('chat/claude-plugin/agent-work-plan/skills/schedules/SKILL.md');
    eq([/`delete` takes `id`: a task this conversation made is removed/.test(skill), /^- Deleted: /m.test(skill), /^- Paused: /m.test(skill), /stops the task/.test(skill)],
      [true, true, true, false], 'Claude Code\'s schedules skill says what delete does now');
    const toolText = (file) => { const m = /name: 'schedule_delete'[\s\S]*?description: ((?:'[^']*'|"[^"]*"|\s*\+\s*)+)/.exec(read(file)); return m ? m[1].replace(/['"]\s*\+\s*['"]/g, '') : ''; };
    for (const file of ['chat/codex-plugin/agent-work-plan/hooks/plan-mcp.js', 'chat/opencode-plugin/agent-work-plan/index.js']) {
      const d = toolText(file);
      eq([/made is removed/.test(d), /paused/.test(d), /asks the user/.test(d), /resume/.test(d)], [true, true, true, false], `${file.split('/')[1]}'s schedule_delete says what it does now`);
    }
  }
};
