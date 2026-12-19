// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When a window sends a message to a conversation in the conversation host (src/agent-host/remote.js send()), the
 * window keeps the message until a host confirms it has it (`received`). While the message is on its way, unsent()
 * returns it with its operation id; if the conversation's tab closes, the message is kept for the conversation's next
 * page (options.keepUnsent) and is still sent. Reaching the conversation and getting the host's `received` each have a
 * time limit; when either runs out, the message is sent once more under the same id, and when one runs out again it
 * comes back as not sent (code 'unsent'). With a host that does not list `received` among its capabilities (an older
 * build), the window just waits for the answer. The host here is a stand-in client (remote.js makeClient); ids and
 * words are made up.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const remote = require(path.join(root, 'src', 'agent-host', 'remote.js'));
  const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const until = async (f, ms = 2000) => { const end = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > end) return null; await wait(10); } };

  /* A window on a stand-in host with one Claude Code conversation; `onSend(params, tell)` answers each send. */
  async function windowWith(label, { received = true, onSend }) {
    const notes = new Set();
    const sends = [];
    const kept = [];
    const rec = { key: 'claude:7c000000-0000-4000-8000-0000000000e1', id: '7c000000-0000-4000-8000-0000000000e1', engine: 'claude', epoch: 1, seq: 0, snap: { cwd: '/w', status: 'idle' } };
    const tell = (method, params) => { for (const fn of [...notes]) fn(method, params); };
    const client = {
      connected: true, hello: { capabilities: received ? ['yield', 'received'] : ['yield'] },
      request: async (method, params) => {
        if (method === 'createSession') return rec;
        if (method === 'attach') return { epoch: 1, seq: 0, snap: rec.snap, full: true, events: [], pending: [], work: [] };
        if (method === 'send') { sends.push(params); return onSend(params, tell); }
        return null;
      },
      onNotification: (fn) => { notes.add(fn); return { dispose: () => notes.delete(fn) }; },
      onReconnect: () => ({ dispose() {} }), onDisconnect: () => ({ dispose() {} }),
      ensure: async () => {}, close: () => {}, nudge: () => {},
    };
    const window = remote.createBackend({ dirs: dirs(tmp(`send-keep-${label}`)), version: 't', start: () => {}, makeClient: () => client, reachMs: 300, receivedMs: 200,
      keepUnsent: (id, items) => kept.push([id, items]),
      engines: { claude: { channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }], storageDir: tmp(`send-keep-${label}-store`) } } });
    const conv = await window.createSession('/w', { engine: 'claude' });
    conv.on(() => {});
    await conv.history();
    return { window, conv, sends, kept, rec };
  }
  const end = { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 1 };

  // A host that confirms it has the message: the window stops keeping it, and the turn's end comes back.
  {
    let finish = null;
    const w = await windowWith('received', { onSend: (p, tell) => { tell('received', { key: p.key, op: p.op }); return new Promise((r) => { finish = r; }); } });
    const r = w.conv.send('Hello there.');
    await until(() => w.sends.length && finish);
    eq([w.conv.keepsSends, w.conv.unsent()], [true, []], 'received: once the host confirms it has the message, the window keeps nothing');
    finish({ end });
    eq(await r, end, 'received: the send finishes when the turn ends');
    await w.window.dispose();
  }

  // A host that never confirms: the message is sent once more under the same id, then comes back as not sent.
  {
    const w = await windowWith('silent', { onSend: () => new Promise(() => {}) });
    const r = w.conv.send('Lost on the way.').then(() => null, (e) => e);
    await until(() => w.sends.length);
    eq(w.conv.unsent().map((m) => [m.text, m.op === w.sends[0].op]), [['Lost on the way.', true]], 'silent: while the message is on its way, the window keeps it, with its id');
    const err = await r;
    eq([w.sends.length, w.sends[0].op === w.sends[1].op, err && err.code, /did not reach the conversation/.test(err && err.message), w.conv.unsent()],
      [2, true, 'unsent', true, []], 'silent: past the limit the message is sent once more under the same id, then comes back as not sent and is no longer kept');
    await w.window.dispose();
  }

  // An older host, which does not list `received` among its capabilities: the window waits for its answer.
  {
    const w = await windowWith('older', { received: false, onSend: () => new Promise((r) => setTimeout(() => r({ end }), 500)) });
    eq([await w.conv.send('Slow but there.'), w.sends.length], [end, 1], 'older: with a host that does not list received, the window waits for the answer and sends the message once');
    await w.window.dispose();
  }

  // The tab closes while the page saves its edited files (the send's `before` step): the message is kept for the next
  // page and is still sent.
  {
    let saved = null;
    const w = await windowWith('closed', { onSend: (p, tell) => { tell('received', { key: p.key, op: p.op }); return Promise.resolve({ end }); } });
    const r = w.conv.send('Sent as the tab closed.', {}, { op: '0123456789abcdef', before: () => new Promise((res) => { saved = res; }) });
    await until(() => saved);
    eq(w.conv.unsent(), [{ text: 'Sent as the tab closed.', extra: {}, op: '0123456789abcdef' }], 'closed: while the page saves its files the message is kept, under the id it was given');
    w.conv.dispose();
    eq(w.kept, [[w.rec.id, [{ text: 'Sent as the tab closed.', extra: {}, op: '0123456789abcdef' }]]], 'closed: when its tab closes, the message is kept for the conversation\'s next page');
    saved();
    eq([await r, w.sends.map((s) => s.op)], [end, ['0123456789abcdef']], 'closed: and it is still sent, once, under that id');
    await w.window.dispose();
  }
};
