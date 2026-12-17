// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's list of its channel's models (src/engines/codex/conversation.js listModels) through the
 * conversation host, as a window that runs Codex there reads it for its pages, with two channels whose stand-in
 * app-servers (test/fake-codex-app-server.js) list models of their own: the window gets the second channel's for a
 * conversation of it, and Codex's default there through the engine's defaultChoice({ sessionId }). A page lists the
 * models by itself, so that after the user stopped the host the listing is not the user's doing
 * (src/agent-host/remote.js live(true)): it leaves the mark that keeps another host from starting (stopped.js).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const { createContexts } = H('context.js');
  const stopped = H('stopped.js');
  const remote = H('remote.js');
  const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const base = tmp('codex-cxchanmodels-host');
  const d = dirs(base);
  const extra = path.join(base, 'models.js');
  /* model/list as FAKE_MODELS says: "<id>:<name>[:default],...". */
  fs.writeFileSync(extra, `'use strict';
exports.handle = (method, params, fake) => {
  if (method !== 'model/list') return false;
  const data = String(process.env.FAKE_MODELS || '').split(',').filter(Boolean).map((s) => {
    const [id, name, mark] = s.split(':');
    return { id, model: id, displayName: name, isDefault: mark === 'default', hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'low',
      supportedReasoningEfforts: [{ reasoningEffort: 'low', description: '' }] };
  });
  fake.reply({ data, nextCursor: null });
  return true;
};
`);
  const channel = (name, models) => ({ name, program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_MODELS: models } });
  const hostLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {} });
  eq(await host.listen(), { listening: true }, 'a host with the Codex engine listens');
  const window = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
    engines: { codex: { channels: () => [channel('One', 'one-a:One A:default'), channel('Two', 'two-a:Two A,two-b:Two B:default')], storageDir: base, codexSettings: () => ({}) } } });
  try {
    const conv = await window.createSession(base, { engine: 'codex', channel: 'Two' });
    const ids = async () => (typeof conv.listModels === 'function' ? (await conv.listModels()).map((m) => m.id) : null);
    eq(await ids(), ['codex/two-a', 'codex/two-b'], 'through the host, a conversation of the second channel lists that channel\'s models');
    eq(await window.engine('codex').defaultChoice({ sessionId: conv.id }), { model: 'two-b', effort: 'low' }, 'and Codex\'s default there is that channel\'s');
    stopped.mark(d);
    await ids();
    eq(stopped.marked(d), true, 'the page lists them by itself: after the user stopped the host, the listing leaves the mark that keeps another host from starting');
    stopped.clear(d);
    conv.dispose();
    await wait(50);
  } finally {
    await window.dispose();
    await host.close({});
  }
};
