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
 * OpenCode's rewind (its session.revert) takes back the files and the conversation together, or with `files: false`
 * the conversation alone, as its own Revert and Revert (keep files) do: rewindModes() is ['both', 'conversation'] where
 * the module can rewind. A staging with the files puts them back at once, and only it lists them; so a staging of
 * 'both' stages with the files for the list, then again with files false, which puts back what the first put back,
 * and the files stay as they are while the user chooses. Committing 'both' stages with the files once more and then
 * commits; committing 'conversation' commits the staging with files false. A module with a rewindModes() of its own
 * (the window tests' stand-in, playing an engine with more choices) is taken at its word, and its rewindStage() gets
 * the mode.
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
  }, typeof oc.rewindStage === 'function' && typeof oc.rewindModes !== 'function' ? rewinds(oc) : {});
}

/* What OpenCode says where it keeps no snapshots of the folder, for the choice that is left. */
const NO_SNAPSHOTS = 'This folder is not a git repository, so OpenCode keeps no snapshots of its files.';

/* The rewind calls of module `oc` (see the top of this file). */
function rewinds(oc) {
  /* By conversation, the staging the user is choosing from: { messageId, modes, refile }, `refile` true where
     OpenCode's staging keeps the files and Code and conversation has to stage with them again. */
  const staged = new Map();
  return {
    rewindModes: () => (typeof oc.canRewind !== 'function' || oc.canRewind() === true ? ['both', 'conversation'] : []),
    rewindStage: async (id, messageId, opts) => {
      /* Without a mode it rewinds as OpenCode does; the code alone OpenCode cannot take back. */
      const mode = opts && opts.mode ? String(opts.mode) : 'both';
      if (mode === 'code') throw new EngineError('unsupported', 'OpenCode cannot rewind the code alone.');
      if (mode !== 'both' && mode !== 'conversation') throw new EngineError('badRequest', `Unknown rewind mode: ${mode}`);
      staged.delete(id);
      if (mode === 'conversation') {
        const kept = await oc.rewindStage(id, messageId, { files: false });
        staged.set(id, { messageId, modes: ['conversation'], refile: false });
        return { messageId: (kept && kept.messageId) || messageId, tracked: false, files: [], conversationOnly: true };
      }
      const listed = await oc.rewindStage(id, messageId);
      const files = listed && Array.isArray(listed.files) ? listed.files : [];
      const putBack = !!listed && listed.tracked !== false && files.length > 0;
      if (putBack) {
        try { await oc.rewindStage(id, messageId, { files: false }); } catch (e) {
          await Promise.resolve().then(() => oc.rewindClear(id)).catch(() => {});
          throw e;
        }
      }
      const modes = putBack ? ['both', 'conversation'] : ['conversation'];
      staged.set(id, { messageId, modes, refile: putBack });
      return { ...listed, restored: false, modes, ...(listed && listed.tracked === false ? { error: NO_SNAPSHOTS } : {}) };
    },
    rewindCommit: async (id, opts) => {
      const s = staged.get(id);
      if (!s) throw new EngineError('badRequest', 'No rewind of this conversation is staged.');
      const mode = opts && opts.mode ? String(opts.mode) : s.modes[0];
      if (!s.modes.includes(mode)) throw new EngineError('unsupported', mode === 'both' ? 'No edits can be undone from here.' : `This rewind was not staged for ${mode}.`);
      staged.delete(id);
      if (!(mode === 'both' && s.refile)) { await oc.rewindCommit(id); return undefined; }
      await oc.rewindStage(id, s.messageId);
      /* The files are back by now; a commit that fails puts them as they were again. */
      try { await oc.rewindCommit(id); } catch (e) {
        await Promise.resolve().then(() => oc.rewindClear(id)).catch(() => {});
        throw e;
      }
      return undefined;
    },
    rewindClear: async (id) => {
      staged.delete(id);
      await oc.rewindClear(id);
    },
  };
}

module.exports = { createEngine };
