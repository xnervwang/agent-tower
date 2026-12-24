// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host closing an idle conversation whose engine reports pending work (src/engines/contract.js
 * reportsPending) but that has sent no `pending` event (src/agent-host/host.js mayClose): with no background command
 * or subagent of it running, it counts as having nothing pending, and is closed once no window has shown it for the
 * idle time, its journal's log closed with it. One whose events say a background command runs is kept until that
 * command ends, and one whose latest `pending` list has an item is kept, as before.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs, hashOf } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const base = tmp('close-unreported');
  const d = dirs(base);
  const logs = [];
  const fake = createFakeEngine();
  const host = createHost({ d, version: 't', log: (l) => logs.push(l), idleConversationMs: 300, idleHostMs: 600000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }) });
  await host.listen();
  const w = remote.createBackend({ dirs: d, version: 't', build: '', reconnectMs: 100, connectMs: 5000, start: () => {},
    engines: { opencode: { channels: () => [], storageDir: base } } });
  /* The files this process has open in a conversation's journal folder, where /proc tells; null elsewhere. */
  const procFds = fs.existsSync('/proc/self/fd');
  const openIn = (folder) => {
    if (!procFds) return null;
    const out = [];
    for (const n of fs.readdirSync('/proc/self/fd')) {
      let to = '';
      try { to = fs.readlinkSync(path.join('/proc/self/fd', n)); } catch (_) { continue; }
      if (to.startsWith(`${folder}${path.sep}`)) out.push(path.basename(to));
    }
    return out.sort();
  };
  if (!procFds) note('no /proc/self/fd here: the journal log being closed is checked by its folder going only');
  const folderOf = (key) => path.join(d.conversations, hashOf(key));
  try {
    /* A turn that sends no `pending` event. */
    const a = await w.createSession(base, {});
    await a.history();
    const end = await a.send('hello');
    const key = `opencode:${a.id}`;
    const rec = host.records.get(key);
    const folder = folderOf(key);
    eq([end && end.reason, rec && rec.pending, rec && rec.background.size, fs.existsSync(folder)], ['endTurn', null, 0, true],
      'a conversation whose turn sent no pending event, with nothing running in the background, has its journal folder');
    if (procFds) eq(openIn(folder).filter((n) => n.startsWith('events-')).length, 1, 'and its journal keeps its log open while the host has it');
    a.dispose();
    const closed = await until(() => !host.records.has(key), 3000);
    eq([!!closed, logs.some((l) => l.startsWith(`closing ${key}: nothing pending and not shown for`))], [true, true],
      'once no window has shown it for the idle time, the host closes it, as one whose latest pending list is empty');
    eq([fs.existsSync(folder), openIn(folder)], [false, procFds ? [] : null], 'its journal goes with it, its log closed');
    eq(fake.live.has(a.id), false, 'and its engine\'s conversation is disposed');

    /* A background command its events say runs, with no pending event: kept until the command ends. */
    const b = await w.createSession(base, {});
    await b.history();
    const bkey = `opencode:${b.id}`;
    await b.send(`emit ${JSON.stringify([{ type: 'background', id: 'call_1', kind: 'shell', title: 'npm test', status: 'running' }])}`);
    eq([host.records.get(bkey).pending, host.records.get(bkey).background.size], [null, 1], 'a conversation that sent no pending event and runs a background command');
    b.dispose();
    await wait(900);
    eq(host.records.has(bkey), true, 'stays open past the idle time while the command runs');
    fake.emitTo(b.id, { type: 'background', id: 'call_1', kind: 'shell', title: 'npm test', status: 'done', at: Date.now() });
    eq(!!(await until(() => !host.records.has(bkey), 3000)), true, 'and is closed after the idle time once the command has ended');

    /* A pending timer: kept, as before. */
    const c = await w.createSession(base, {});
    await c.history();
    const ckey = `opencode:${c.id}`;
    await c.send('pend');
    c.dispose();
    await wait(900);
    eq(host.records.has(ckey), true, 'one whose latest pending list has a timer stays open past the idle time');
    fake.emitTo(c.id, { type: 'pending', items: [] });
    eq(!!(await until(() => !host.records.has(ckey), 3000)), true, 'and is closed after the idle time once the list is empty');

    /* An engine that does not report pending work: never closed on its own, as before. */
    fake.engine.reportsPending = false;
    const e = await w.createSession(base, {});
    await e.history();
    await e.send('hello');
    e.dispose();
    await wait(900);
    eq(host.records.has(`opencode:${e.id}`), true, 'a conversation of an engine that does not report pending work is not closed on its own');
    fake.engine.reportsPending = true;
  } finally {
    await w.dispose();
    await host.close();
  }
};
