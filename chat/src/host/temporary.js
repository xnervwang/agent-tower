// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Temporary conversations, as Agent Tower's docs/protocol.md describes them. Agent Tower records which conversations
 * are temporary, leaves them out of its session list, and asks this extension to delete one once it has been closed for
 * its grace period.
 *
 *   mark      an hourglass before the tab title while the conversation is temporary. It is drawn, never stored: a title
 *             typed in the rename box or set by the conversation loses it, as it loses the marks of
 *             src/shared/title-marks.js.
 *   pending   a conversation this window started as temporary is marked at once, before Agent Tower registers it
 *             from the create action's answer. If Agent Tower has not registered it CONFIRM_MS after that answer (it gave
 *             up waiting, say), this window registers it with addTemporary, and the mark goes when that is refused.
 *   deleting  OpenCode's session, which takes its subagents' sessions with it, and the files this extension keeps by
 *             session id for it and each subagent (remover, below).
 *   sources   one record for each source: OpenCode's conversations under this window's own source id, Claude Code's
 *             and Codex's under the ids of their sources (createTemporaries).
 */
const fs = require('fs');
const path = require('path');

const CONFIRM_MS = 5000;
const MEMBERS = ['isTemporary', 'temporaryIds', 'onDidChangeTemporary', 'addTemporary'];

/* The session ids of `id`'s subagents and theirs, from OpenCode's records ({ id, parentId }). */
function descendants(records, id) {
  const out = [];
  const seen = new Set([id]);
  for (let i = -1; i < out.length; i++) {
    const parent = i < 0 ? id : out[i];
    for (const r of Array.isArray(records) ? records : []) {
      if (r && r.parentId === parent && !seen.has(r.id)) { seen.add(r.id); out.push(r.id); }
    }
  }
  return out;
}

/*
 * Which of this source's conversations are temporary, for its tabs and its session actions.
 *
 *   sourceId          this source's id with Agent Tower
 *   log(line)         optional
 *   confirmMs         optional: how long Agent Tower has to register it before this window does (CONFIRM_MS)
 *   setTimeout, clearTimeout   optional
 */
function createTemporary({ sourceId, log, confirmMs = CONFIRM_MS, setTimeout: later = setTimeout, clearTimeout: cancel = clearTimeout } = {}) {
  const say = (line) => { try { if (log) log(line); } catch (_) { /* not logged */ } };
  let core = null, sub = null;
  /* Session ids started here as temporary that Agent Tower has not registered yet, each with its registration timer
     or null. */
  const pending = new Map();
  const listeners = new Set();
  const fire = () => { for (const fn of [...listeners]) { try { fn(); } catch (_) { /* the others still run */ } } };
  const registered = (id) => { try { return !!core && core.isTemporary(sourceId, id) === true; } catch (_) { return false; } };
  /* Drops the pending ones Agent Tower has registered now. */
  function settle() {
    for (const [id, t] of [...pending]) if (registered(id)) { if (t) cancel(t); pending.delete(id); }
  }
  function supported() {
    if (!core) return false;
    let features;
    try { features = core.features; } catch (_) { return false; }
    return Array.isArray(features) && features.includes('temporary') && MEMBERS.every((k) => typeof core[k] === 'function');
  }
  async function confirm(id) {
    if (!pending.has(id)) return;
    pending.set(id, null);
    if (registered(id)) { pending.delete(id); fire(); return; }
    let r = null;
    if (supported()) { try { r = await core.addTemporary(sourceId, id, { by: 'source' }); } catch (e) { r = { ok: false, reason: String((e && e.message) || e) }; } }
    pending.delete(id);
    if (r && r.ok === true) say(`registered ${id} with Agent Tower as temporary`);
    else say(`Agent Tower did not register ${id} as temporary: ${(r && r.reason) || 'it does not keep temporary conversations'}`);
    fire();
  }
  return {
    sourceId,
    supported,
    /* `c` is Agent Tower's interface, or null. Returns supported(). */
    attach(c) {
      if (sub) { try { sub.dispose(); } catch (_) { /* gone */ } sub = null; }
      core = c || null;
      if (supported()) {
        try { sub = core.onDidChangeTemporary((e) => { if (!e || e.sourceId === sourceId) { settle(); fire(); } }); } catch (_) { sub = null; }
      }
      settle();
      fire();
      return supported();
    },
    registered: (id) => supported() && registered(id),
    /* Whether its tab carries the hourglass: Agent Tower has registered it as temporary, or this window started it as
       temporary and Agent Tower has not answered yet. */
    is: (id) => typeof id === 'string' && !!id && (pending.has(id) || (supported() && registered(id))),
    starting(id) {
      if (typeof id !== 'string' || !id || pending.has(id)) return;
      pending.set(id, null);
      fire();
    },
    answered(id) {
      if (typeof id !== 'string' || !id) return;
      if (registered(id)) { if (pending.has(id)) { const t = pending.get(id); if (t) cancel(t); pending.delete(id); fire(); } return; }
      const was = pending.get(id);
      if (was) cancel(was);
      const t = later(() => { confirm(id).catch((e) => say(`registering ${id} as temporary failed: ${(e && e.message) || e}`)); }, confirmMs);
      if (t && typeof t.unref === 'function') t.unref();
      const fresh = !pending.has(id);
      pending.set(id, t);
      if (fresh) fire();
    },
    /* Registers a conversation that this window, not Agent Tower's create, started as temporary (from one of its New
       Conversation entries while the session list's hourglass is on): it is marked at once and registered with Agent
       Tower now rather than CONFIRM_MS later. */
    register(id) {
      if (typeof id !== 'string' || !id) return Promise.resolve();
      const was = pending.get(id);
      if (was) cancel(was);
      const fresh = !pending.has(id);
      pending.set(id, null);
      if (fresh) fire();
      return confirm(id).catch((e) => say(`registering ${id} as temporary failed: ${(e && e.message) || e}`));
    },
    /* fn() when is() may answer differently for some conversation. */
    onDidChange(fn) {
      listeners.add(fn);
      return { dispose: () => { listeners.delete(fn); } };
    },
    dispose() {
      if (sub) { try { sub.dispose(); } catch (_) { /* gone */ } sub = null; }
      for (const t of pending.values()) if (t) cancel(t);
      pending.clear();
      listeners.clear();
      core = null;
    },
  };
}

