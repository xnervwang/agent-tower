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
    const host = createHost({ d, version: 't', log: () => {}, runners, descendants: async () => 0, idleConversationMs: 600000, idleHostMs: 60000,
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
};
