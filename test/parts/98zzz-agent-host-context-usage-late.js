// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's ask for what fills a conversation's context (src/agent-host/remote.js contextUsage()) waits for the
 * conversation host's answer for a while only: a host that never answers, as one that handed the conversation over
 * before it answered, fails the ask then instead of holding it until the window closes; an answer that comes is
 * given as it is. The host here is a stand-in client (remote.js makeClient); ids are made up.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const remote = require(path.join(root, 'src', 'agent-host', 'remote.js'));
  const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const rec = { key: 'claude:7c000000-0000-4000-8000-0000000000c1', id: '7c000000-0000-4000-8000-0000000000c1', engine: 'claude', epoch: 1, seq: 0, snap: { cwd: '/w', status: 'idle' } };
  let answer = () => new Promise(() => {});
  const asked = [];
  const client = {
    connected: true, hello: { capabilities: ['yield', 'received'] },
    request: async (method, params) => {
      if (method === 'createSession') return rec;
      if (method === 'attach') return { epoch: 1, seq: 0, snap: rec.snap, full: true, events: [], pending: [], work: [] };
      if (method === 'contextUsage') { asked.push(params); return answer(); }
      return null;
    },
    onNotification: () => ({ dispose() {} }),
    onReconnect: () => ({ dispose() {} }), onDisconnect: () => ({ dispose() {} }),
    ensure: async () => {}, close: () => {}, nudge: () => {},
  };
  const window = remote.createBackend({ dirs: dirs(tmp('context-usage-late')), version: 't', start: () => {}, makeClient: () => client, log: () => {}, contextUsageMs: 200,
    engines: { claude: { channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }], storageDir: tmp('context-usage-late-store') } } });
  try {
    const conv = await window.createSession('/w', { engine: 'claude' });
    conv.on(() => {});
    await conv.history();
    const settled = (p) => Promise.race([p.then((v) => ({ answered: v }), (e) => ({ failed: String((e && e.message) || e) })), wait(1500).then(() => ({ waiting: true }))]);
    eq([await settled(conv.contextUsage({ estimate: true })), asked.length], [{ failed: 'the conversation host did not answer in 0 seconds' }, 1],
      'a host that never answers fails the ask once the time is up, rather than holding it for ever');
    const account = { model: 'claude-stand-in-1', totalTokens: 1200, maxTokens: 200000, categories: [] };
    answer = async () => account;
    eq(await settled(conv.contextUsage({ estimate: true })), { answered: account }, 'an answer that comes in time is given as it is');
  } finally {
    await window.dispose();
  }
};
