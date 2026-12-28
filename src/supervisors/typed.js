// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The texts Agent Tower typed into a conversation for someone else: an answer from the Answer view, a message sent
 * through deliver(), a supervisor's message, a handoff. Such a text reaches the conversation as a message the user
 * typed, so a request only the user may make (src/supervisors/relay.js USER_ONLY) is refused when the latest message
 * typed in the asking conversation is one of these.
 *
 *   <dir>/typed/<hash>   when a text with that hash (table.js textHash) was typed, in ms; kept KEEP_MS
 *   <dir>/arrived/<hash> when a supervisor's latest message reached the conversation with that key, in ms, alone on its
 *                        line; kept KEEP_MS
 *   <dir>/arrived-from/<hash>  that time again and, on the next line, that supervisor's key; kept KEEP_MS
 *   <dir>/messaged-from/<hash> { <key>: at }, when each of the conversations that last sent the conversation with that
 *                        key a message through Agent Tower or with Claude Code's SendMessage did so (messageSender()),
 *                        the MAX_SENDERS latest; kept KEEP_MS
 *
 * Windows of every build read and write these. The earliest read an arrived file as one number, so it holds the time
 * alone; the supervisor's key, which they do not know of, is in the file beside it, which counts only while its time is
 * the arrived file's. An arrived file with the key on its second line, as builds between them wrote it, is still read.
 *
 * noteTyped(dir, text, now) records one; typedForOthers(dir, text, now) says whether one was typed in the last KEEP_MS.
 * createLastTyped({ onEvent, dir }) follows the events of the conversations a place runs (the conversation host's
 * moduleApi onEvent, a window's src/supervisors/window-events.js) for the messages each one gets:
 *   of(k)              { text, at } of the latest message typed there, or null
 *   latest(k, before)  { at, why } of the latest message there at or before `before`, of any kind: `why` '' for a typed
 *                      one, else why it does not count as typed; null for none
 *   typedAt(k, at)     { text, at } of a message typed there in the same second as `at`, give or take SAID_SLACK_MS (the
 *                      time steward-peek.py --said prints, from the transcript), or null
 *   knows(k, at)       whether it has followed the conversation since before `at`, so that typedAt() can tell
 *   arrivedAt(k)       when the latest message a supervisor sent reached it, or 0
 *   arrivedFrom(k)     { s, at }: the supervisor that sent that message and the same time, with `messages`, { <key>: at },
 *                      when the conversations that sent it a message through Agent Tower or with SendMessage last did
 *                      so, while there are any; { s: '', at: 0, messages } when no supervisor's message is known; or null
 * A synthetic message, a hook's, a notice and a message from another conversation (chat/src/notices.js notTyped) are not
 * typed. A supervisor's message counts as typed, as the engines count it, and arrivedAt() says when the latest one
 * reached the conversation, a moment after the relay handed it over. With `dir`, that moment is also written to
 * <dir>/arrived/<hash of k>, so that a window learns it of a conversation another window shows. A message another
 * conversation sent still does not count as typed; `messages` only tells the notices which conversation's message
 * started a turn, as a supervisor may ask a conversation it leads something that way (service.js started), and with
 * `dir` it is written to <dir>/messaged-from/<hash of k> too.
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../files');
const { textHash } = require('./table');
const { isNotice } = require('../../chat/src/notices');
const { isMessage, messageFrom } = require('../../chat/src/shared/message-line');
const { senderOf } = require('../supervisor-line');
const keys = require('./keys');

const TYPED_DIR = 'typed';
const ARRIVED_DIR = 'arrived';
const ARRIVED_FROM_DIR = 'arrived-from';
const MESSAGED_DIR = 'messaged-from';
const KEEP_MS = 24 * 3600000;
/* How many senders of messages through Agent Tower or SendMessage a conversation's record keeps, the latest first. */
const MAX_SENDERS = 20;
const MESSAGE_WHY = 'it is a message from another conversation through Agent Tower';
/* How many of the messages typed in a conversation are kept for typedAt(), and how far from the second it names one
   may be: the engine stamps a message when it is sent, the transcript a moment later. */
const RECENT = 20;
const SAID_SLACK_MS = 2000;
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
    for (const each of [folder, path.join(dir, ARRIVED_DIR), path.join(dir, ARRIVED_FROM_DIR), path.join(dir, MESSAGED_DIR)]) {
      try {
        for (const n of fs.readdirSync(each)) {
          const f = path.join(each, n);
          try { if (now - fs.statSync(f).mtimeMs > KEEP_MS) fs.unlinkSync(f); } catch (_) { /* taken meanwhile */ }
        }
      } catch (_) { /* pruned next time */ }
    }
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

/* Why a message that reached a conversation does not count as typed by the user there; '' when it does. */
function whyNotTyped(ev, text) {
  if (ev.synthetic === true) {
    if (ev.origin === 'scheduled') return 'it is a scheduled prompt';
    if (ev.origin === 'peer') return 'it is a message from another session';
    if (ev.origin === 'subagent-report') return 'it is a subagent\'s report';
    return 'it is a task notification';
  }
  if (ev.hook === true) return 'it is a hook\'s output';
  const t = text.replace(/^\s+/, '');
  if (t.startsWith('Handoff from ')) return 'it is a handoff from a managed conversation';
  if (isNotice(t)) return 'it is a supervisor notice';
  if (isMessage(t)) return MESSAGE_WHY;
  return '';
}

/*
 * The conversation that sent message `ev` (its text `text`, `why` as whyNotTyped() gives it) through Agent Tower or
 * with Claude Code's SendMessage, keyed as the supervisors' table keys it; '' for any other message, or when the sender
 * is not named. A message through Agent Tower is typed into the conversation under its first line (src/messages.js),
 * which names the sender; one sent with SendMessage counts only with `fromSession`, the session id that Claude Code's
 * record of the sending process gives (src/engines/claude/mapper.js peerSession), and not by the name it was sent
 * under (`from`), which any conversation may take.
 */
function messageSender(ev, text, why) {
  if (why === MESSAGE_WHY) {
    const m = messageFrom(text.replace(/^\s+/, ''));
    return m ? keys.managedId(m.key) : '';
  }
  if (ev.synthetic === true && ev.origin === 'peer' && typeof ev.fromSession === 'string') return keys.managedId(ev.fromSession);
  return '';
}

/* `by`, { <key>: at }, with only well-formed keys and times of the last KEEP_MS, the MAX_SENDERS latest. */
function sendersIn(by) {
  const now = Date.now();
  const list = Object.entries(by && typeof by === 'object' && !Array.isArray(by) ? by : {})
    .map(([k, at]) => [k, Number(at) || 0])
    .filter(([k, at]) => keys.managedId(k) === k && at > 0 && now - at < KEEP_MS)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_SENDERS);
  return Object.fromEntries(list);
}

