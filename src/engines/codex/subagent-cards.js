// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a sub-agent's card adds to those of src/engines/codex/subagents.js, as Codex's background agents panel draws a
 * sub-agent's row: its role and the model it was spawned with, which the row's hover names ("Uses {model}"), and the
 * lines its latest turn added and removed, which the row shows on its right.
 *
 *   role          the sub-agent thread's agentRole, as Codex lists the sub-agents; left out for none or 'default'
 *   model         the model its parent asked for when it spawned it (the spawnAgent call's `model`), left out when the
 *                 call named none: heard as the parent's turn reports the call, and for a conversation opened again read
 *                 once from its latest turns (thread/turns/list)
 *   linesAdded, linesRemoved   the lines of its latest turn's diff (turn/diff/updated of its thread), counted as
 *                 Codex's panel counts a diff; given only when there are some. A turn of it that starts has none until
 *                 its diff comes, and a sub-agent whose turns this window did not hear has none, as that panel has
 *                 none for a sub-agent whose conversation it has not loaded.
 *
 * For subagents.js: noteListed(childId, thread) as it lists a sub-agent, ready(conv, childIds) before it draws the
 * cards, cardExtras(childId) for each card, and heardChild(method, p) whether a notification changed a card's lines.
 */

/* The latest turns of a conversation opened again read for the models its sub-agents were spawned with. */
const SCAN_TURNS = 10;
/* Sub-agents remembered at most. */
const KEPT = 500;

/*
 * The lines added and removed in `diff`, as Codex's panel counts them: in a git diff, the lines of each hunk, by the
 * hunk's own counts, so that a line that only looks like a file's header inside a hunk still counts; in a patch of
 * several mails, each mail by itself. Null when it adds and removes none.
 */
function diffStatsOf(diff) {
  const e = String(diff || '');
  let added = 0;
  let removed = 0;
  let inFile = false;
  let inHunk = false;
  let oldLeft = 0;
  let newLeft = 0;
  const firstHead = /^(?:diff --git|From [a-f0-9]+ .+)/gm;
  let git = (firstHead.exec(e) || [])[0] === 'diff --git';
  const fileHead = /---[ \t]+\S[^\n]*\n\+\+\+[ \t]+\S/y;
  for (let at = 0; at < e.length;) {
    const nl = e.indexOf('\n', at);
    const stop = nl === -1 ? e.length : nl;
    const line = e.slice(at, stop);
    fileHead.lastIndex = at;
    at = stop + 1;
    if (line.startsWith('From ') && /^From [a-f0-9]+ .+/.test(line)) {
      firstHead.lastIndex = at;
      git = (firstHead.exec(e) || [])[0] === 'diff --git';
      inFile = false;
      inHunk = false;
      continue;
    }
    const spent = oldLeft <= 0 && newLeft <= 0;
    if (line.startsWith('diff --git') || (!git && (!inHunk || spent) && fileHead.test(e))) {
      inFile = true;
      inHunk = false;
    } else if (inFile && line.startsWith('@@ ')) {
      const h = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line);
      inHunk = h != null;
      oldLeft = Number((h && h[1]) || 1);
      newLeft = Number((h && h[2]) || 1);
    } else if (inHunk) {
      if (spent && /^--[ \t\r]*$/.test(line)) inHunk = false;
      else if (line.startsWith('+')) { added++; newLeft--; }
      else if (line.startsWith('-')) { removed++; oldLeft--; }
      else if (line.startsWith(' ')) { oldLeft--; newLeft--; }
      else if (spent && !line.startsWith('\\')) inHunk = false;
    }
  }
  return added === 0 && removed === 0 ? null : { linesAdded: added, linesRemoved: removed };
}

/* A role as Codex's panel names it: null for none or the default one. */
function roleOf(r) {
  if (typeof r !== 'string') return null;
  const t = r.trim();
  return !t || t === 'default' ? null : t;
}

