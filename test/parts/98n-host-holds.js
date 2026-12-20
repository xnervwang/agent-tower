// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's idle exit (src/agent-host/host.js reviewHost): with no runner, no window and no conversation
 * busy for idleHostMs it exits, and not before; a window that connects keeps it up, and once that window has gone the
 * wait starts again.
 *
 * A module's holdsHost() (host.js deps.modules): while one says true the host does not exit; once it says false, after
 * the module's api.holdChanged() or the host's own look every holdCheckMs, the host exits after the idle time. A module
 * whose holdsHost() says false leaves the idle exit as it was; one whose holdsHost() throws counts as not holding the
 * host, and its error is logged once. A module that gives holdsHost() and no dispose() is still asked. A module's
 * onHoldsHost(fn) is heard as api.holdChanged() is, and the scheduled tasks' module holds the host while it has a task
 * that runs with VS Code closed.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const exitLine = (logs) => logs.some((l) => /^exiting: no runner and no window/.test(l));

  /* Nothing keeps it: it exits after the idle time, and not before. */
  {
    const d = dirs(tmp('holds-idle'));
    const logs = [];
    let exited = false;
    const host = createHost({ d, version: 't', log: (l) => logs.push(l), idleHostMs: 300, onExit: () => { exited = true; } });
    try {
      await host.listen();
      await wait(100);
      eq(exited, false, 'a host with no runner and no window is still up before the idle time has passed');
      await until(() => exited, 3000);
      eq([exited, exitLine(logs)], [true, true], 'it exits once the idle time has passed, and says why');
    } finally {
      if (!exited) await host.close();
    }
  }

  /* A window keeps it up; once it has gone, the wait starts again. */
  {
    const d = dirs(tmp('holds-window'));
    const logs = [];
    let exited = false;
    const fake = createFakeEngine();
    const host = createHost({ d, version: 't', log: (l) => logs.push(l), idleHostMs: 300, onExit: () => { exited = true; },
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }) });
    let w = null;
    try {
      await host.listen();
      w = remote.createBackend({ dirs: d, version: 't', build: '', reconnectMs: 100, connectMs: 5000, notice: () => {}, start: async () => {},
        engines: { opencode: { channels: () => [], storageDir: d.base } } });
      await w.listSessions({});
      await wait(600);
      eq(exited, false, 'a host with a window stays up past the idle time');
      await w.dispose();
      w = null;
      await wait(100);
      eq(exited, false, 'right after the window has gone it is still up');
      await until(() => exited, 3000);
      eq([exited, exitLine(logs)], [true, true], 'once the window has gone, it exits after the idle time');
    } finally {
      if (w) await w.dispose();
      if (!exited) await host.close();
    }
  }

  /* A host with one module; `hold` is what its holdsHost() does. Long holdCheckMs unless given. */
  const withModule = async (name, hold, { holdCheckMs = 600000, dispose = true } = {}) => {
    const d = dirs(tmp(name));
    const logs = [];
    const state = { exited: false, api: null, asked: 0 };
    const mod = (api) => {
      state.api = api;
      const out = { holdsHost: () => { state.asked += 1; return hold(); } };
      if (dispose) out.dispose = () => {};
      return out;
    };
    const host = createHost({ d, version: 't', log: (l) => logs.push(l), idleHostMs: 300, holdCheckMs, modules: [mod], onExit: () => { state.exited = true; } });
    await host.listen();
    return { host, logs, state, close: async () => { if (!state.exited) await host.close(); } };
  };

  /* Held, then let go with holdChanged(). */
  {
    let held = true;
    const t = await withModule('holds-told', () => held);
    try {
      await wait(900);
      eq(t.state.exited, false, 'while a module holds the host, it stays up past the idle time with no runner and no window');
      eq(t.logs.some((l) => /a host module holds the host/.test(l)), true, 'the log says that a module holds it');
      eq(typeof t.state.api.holdChanged, 'function', 'the modules are given holdChanged()');
      held = false;
      t.state.api.holdChanged();
      await wait(100);
      eq(t.state.exited, false, 'right after the hold ends the host is still up');
      await until(() => t.state.exited, 3000);
      eq([t.state.exited, exitLine(t.logs)], [true, true], 'once the module says it holds the host no more, the host exits after the idle time');
    } finally { await t.close(); }
  }

  /* Held, then let go without a word: the host's own look finds it. */
  {
    let held = true;
    const t = await withModule('holds-silent', () => held, { holdCheckMs: 150 });
    try {
      await wait(700);
      eq(t.state.exited, false, 'a host held by a module stays up');
      const asked = t.state.asked;
      await wait(400);
      eq(t.state.asked > asked, true, 'while only the hold keeps it up, the host asks the module again from time to time');
      held = false;
      await until(() => t.state.exited, 3000);
      eq(t.state.exited, true, 'a hold that ends without holdChanged() still lets the host exit');
    } finally { await t.close(); }
  }

  /* Not held: the idle exit is as it was. */
  {
    const t = await withModule('holds-false', () => false);
    try {
      await until(() => t.state.exited, 3000);
      eq([t.state.exited, exitLine(t.logs), t.state.asked > 0], [true, true, true], 'a module whose holdsHost() says false leaves the host to exit after the idle time');
    } finally { await t.close(); }
  }

  /* Throws: counted as false, logged once. */
  {
    const t = await withModule('holds-throws', () => { throw new Error('no task list'); }, { holdCheckMs: 50 });
    try {
      t.state.api.holdChanged();
      t.state.api.holdChanged();
      await until(() => t.state.exited, 3000);
      const said = t.logs.filter((l) => /holdsHost\(\) failed, counted as not holding the host: Error: no task list/.test(l)).length;
      eq([t.state.exited, said], [true, 1], 'a holdsHost() that throws counts as false, and its error is logged once');
    } finally { await t.close(); }
  }

  /* holdsHost() alone, no dispose(). */
  {
    const t = await withModule('holds-no-dispose', () => true, { dispose: false });
    try {
      await wait(800);
      eq(t.state.exited, false, 'a module that gives holdsHost() and no dispose() still holds the host');
    } finally { await t.close(); }
  }

  /* A module that tells through onHoldsHost(fn), and none of the host's own looks in between. */
  {
    const d = dirs(tmp('holds-on-holds'));
    let held = true;
    const listeners = new Set();
    let exited = false;
    const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 300, holdCheckMs: 600000, onExit: () => { exited = true; },
      modules: [() => ({ holdsHost: () => held, onHoldsHost: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; } })] });
    try {
      await host.listen();
      eq(listeners.size, 1, 'the host hears a module\'s onHoldsHost() as it starts it');
      await wait(700);
      eq(exited, false, 'while it holds the host, the host stays up');
      held = false;
      for (const fn of [...listeners]) fn(false);
      await until(() => exited, 3000);
      eq(exited, true, 'once it tells that it holds the host no more, the host exits after the idle time');
      eq(listeners.size, 0, 'and stops hearing it as it closes');
    } finally { if (!exited) await host.close(); }
  }

  /* The scheduled tasks' own module (src/agent-host/schedules.js) with a task that runs while VS Code is closed. */
  {
    const base = tmp('holds-schedules');
    const d = dirs(base);
    fs.mkdirSync(path.join(base, 'schedules'), { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(base, 'schedules', 'enabled.json'), JSON.stringify({ format: 1, writer: {}, enabled: true, runInBackground: true }), { mode: 0o600 });
    const factory = H('schedules.js').create({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, log: () => {} });
    let part = null;
    let exited = false;
    const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 300, holdCheckMs: 600000, makeBackend: () => null, onExit: () => { exited = true; },
      modules: [(api) => { part = factory(api); return part; }] });
    try {
      await host.listen();
      const sid = '00000000-0000-4000-8000-0000000000aa';
      const made = part.scheduler.create({ task: { name: 'Nightly', prompt: 'Go on.', target: { kind: 'conversation', key: `claude:${sid}`, engine: 'claude', sessionId: sid, cwd: base },
        schedule: { type: 'cron', cron: '3 9 * * 1-5' }, tz: 'UTC' } });
      eq([/^[0-9a-f]{12}$/.test(made.id || ''), part.holdsHost()], [true, true], 'a task that runs while VS Code is closed holds the host');
      await wait(800);
      eq(exited, false, 'and the host with no window stays up past the idle time');
      eq(part.scheduler.remove({ id: made.id }), { deleted: true }, 'the task is removed');
      await until(() => exited, 3000);
      eq(exited, true, 'with nothing left to hold it, the host exits after the idle time');
    } finally { if (!exited) await host.close(); }
  }
};
