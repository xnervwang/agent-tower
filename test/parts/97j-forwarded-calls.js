// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window's wrapper of a conversation (chat/src/host/model-choice.js) passes on every call and field an engine's
 * conversation names for the conversation host (its remoteCalls and remoteFields, src/engines/contract.js): the chat page
 * and the host parts beside it hold the wrapper, so a name it leaves out cannot be reached from the window. A Claude Code
 * conversation and a Codex one are made against stand-ins, and every name they list is looked for on the wrapper.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const { withModelChoice } = require(path.join(root, 'chat', 'src', 'host', 'model-choice.js'));
  const wrap = (c) => withModelChoice(c, { needsChoice: false, choose: async () => null, tell: () => {} });
  const missing = (c) => {
    const f = wrap(c);
    const names = [...(Array.isArray(c.remoteCalls) ? c.remoteCalls : []), ...(Array.isArray(c.remoteFields) ? c.remoteFields : [])];
    return { count: names.length, missing: names.filter((n) => typeof c[n] === 'function' && typeof f[n] !== 'function') };
  };

  /* Claude Code: a conversation the engine makes, whose program does not start before a message. */
  try {
    const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
    const config = tmp('fwd-claude-config');
    const store = tmp('fwd-claude-store');
    const work = tmp('fwd-claude-work');
    fs.writeFileSync(path.join(config, 'settings.json'), '{}');
    const spawn = () => { throw new Error('no program in this check'); };
    const engine = createEngine({ env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: config }, storageDir: store,
      channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }], log: () => {}, spawn });
    try {
      const c = await engine.createSession(work, {});
      const m = missing(c);
      eq([m.count > 20, m.missing], [true, []], "every call and field a Claude Code conversation names for the conversation host reaches the window's wrapper");
      const f = wrap(c);
      eq(['mcpStatus', 'hooksInfo', 'permissionRulesInfo', 'memoryInfo', 'memoryFolderToOpen'].map((n) => typeof f[n]), ['function', 'function', 'function', 'function', 'function'],
        "among them the dialogs' calls");
      c.dispose();
    } finally { if (typeof engine.dispose === 'function') await engine.dispose(); }
  } catch (e) { bad(`the Claude Code conversation threw: ${(e && e.stack) || e}`); }

  /* Codex: a conversation against the stand-in app-server. */
  try {
    const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
    const fake = path.join(root, 'test', 'fake-codex-app-server.js');
    const extra = path.join(root, 'test', 'fake-codex', 'conv.js');
    const state = path.join(tmp('fwd-codex-state'), 'state.json');
    fs.writeFileSync(state, '{}');
    const engine = createEngine({ home: tmp('fwd-codex-home'),
      channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CONV_STATE: state } }], env: process.env });
    try {
      const c = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const m = missing(c);
      eq([m.count > 10, m.missing], [true, []], "every call and field a Codex conversation names for the conversation host reaches the window's wrapper");
      c.dispose();
    } finally { await engine.dispose(); }
  } catch (e) { bad(`the Codex conversation threw: ${(e && e.stack) || e}`); }

  /* The engine calls of the Plugins dialog's Marketplaces tab, which a conversation may carry too, are passed on when it does. */
  const f = wrap({ on: () => () => {}, addMarketplace: async (o) => ['added', o.source], removeMarketplace: async (o) => ['removed', o.name] });
  eq([await f.addMarketplace({ source: 'a/b' }), await f.removeMarketplace({ name: 'b' }), typeof wrap({ on: () => () => {} }).addMarketplace],
    [['added', 'a/b'], ['removed', 'b'], 'undefined'], 'adding and removing a marketplace pass through when the conversation has them, and are absent otherwise');
};
