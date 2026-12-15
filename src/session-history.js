// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the chat pages' history list (chat/media/history-list.js) shows: the conversations of this window's session list
 * (src/session-list.js) in one list, most recently active first. It keeps what the list shows under its All filter, and
 * so leaves out what the list hides (temporary conversations, and background ones while
 * agentTower.sessions.hideBackground is on). Archived conversations are left out too, as Codex's Recent chats leaves
 * them out, so that archiving one from the history takes it off the history; Recently closed only repeats rows of the
 * other sections. Background conversations, when shown, are listed on their own rather than under the one that started
 * them.
 *
 * Each row is the list's own row (rowView), as src/page/session-row.js draws it, with only the fields that drawing and
 * the history read, `wait`: what a conversation that waits for the user waits for, in the words of Codex's list, and
 * `createdAt`: when it was started, in epoch milliseconds, 0 when its agent does not say.
 */
const { logoUri } = require('./session-list-view');

/* Rows sent at most; the list may hold thousands. */
const MAX_ROWS = 2000;
/* What a waiting conversation waits for, by its waitingFor.kind (docs/protocol.md, Conversations). */
const WAIT_WORDS = Object.freeze({ permission: 'Needs approval', plan: 'Needs approval', question: 'Needs input', choice: 'Needs input',
  planQuestion: 'Needs input', heldMessage: 'Message to review' });
const KEEP = ['key', 's', 'id', 'title', 'time', 'dot', 'stripe', 'color', 'pinned', 'unread', 'steward', 'badges', 'worktree', 'processes',
  'elsewhere', 'away', 'runs', 'needs', 'here', 'hover'];

/* The words for what list row `raw` waits for, '' when it does not wait for the user. A question in its plan asked
   since the user's last message counts as one for the user. */
function waitOf(raw) {
  if (!raw) return '';
  if (raw.activity === 'waiting') return WAIT_WORDS[raw.waitingFor && raw.waitingFor.kind] || 'Needs you';
  return raw.asks ? 'Needs input' : '';
}

/*
 * The history of `list` (createSessionList's): { rows, total, running, waiting, sources: [{ id, label }], logos,
 * restricted }. `total` counts every conversation the history holds, `rows` the first MAX_ROWS of them; `running` and
 * `waiting` count those with a turn or background work running and those that wait for the user. `logos` maps each
 * source's id to its logo as data: URIs ({ light, dark }), or null.
 */
function historyOf(list) {
  const m = list.model();
  const raw = new Map(list.rows().map((r) => [r.key, r]));
  const found = [];
  const seen = new Set();
  for (const s of m.sections || []) {
    if (s.key === 'closed' || s.key === 'archived') continue;
    for (const v of s.rows || []) {
      if (!v || seen.has(v.key) || v.archived) continue;
      seen.add(v.key);
      const r = raw.get(v.key);
      found.push({ v, at: (r && r.lastActiveAt) || 0, created: (r && r.createdAt) || 0, wait: v.needs ? waitOf(r) : '' });
    }
  }
  found.sort((a, b) => b.at - a.at || String(a.v.title).localeCompare(String(b.v.title)));
  const rows = found.slice(0, MAX_ROWS).map(({ v, wait, created }) => {
    const row = { depth: 0, wait, chatOpen: !!(v.ctx && v.ctx.chatOpen), createdAt: created };
    for (const k of KEEP) if (v[k] !== undefined) row[k] = v[k];
    return row;
  });
  const logos = {};
  for (const s of m.sources || []) logos[s.id] = s.logo ? { light: logoUri(s.logo.light), dark: logoUri(s.logo.dark) } : null;
  return {
    rows, total: found.length,
    running: found.filter((x) => x.v.runs).length,
    waiting: found.filter((x) => x.v.needs).length,
    sources: (m.sources || []).map((s) => ({ id: s.id, label: s.label })),
    logos, restricted: !!m.restricted,
  };
}

module.exports = { historyOf, waitOf, MAX_ROWS, WAIT_WORDS };
