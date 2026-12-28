// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Scheduled tasks view's requests (src/scheduled-tasks/client.js) to a conversation host started in this process,
 * whose scheduler is a stand-in module answering schedules.<op> as the scheduler's requests are specified: each request
 * with its arguments, and the answers for a host without a scheduler, a request that fails and a host that is gone. Then
 * <base>/schedules/enabled.json (src/scheduled-tasks/enabled.js): its form, its modes, and the links it does not write
 * through.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ ok, eq, tmp, root, note }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { createClient } = require(path.join(root, 'src', 'scheduled-tasks', 'client.js'));
  const enabled = require(path.join(root, 'src', 'scheduled-tasks', 'enabled.js'));

  const base = tmp('sched-client');
  const d = dirs(base);
  const fake = createFakeEngine();
  const asked = [];
  /* The stand-in scheduler: it answers what the view asks and records each request. */
  const answers = {
    list: () => ({ tasks: [{ task: { id: 'a1b2c3d4e5f6', name: 'Morning triage' }, state: { status: 'active' }, lastRuns: [], unseen: 0 }] }),
    create: () => ({ id: 'a1b2c3d4e5f6' }),
    update: (a) => (a.revision === 3 ? { revision: 4 } : { conflict: 3 }),
    delete: () => ({ deleted: true }),
    pause: () => ({ status: 'paused', pausedReason: 'user' }),
    resume: () => ({ status: 'active' }),
    runNow: () => { throw new Error('it waits for approval'); },
    markSeen: () => ({}),
    history: (a) => ({ rows: [], total: 0, page: a.page, anchor: a.anchor }),
  };
  const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    modules: [(api) => {
      const subs = Object.entries(answers).map(([op, fn]) => api.handle(`schedules.${op}`, (args) => { asked.push([op, args]); return fn(args || {}); }));
      return { dispose() { for (const s of subs) s.dispose(); } };
    }] });
  eq(await host.listen(), { listening: true }, 'a host with a stand-in scheduler listens');
  const link = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100 });
  const logged = [];
  const c = createClient({ link: () => link, log: (l) => logged.push(l) });
  eq(await c.running(), true, 'the client reaches it');

  const ID = 'a1b2c3d4e5f6';
  eq((await c.list('/w/budget')).tasks.map((t) => t.task.name), ['Morning triage'], 'list() gives the scheduler\'s tasks');
  eq(await c.create({ name: 'Morning triage' }), { id: ID }, 'create() its new id');
  eq([await c.update(ID, 3, { name: 'Triage' }), await c.update(ID, 2, { name: 'Triage' })], [{ revision: 4 }, { conflict: 3 }],
    'update() the new revision, or the conflict with the current one');
  eq([await c.pause(ID), await c.resume(ID), await c.remove(ID)], [{ status: 'paused', pausedReason: 'user' }, { status: 'active' }, { deleted: true }],
    'pause(), resume() and remove() the scheduler\'s answers');
  eq(await c.markSeen(ID, ['a1b2c3d4e5f6-1', 7, 'a1b2c3d4e5f6-2']), {}, 'markSeen() marks runs seen');
  eq(await c.markSeen(ID, []), {}, 'and with no runs asks nothing');
  eq([await c.history(ID, 3, 270), await c.history(ID, -1, 'x')], [{ rows: [], total: 0, page: 3, anchor: 270 }, { rows: [], total: 0, page: 1, anchor: 0 }],
    'history() asks for a page, the first for a page that is not a whole number from 1, and an anchor of 0 for one that is not');
  eq(asked, [['list', { folder: '/w/budget' }], ['create', { task: { name: 'Morning triage' } }], ['update', { id: ID, revision: 3, patch: { name: 'Triage' } }],
    ['update', { id: ID, revision: 2, patch: { name: 'Triage' } }], ['pause', { id: ID }], ['resume', { id: ID }], ['delete', { id: ID }],
    ['markSeen', { id: ID, runIds: ['a1b2c3d4e5f6-1', 'a1b2c3d4e5f6-2'] }], ['history', { id: ID, page: 3, anchor: 270 }], ['history', { id: ID, page: 1, anchor: 0 }]],
  'each goes as schedules.<op> with the arguments the scheduler takes, a run id that is not text left out');
  const failed = await c.runNow(ID);
  eq([typeof failed.failed, /waits for approval/.test(failed.failed), logged.length], ['string', true, 1], 'a request the scheduler fails resolves with the reason, logged');
  eq(await c.pauseAll(), { unsupported: true }, 'a request the host has no module for says the host has no scheduler');
  eq([await c.pause('not-an-id'), await c.history('not-an-id'), asked.length], [{ failed: 'no task was named' }, { failed: 'no task was named' }, 11], 'a call with no task id asks nothing');

  await host.close({});
  ok('the host closed');
  eq(await c.list(), { gone: true }, 'with the host gone a request says so');
  link.dispose();

  /* A link that cannot be made, as before the host's folder exists. */
  const none = createClient({ link: () => { throw Object.assign(new Error('closed'), { code: 'closed' }); } });
  eq([await none.list(), await none.running(), typeof none.onChanged(() => {}).dispose, typeof none.onConnect(() => {}).dispose], [{ gone: true }, false, 'function', 'function'],
    'with no link a request says the host is gone and listening hears nothing');

  /* ── enabled.json ── */
  const b2 = tmp('sched-enabled');
  eq([enabled.read(b2), enabled.write(true, { base: b2, now: 42, runInBackground: true })], [null, { written: true }], 'before it is written there is no value; then it is written');
  const file = path.join(b2, 'schedules', 'enabled.json');
  const v = JSON.parse(fs.readFileSync(file, 'utf8'));
  eq([v.format, v.enabled, v.runInBackground, v.writer.at, v.writer.pid, v.writer.machine === require(path.join(root, 'src', 'schedules', 'machine.js')).machineId(), enabled.read(b2)],
    [1, true, true, 42, process.pid, true, { enabled: true, runInBackground: true, newConversations: false, commands: false }], 'with its format, the settings and this window\'s writer stamp, as the scheduler stamps its files');
  if (process.platform === 'win32') note('file modes are not checked on Windows');
  else eq([(fs.statSync(path.dirname(file)).mode & 0o777).toString(8), (fs.statSync(file).mode & 0o777).toString(8)], ['700', '600'], 'the folder is 0700 and the file 0600');
  enabled.write(false, { base: b2, runInBackground: false });
  eq([enabled.read(b2), fs.readdirSync(path.dirname(file))], [{ enabled: false, runInBackground: false, newConversations: false, commands: false }, ['enabled.json']], 'a change replaces it and leaves no temporary file');
  const kept = require(path.join(root, 'src', 'schedules', 'store.js')).createStore({ base: b2 });
  const runs = () => { const e = kept.enabled(); return e.enabled && e.runInBackground; };
  enabled.write(true, { base: b2, runInBackground: false });
  const offInBackground = runs();
  enabled.write(true, { base: b2, runInBackground: true });
  eq([offInBackground, runs()], [false, true], 'the scheduler reads it: with background running off the tasks do not run');
  if (process.platform !== 'win32') {
    const b3 = tmp('sched-link'), elsewhere = tmp('sched-elsewhere');
    fs.symlinkSync(elsewhere, path.join(b3, 'schedules'));
    const r = enabled.write(true, { base: b3 });
    eq([r.written, /is a symbolic link/.test(r.reason), fs.readdirSync(elsewhere)], [false, true, []], 'schedules/ as a symbolic link is not written through');
    const b4 = tmp('sched-filelink');
    fs.mkdirSync(path.join(b4, 'schedules'), { mode: 0o700 });
    fs.symlinkSync(path.join(elsewhere, 'target.json'), path.join(b4, 'schedules', 'enabled.json'));
    eq([enabled.write(true, { base: b4 }).written, fs.existsSync(path.join(elsewhere, 'target.json')), fs.lstatSync(path.join(b4, 'schedules', 'enabled.json')).isFile()], [true, false, true],
      'enabled.json as a link is replaced by the file, not written through');
  }
};
