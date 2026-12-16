// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversations of one agent that this window's entry lists (src/shared/window-entries.js), for the other windows
 * to see what this one has open: each one with a page here, and each one whose chat tab VS Code restored after a reload
 * and has not shown since. Such a tab has no page and its conversation is not open yet, but this window counts it as
 * shown, brings it to the front when asked to, and opens the conversation in it when it is clicked; a window that did
 * not see it would open the conversation a second time.
 *
 * A restored tab's agent is the one this window knows, else the one the record of its chat tabs kept
 * (src/host/tab-record.js). One whose agent neither knows is listed for every agent: an id goes with its agent's
 * conversations in the readers, so in the others it names nothing.
 *
 * shownSessions(engine, { open, tabs, engineOf }):
 *   engine     'opencode', 'claude' or 'codex'
 *   open       [{ id, engine }]: the conversations with a page here
 *   tabs       the session ids of this window's chat tabs that have no page of this extension host
 *   engineOf   id -> the conversation's agent, or '' when not known
 */
function shownSessions(engine, { open = [], tabs = [], engineOf = () => '' } = {}) {
  const out = [];
  const seen = new Set();
  const add = (id) => { if (typeof id === 'string' && id && !seen.has(id)) { seen.add(id); out.push(id); } };
  const paged = new Set();
  for (const o of Array.isArray(open) ? open : []) {
    if (!o || typeof o.id !== 'string' || !o.id) continue;
    paged.add(o.id);
    if (o.engine === engine) add(o.id);
  }
  for (const id of Array.isArray(tabs) ? tabs : []) {
    if (typeof id !== 'string' || !id || paged.has(id)) continue;
    let of = '';
    try { of = String(engineOf(id) || ''); } catch (_) { of = ''; }
    if (!of || of === engine) add(id);
  }
  return out;
}

module.exports = { shownSessions };
