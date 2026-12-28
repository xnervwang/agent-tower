// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Temporary conversations, Codex's part (Agent Tower's docs/protocol.md, Temporary conversations). Agent Tower records
 * which conversations are temporary and asks for one to be deleted once it has been closed for its grace period; the
 * chat pages draw the hourglass. A temporary conversation is an ordinary Codex thread, which createSession starts with
 * `temporary` (src/engines/codex/index.js). Codex's ephemeral threads would not do: one is lost when its app-server
 * stops, and Codex can neither fork it into a thread it keeps nor delete it, so Keep could not keep one and a reload
 * would lose it. Keep is therefore Agent Tower's alone: it stops counting the conversation as temporary, and Codex keeps
 * it as it keeps any other.
 *
 * deleteTemporary(id) deletes one:
 *   refused   while this window has it or one of its sub-agents open, or another process has one of them loaded
 *             (index.js holderOf, and Codex's own refusal when another process holds the writer lock), or a sub-agent
 *             still runs once it was told to stop
 *   stopped   first, because deleting it ends everything it runs: each sub-agent Codex lists as running, as Codex's
 *             panel stops one (subagent-stop.js stopChild), and the commands it and its sub-agents left running
 *             (thread/backgroundTerminals/clean)
 *   deleted   its sub-agents' threads, in the reverse of the order Codex lists them, then its own; one Codex has no
 *             record of, deleted already or never kept, counts as deleted, as does an ephemeral one
 *   removed   for it and each sub-agent, the folder the work plan plugin keeps under $CODEX_HOME/scratch
 *             (shared/plugin/codex/plan_agent.py scratch_dir: scratch/<its working folder with every character other
 *             than a letter or digit replaced by "-">/<id>), under any parent, so that one that changed folder loses
 *             each; a symbolic link there is removed, not followed. And this engine's record of the ones started here
 *             and sent no message (src/engines/unsent-ids.js).
 *   left      its work plan files, which the chat pages keep in the folder they choose for Codex; its repository files
 *             and worktrees; with deleteTemporary(id, { keepScratch: true }) the scratch folders as well, which Agent
 *             Tower then removes itself (docs/protocol.md, Temporary conversations).
 * It resolves to { sessionId, outcome: 'done' | 'refused' | 'failed', reason, gone, children, removed } and never
 * rejects: `gone` says Codex had no record of the conversation itself, `children` lists its sub-agents' ids, for their
 * plan files to go with it, and `removed` the folders removed, relative to CODEX_HOME.
 */
const fs = require('fs');
const path = require('path');
const { isHeldError } = require('./holders');
const { stopChild } = require('./subagent-stop');
const { createUnsentIds } = require('../unsent-ids');

const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* What Codex answers to deleting a thread it has no record of, and an ephemeral one, which it keeps nowhere. */
const NO_RECORD = /no rollout found/i;
const NOT_PERSISTED = /not persisted/i;

/* The folders under `codexHome`/scratch named `id`, one level down, as paths relative to `codexHome`. */
function scratchFoldersOf(codexHome, id) {
  if (!codexHome || !THREAD_ID.test(String(id))) return [];
  const top = path.join(codexHome, 'scratch');
  let parents = [];
  try { parents = fs.readdirSync(top, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch (_) { return []; }
  return parents.map((p) => path.join('scratch', p, id)).filter((rel) => { try { fs.lstatSync(path.join(codexHome, rel)); return true; } catch (_) { return false; } });
}

function create(api) {
  const log = (line) => { try { api.log(line); } catch (_) { /* not logged */ } };
  const unsent = createUnsentIds({ dir: api.ctx && (api.ctx.dataDir || api.ctx.storageDir), log });
  const result = (sessionId, outcome, reason, more = {}) => ({ sessionId, outcome, reason, gone: false, children: [], removed: [], ...more });

  /* Why `x`, `who` of the conversation being deleted, cannot be deleted now, or ''. */
  function refusal(x, who, s) {
    if (api.open.has(x)) return `Not deleted: ${who} is open in this window. Close its tab first.`;
    const where = api.holderOf(x, s);
    return where ? `Not deleted: ${who} is open in ${where}. Close it there first.` : '';
  }

  /* thread/delete of `x`: 'done', 'gone' when Codex keeps no such thread, or throws. */
  async function remove(s, x) {
    try {
      await s.request('thread/delete', { threadId: x });
      return 'done';
    } catch (e) {
      const m = String((e && e.message) || e || '');
      if (NO_RECORD.test(m) || NOT_PERSISTED.test(m)) return 'gone';
      throw e;
    }
  }

  async function deleteTemporary(id, { keepScratch = false } = {}) {
    if (!THREAD_ID.test(id)) return result(id, 'refused', 'Not deleted: it is not a Codex conversation.');
    const s = await api.server();
    const own = refusal(id, 'it', s);
    if (own) return result(id, 'refused', own);
    const children = await api.subAgentsOf(s, id);
    for (const c of children) {
      const why = refusal(c, 'its sub-agent', s);
      if (why) return result(id, 'refused', why, { children });
    }
    /* holderOf() leaves out this window's own app-server, so a sub-agent still running there is checked here: the
       conversation is not deleted under it. */
    let threads = typeof api.subAgentThreadsOf === 'function' ? await api.subAgentThreadsOf(s, id) : [];
    if (threads.some((t) => t.running)) {
      for (const t of threads.filter((x) => x.running)) await stopChild(s, t.id, log);
      threads = await api.subAgentThreadsOf(s, id);
    }
    if (threads.some((t) => t.running)) return result(id, 'refused', 'Not deleted: its sub-agent is still running.', { children });
    for (const x of [...children, id]) {
      try { await s.request('thread/backgroundTerminals/clean', { threadId: x }); } catch (_) { /* not loaded, or nothing left running */ }
    }
    let gone = false;
    for (const x of [...children].reverse().concat(id)) {
      let r;
      try { r = await remove(s, x); } catch (e) {
        const who = x === id ? 'it' : 'its sub-agent';
        if (isHeldError(e)) return result(id, 'refused', `Not deleted: ${who} is open in another Codex process. Close it there first.`, { children });
        return result(id, 'failed', `Not deleted: Codex could not delete ${x === id ? 'it' : `its sub-agent ${x}`}: ${String((e && e.message) || e).slice(0, 300)}`, { children });
      }
      if (x === id) gone = r === 'gone';
    }
    const codexHome = api.codexHomeOf(s);
    const removed = [];
    for (const x of [id, ...children]) {
      for (const rel of keepScratch ? [] : scratchFoldersOf(codexHome, x)) {
        try { fs.rmSync(path.join(codexHome, rel), { recursive: true, force: true }); removed.push(rel); } catch (e) { log(`the scratch folder ${rel} of ${x} could not be removed: ${e.message}`); }
      }
      unsent.drop(x);
    }
    log(`deleted temporary conversation ${id}${gone ? ', which Codex no longer had,' : ''}${children.length ? ` with ${children.length} sub-agent${children.length === 1 ? '' : 's'}` : ''}`
      + ` and ${removed.length ? removed.join(', ') : 'no scratch folder'}`);
    api.fireSessions({});
    return result(id, 'done', '', { gone, children, removed });
  }

  return {
    engine: {
      canTemporary: () => true,
      deleteTemporary: (id, opts) => Promise.resolve().then(() => deleteTemporary(String(id || ''), opts && typeof opts === 'object' ? opts : {}))
        .catch((e) => result(String(id || ''), 'failed', `Not deleted: ${String((e && e.message) || e).slice(0, 300)}`)),
    },
  };
}

module.exports = { create, scratchFoldersOf };
