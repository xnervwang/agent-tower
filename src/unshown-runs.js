// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversations the conversation host runs with no window showing them, for the notifications (src/attention.js).
 * A source lists the conversations this window has open, so one whose tab or sidebar was closed while the conversation
 * host goes on running it is in no source's list; the session list has its row, with what the conversation host says
 * it does (src/session-list.js). Such a row is added to its source's list while no window shows it and no other place
 * has it open (another window, a terminal and a command-line run each report it their own way):
 *
 *   - while it runs a turn, waits for an answer or runs background work;
 *   - after that, while its reply is unread, for UNREAD_MS after it was last seen running, so that the end of its turn
 *     is announced as the end of a turn in an open tab is.
 *
 * A row counts as having run with no other place when it was seen running here or with no place at all; one that ran
 * in a terminal or another window is left to that place. The Agent Tower background process (a place marked
 * `background`, as in a window that runs its conversations itself) reports nothing of its own, so a row only it has
 * counts as having no place.
 *
 * A row this window shows is its source's to report, except one whose tab does not run it, as a tab waiting for the
 * background process to let go of its conversation (chat/src/host/host-let-go.js): its source lists it not running,
 * or not at all, and while the row has it run there, wait or run background work, the row's account is taken, so that
 * what reads the windows' reports, as the Supervisor panel does, has it doing what it does there.
 *
 * A source can list such a conversation itself, as the Codex source lists one Codex counts active lately, with the
 * agent's own unread mark or none. Then the source's account stands, unless it lists the conversation stopped or not
 * running with nothing unseen: then the row's account above is taken, so that a turn whose end the source tells before
 * the session list does is still running until the row ends it, and its unread reply is announced as for any other.
 *
 *   createUnshown({ now }) -> { lists(lists, rows, labelOf) }
 *     `lists` as attention.publish() takes them, `rows` the session list's rows, `labelOf(sourceId)` the source's name
 *     for a source with no list yet; returns new lists with those rows added to their source's list, or, where the
 *     source lists that conversation stopped with nothing unseen, its entry with the row's account.
 */
const rules = require('./session-rules');

const UNREAD_MS = 10 * 60000;

function createUnshown({ now = Date.now } = {}) {
  /* key -> when the row was last seen running here or with no other place. */
  const ran = new Map();

  function conversationOf(r, unseen) {
    const c = { sessionId: String(r.sessionId), title: typeof r.title === 'string' ? r.title : '', cwd: typeof r.cwd === 'string' ? r.cwd : '',
      activity: rules.busy(r) ? (r.activity === 'waiting' ? 'waiting' : r.activity === 'background' ? 'background' : 'working') : 'stopped',
      unseen, running: true, lastActiveAt: Number(r.lastActiveAt) || 0 };
    if (c.activity === 'waiting' && r.waitingFor && typeof r.waitingFor === 'object') c.waitingFor = r.waitingFor;
    if (Number(r.lastReplyAt) > 0) c.lastReplyAt = Number(r.lastReplyAt);
    if (Number(r.lastUserAt) > 0) c.lastUserAt = Number(r.lastUserAt);
    if (r.lastTurnByUser === false) c.lastTurnByUser = false;
    if (r.lastTurnBySupervisor === true) c.lastTurnBySupervisor = true;
    return c;
  }

  function lists(given, rows, labelOf = (id) => id) {
    const t = now();
    const out = (Array.isArray(given) ? given : []).map((l) => Object.assign({}, l, { conversations: (l.conversations || []).slice() }));
    const listOf = (sourceId) => {
      let l = out.find((x) => x.sourceId === sourceId);
      if (!l) { l = { sourceId, label: labelOf(sourceId), conversations: [] }; out.push(l); }
      return l;
    };
    const seen = new Set();
    /* Whether `places` names one that reports the conversation its own way: anything but the background process. */
    const reported = (places) => Array.isArray(places) && places.some((p) => !p || p.background !== true);
    for (const r of Array.isArray(rows) ? rows : []) {
      if (!r || typeof r.key !== 'string' || typeof r.sourceId !== 'string' || !r.sessionId) continue;
      seen.add(r.key);
      if (reported(r.elsewhere) || r.hidden) { ran.delete(r.key); continue; }
      const busy = rules.busy(r);
      if (busy) ran.set(r.key, t);
      const unseen = rules.unread(r);
      if (r.here) {
        if (!busy || reported(r.alsoIn)) continue;
        const l = listOf(r.sourceId);
        const i = l.conversations.findIndex((c) => c && c.sessionId === r.sessionId);
        if (i < 0) l.conversations.push(conversationOf(r, unseen));
        else if (l.conversations[i].running === false) l.conversations[i] = Object.assign({}, l.conversations[i], conversationOf(r, unseen));
        continue;
      }
      if (!busy && !(unseen && ran.has(r.key) && t - ran.get(r.key) < UNREAD_MS)) { if (!unseen) ran.delete(r.key); continue; }
      const l = listOf(r.sourceId);
      const i = l.conversations.findIndex((c) => c && c.sessionId === r.sessionId);
      if (i < 0) { l.conversations.push(conversationOf(r, unseen)); continue; }
      /* One its source lists itself, stopped or not counted running, with the agent's own unread mark, which does not
         know of the reply (Codex's for one not open here): what the row says counts, the turn it still runs until the
         row has it end, and then the row's unread reply. */
      const c = l.conversations[i];
      if (c.unseen !== true && (c.activity === 'stopped' || c.running === false)) l.conversations[i] = Object.assign({}, c, conversationOf(r, unseen));
    }
    for (const k of [...ran.keys()]) if (!seen.has(k)) ran.delete(k);
    return out;
  }

  return { lists };
}

module.exports = { createUnshown, UNREAD_MS };
