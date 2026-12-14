// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Reading a conversation's history() without losing its events, for a chat page (chat/index.js) and for the
 * conversation host's records (src/agent-host/host.js). An engine can send events while history() reads: Codex asks
 * for the background terminals of a conversation it opens again before it has read the conversation's record, and the
 * terminal that still runs comes as an event before history() answers. So the listener goes on first, and what comes
 * from then until took() is given after the history, in the order it came.
 *
 * An event that came while history() read may be in its answer too. One that adds to what the conversation shows (a
 * message, a tool call or its result, a turn's start or end, a request and its answer) is left out when the history has
 * one with the same id (contentKey). Events of state (background work, subagents, pending work, the queue, options) are
 * given as they came: taking one in twice leaves the same state.
 */
const { EventEmitter } = require('events');

/*
 * Subscribes to a conversation's AgentEvents whichever way it offers them: a vscode-style onEvent(fn), a Node
 * EventEmitter's on('event', fn), or on(fn). Returns a function that unsubscribes.
 */
function subscribe(conv, fn) {
  const undo = (d) => () => {
    try { if (typeof d === 'function') d(); else if (d && typeof d.dispose === 'function') d.dispose(); } catch (_) { /* gone */ }
  };
  if (conv && typeof conv.onEvent === 'function') return undo(conv.onEvent(fn));
  if (conv && typeof conv.on === 'function') {
    if (conv instanceof EventEmitter) {
      conv.on('event', fn);
      return () => { conv.removeListener('event', fn); };
    }
    return undo(conv.on(fn));
  }
  return () => {};
}

/* The id of an event that adds to what a conversation shows, '' for an event of state or one without an id. */
function contentKey(ev) {
  if (!ev || typeof ev !== 'object') return '';
  const t = ev.type;
  const k = (v) => (typeof v === 'string' && v ? `${t}:${v}` : '');
  if (t === 'toolCall' || t === 'toolResult') return k(ev.id);
  if (t === 'userMessage') return k(ev.messageId);
  if (t === 'turnStart' || t === 'turnEnd') return k(ev.turnId);
  if (t === 'permission' || t === 'permissionSettled' || t === 'question' || t === 'questionSettled') return k(ev.requestId);
  return '';
}

/*
 * A conversation's history() and its events from before history() was asked until took() is called: took() gives
 * them, less the ones the history has already (contentKey), and stops listening. A history() that fails stops it too.
 */
async function historyFrom(conv) {
  const since = [];
  const off = subscribe(conv, (ev) => since.push(ev));
  let events;
  try { events = await conv.history(); } catch (e) { off(); throw e; }
  const list = Array.isArray(events) ? events : [];
  const had = new Set(list.map(contentKey).filter(Boolean));
  return { events: list, took: () => { off(); return since.splice(0).filter((ev) => !had.has(contentKey(ev))); } };
}

module.exports = { subscribe, historyFrom, contentKey };
