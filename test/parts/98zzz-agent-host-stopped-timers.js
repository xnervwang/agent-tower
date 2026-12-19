// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window whose conversation host stops (src/agent-host/remote.js): the host closes each conversation it has open,
 * and the Claude Code program of each ends with it, but the host has stopped listening to the conversation by then,
 * so the pending list that program's end gives (src/engines/claude/mapper.js processEnded()) never reaches the window.
 * The window gives it in its place, from the last pending list it heard: a prompt its session scheduled with CronCreate
 * stays, not to be delivered while no program runs the conversation (the next program that resumes it takes it up
 * again), its wake-up is gone, and a durable prompt is to be delivered only while a session holding its project's
 * scheduler lock runs.
 *
 * The host here is a stand-in client (remote.js makeClient) that answers createSession and attach and is told the
 * host's notifications by hand.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const remote = require(path.join(root, 'src', 'agent-host', 'remote.js'));
  const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));

  /* A window on a stand-in host with one Claude Code conversation in `cwd`, whose events so far end with `pending`. */
  async function windowWith(cwd, pending) {
    const notes = new Set();
    const rec = { key: 'claude:7c000000-0000-4000-8000-0000000000d1', id: '7c000000-0000-4000-8000-0000000000d1', engine: 'claude', epoch: 1, seq: 0, snap: { cwd, status: 'idle' } };
    const client = {
      connected: true, hello: {},
      request: async (method) => {
        if (method === 'createSession') return rec;
        if (method === 'attach') return { epoch: 1, seq: 1, snap: rec.snap, full: true, events: [pending], pending: [], work: [pending] };
        if (method === 'configure') return {};
        return null;
      },
      onNotification: (fn) => { notes.add(fn); return { dispose: () => notes.delete(fn) }; },
      onReconnect: () => ({ dispose() {} }), onDisconnect: () => ({ dispose() {} }),
      ensure: async () => {}, close: () => {}, nudge: () => {},
    };
    const window = remote.createBackend({ dirs: dirs(tmp('stopped-timers-dirs')), version: 't', start: () => {}, makeClient: () => client,
      engines: { claude: { channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }], storageDir: tmp('stopped-timers-store') } } });
    const conv = await window.createSession(cwd, { engine: 'claude' });
    const seen = [];
    conv.on((ev) => seen.push(ev));
    await conv.history();
    const tell = (method, params) => { for (const fn of [...notes]) fn(method, params); };
    return { window, conv, seen, tell, rec };
  }
  const timer = (id, durable) => ({ kind: 'timer', id, label: id, prompt: `prompt ${id}`, cron: '4 11 17 12 *', recurring: false, durable, firedAt: 0, armed: true, until: Date.now() + 3600000 });
  const wake = { kind: 'wakeUp', label: 'Checking later', prompt: 'Look again', until: Date.now() + 600000 };
  const pending = { type: 'pending', items: [{ kind: 'command', label: 'sleep 600' }, timer('session-only', false), timer('kept', true), wake] };
  const stopHost = async ({ tell, rec }) => { tell('stopping', { byUser: true, handoff: false }); tell('closed', { key: rec.key, epoch: rec.epoch }); await wait(50); };
  const lastPending = (seen) => seen.filter((e) => e && e.type === 'pending').pop();

  /* No session holds the project's scheduler lock: the durable prompt stays, greyed. */
  {
    const w = await windowWith(tmp('stopped-timers-cwd'), pending);
    await stopHost(w);
    const last = lastPending(w.seen);
    eq(last && last.items.filter((x) => x.kind === 'timer').map((x) => [x.id, x.armed]), [['session-only', false], ['kept', false]],
      'once the host stops, the conversation\'s page is told its program ended: the prompt of its session stays, not to be delivered while no program runs it, and the durable one will not be delivered');
    eq(last && last.items.some((x) => x.kind === 'wakeUp'), false, 'and its wake-up is gone');
    eq(last && last.items.filter((x) => x.kind !== 'timer'), [{ kind: 'command', label: 'sleep 600' }], 'and the rest of its pending list is as the host last gave it');
    await w.window.dispose();
  }

  /* Another session runs holding the project's scheduler lock: the durable prompt is still to be delivered. */
  {
    const cwd = tmp('stopped-timers-locked');
    fs.mkdirSync(path.join(cwd, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(cwd, '.claude', 'scheduled_tasks.lock'), JSON.stringify({ pid: process.pid }));
    const w = await windowWith(cwd, pending);
    await stopHost(w);
    const last = lastPending(w.seen);
    eq(last && last.items.filter((x) => x.kind === 'timer').map((x) => [x.id, x.armed]), [['session-only', false], ['kept', true]],
      'with a session holding the project\'s scheduler lock, the durable prompt stays to be delivered, and the prompt of the session alone is not');
    await w.window.dispose();
  }

  /* A conversation the host closes while it goes on running (not stopping) is not told so. */
  {
    const w = await windowWith(tmp('stopped-timers-going'), pending);
    w.tell('closed', { key: w.rec.key, epoch: w.rec.epoch });
    await wait(50);
    eq(w.seen.filter((e) => e && e.type === 'pending').length, 0, 'a conversation the host closes while it does not stop is given no pending list of its own');
    await w.window.dispose();
  }
};
