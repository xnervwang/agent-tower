// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Reading a conversation's history() without losing its events, for a chat page (chat/index.js) and for the
 * conversation host's records (src/agent-host/host.js). An engine can send events while history() reads: when Codex
 * opens a conversation again, it asks for its background terminals before reading its record, and a terminal that still
 * runs comes as an event before history() answers. So the listener goes on first, and what comes from then until
 * took() is given after the history, in the order it came.
 *
 * Some of those events may also be in the history. One that adds to what the conversation shows, such as a message or
 * a tool call, is left out when the history has one with the same id (contentKey), except a message taken up that the
 * history gave as still held. The others, such as background work, are given as they came: applying one twice changes
 * nothing.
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

async function historyFrom(conv) {
  const since = [];
  const off = subscribe(conv, (ev) => since.push(ev));
  let events;
  try { events = await conv.history(); } catch (e) { off(); throw e; }
  const list = Array.isArray(events) ? events : [];
  const had = new Set(list.map(contentKey).filter(Boolean));
  /* A message the history gives as still held (userMessage `held`) that the agent took up while history() read: the
     one taken comes after, not held, and goes on, or the page would keep the message waiting. */
  const held = new Set(list.filter((ev) => ev && ev.type === 'userMessage' && ev.held === true).map(contentKey).filter(Boolean));
  const kept = (ev) => {
    const k = contentKey(ev);
    return !had.has(k) || (held.has(k) && ev.type === 'userMessage' && ev.held !== true);
  };
  return { events: list, took: () => { off(); return since.splice(0).filter(kept); } };
}

module.exports = { subscribe, historyFrom, contentKey };
