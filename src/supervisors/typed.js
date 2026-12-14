// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The texts Agent Tower typed into a conversation for someone else, as Claude Code Plus records them (its src/relay.js
 * noteTyped and typedForOthers): an answer from the Answer view, a message sent through deliver(), a supervisor's
 * message, a handoff. Such a text reaches the conversation as a message the user typed, so a request only the user may
 * make (src/supervisors/relay.js USER_ONLY) is refused when the latest message typed in the asking conversation is one of
 * these.
 *
 *   <dir>/typed/<hash>   when a text with that hash (table.js textHash) was typed, in ms; kept KEEP_MS
 *
 * noteTyped(dir, text, now) records one; typedForOthers(dir, text, now) says whether one was typed in the last KEEP_MS.
 * createLastTyped({ onEvent }) follows the events of the conversations a place runs (the conversation host's moduleApi
 * onEvent) for the latest message typed in each: { of(hostKey) -> { text, at } or null, arrivedAt(hostKey), dispose() }.
 * A synthetic message, a hook's, a notice and a message from another conversation (chat/src/notices.js notTyped) are not
 * typed. A supervisor's message counts as typed, as the engines count it, and arrivedAt() says when the latest one
 * reached the conversation, a moment after the relay handed it over.
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../files');
const { textHash } = require('./table');
const { notTyped } = require('../../chat/src/notices');
const { senderOf } = require('../supervisor-line');

const TYPED_DIR = 'typed';
const KEEP_MS = 24 * 3600000;
const PRUNE_MS = 3600000;
const MAX_KEPT = 1000;

let prunedAt = 0;
function noteTyped(dir, text, now = Date.now()) {
  const t = typeof text === 'string' ? text : '';
  if (!dir || !t.trim()) return false;
  const folder = path.join(dir, TYPED_DIR);
  try {
    fs.mkdirSync(folder, { recursive: true });
    writeAtomic(path.join(folder, textHash(t)), String(now) + '\n');
  } catch (_) { return false; }
  if (now - prunedAt > PRUNE_MS) {
    prunedAt = now;
    try {
      for (const n of fs.readdirSync(folder)) {
        const f = path.join(folder, n);
        try { if (now - fs.statSync(f).mtimeMs > KEEP_MS) fs.unlinkSync(f); } catch (_) { /* taken meanwhile */ }
      }
    } catch (_) { /* pruned next time */ }
  }
  return true;
}

function typedForOthers(dir, text, now = Date.now()) {
  const t = typeof text === 'string' ? text : '';
  if (!dir || !t.trim()) return false;
  let at = 0;
  try { at = Number(fs.readFileSync(path.join(dir, TYPED_DIR, textHash(t)), 'utf8')) || 0; } catch (_) { return false; }
  return now - at < KEEP_MS;
}

function createLastTyped({ onEvent } = {}) {
  const last = new Map();
  const arrived = new Map();
  const keep = (m, k, v) => { m.delete(k); m.set(k, v); if (m.size > MAX_KEPT) m.delete(m.keys().next().value); };
  let sub = null;
  try {
    sub = typeof onEvent === 'function' ? onEvent((x) => {
      const ev = x && x.ev;
      if (!ev || ev.type !== 'userMessage' || ev.synthetic === true || ev.hook === true || typeof x.key !== 'string') return;
      const text = typeof ev.text === 'string' ? ev.text : '';
      if (!text.trim() || notTyped(text)) return;
      const at = Number(ev.at) || Date.now();
      keep(last, x.key, { text, at });
      if (senderOf(text)) keep(arrived, x.key, at);
    }) : null;
  } catch (_) { sub = null; }
  return {
    of: (k) => last.get(String(k || '')) || null,
    /* When the latest message a supervisor sent (src/supervisor-line.js) reached conversation `k`, or 0. */
    arrivedAt: (k) => arrived.get(String(k || '')) || 0,
    dispose() { try { if (sub && typeof sub.dispose === 'function') sub.dispose(); } catch (_) { /* gone */ } sub = null; last.clear(); arrived.clear(); },
  };
}

module.exports = { noteTyped, typedForOthers, createLastTyped, TYPED_DIR, KEEP_MS };
