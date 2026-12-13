// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The OpenCode engine (src/engines/contract.js): OpenCode's server over ACP, as chat/src/opencode/index.js drives it,
 * or the module AGENT_PLUS_CHAT_TEST_BACKEND names in the window tests. ctx.opencode() gives the options that module
 * starts OpenCode with (its path, environment, permissions and folder). Besides the engine's calls it keeps what only
 * OpenCode has: bedrockStatus, detect, restart, info, mcpList, dataPaths, credentials, refreshModels and the rest.
 */

function createEngine(ctx) {
  const mod = require(process.env.AGENT_PLUS_CHAT_TEST_BACKEND || '../../../chat/src/opencode');
  const factory = mod.createOpenCode || mod.createBackend || mod.create;
  if (typeof factory !== 'function') throw new Error('the OpenCode module exports no factory');
  const oc = factory(typeof ctx.opencode === 'function' ? ctx.opencode() : {});
  const engine = {};
  for (const k of Object.keys(oc)) {
    const v = oc[k];
    engine[k] = typeof v === 'function' ? v.bind(oc) : v;
  }
  return Object.assign(engine, {
    id: 'opencode',
    label: 'OpenCode',
    loginArgs: ['auth', 'login'],
    program: async () => {
      try { const found = await oc.detect(); return (found && found.path) || ''; } catch (_) { return ''; }
    },
    /* The router asks the other engines first; an id none of them owns is OpenCode's. */
    owns: () => true,
    session: typeof oc.session === 'function' ? (id, o) => oc.session(id, o) : (id, o) => oc.openSession(id, o),
  });
}

module.exports = { createEngine };
