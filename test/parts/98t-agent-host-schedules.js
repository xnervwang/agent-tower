// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The scheduled tasks as a module of a conversation host started in this process (src/agent-host/schedules.js): a
 * window makes, lists, changes, runs and removes tasks through the module requests, hears schedules.changed for each
 * change, and the run goes through the default dispatch, which touches no conversation; holdsHost() follows the tasks
 * and the windows' switch; a target conversation is gone only when the session table can say so; main.js runs the
 * module beside modules.js.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const schedules = H('schedules.js');
  const { writeJson } = require(path.join(root, 'src', 'schedules', 'store.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const base = tmp('host-schedules');
  const d = dirs(base);
  let part = null;
  const factory = schedules.create({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, log: () => {} });
  const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000, makeBackend: () => null, modules: [(api) => { part = factory(api); return part; }] });
  eq(await host.listen(), { listening: true }, 'the host listens');
  eq(['holdsHost', 'onHoldsHost', 'setDispatch', 'dispose'].map((k) => typeof part[k]), ['function', 'function', 'function', 'function'], 'the module gives holdsHost() and the rest');
  eq(fs.existsSync(path.join(base, 'schedules')), false, 'it makes no folder before the first task');

  const w = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100 });
  eq(await w.running(), true, 'a window connects');
  const heard = [];
  w.onModuleEvent((name, params) => heard.push([name, params && params.id]));

  const sid = '00000000-0000-4000-8000-000000000001';
  const task = { name: 'Morning triage', prompt: 'Look at the queue.', target: { kind: 'conversation', key: `claude:${sid}`, engine: 'claude', sessionId: sid, cwd: '/work/project' },
    schedule: { type: 'cron', cron: '3 9 * * 1-5' }, tz: 'America/Los_Angeles' };
  const made = await w.module('schedules.create', { task });
  eq(/^[0-9a-f]{12}$/.test(made.id), true, 'schedules.create makes a task');
  await until(() => heard.some((h) => h[1] === made.id));
  eq(heard.find((h) => h[1] === made.id), ['schedules.changed', made.id], 'and the window hears schedules.changed for it');
  if (process.platform !== 'win32') eq((fs.statSync(path.join(base, 'schedules', 'tasks')).mode & 0o777), 0o700, 'in a folder only the user can open');
  const listed = await w.module('schedules.list', {});
  const row = listed.tasks.find((x) => x.task.id === made.id);
  eq([row.task.name, row.task.revision, row.state.status, row.next.length, row.readOnly, row.unseen], ['Morning triage', 1, 'active', 3, null, 0], 'schedules.list gives the task, its state and its next runs');
  eq(part.holdsHost(), false, 'with the windows\' switch off nothing holds the host');
  eq((await w.module('schedules.runNow', { id: made.id })).refused.split(':')[0], 'off', 'nor is anything run');

  /* The switch on. */
  writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true });
  const held = [];
  part.onHoldsHost((h) => held.push(h));
  await w.module('schedules.update', { id: made.id, revision: 1, patch: { name: 'Triage' } });
  eq([part.holdsHost(), held], [true, [true]], 'switched on, an active task that runs with VS Code closed holds the host, and its listener hears so');
  const ran = await w.module('schedules.runNow', { id: made.id });
  eq(ran.runId.startsWith(`${made.id}-`), true, 'schedules.runNow runs it');
  const rec = await until(async () => { const l = await w.module('schedules.list', {}); const r = l.tasks.find((x) => x.task.id === made.id); return r && r.lastRuns[0] && r.lastRuns[0].outcome === 'done' ? r : null; });
  eq(rec && [rec.lastRuns[0].reason, rec.lastRuns[0].runId, rec.unseen], ['dispatch-stub', ran.runId, 1], 'the default dispatch records it done, touching no conversation');
  eq(await w.module('schedules.markSeen', { id: made.id, runIds: [ran.runId] }), {}, 'schedules.markSeen marks it seen');
  const hist = await w.module('schedules.history', { id: made.id, page: 1 });
  eq(hist && [hist.task && hist.task.id, hist.total, hist.pages, hist.rows.map((r) => [r.runId, r.outcome, r.seen])], [made.id, 1, 1, [[ran.runId, 'done', true]]],
    'schedules.history gives a page of the task\'s runs, newest first, with the task');
  eq(typeof (await w.module('schedules.history', { id: 'ffffffffffff' })).refused, 'string', 'and refuses one for a task that is not there');
  eq((await w.module('schedules.update', { id: made.id, revision: 7, patch: { prompt: 'x' } })), { conflict: 1 }, 'schedules.update with an old revision answers the current one');
  eq((await w.module('schedules.pause', { id: made.id })).state.status, 'paused', 'schedules.pause');
  eq((await w.module('schedules.resume', { id: made.id })).state.status, 'active', 'schedules.resume');
  eq(await w.module('schedules.pauseAll', {}), { paused: 1 }, 'schedules.pauseAll');
  eq((await w.module('schedules.approve', { id: made.id, revision: 1 })).state.status, 'paused', 'schedules.approve leaves a paused task paused');
  eq((await w.module('schedules.list', {})).pausedAll, 1, 'schedules.list says how many tasks the last Pause All paused are still paused');
  eq(await w.module('schedules.resumeAll', {}), { resumed: 1 }, 'schedules.resumeAll resumes them');
  eq([(await w.module('schedules.list', {})).tasks.find((x) => x.task.id === made.id).state.status, (await w.module('schedules.list', {})).pausedAll], ['active', 0], 'and the task is active again');
  eq(await w.module('schedules.delete', { id: made.id }), { deleted: true }, 'schedules.delete');
  eq([(await w.module('schedules.list', {})).tasks.length, part.holdsHost()], [0, false], 'and then there is nothing to list or hold');

  /* A replaced dispatch gets the task, the run and the module calls. */
  const got = [];
  part.setDispatch(async (t, run, api) => { got.push([t.id, run.runId, typeof api.deliver]); return { outcome: 'done', reason: 'sent' }; });
  const second = await w.module('schedules.create', { task });
  const r2 = await w.module('schedules.runNow', { id: second.id });
  await until(() => got.length);
  eq(got, [[second.id, r2.runId, 'function']], 'a replaced dispatch is called with the task, the run and the module calls');
  await w.module('schedules.delete', { id: second.id });

  /* When a target counts as gone: by the session table, only when it can tell. */
  const targetGoneOf = (rows) => {
    const calls = [];
    const fake = { log: () => {}, handle: () => ({ dispose() {} }), emit: () => {}, relist: async () => { calls.push('relist'); }, sessions: () => rows, hostKeyOf: (s, i) => `claude:${i}` };
    return { p: schedules.create({ base: tmp('host-schedules-gone'), log: () => {} })(fake), calls };
  };
  const rowsOf = (n, extra = []) => Array.from({ length: n }, (_, i) => ({ engine: 'claude', sourceId: 'claude-code', sessionId: `s${i}` })).concat(extra);
  const t1 = { target: { kind: 'conversation', key: `claude:${sid}`, engine: 'claude', sessionId: sid } };
  const answers = [];
  for (const rows of [[], rowsOf(3), rowsOf(3, [{ engine: 'claude', sourceId: 'claude-code', sessionId: sid }]), rowsOf(schedules.LIST_CUT_AT), [{ engine: 'codex', sourceId: 'codex', sessionId: 'x' }]]) {
    const { p, calls } = targetGoneOf(rows);
    answers.push([await p.targetGone(t1), calls.length > 0]);
    p.dispose();
  }
  eq(answers, [[null, true], [true, true], [false, true], [null, true], [null, true]],
    'a target is gone when a fresh listing has its agent\'s conversations and not it; with none of them, or a list long enough to be cut short, that cannot be told');

  w.dispose();
  await host.close({});

  /* main.js runs the module beside modules.js. */
  const mainText = fs.readFileSync(path.join(root, 'src', 'agent-host', 'main.js'), 'utf8');
  eq(/require\('\.\/schedules'\)\.create\(\{ base: d\.base/.test(mainText), true, 'main.js runs the scheduled tasks\' module, in the host\'s folder');
};
