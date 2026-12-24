// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The OpenCode engine wraps chat/src/opencode/index.js, which drives OpenCode's server over ACP; the window tests put
 * the module named by AGENT_TOWER_CHAT_TEST_BACKEND in its place. ctx.opencode() gives the options that module starts
 * OpenCode with (its path, environment, permissions and folder); ctx.spawn, when there is one (the conversation
 * host's runners), starts `opencode acp`, and ctx.env is the environment it starts from. It reports `pending` when the
 * module says it does (REPORTS_PENDING).
 *
 * OpenCode's rewind (its session.revert) takes back the files and the conversation together, and its staging puts the
 * files back at once: rewindModes() is ['both'] where the module can rewind, and a staging says `restored`. A module
 * with a rewindModes() of its own (the window tests' stand-in, playing an engine with more choices) is taken at its
 * word, and its rewindStage() gets the mode.
 *
 * detachedEndNotices() says whether a conversation is told that a command it left running detached ended, as the
 * window's settings give it (ctx.opencodeSettings(), agentTower.chat.opencode.detachedEndNotices as the token mode
 * decides it); off when no window said. The conversation host reads it for the conversations no window shows
 * (src/agent-host/opencode-ends.js); a window tells those its pages show itself (chat/src/host/detached-ends.js).
 */

const { EngineError } = require('../contract');

function createEngine(ctx) {
  const mod = require(process.env.AGENT_TOWER_CHAT_TEST_BACKEND || '../../../chat/src/opencode');
  const factory = mod.createOpenCode || mod.createBackend || mod.create;
  if (typeof factory !== 'function') throw new Error('the OpenCode module exports no factory');
  const opts = typeof ctx.opencode === 'function' ? { ...ctx.opencode() } : {};
  if (typeof ctx.spawn === 'function') opts.spawn = ctx.spawn;
  if (ctx.env) opts.baseEnv = () => ctx.env;
  const oc = factory(opts);
  const engine = {};
  for (const k of Object.keys(oc)) {
    const v = oc[k];
    engine[k] = typeof v === 'function' ? v.bind(oc) : v;
  }
  return Object.assign(engine, {
    id: 'opencode',
    label: 'OpenCode',
    reportsPending: mod.REPORTS_PENDING === true,
    /* The messages a conversation holds back while a turn runs are kept here, not in OpenCode, so suspend() does not
       leave them to the next host (src/agent-host/host.js holdsHandover). */
    suspendDropsHeld: true,
    /* One OpenCode program runs every conversation of a host, and a host that runs one of its own cannot take another
       on (adopt()), so a host handing its conversations over one at a time does not hand an OpenCode one over with its
       program while the newer host runs OpenCode (src/agent-host/host.js leavesNow()). */
    sharedProgram: true,
    loginArgs: ['auth', 'login'],
    program: async () => {
      try { const found = await oc.detect(); return (found && found.path) || ''; } catch (_) { return ''; }
    },
    /* The router does not ask the fallback engine; every id the other engines do not own is OpenCode's. */
    owns: () => true,
    detachedEndNotices: () => {
      try { const s = typeof ctx.opencodeSettings === 'function' ? ctx.opencodeSettings() : null; return !!s && s.detachedEndNotices === true; } catch (_) { return false; }
    },
    session: typeof oc.session === 'function' ? (id, o) => oc.session(id, o) : (id, o) => oc.openSession(id, o),
  }, typeof oc.rewindStage === 'function' && typeof oc.rewindModes !== 'function' ? {
    rewindModes: () => (typeof oc.canRewind !== 'function' || oc.canRewind() === true ? ['both'] : []),
    rewindStage: async (id, messageId, opts) => {
      /* Without a mode it rewinds as OpenCode does; the other two OpenCode cannot do apart. */
      const mode = opts && opts.mode ? String(opts.mode) : 'both';
      if (mode !== 'both') throw new EngineError('unsupported', `OpenCode cannot rewind the ${mode === 'code' ? 'code' : 'conversation'} alone.`);
      const staged = await oc.rewindStage(id, messageId);
      return staged && typeof staged === 'object' ? { ...staged, restored: staged.tracked !== false } : staged;
    },
  } : {});
}

module.exports = { createEngine };
