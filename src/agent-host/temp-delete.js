// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Deletes a temporary conversation in the conversation host, with or without a window: a scheduled task's temporary
 * conversation that no window has shown, whose countdown is the host's (schedule-temps.js). It does what a window's
 * source does once the session list asks it to delete a temporary conversation (docs/temporary-conversations.md, What
 * is deleted), with the host's own engines:
 *
 *   first     what the conversation registered as its own is read (src/resources.js plan), with the task's folder as the
 *             workspace, so that the folder and those above it are never removed;
 *   let go    the host stops its turn and the commands and sub-agents it left running, and closes it (host.js
 *             letGoToDelete, as before a window's engineCall deleteTemporary);
 *   deleted   by an engine that deletes temporary conversations itself (deleteTemporary: Claude Code's, which takes its
 *             plan files and scratch folder with it, and Codex's, whose plan files for it and each sub-agent go next,
 *             as chat/src/host/engine-source.js removeTemporary removes them), else by the engine's deleteSession
 *             (OpenCode's, which deletes its sub-agents' sessions too, and Antigravity's, with `agy conversations
 *             clean`, which deletes its subagents), its plan files and scratch folder and those of
 *             each sub-agent's session removed next (chat/src/workplan removePlan, removeScratch), as
 *             chat/src/host/temporary.js remover does; the sub-agents' sessions are the ones the engine names before
 *             the delete (subagentsOf: their parents from OpenCode's session list), as a window's are its records';
 *   last      the registered items resources.js ticks by default are removed, and the registration goes.
 *
 * Resolves to { outcome: 'done' | 'refused' | 'failed', reason }; never rejects. One the engine has no record of counts as
 * deleted, as for a window.
 *
 * No editor API here.
 */
const path = require('path');
const { sourceIdOf } = require('./alive');

/* What OpenCode says of a session it has no record of. */
const GONE = /not\s*found|no such session|does not exist|unknown session/i;

const said = (e) => String((e && e.message) || e || '').replace(/\s+/g, ' ').slice(0, 300);

/*
 * opts: engine, id, cwd (the task's folder), backend (the host's, backend.engine(id)), letGo(engine, id), planOf(engine,
 * id) (the path of its plan file, module-api.js planOf), resources (resources.js createResources(), null for none; by
 * default one made here), log.
 */
async function deleteTemporary({ engine, id, cwd = '', backend, letGo, planOf, resources, log } = {}) {
  const say = (l) => { try { if (log) log(l); } catch (_) { /* not logged */ } };
  let e = null;
  try { e = backend && typeof backend.engine === 'function' ? backend.engine(String(engine || '')) : null; } catch (_) { e = null; }
  if (!e) return { outcome: 'refused', reason: 'its agent is not loaded in the conversation host' };
  if (typeof e.deleteTemporary !== 'function' && typeof e.deleteSession !== 'function') return { outcome: 'refused', reason: 'its agent cannot delete a conversation' };
  const sourceId = sourceIdOf(String(engine || ''));
  let res = resources;
  if (res === undefined) { try { res = require('../resources').createResources({ say }); } catch (_) { res = null; } }
  let planned = [];
  if (res && sourceId) {
    try { planned = await res.plan([{ sourceId, sessionId: id, scratch: [] }], { workspace: cwd ? [cwd] : [] }); } catch (err) { say(`reading what ${engine}:${id} registered: ${said(err)}`); planned = []; }
  }
  try { if (typeof letGo === 'function') await letGo(engine, id); } catch (err) { say(`letting go of ${engine}:${id}: ${said(err)}`); }
  const dirOf = (x) => { try { const f = typeof planOf === 'function' ? planOf(engine, x) : ''; return f ? path.dirname(f) : ''; } catch (_) { return ''; } };
  const workplan = require('../../chat/src/workplan');
  if (typeof e.deleteTemporary === 'function') {
    let r = null;
    try { r = (await e.deleteTemporary(id)) || {}; } catch (err) { return { outcome: 'failed', reason: said(err) }; }
    if (r.outcome !== 'done') return { outcome: r.outcome === 'refused' ? 'refused' : 'failed', reason: String(r.reason || 'its agent did not delete it').slice(0, 300) };
    if (engine === 'codex') {
      for (const x of [id, ...(Array.isArray(r.children) ? r.children.map(String) : [])]) {
        const dir = dirOf(x);
        try { if (dir) workplan.removeThreadPlan(x, dir); } catch (err) { say(`the plan files of ${x}: ${said(err)}`); }
      }
    }
  } else {
    let subagents = [];
    if (typeof e.subagentsOf === 'function') {
      try { const r = await e.subagentsOf(id); subagents = Array.isArray(r) ? r.map(String).filter((x) => x && x !== id) : []; } catch (err) { say(`the sub-agents of ${engine}:${id}: ${said(err)}`); }
    }
    try { await e.deleteSession(id); } catch (err) { if (!GONE.test(said(err))) return { outcome: 'failed', reason: said(err) }; }
    for (const x of [id, ...subagents]) {
      const dir = dirOf(x);
      /* OpenCode's ses_ ids, or Antigravity's UUIDs, as Codex's threads are: each removes only names of its own shape. */
      try { if (dir) { workplan.removePlan(x, dir); workplan.removeThreadPlan(x, dir); } } catch (err) { say(`the plan files of ${x}: ${said(err)}`); }
      try { workplan.removeScratch(x); } catch (err) { say(`the scratch folder of ${x}: ${said(err)}`); }
    }
  }
  if (res && planned.length) {
    try {
      const kept = (await res.removeAll(res.checked(planned))).filter((x) => x && x.outcome === 'kept');
      for (const k of kept) say(`kept ${k.path} of ${engine}:${id}: ${k.reason}`);
      await res.forget(sourceId, id);
    } catch (err) { say(`removing what ${engine}:${id} registered: ${said(err)}`); }
  }
  return { outcome: 'done', reason: '' };
}

module.exports = { deleteTemporary };
