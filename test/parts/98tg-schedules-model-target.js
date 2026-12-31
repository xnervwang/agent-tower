// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a model's scheduled task may send (src/schedules/scheduler.js, requests made `by` { kind: 'model', key }): to
 * any existing conversation, or to a new one each time in a folder, as the user's may; which conversation or folder
 * that is the host has checked before (src/agent-host/schedule-requests.js, 98tg-schedule-target-host.js). The rest is
 * as for a task that sends to its own conversation, and counted by the conversation that asked: the five-minute
 * least gap, at most five that may still run, no end unless it names one. A new conversation each time only while the windows' switch
 * for those is on, and a temporary one only of an agent that can delete its conversations. The conversation that made
 * a task lists, changes and deletes it (its delete removes it); the one it sends to lists and changes it, and its delete
 * pauses it and asks the user. A change of the target takes what the host found of the new one.
 */
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const S = (f) => require(path.join(__dirname, '..', '..', 'src', 'schedules', f));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler } = S('scheduler.js');
  const MIN = 60e3, HOUR = 60 * MIN;
  const START = Date.parse('2026-12-01T00:00:00Z');
  const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };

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
  const target = (n = 1) => ({ kind: 'conversation', key: key(n), engine: 'claude', sessionId: sid(n), cwd: '/work/project', title: `Conversation ${n}` });
  const fresh = (more = {}) => Object.assign({ kind: 'new', engine: 'codex', cwd: '/work/project', settings: { model: '', effort: '', permissionMode: '' } }, more);
  const every = (m) => ({ type: 'every', minutes: m });
  const spec = (over = {}) => Object.assign({ name: 'Task', prompt: 'Look at the queue.', target: target(2), schedule: every(10), tz: 'UTC' }, over);
  const by = (n, more = {}) => Object.assign({ kind: 'model', key: key(n) }, more);

  function make({ newConversations = true } = {}) {
    const clock = fakeClock(START);
    const store = createStore({ base: tmp('sched-target'), info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
    store.ready();
    writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true, newConversations });
    const calls = [];
    const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine: 'test-machine', machineLabel: 'test', pid: 4242,
      alive: () => true, targetGone: async () => false, log: () => {}, limits: { tickMs: HOUR },
      dispatch: async (task, run) => { calls.push({ id: task.id, key: task.target.key || '', kind: task.target.kind, prompt: run.prompt }); return { outcome: 'done', reason: 'ok' }; } });
    return { clock, store, sched, calls };
  }
  const started = async (m) => { m.sched.start(); await flush(); return m; };
  const word = (r) => (r && typeof r.refused === 'string' ? r.refused.split(':')[0] : '');

  /* ── Another existing conversation ── */
  {
    const m = await started(make());
    const r = m.sched.create({ task: spec() }, by(1, { title: 'Supervisor', permission: 'acceptEdits', trust: { trusted: true, realPath: '/work/project', at: START } }));
    eq([word(r), !!r.id], ['', true], 'a model\'s task may send to another conversation');
    const t = m.store.task(r.id);
    eq([t.target.key, t.createdBy, t.approval.state, m.store.state(r.id).status], [key(2), { kind: 'model', key: key(1), title: 'Supervisor' }, 'pending', 'pending'],
      'it sends to that one, is made by the conversation that asked, whose title it keeps, and waits for the user\'s approval');
    eq([t.permission, t.trust, t.expiresAt], [{ recorded: 'acceptEdits' }, { trusted: true, realPath: '/work/project', at: START }, null],
      'it keeps the permission mode and the trust the host found for it, and has no end');
    await m.clock.advance(30 * MIN);
    eq(m.calls.length, 0, 'it does not run before it is approved');
    m.sched.approve({ id: r.id, revision: 1 });
    await flush();
    await m.clock.advance(11 * MIN);
    eq(m.calls.map((c) => c.key), [key(2)], 'once approved, its run goes to the other conversation');
    eq(word(m.sched.create({ task: spec({ schedule: every(4) }) }, by(1))), 'too-often', 'it runs at most every five minutes, as any of a model\'s');
    m.sched.stop();
  }

  /* ── A new conversation each time ── */
  {
    const m = await started(make());
    const r = m.sched.create({ task: spec({ target: fresh() }) }, by(1, { permission: '' }));
    eq([word(r), !!r.id, r.id && m.store.task(r.id).target.kind], ['', true, 'new'], 'a model\'s task may start a new conversation each time');
    const temp = m.sched.create({ task: spec({ target: fresh({ temporary: true }) }) }, by(1));
    eq([word(temp), temp.id && m.store.task(temp.id).target.temporary], ['', true], 'or a new temporary one, of an agent that can delete its conversations');
    /* Antigravity's agy deletes its conversations from 1.5.19 on: a run says whether the one there can
       (src/agent-host/schedule-dispatch.js), not the task's creation. */
    eq(word(m.sched.create({ task: spec({ target: fresh({ engine: 'antigravity', temporary: true }) }) }, by(1))), '',
      'a temporary one of an agent whose program deletes its conversations only from some version on is taken');
    m.sched.approve({ id: r.id, revision: 1 });
    await flush();
    await m.clock.advance(11 * MIN);
    eq(m.calls.filter((c) => c.id === r.id).map((c) => c.kind), ['new'], 'once approved, its run starts a new conversation');
    m.sched.stop();
  }
  {
    const m = await started(make({ newConversations: false }));
    eq(word(m.sched.create({ task: spec({ target: fresh() }) }, by(1))), 'new-off', 'with the windows\' switch for new conversations off, a model\'s such task is refused');
    const own = m.sched.create({ task: spec({ target: target(1) }) }, by(1));
    eq(word(m.sched.update({ id: own.id, revision: 1, patch: { target: fresh() } }, by(1))), 'new-off', 'and so is a change of one to start them');
    m.sched.stop();
  }

  /* ── Counted by the conversation that asked ── */
  {
    const m = await started(make());
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push(m.sched.create({ task: spec({ name: `T${i}`, target: i % 2 ? target(3) : fresh() }) }, by(1)).id);
    eq(ids.every(Boolean), true, 'a conversation can ask for five, whatever they send to');
    eq(word(m.sched.create({ task: spec({ name: 'T5' }) }, by(1))), 'limit', 'the sixth is refused, though it sends to another conversation');
    eq(!!m.sched.create({ task: spec({ name: 'Own', target: target(2) }) }, by(2)).id, true, 'the conversation they send to still has its own five');
    m.sched.stop();
  }

  /* ── Who lists, changes and deletes ── */
  {
    const m = await started(make());
    const made = m.sched.create({ task: spec({ name: 'For two' }) }, by(1)).id;
    const names = (r) => r.tasks.map((x) => x.task.name).sort();
    eq([names(m.sched.list({}, by(1))), names(m.sched.list({}, by(2))), names(m.sched.list({}, by(3)))], [['For two'], ['For two'], []],
      'the conversation that made it and the one it sends to list it, and no other');
    eq(m.sched.update({ id: made, revision: 1, patch: { prompt: 'Changed by its maker.' } }, by(1)), { revision: 2 }, 'the one that made it changes it');
    eq(m.sched.update({ id: made, revision: 2, patch: { prompt: 'Changed by the one it sends to.' } }, by(2)), { revision: 3 }, 'and so does the one it sends to');
    eq(m.store.state(made).status, 'pending', 'a change to its prompt waits for the user\'s approval again');
    eq(word(m.sched.update({ id: made, revision: 3, patch: { prompt: 'x' } }, by(3))), 'there is no such task', 'a third conversation cannot change it');
    const r = m.sched.remove({ id: made }, by(2));
    eq([r.stopped, r.state && r.state.status, r.state && r.state.pausedReason, !!m.store.task(made)], [true, 'paused', 'model', true],
      'the delete of the one it sends to pauses it and keeps it, for the user to be asked');
    eq(m.sched.asks().map((a) => [a.id, a.key]), [[made, key(2)]], 'and the user is asked, naming that conversation');
    eq(m.sched.remove({ id: made }, by(1)), { deleted: true }, 'the delete of the one that made it removes it');
    eq(m.store.task(made), null, 'and it is gone');
    m.sched.stop();
  }

  /* ── New conversations that run every tool without asking ── */
  {
    const m = await started(make());
    const r = m.sched.create({ task: spec({ target: fresh() }) }, by(1, { permission: '', unasked: true }));
    eq(m.store.task(r.id).permission, { recorded: '', unasked: true }, 'a task whose new conversations the host found would run every tool unasked is kept as such');
    eq(word(m.sched.create({ task: spec({ target: fresh(), permission: { recorded: '', unasked: true } }) }, by(1))), 'not-yours', 'which a model cannot give itself');
    m.sched.approve({ id: r.id, revision: 1 });
    eq(m.sched.update({ id: r.id, revision: 1, patch: { prompt: 'Another look.' } }, by(1)), { revision: 2 }, 'a model\'s change of its prompt makes a new revision');
    eq([m.store.state(r.id).status, m.store.task(r.id).permission], ['pending', { recorded: '', unasked: true }], 'which waits for approval again, still kept as such');
    m.sched.stop();
  }

  /* ── A change of the target ── */
  {
    const m = await started(make());
    const { id } = m.sched.create({ task: spec({ target: target(1) }) }, by(1, { permission: 'default', trust: { trusted: true, realPath: '/work/project', at: START } }));
    const r = m.sched.update({ id, revision: 1, patch: { target: target(4) } }, by(1, { permission: 'bypassPermissions', trust: { trusted: true, realPath: '/work/four', at: START + 1 } }));
    const t = m.store.task(id);
    eq([r, t.target.key, t.permission, t.trust.realPath, m.store.state(id).status], [{ revision: 2 }, key(4), { recorded: 'bypassPermissions' }, '/work/four', 'pending'],
      'a model\'s change of the target takes the permission mode and trust the host found of the new one, and waits for approval');
    eq(m.sched.update({ id, revision: 2, patch: { name: 'Renamed' } }, by(1, { permission: 'plan' })).revision, 2, 'a change that keeps the target keeps them');
    eq(m.store.task(id).permission, { recorded: 'bypassPermissions' }, 'as they were');
    m.sched.stop();
  }
};
