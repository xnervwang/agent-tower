// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation in the conversation host whose earlier events are not to be had where the host keeps them gets its
 * whole history to a window all the same (host.js recoverHistory()): the host reads it again from its engine (reload(),
 * or history() for an engine with none) and starts its events again from it, and the windows read it again whole. The
 * host keeps few events in memory (ringBytes), as it does of a long conversation, so that the rest is read back from
 * its journal (journal.js earlier()). Each way it can fail to be had:
 *   - its journal's files are gone while it is open: read again at once, as a window attaches;
 *   - the same while a turn runs: read again once that turn has ended, so that the turn's events are in it;
 *   - its history could not be written when it opened (journal.js `lost`): kept in memory instead, nothing read back;
 *   - its history could not be read when it opened: read again once a window attaches.
 * One host runs in this process with the fake engine of test/fake-host-engine.js.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs, hashOf } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const base = tmp('history-read-again');
  const d = dirs(base);
  const logs = [];
  const fake = createFakeEngine({});
  /* Conversations whose next history() fails once, as an engine's read of a record that fails. */
  const failOnce = new Set();
  const engine = { ...fake.engine };
  engine.session = async (id, o) => {
    const conv = await fake.engine.session(id, o);
    if (failOnce.delete(String(id))) {
      const read = conv.history.bind(conv);
      let failed = false;
      conv.history = (...a) => { if (!failed) { failed = true; return Promise.reject(new Error('the record could not be read')); } return read(...a); };
    }
    return conv;
  };
  const host = createHost({ d, version: 't', build: 'b1', installed: 1, log: (l) => logs.push(l), idleConversationMs: 600000, idleHostMs: 600000, letGoSettleMs: 50, ringBytes: 64,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engine }) }) });
  const windows = [];
  const window = () => {
    const w = remote.createBackend({ dirs: d, version: 't', build: 'b1', loadedAt: 100, installed: 1, reconnectMs: 100, connectMs: 5000, notice: () => {},
      install: () => ({ main: path.join(base, 'main-b1.js') }), start: () => host.listen(), engines: { opencode: { channels: () => [], storageDir: base } } });
    windows.push(w);
    return w;
  };
  const texts = (events) => (events || []).filter((e) => e && e.type === 'userMessage').map((e) => e.text);
  const folderOf = (id) => path.join(d.conversations, hashOf(`opencode:${id}`));
  const readAgain = (id) => logs.some((l) => l.includes(`opencode:${id}: its history was read again`));
  /* What a window that opens conversation `id` now gets, once the host has read it again when it does. */
  const shown = async (id, again = true) => {
    const c = await window().session(id, {});
    const first = texts(await c.history());
    if (again) await until(() => readAgain(id));
    await wait(100);
    const now = texts(await c.history());
    c.dispose();
    return { first, now };
  };

  try {
    await host.listen();
    const w = window();
    const said = ['first words', 'second words', 'third words'];

    /* ── its journal's files gone while it is open ── */
    {
      const conv = await w.createSession(base, {});
      await conv.history();
      for (const t of said) await conv.send(t);
      fs.rmSync(folderOf(conv.id), { recursive: true, force: true });
      const got = await shown(conv.id);
      const fresh = texts(await (await window().session(conv.id, {})).history());
      eq([got.now, fresh, fs.existsSync(path.join(folderOf(conv.id), 'meta.json'))], [said, said, true],
        'a conversation whose journal is gone while it is open is read again from its engine: the window that attached gets its whole history, and so does one that opens it later');
      conv.dispose();
    }

    /* ── the same while a turn runs ── */
    {
      const conv = await w.createSession(base, {});
      await conv.history();
      for (const t of said) await conv.send(t);
      const holding = conv.send('hold');
      await until(() => fake.holding(conv.id));
      fs.rmSync(folderOf(conv.id), { recursive: true, force: true });
      const c = await window().session(conv.id, {});
      await c.history();
      await wait(300);
      const during = readAgain(conv.id);
      fake.release(conv.id);
      await holding;
      await until(() => readAgain(conv.id));
      await wait(100);
      const after = texts(await c.history());
      c.dispose();
      eq([during, after], [false, [...said, 'hold']], 'while a turn runs it is not read again; once the turn has ended it is, the turn in it');
      conv.dispose();
    }

    /* ── its history could not be written when it opened ── */
    {
      const write = fs.writeFileSync;
      fs.writeFileSync = function (file, ...rest) {
        if (String(file).includes(`${path.sep}conversations${path.sep}`) && path.basename(String(file)).startsWith('history-')) throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' });
        return write.call(this, file, ...rest);
      };
      let conv;
      try { conv = await w.createSession(base, {}); } finally { fs.writeFileSync = write; }
      await conv.history();
      for (const t of said) await conv.send(t);
      const got = await shown(conv.id, false);
      eq([got.first, logs.filter((l) => l.includes(`opencode:${conv.id} back`))], [said, []],
        'one whose history could not be written keeps its events in memory, and a window gets them all with nothing read back');
      conv.dispose();
    }

    /* ── its history could not be read when it opened ── */
    {
      const conv = await w.createSession(base, {});
      await conv.history();
      for (const t of said) await conv.send(t);
      conv.dispose();
      await until(() => !!host.records.get(`opencode:${conv.id}`) && host.records.get(`opencode:${conv.id}`).clients.size === 0);
      const let_ = await remote.askHost('letGo', { d, params: { id: conv.id } });
      await until(() => !host.records.get(`opencode:${conv.id}`));
      failOnce.add(String(conv.id));
      const got = await shown(conv.id);
      eq([let_ && let_.outcome, got.now], ['released', said], 'one whose history could not be read as it opened is read again once a window attaches, and the window gets it all');
    }
  } catch (e) {
    bad(`a conversation whose earlier events are not to be had: ${(e && e.stack) || e}; host log: ${logs.slice(-30).join(' | ').slice(0, 4000)}`);
  } finally {
    for (const x of windows) await x.dispose();
    try { await host.close(); } catch (_) { /* gone */ }
  }
};
