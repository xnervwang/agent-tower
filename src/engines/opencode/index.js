// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The OpenCode engine wraps chat/src/opencode/index.js, which drives OpenCode's server over ACP; the window tests put
 * the module named by AGENT_PLUS_CHAT_TEST_BACKEND in its place. ctx.opencode() gives the options that module starts
 * OpenCode with (its path, environment, permissions and folder).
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
    /* The router does not ask the fallback engine; every id the other engines do not own is OpenCode's. */
    owns: () => true,
    session: typeof oc.session === 'function' ? (id, o) => oc.session(id, o) : (id, o) => oc.openSession(id, o),
  });
}

module.exports = { createEngine };