/* The later time of each sender in `a` and `b`. */
function laterOf(a, b) {
  const out = Object.assign({}, a);
  for (const [k, at] of Object.entries(b || {})) if (!(out[k] >= at)) out[k] = at;
  return sendersIn(out);
}

function createLastTyped({ onEvent, dir = '' } = {}) {
  const last = new Map();
  const all = new Map();
  const recent = new Map();
  const since = new Map();
  const arrived = new Map(), arrivedBy = new Map();
  /* Each conversation's senders of messages through Agent Tower or SendMessage, { <key>: at }. */
  const messaged = new Map();
  const keep = (m, k, v) => { m.delete(k); m.set(k, v); if (m.size > MAX_KEPT) m.delete(m.keys().next().value); };
  const fileOf = (k) => path.join(dir, ARRIVED_DIR, textHash(String(k)));
  const fromFileOf = (k) => path.join(dir, ARRIVED_FROM_DIR, textHash(String(k)));
  const messagedFileOf = (k) => path.join(dir, MESSAGED_DIR, textHash(String(k)));
  const readMessaged = (k) => {
    if (!dir) return {};
    try { return sendersIn(JSON.parse(fs.readFileSync(messagedFileOf(k), 'utf8'))); } catch (_) { return {}; }
  };
  /* What the file holds and `by`, the later time of each sender winning, as another place may have written it. */
  const writeMessaged = (k, by) => {
    try {
      fs.mkdirSync(path.join(dir, MESSAGED_DIR), { recursive: true });
      writeAtomic(messagedFileOf(k), JSON.stringify(laterOf(readMessaged(k), by)) + '\n');
    } catch (_) { /* this place's own record still holds it */ }
  };
  /* The file with the key first and the arrived file last, so that a reader that finds the new time finds its key. */
  const write = (k, at, s) => {
    try {
      fs.mkdirSync(path.join(dir, ARRIVED_FROM_DIR), { recursive: true });
      writeAtomic(fromFileOf(k), `${at}\n${s}\n`);
      fs.mkdirSync(path.join(dir, ARRIVED_DIR), { recursive: true });
      writeAtomic(fileOf(k), `${at}\n`);
    } catch (_) { /* this window's own record still holds it */ }
  };
  let sub = null;
  try {
    sub = typeof onEvent === 'function' ? onEvent((x) => {
      const ev = x && x.ev;
      /* A message held behind the running turn reaches the conversation once a turn takes it up. */
      if (!ev || ev.type !== 'userMessage' || ev.held === true || typeof x.key !== 'string') return;
      const text = typeof ev.text === 'string' ? ev.text : '';
      if (!text.trim()) return;
      const at = Number(ev.at) || Date.now();
      const why = whyNotTyped(ev, text);
      if (!since.has(x.key)) keep(since, x.key, at);
      keep(all, x.key, (all.get(x.key) || []).concat({ at, why }).slice(-RECENT));
      const by = messageSender(ev, text, why);
      if (by) {
        keep(messaged, x.key, laterOf(messaged.get(x.key), { [by]: at }));
        if (dir) writeMessaged(x.key, { [by]: at });
      }
      if (why) return;
      keep(last, x.key, { text, at });
      keep(recent, x.key, (recent.get(x.key) || []).concat({ text, at }).slice(-RECENT));
      const from = senderOf(text);
      if (from) {
        keep(arrived, x.key, at);
        keep(arrivedBy, x.key, from.key);
        if (dir) write(x.key, at, from.key);
      }
    }) : null;
  } catch (_) { sub = null; }
  /* { at, s } of the files of conversation `k`; `s` '' when no supervisor's key goes with that time. */
  const recordOf = (k) => {
    if (!dir) return { at: 0, s: '' };
    try {
      const [a, b] = fs.readFileSync(fileOf(k), 'utf8').split('\n');
      const at = Number(a) || 0;
      if (!(Date.now() - at < KEEP_MS)) return { at: 0, s: '' };
      let s = String(b || '').trim();
      if (!s) {
        try { const [fa, fb] = fs.readFileSync(fromFileOf(k), 'utf8').split('\n'); if (Number(fa) === at) s = String(fb || '').trim(); } catch (_) { /* none */ }
      }
      return { at, s };
    } catch (_) { return { at: 0, s: '' }; }
  };
  const fromFile = (k) => recordOf(k).at;
  const second = (t) => Math.floor(Number(t) / 1000) * 1000;
  return {
    of: (k) => last.get(String(k || '')) || null,
    /* The latest message there at or before time `before`, of any kind. */
    latest: (k, before = Infinity) => {
      const list = all.get(String(k || '')) || [];
      for (let i = list.length - 1; i >= 0; i--) if (list[i].at <= before) return list[i];
      return null;
    },
    typedAt: (k, at) => {
      const want = Number(at) || 0;
      const key = String(k || '');
      if (!want) return null;
      const list = recent.get(key) || [];
      for (let i = list.length - 1; i >= 0; i--) if (Math.abs(second(list[i].at) - second(want)) <= SAID_SLACK_MS) return list[i];
      return null;
    },
    /* Whether this place has followed conversation `k` since before time `at`, so that a message there at that time
       would be among the ones it holds. */
    knows: (k, at) => { const s = since.get(String(k || '')); return !!s && s <= Number(at) - SAID_SLACK_MS; },
    /* When the latest message a supervisor sent (src/supervisor-line.js) reached conversation `k`, or 0. */
    arrivedAt: (k) => Math.max(arrived.get(String(k || '')) || 0, fromFile(String(k || ''))),
    arrivedFrom: (k) => {
      const key = String(k || ''), here = arrived.get(key) || 0, file = recordOf(key);
      const by = laterOf(readMessaged(key), messaged.get(key));
      const more = Object.keys(by).length ? { messages: by } : null;
      if (here >= file.at && here) return Object.assign({ s: arrivedBy.get(key) || '', at: here }, more);
      if (file.at && file.s) return Object.assign({ s: file.s, at: file.at }, more);
      return more ? Object.assign({ s: '', at: 0 }, more) : null;
    },
    dispose() { try { if (sub && typeof sub.dispose === 'function') sub.dispose(); } catch (_) { /* gone */ } sub = null; for (const m of [last, all, recent, since, arrived, arrivedBy, messaged]) m.clear(); },
  };
}

module.exports = { noteTyped, typedForOthers, createLastTyped, whyNotTyped, messageSender, TYPED_DIR, ARRIVED_DIR, ARRIVED_FROM_DIR, MESSAGED_DIR, MAX_SENDERS, KEEP_MS,
  SAID_SLACK_MS };
