// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's conversation that was let go of as closed catches up once a connection to the host comes back
 * (src/agent-host/remote.js onReconnect), as an attached one does. A send that waits longer than its limit for the
 * host's `received` marks its conversation closed and attaches again before sending once more; when that attach fails
 * too, as it does while the host does not answer, the send ends as taken and the conversation stays unattached. Its
 * page must still hear the end of the turn that ran: once the host answers again, the window attaches it and the
 * events since the last one seen reach the page. A conversation the host said it closed (`closed`) catches up the same
 * way. The host here is a stand-in client (remote.js makeClient) whose connections the part makes by hand; ids and
 * words are made up.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const remote = require(path.join(root, 'src', 'agent-host', 'remote.js'));
  const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const until = async (f, ms = 3000) => { const end = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > end) return null; await wait(10); } };

  const id = '7c000000-0000-4000-8000-0000000000f2';
  const key = `claude:${id}`;
  const begun = [1, 2, 3].map((seq) => ({ seq, ev: { type: 'notify', level: 'info', text: `event ${seq}`, id: `n${seq}` } }));
  const end = { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 4 };

  /* A window on a stand-in host with one Claude Code conversation, attached with three events seen. `down` makes every
     attach fail as a host that does not answer does; `reconnect()` brings a connection back. */
  async function windowWith(label) {
    const notes = new Set();
    const reconnects = new Set();
    const attaches = [];
    const sends = [];
    const state = { down: false, deps: null };
    const rec = { key, id, engine: 'claude', epoch: 1, seq: 3, snap: { cwd: '/w', status: 'working' } };
    const tell = (method, params) => { for (const fn of [...notes]) fn(method, params); };
    const client = {
      connected: true, hello: { capabilities: ['yield', 'received'] },
      request: async (method, params) => {
        if (method === 'configure') return {};
        if (method === 'createSession') return rec;
        if (method === 'attach') {
          attaches.push(params);
          if (state.down) throw Object.assign(new Error('the conversation host did not answer'), { code: 'timedOut' });
          if (!params.since) return { epoch: 1, seq: 3, snap: rec.snap, full: true, events: begun, pending: [], work: [] };
          return { epoch: 1, seq: 4, snap: { cwd: '/w', status: 'idle' }, full: false, events: [{ seq: 4, ev: end }], pending: [], work: [] };
        }
        /* The host takes the message, but its `received` and its answer do not come: its thread is held up. */
        if (method === 'send') { sends.push(params); tell('taken', { key: params.key, op: params.op }); return new Promise(() => {}); }
        return null;
      },
      onNotification: (fn) => { notes.add(fn); return { dispose: () => notes.delete(fn) }; },
      onReconnect: (fn) => { reconnects.add(fn); return { dispose: () => reconnects.delete(fn) }; },
      onDisconnect: () => ({ dispose() {} }),
      ensure: async () => {}, close: () => {}, nudge: () => {},
    };
    const window = remote.createBackend({ dirs: dirs(tmp(`reconnect-gone-${label}`)), version: 't', start: () => {}, reachMs: 300, receivedMs: 200,
      makeClient: (d) => { state.deps = d; return client; },
      engines: { claude: { channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }], storageDir: tmp(`reconnect-gone-${label}-store`) } } });
    await state.deps.init({}, async () => ({}));
    const conv = await window.createSession('/w', { engine: 'claude' });
    const heard = [];
    conv.on((ev) => heard.push(ev));
    await conv.history();
    const reconnect = async () => { state.down = false; await state.deps.init({}, async () => ({})); for (const fn of [...reconnects]) fn({}); };
    return { window, conv, attaches, sends, heard, state, tell, reconnect };
  }

  // The send waits past its limit, its attach again fails, and the connection comes back.
  {
    const w = await windowWith('send');
    const r = w.conv.send('Still there?');
    await until(() => w.sends.length);
    w.state.down = true;
    eq(await r, undefined, 'send: past the limit, with the host not answering the attach again, the send ends as taken');
    const before = w.attaches.length;
    await w.reconnect();
    await until(() => w.heard.some((ev) => ev.type === 'turnEnd'));
    eq([w.attaches.length > before, w.attaches.slice(before).map((a) => [a.key, a.since]), w.heard.filter((ev) => ev.type === 'turnEnd')],
      [true, [[key, 3]], [end]], 'send: once the host answers again, the window attaches the conversation from the last event seen, and its page hears the turn end');
    await w.window.dispose();
  }

  // The host says it closed the conversation, and the connection comes back.
  {
    const w = await windowWith('closed');
    w.tell('closed', { key, epoch: 1 });
    const before = w.attaches.length;
    await w.reconnect();
    await until(() => w.heard.some((ev) => ev.type === 'turnEnd'));
    eq([w.attaches.slice(before).map((a) => [a.key, a.since]), w.heard.filter((ev) => ev.type === 'turnEnd')],
      [[[key, 3]], [end]], 'closed: a conversation the host said it closed attaches again once a connection comes back, and its page hears what came since');
    await w.window.dispose();
  }
};
