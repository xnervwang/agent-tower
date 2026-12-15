// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a rewind can take back, through the conversation host (src/agent-host/): a window asks the host's engine for
 * its rewindModes() and gets the answer as the engine gave it, the mode and the Undo's turn reach the engine's staging,
 * forkBefore's `code` reaches the engine, and a commit that goes on in a new conversation names it, which the window
 * then knows as the same engine's. An engine without rewindModes() that can rewind answers the conversation alone,
 * with nothing asked of the host for it.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp }) => {
  const root = path.join(__dirname, '..', '..');
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const remote = H('remote.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));

  /* An engine of id `eid` owning `<eid>-*`, recording the calls a rewind makes. */
  const engineOf = (eid, calls, own = {}) => ({
    id: eid, label: eid,
    listSessions: async () => [{ id: `${eid}-1`, title: 'One', cwd: '/w', status: 'idle' }],
    owns: (x) => String(x).startsWith(`${eid}-`),
    canRewind: () => true, canForkBefore: () => true,
    rewindStage: async (...a) => { calls.push(['rewindStage', ...a]); return { messageId: a[1], tracked: true, files: [] }; },
    rewindCommit: async (...a) => { calls.push(['rewindCommit', ...a]); return { id: `${eid}-2`, cwd: '/w' }; },
    rewindClear: async (...a) => { calls.push(['rewindClear', ...a]); },
    forkBefore: async (...a) => { calls.push(['forkBefore', ...a]); return { id: `${eid}-3`, cwd: '/w' }; },
    dispose: async () => {},
    ...own,
  });

  const run = async (label, own, check) => {
    const calls = [];
    const base = tmp(`host-rewind-${label}`);
    const d = dirs(base);
    const runners = createRunners({ d, node: process.execPath, log: () => {} });
    const host = createHost({ d, version: 't', log: () => {}, runners, idleConversationMs: 600000, idleHostMs: 60000,
      makeBackend: () => createRouter({ engines: { claude: {} }, loadEngine: () => ({ createEngine: () => engineOf('claude', calls, own) }) }) });
    await host.listen();
    const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, hostEngines: ['claude'], engines: { claude: { channels: () => [], storageDir: base } } });
    try {
      await w.listSessions();
      await check(w, calls);
    } catch (e) {
      bad(`${label}: ${(e && e.stack) || e}`);
    } finally {
      await w.dispose();
      host.close({});
    }
  };

  await run('modes', { rewindModes: async (id) => (id === 'claude-1' ? ['conversation', 'code', 'both'] : []) }, async (w, calls) => {
    eq(await w.rewindModes('claude-1'), ['both', 'conversation', 'code'], "a window gets the host's engine's rewindModes(), in Claude Code's order");
    await w.rewindStage('claude-1', 'm1', { mode: 'code', turnId: 't1' });
    await w.forkBefore('claude-1', 'm1', { code: true });
    await w.rewindStage('claude-1', 'm2');
    eq(calls, [['rewindStage', 'claude-1', 'm1', { mode: 'code', turnId: 't1' }], ['forkBefore', 'claude-1', 'm1', { code: true }], ['rewindStage', 'claude-1', 'm2']],
      'the mode, the turn and the fork\'s code reach the engine in the host as the window gave them, and a staging without them gets none');
    const r = await w.rewindCommit('claude-1');
    eq([r && r.id, w.engineOf('claude-2')], ['claude-2', 'claude'], 'a commit that goes on in a new conversation names it, the same engine\'s in the window too');
  });

  await run('older', {}, async (w, calls) => {
    eq(await w.rewindModes('claude-1'), ['conversation'], 'an engine without rewindModes() that can rewind takes back the conversation alone');
    eq(calls, [], 'and nothing is asked of the engine for it');
  });

  /* A host that closed a conversation this window shows: a rewind on it attaches to it again first, so that the
     engine's notice of the rewind reaches the page. The host here is a stand-in client that records the requests. */
  const closedOnce = async (label, check) => {
    const reqs = [];
    let hear = () => {};
    let refuse = false;
    let opened = { key: '', epoch: 0 };
    const fake = {
      connected: true, hello: {},
      ensure: async () => {},
      request: async (method, params) => {
        reqs.push(method === 'call' ? `call:${params.name}` : method);
        if (method === 'open') { opened = { key: `k${opened.epoch + 1}`, epoch: opened.epoch + 1 }; return { ...opened, id: params.id, engine: 'claude', snap: { cwd: '/w' } }; }
        if (method === 'attach') {
          if (refuse) { refuse = false; throw Object.assign(new Error('not open'), { code: 'notOpen' }); }
          return { epoch: params.epoch, seq: 0, full: true, events: [] };
        }
        return method === 'call' ? { messageId: 'm1', files: [] } : null;
      },
      notify() {},
      onNotification(fn) { hear = fn; return { dispose() {} }; },
      onReconnect() { return { dispose() {} }; },
      onDisconnect() { return { dispose() {} }; },
      nudge() {}, close() {},
    };
    const conn = remote.connectHost({ dirs: dirs(tmp(`host-rewind-${label}`)), version: 't', build: '', installed: 0, makeClient: () => fake, hostEngines: ['claude'] });
    try {
      const conv = await conn.session('claude-1');
      await conv.history();
      /* The host closes the conversation; with `gone`, the next attach finds it no longer open (a new host). */
      const close = (gone = false) => { hear('closed', { ...opened }); refuse = gone; reqs.length = 0; };
      reqs.length = 0;
      await check({ conn, reqs, close });
    } catch (e) {
      bad(`${label}: ${(e && e.stack) || e}`);
    } finally {
      await conn.dispose();
    }
  };

  await closedOnce('reopen', async ({ conn, reqs, close }) => {
    await conn.rewindStage('claude-1', 'm1', { mode: 'code' });
    eq(reqs, ['call:rewindStage'], 'a rewind on a conversation still attached goes straight to the host');
    close();
    await conn.rewindStage('claude-1', 'm1', { mode: 'code' });
    eq(reqs, ['attach', 'call:rewindStage'], 'after the host closed the conversation, a rewind attaches to it again before it is staged');
    close();
    await conn.rewindCommit('claude-1');
    await conn.forkBefore('claude-1', 'm1', { code: true });
    eq(reqs, ['attach', 'call:rewindCommit', 'call:forkBefore'], 'so does a rewind\'s commit and a fork that rewinds the code');
    close();
    await conn.rewindCheck('claude-1', 'm1');
    eq(reqs, ['attach', 'call:rewindCheck'], 'and the check of what a rewind would take back');
    reqs.length = 0;
    await conn.rewindStage('claude-9', 'm1');
    eq(reqs, ['call:rewindStage'], 'a rewind on a conversation no page of the window shows opens nothing');
  });

  await closedOnce('new-host', async ({ conn, reqs, close }) => {
    close(true);
    await conn.rewindStage('claude-1', 'm1', { mode: 'code' });
    eq(reqs, ['attach', 'open', 'attach', 'call:rewindStage'], 'on a host that no longer has the conversation, it opens again and attaches before the rewind');
  });
};
