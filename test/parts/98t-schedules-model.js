// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a model may do with the scheduled tasks (src/schedules/scheduler.js, requests made `by` { kind: 'model', key }):
 * its task sends only to the conversation that made it; it waits for the user's approval of that revision, and no run
 * comes before it; it runs no more often than every five minutes; a conversation has at most five of its own that may
 * still run; it ends after seven days unless it says when, and never "never"; the fields of permission, trust and running
 * with VS Code closed are the user's; a model sees and changes only its conversation's tasks; and its delete removes a task
 * its conversation made and stops one the user made for it. The user's own requests are held to none of this.
 */
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const S = (f) => require(path.join(__dirname, '..', '..', 'src', 'schedules', f));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler, MODEL_LIMITS } = S('scheduler.js');
  const Z = (s) => Date.parse(s);
  const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
  const START = Z('2026-12-01T00:00:00Z');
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
  const target = (n = 1) => ({ kind: 'conversation', key: key(n), engine: 'claude', sessionId: sid(n), cwd: '/work/project' });
  const every = (m) => ({ type: 'every', minutes: m });
  const cron = (c) => ({ type: 'cron', cron: c });
  const spec = (over = {}) => Object.assign({ name: 'Task', prompt: 'Look at the queue.', target: target(1), schedule: every(10), tz: 'UTC' }, over);
  const by = (n, more = {}) => Object.assign({ kind: 'model', key: key(n) }, more);

  function make() {
    const clock = fakeClock(START);
    const store = createStore({ base: tmp('sched-model'), info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
    store.ready();
    writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true });
    const calls = [];
    const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine: 'test-machine', machineLabel: 'test', pid: 4242,
      alive: () => true, targetGone: async () => false, log: () => {}, limits: { tickMs: HOUR },
      dispatch: async (task, run) => { calls.push({ id: task.id, prompt: run.prompt, manual: run.manual }); return { outcome: 'done', reason: 'ok' }; } });
    return { clock, store, sched, calls };
  }
  const started = async (m) => { m.sched.start(); await flush(); return m; };
  const word = (r) => (r && typeof r.refused === 'string' ? r.refused.split(':')[0] : '');

  eq([(MODEL_LIMITS || {}).minMinutes, (MODEL_LIMITS || {}).perConversation], [5, 5], 'a model\'s tasks run at most every five minutes, five to a conversation');

  /* ── Pending until approved, approval bound to the revision ── */
  {
    const m = await started(make());
    const { id } = m.sched.create({ task: spec() }, by(1));
    eq([m.store.state(id).status, m.store.task(id).approval], ['pending', { state: 'pending', revision: 1, at: 0 }], 'a model\'s new task waits for the user\'s approval');
    await m.clock.advance(30 * MIN);
    eq([m.calls.length, word(m.sched.runNow({ id }))], [0, 'approval-needed'], 'it does not run before it, not even when asked to run now');
    eq(m.sched.approve({ id, revision: 1 }).state.status, 'active', 'once approved it is active');
    await flush();
    await m.clock.advance(11 * MIN);
    eq(m.calls.length, 1, 'and runs');
    eq(m.sched.update({ id, revision: 1, patch: { prompt: 'Do something else.' } }, by(1)), { revision: 2 }, 'a model\'s change to its prompt makes a new revision');
    eq([m.store.state(id).status, word(m.sched.runNow({ id }))], ['pending', 'approval-needed'], 'which waits for approval, and does not run now either');
    eq(m.sched.approve({ id, revision: 1 }), { conflict: 2 }, 'an approval of the revision before is refused');
    await m.clock.advance(30 * MIN);
    eq(m.calls.length, 1, 'and neither revision runs meanwhile');
    eq(m.sched.approve({ id, revision: 2 }).state.status, 'active', 'approving the new one makes it active');
    await flush();
    await m.clock.advance(11 * MIN);
    eq(m.calls.map((c) => c.prompt), ['Look at the queue.', 'Do something else.'], 'and it runs with the new prompt');
    m.sched.stop();
  }

  /* ── The target is the conversation that asks ── */
  {
    const m = await started(make());
    eq(word(m.sched.create({ task: spec({ target: target(2) }) }, by(1))), 'target', 'a model\'s task for another conversation is refused');
    eq(word(m.sched.create({ task: spec({ target: { kind: 'new', engine: 'claude', cwd: '/work/project', settings: {} } }) }, by(1))), 'target',
      'and one that would start a new conversation');
    eq(word(m.sched.create({ task: spec() }, { kind: 'model', key: '' })), 'caller', 'a model\'s request that names no conversation is refused');
    eq(word(m.sched.create({ task: spec() }, { kind: 'model', key: 'not a key' })), 'caller', 'and one that names something that is not a conversation\'s key');
    const { id } = m.sched.create({ task: spec() }, by(1));
    eq(word(m.sched.update({ id, revision: 1, patch: { target: target(2) } }, by(1))), 'target', 'a model cannot move its task to another conversation');
    eq(!!m.sched.create({ task: spec({ target: target(2) }) }).id, true, 'the user can make a task for any conversation');
    m.sched.stop();
  }

  /* ── At most every five minutes ── */
  {
    const m = await started(make());
    eq(word(m.sched.create({ task: spec({ schedule: every(4) }) }, by(1))), 'too-often', 'every four minutes is refused');
    eq(word(m.sched.create({ task: spec({ schedule: cron('*/2 * * * *') }) }, by(1))), 'too-often', 'and a cron line every two minutes');
    eq(word(m.sched.create({ task: spec({ schedule: cron('0,3 9 * * 1-5') }) }, by(1))), 'too-often', 'and one with two times three minutes apart');
    eq(word(m.sched.create({ task: spec({ schedule: cron('59 23 * * *') }) }, by(1))), '', 'once a day is not');
    eq(word(m.sched.create({ task: spec({ schedule: cron('*/5 * * * *') }) }, by(1))), '', 'nor every five minutes');
    eq(word(m.sched.create({ task: spec({ schedule: every(5) }) }, by(1))), '', 'nor every five minutes as every');
    eq(word(m.sched.create({ task: spec({ schedule: { type: 'at', at: '2026-12-02T09:00' } }) }, by(1))), '', 'nor a one-time task');
    const ids = m.sched.list({}, by(1)).tasks.map((x) => x.task.id);
    eq(word(m.sched.update({ id: ids[0], revision: 1, patch: { schedule: every(1) } }, by(1))), 'too-often', 'a model\'s change to every minute is refused');
    eq(!!m.sched.create({ task: spec({ schedule: every(1) }) }).id, true, 'the user can make one that runs every minute');
    m.sched.stop();
  }

  /* ── Five to a conversation ── */
  {
    const m = await started(make());
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push(m.sched.create({ task: spec({ name: `T${i}` }) }, by(1)).id);
    eq(ids.every(Boolean), true, 'a conversation can make five');
    eq(word(m.sched.create({ task: spec({ name: 'T5' }) }, by(1))), 'limit', 'the sixth is refused');
    eq(!!m.sched.create({ task: spec({ target: target(2), name: 'Other' }) }, by(2)).id, true, 'another conversation can still make its own');
    eq(!!m.sched.create({ task: spec({ name: 'Mine' }) }).id, true, 'and the user can make more for it');
    m.sched.reject({ id: ids[0], revision: 1 });
    eq(!!m.sched.create({ task: spec({ name: 'T6' }) }, by(1)).id, true, 'one the user rejected no longer counts');
    eq(m.sched.remove({ id: ids[1] }, by(1)), { deleted: true }, 'the model deletes one');
    eq(!!m.sched.create({ task: spec({ name: 'T7' }) }, by(1)).id, true, 'which no longer counts either');
    eq(word(m.sched.create({ task: spec({ name: 'T8' }) }, by(1))), 'limit', 'five that may still run are the most again');
    m.sched.stop();
  }

  /* ── Seven days unless it says otherwise ── */
  {
    const m = await started(make());
    const { id } = m.sched.create({ task: spec() }, by(1));
    eq(m.store.task(id).expiresAt, START + 7 * DAY, 'a model\'s task ends seven days after it was made');
    eq(word(m.sched.create({ task: spec({ expiresAt: null }) }, by(1))), 'expiry', 'one that never ends is refused');
    eq(word(m.sched.create({ task: spec({ expiresAt: START - 1 }) }, by(1))), 'expiry', 'and one that ended already');
    const later = m.sched.create({ task: spec({ expiresAt: START + 2 * DAY }) }, by(1)).id;
    eq(m.store.task(later).expiresAt, START + 2 * DAY, 'one that says when it ends ends then');
    eq(word(m.sched.update({ id, revision: 1, patch: { expiresAt: null } }, by(1))), 'expiry', 'a model cannot change its task to never end');
    m.sched.approve({ id, revision: 1 });
    await flush();
    await m.clock.advance(7 * DAY + MIN);
    eq(m.store.state(id).status, 'expired', 'after seven days it has expired');
    eq(m.store.task(m.sched.create({ task: spec() }).id).expiresAt, null, 'the user\'s task does not end by itself');
    m.sched.stop();
  }

  /* ── The user's fields ── */
  {
    const m = await started(make());
    eq(word(m.sched.create({ task: spec({ permission: { recorded: 'bypassPermissions' } }) }, by(1))), 'not-yours', 'a model cannot name the permission mode');
    eq(word(m.sched.create({ task: spec({ trust: { trusted: true, realPath: '/', at: 1 } }) }, by(1))), 'not-yours', 'nor the folder\'s trust');
    eq(word(m.sched.create({ task: spec({ whenClosed: false }) }, by(1))), 'not-yours', 'nor whether it runs with VS Code closed');
    const { id } = m.sched.create({ task: spec() }, by(1, { permission: 'default', trust: { trusted: true, realPath: '/work/project', at: START } }));
    const t = m.store.task(id);
    eq([t.permission, t.trust, t.whenClosed], [{ recorded: 'default' }, { trusted: true, realPath: '/work/project', at: START }, true],
      'what the host found of the conversation is what the task keeps');
    eq(word(m.sched.update({ id, revision: 1, patch: { permission: { recorded: 'bypassPermissions' } } }, by(1))), 'not-yours', 'a model cannot change the permission mode');
    eq(word(m.sched.update({ id, revision: 1, patch: { whenClosed: false } }, by(1))), 'not-yours', 'nor the other two');
    m.sched.stop();
  }

  /* ── Only its own tasks ── */
  {
    const m = await started(make());
    const own = m.sched.create({ task: spec({ name: 'Own' }) }, by(1)).id;
    const forIt = m.sched.create({ task: spec({ name: 'For it' }) }).id;
    const other = m.sched.create({ task: spec({ name: 'Other', target: target(2) }) }, by(2)).id;
    const users = m.sched.create({ task: spec({ name: 'Users', target: target(3) }) }).id;
    const names = (r) => r.tasks.map((x) => x.task.name).sort();
    eq(names(m.sched.list({}, by(1))), ['For it', 'Own'], 'a model lists the tasks its conversation made and those that send to it');
    eq(names(m.sched.list({})), ['For it', 'Other', 'Own', 'Users'], 'the user lists them all');
    eq(word(m.sched.update({ id: other, revision: 1, patch: { prompt: 'x' } }, by(1))), 'there is no such task', 'a model cannot change another conversation\'s task');
    eq(word(m.sched.update({ id: users, revision: 1, patch: { prompt: 'x' } }, by(1))), 'there is no such task', 'nor one of the user\'s for another conversation');
    eq(word(m.sched.remove({ id: other }, by(1))), 'there is no such task', 'nor stop one');
    eq(m.sched.update({ id: forIt, revision: 1, patch: { prompt: 'Changed.' } }, by(1)), { revision: 2 }, 'it can change one the user made for it');
    eq(m.store.state(forIt).status, 'pending', 'which then waits for the user\'s approval');
    eq(!!own, true, 'its own is listed');
    m.sched.stop();
  }

  /* ── A model's delete of a task the user made for its conversation stops the task (98tk-schedules-model-delete.js has
     the rest of a model's delete) ── */
  {
    const m = await started(make());
    const { id } = m.sched.create({ task: spec() });
    const r = m.sched.remove({ id }, by(1));
    eq([r.stopped, r.state && r.state.status, r.state && r.state.pausedReason], [true, 'paused', 'model'], 'a model\'s delete pauses the task, saying the conversation asked');
    eq(!!m.store.task(id), true, 'and keeps it');
    await m.clock.advance(30 * MIN);
    eq(m.calls.length, 0, 'it does not run');
    eq(m.sched.resume({ id }).state.status, 'active', 'the user can resume it');
    eq(m.sched.remove({ id }), { deleted: true }, 'the user\'s delete removes it');
    eq(m.store.task(id), null, 'and it is gone');
    m.sched.stop();
    const words = require(path.join(__dirname, '..', '..', 'src', 'scheduled-tasks', 'words.js'));
    eq(words.statusOf({}, { status: 'paused', pausedReason: 'model' }), { text: 'Paused: its conversation asked to stop it', tone: 'warn', auto: false },
      'the Scheduled tasks view says such a task is paused at its conversation\'s request, not that it failed');
  }
};
