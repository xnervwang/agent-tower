// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation's sub-agents when the user stops it, stopped as Codex's panel stops them, and the end of one Codex
 * says nothing of.
 *
 * Codex does not stop a sub-agent when the turn that started it is interrupted, and an interrupted turn leaves the
 * commands it runs going as background terminals. Codex's panel stops each sub-agent of the stopped conversation that
 * is still active the way it stops a conversation with no turn of its own to interrupt: it stops every command the
 * sub-agent left running (thread/backgroundTerminals/clean), then interrupts the sub-agent's turn when that is in
 * progress. Interrupting the turn alone leaves the sub-agent's command running until it ends. stopChild() does both,
 * in that order; conversation.js's stopSubagents() calls it for each such sub-agent.
 *
 * Codex reports a sub-agent's start, and its finish even once the turn of the parent is over, as subAgentActivity
 * items of the parent's turns; a sub-agent whose turn is interrupted from outside, as the stop above interrupts it,
 * gets no item. So when a sub-agent's turn ends interrupted (turn/completed of its thread) while the conversation that
 * started it runs no turn and last said the sub-agent was running, its end is given here: a subagent event with the
 * status 'stopped' and `noLine: true`. Codex's page draws a line for each of those items and none for this end, so the
 * sub-agent's line in the conversation keeps its words (media/codex-timeline.js); what counts the sub-agent as work
 * still running (the session manager, the conversation host) takes it off.
 */

/* Stops sub-agent thread `child` on app-server handle `s`: the commands it left running, then its latest turn when
   that is in progress. Never rejects; what fails is logged. */
async function stopChild(s, child, log = () => {}) {
  try {
    await s.request('thread/backgroundTerminals/clean', { threadId: child });
  } catch (e) {
    log(`codex stop of sub-agent ${child}'s background terminals: ${e.message}`);
  }
  try {
    const r = await s.request('thread/turns/list', { threadId: child, limit: 1, itemsView: 'notLoaded' });
    const last = r && Array.isArray(r.data) ? r.data[0] : null;
    if (last && last.id && last.status === 'inProgress') await s.request('turn/interrupt', { threadId: child, turnId: String(last.id) });
  } catch (e) {
    log(`codex stop of sub-agent ${child}: ${e.message}`);
  }
}

function create() {
  /* Per open conversation: the conversation, and the sub-agents its last subagent event of each said are running, by
     thread id, with their titles. */
  const open = new Map();
  return {
    conversation(conv) {
      const kids = new Map();
      open.set(String(conv.id), { conv, kids });
      conv.on((ev) => {
        if (!ev || ev.type !== 'subagent' || !ev.childId || !ev.status) return;
        const child = String(ev.childId);
        if (ev.status === 'running') kids.set(child, String(ev.title || '') || kids.get(child) || '');
        else kids.delete(child);
      });
      return {};
    },
    onNotification(method, p) {
      if (method !== 'turn/completed' || !p || !p.turn || p.turn.status !== 'interrupted') return;
      const child = String(p.threadId || '');
      if (!child) return;
      for (const [id, { conv, kids }] of [...open]) {
        if (typeof conv._isDisposed === 'function' && conv._isDisposed()) { open.delete(id); continue; }
        if (!kids.has(child) || conv.turnRunning || typeof conv._emit !== 'function') continue;
        const title = kids.get(child);
        conv._emit({ type: 'subagent', childId: child, title: title || '', status: 'stopped', noLine: true });
      }
    },
    dispose() { open.clear(); },
  };
}

module.exports = { create, stopChild };