/* The sub-agents a spawnAgent call of `item` spawned, with the model it asked for: [[childId, model]]. */
function spawnedOf(item) {
  if (!item || item.type !== 'collabAgentToolCall' || item.tool !== 'spawnAgent') return [];
  const model = typeof item.model === 'string' && item.model.trim() ? item.model.trim() : null;
  const states = item.agentsStates && typeof item.agentsStates === 'object' ? Object.keys(item.agentsStates) : [];
  const ids = [...new Set([...(Array.isArray(item.receiverThreadIds) ? item.receiverThreadIds : []), ...states].map(String).filter(Boolean))];
  return model ? ids.map((c) => [c, model]) : [];
}

function create(api) {
  /* Per sub-agent: { role, model, turnId, diff, stats: { of, value } } (stats: the count of the diff `of`). */
  const cards = new Map();
  /* The conversations whose latest turns were read for their sub-agents' models. */
  const scanned = new Set();
  const cardOf = (id) => {
    const key = String(id);
    let c = cards.get(key);
    if (!c) {
      c = { role: null, model: null, turnId: '', diff: null, stats: null };
      cards.set(key, c);
      while (cards.size > KEPT) cards.delete(cards.keys().next().value);
    }
    return c;
  };
  const noteSpawn = (item) => { for (const [child, model] of spawnedOf(item)) cardOf(child).model = model; };

  return {
    noteListed(childId, t) {
      if (!childId) return;
      cardOf(childId).role = roleOf(t && t.agentRole);
    },
    /* Reads, once for conversation `conv`, the models of its sub-agents spawned in its latest turns, when one of
       `childIds` has none known. */
    async ready(conv, childIds) {
      const id = String((conv && conv.id) || '');
      if (!id || scanned.has(id) || !(childIds || []).some((c) => !(cards.get(String(c)) || {}).model)) return;
      const s = conv._server;
      if (!s || typeof s.request !== 'function') return;
      scanned.add(id);
      try {
        const r = await s.request('thread/turns/list', { threadId: id, limit: SCAN_TURNS, itemsView: 'full' });
        /* Oldest first, so that a later spawn of the same sub-agent names its model. */
        const turns = (r && Array.isArray(r.data) ? r.data : []).slice().reverse();
        for (const turn of turns) for (const item of (turn && Array.isArray(turn.items) ? turn.items : [])) noteSpawn(item);
      } catch (e) {
        api.log(`thread/turns/list of ${id} for its sub-agents' models: ${e.message}`);
      }
    },
    cardExtras(childId) {
      const c = cards.get(String(childId)) || { role: null, model: null, diff: null, stats: null };
      if (c.diff && (!c.stats || c.stats.of !== c.diff)) c.stats = { of: c.diff, value: diffStatsOf(c.diff) };
      const lines = c.diff && c.stats ? c.stats.value : null;
      return { ...(c.role ? { role: c.role } : {}), ...(c.model ? { model: c.model } : {}), ...(lines ? { linesAdded: lines.linesAdded, linesRemoved: lines.linesRemoved } : {}) };
    },
    /* Whether notification `method` of a sub-agent's thread changed the lines its card shows. */
    heardChild(method, p) {
      const c = p && cards.get(String(p.threadId || ''));
      return !!c && (method === 'turn/diff/updated' || method === 'turn/started');
    },
    onNotification(method, p) {
      if (!p || typeof p !== 'object') return;
      if ((method === 'item/started' || method === 'item/completed') && p.item) { noteSpawn(p.item); return; }
      const child = String(p.threadId || '');
      if (!child) return;
      if (method === 'turn/started' && cards.has(child)) {
        const c = cards.get(child);
        c.turnId = String((p.turn && p.turn.id) || '');
        c.diff = null;
        return;
      }
      if (method === 'turn/diff/updated' && cards.has(child)) {
        const c = cards.get(child);
        const turn = String(p.turnId || '');
        if (c.turnId && turn && turn !== c.turnId) return;
        if (turn) c.turnId = turn;
        c.diff = typeof p.diff === 'string' ? p.diff : null;
      }
    },
    dispose() { cards.clear(); scanned.clear(); },
  };
}

module.exports = { create, diffStatsOf, roleOf, spawnedOf, SCAN_TURNS };
