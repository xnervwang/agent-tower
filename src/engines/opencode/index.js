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
 * the module can rewind. A staging with the files puts them back at once, so a staging of 'both', for the user to
 * choose from, stages nothing: it lists the files from what OpenCode recorded (the module's rewindFiles), without their
 * lines (`counted: false`). Only the commit stages, with the files for 'both' and with files false for
 * 'conversation', then commits; 'conversation' named when staging (Rewind session to here) is staged with files false
 * at once. A module without rewindFiles takes back both together, its staging putting the files back at once. A
 * module with a rewindModes() of its own (the window tests' stand-in, playing an engine with more choices) is taken at
 * its word, and its rewindStage() gets the mode.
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
  }, typeof oc.rewindStage === 'function' && typeof oc.rewindModes !== 'function' ? (typeof oc.rewindFiles === 'function' ? rewinds(oc) : together(oc)) : {});
}

/* What OpenCode says where it keeps no snapshots of the folder, for the choice that is left. */
const NO_SNAPSHOTS = 'This folder is not a git repository, so OpenCode keeps no snapshots of its files.';
const canRewind = (oc) => typeof oc.canRewind !== 'function' || oc.canRewind() === true;

/* The rewind calls of module `oc` (see the top of this file). */
function rewinds(oc) {
  /* By conversation, the rewind the user is choosing: { messageId, modes, inOpenCode }, `inOpenCode` true once OpenCode
     has a staging of it (Rewind session to here's, with files false), false while its files were only listed. */
  const staged = new Map();
  return {
    rewindModes: () => (canRewind(oc) ? ['both', 'conversation'] : []),
    rewindStage: async (id, messageId, opts) => {
      /* Without a mode it rewinds as OpenCode does; the code alone OpenCode cannot take back. */
      const mode = opts && opts.mode ? String(opts.mode) : 'both';
      if (mode === 'code') throw new EngineError('unsupported', 'OpenCode cannot rewind the code alone.');
      if (mode !== 'both' && mode !== 'conversation') throw new EngineError('badRequest', `Unknown rewind mode: ${mode}`);
      staged.delete(id);
      if (mode === 'conversation') {
        const kept = await oc.rewindStage(id, messageId, { files: false });
        staged.set(id, { messageId, modes: ['conversation'], inOpenCode: true });
        return { messageId: (kept && kept.messageId) || messageId, tracked: false, files: [], conversationOnly: true };
      }
      const listed = await oc.rewindFiles(id, messageId);
      const files = listed && Array.isArray(listed.files) ? listed.files : [];
      const tracked = !listed || listed.tracked !== false;
      const modes = tracked && files.length ? ['both', 'conversation'] : ['conversation'];
      staged.set(id, { messageId, modes, inOpenCode: false });
      return { messageId: (listed && listed.messageId) || messageId, tracked, counted: false, files, restored: false, modes, ...(tracked ? {} : { error: NO_SNAPSHOTS }) };
    },
    rewindCommit: async (id, opts) => {
      const s = staged.get(id);
      if (!s) throw new EngineError('badRequest', 'No rewind of this conversation is staged.');
      const mode = opts && opts.mode ? String(opts.mode) : s.modes[0];
      if (!s.modes.includes(mode)) throw new EngineError('unsupported', mode === 'both' ? 'No edits can be undone from here.' : `This rewind was not staged for ${mode}.`);
      staged.delete(id);
      if (mode === 'conversation') {
        if (!s.inOpenCode) await oc.rewindStage(id, s.messageId, { files: false });
        await oc.rewindCommit(id);
        return undefined;
      }
      await oc.rewindStage(id, s.messageId);
      /* The files are back by now; a commit that fails puts them as they were again. */
      try { await oc.rewindCommit(id); } catch (e) {
        await Promise.resolve().then(() => oc.rewindClear(id)).catch(() => {});
        throw e;
      }
      return undefined;
    },
    /* A rewind whose files were only listed has nothing in OpenCode to clear. */
    rewindClear: async (id) => {
      const s = staged.get(id);
      staged.delete(id);
      if (s && s.inOpenCode) await oc.rewindClear(id);
    },
  };
}

/* The rewind of a module that cannot list the files without staging them: both together, its staging putting the
   files back at once (`restored`), which the page confirms or cancels. */
function together(oc) {
  return {
    rewindModes: () => (canRewind(oc) ? ['both'] : []),
    rewindStage: async (id, messageId, opts) => {
      /* Without a mode it rewinds as OpenCode does; the other two such a module cannot do apart. */
      const mode = opts && opts.mode ? String(opts.mode) : 'both';
      if (mode !== 'both') throw new EngineError('unsupported', `OpenCode cannot rewind the ${mode === 'code' ? 'code' : 'conversation'} alone.`);
      const staged = await oc.rewindStage(id, messageId);
      return staged && typeof staged === 'object' ? { ...staged, restored: staged.tracked !== false } : staged;
    },
  };
}

module.exports = { createEngine };