/*
 * One createTemporary for each Agent Tower source the conversations of these pages belong to, picked by the
 * conversation's engine: Agent Tower records a temporary conversation under the source that listed it.
 *
 *   sources       { engine: sourceId }, `fallback` among them
 *   engineOf(id)  the conversation's engine, or '' when not known yet
 *   fallback      the engine of a conversation engineOf does not know ('opencode')
 *   log, confirmMs, setTimeout, clearTimeout   passed to each createTemporary
 *
 * of(engine) is that engine's record (the fallback's for an engine not in `sources`). is(id) asks every record, so a
 * restored tab whose engine is not known yet still gets its hourglass: the ids of different engines never collide.
 */
function createTemporaries({ sources = {}, engineOf = () => '', fallback = 'opencode', ...opts } = {}) {
  const each = new Map(Object.entries(sources).map(([engine, sourceId]) => [engine, createTemporary({ ...opts, sourceId })]));
  if (!each.has(fallback)) throw new Error(`no source is given for ${fallback}`);
  const of = (engine) => each.get(engine) || each.get(fallback);
  const engineFor = (id) => { try { return String(engineOf(id) || '') || fallback; } catch (_) { return fallback; } };
  return {
    of,
    /* The record of the conversation's engine. */
    forId: (id) => of(engineFor(id)),
    is: (id) => [...each.values()].some((t) => t.is(id)),
    onDidChange(fn) {
      const subs = [...each.values()].map((t) => t.onDidChange(fn));
      return { dispose: () => { for (const s of subs) s.dispose(); } };
    },
    dispose() { for (const t of each.values()) t.dispose(); },
  };
}

/*
 * Deletes a temporary conversation for session-source's removeTemporary(id, { children, gone, keepScratch }): first
 * OpenCode's session, unless `gone` (OpenCode no longer has it). Then, for it and each of `children`, the plan with the
 * files beside it, the scratch folder unless `keepScratch` (Agent Tower removes it then) and a lock no live process
 * holds; last, forget(id). Resolves to the names removed, for the log.
 *
 *   deleteSession(id)   Promise: OpenCode's delete
 *   removePlan(id)      the names removed (src/workplan removePlan)
 *   removeScratch(id)   whether there was a folder to remove (src/workplan removeScratch)
 *   lockFile(id)        optional: the lock's path (src/host/locks.js file)
 *   held(id)            optional: whether a live process, this one included, holds that lock
 *   forget(id)          optional: drops what this window keeps for it in memory
 */
function remover({ deleteSession, removePlan, removeScratch, lockFile, held, forget, log }) {
  const say = (line) => { try { if (log) log(line); } catch (_) { /* not logged */ } };
  return async (id, { children = [], gone = false, keepScratch = false } = {}) => {
    if (!gone) await deleteSession(id);
    const removed = [];
    for (const s of [id, ...children]) {
      for (const n of removePlan(s) || []) removed.push(n);
      try { if (!keepScratch && removeScratch(s)) removed.push(path.join('scratch', s)); } catch (e) { say(`could not delete the scratch folder of ${s}: ${e.message}`); }
      if (lockFile && !(held && held(s))) {
        const f = lockFile(s);
        try { fs.unlinkSync(f); removed.push(path.join('locks', path.basename(f))); } catch (_) { /* none left */ }
      }
    }
    try { if (forget) forget(id); } catch (e) { say(`forgetting ${id} failed: ${e.message}`); }
    say(`deleted temporary conversation ${id}${gone ? ', which OpenCode no longer had,' : ''} and ${removed.length ? removed.join(', ') : 'no files of its own'}`);
    return removed;
  };
}

module.exports = { createTemporary, createTemporaries, remover, descendants, CONFIRM_MS };
