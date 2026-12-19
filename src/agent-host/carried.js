// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a conversation host that hands over to a newer build (handoff.js) leaves for the next host to go on with:
 * run/<host>/carried.json. A conversation whose engine cannot leave its programs to the next host (no suspend(), as
 * Codex's) loses its program with the hand-over, and with it a turn it had begun for a message the host took. The host
 * waits for such turns (host.js holdsHandover()), a message queued behind one too, but one that its program has not
 * started a while after the turn before it ended is not waited for any longer, and that message may be in the program
 * as it is stopped. So the host notes, as it hands over, each message it took that no turn has answered, of each such
 * conversation, unless an abort reached the conversation after the message was handed: the user's stop is never
 * undone. A restart the user asked for (the restart command) notes nothing.
 *
 *   { format, at, from, to, conversations: [{ key, engine, id, cwd, messages: [{ text, extra?, at, op? }] }] }
 *
 * `at` is when the host handed over, `from` and `to` its build and the one it handed over to; a message's `at` is when
 * it was handed to the conversation, `op` the window's operation id for it. The file is written before the host lets
 * go of its lock, so the next host reads it once it has the lock.
 *
 * The next host takes the file once (take(), which removes it), and goes on with it only within CARRY_MAX_MS of `at`:
 * an older one is from a host that the next one did not follow at once, and what became of its messages meanwhile is
 * not known. For each message it reads what the conversation's record says became of it (fateOf()):
 *
 *   answered   a userMessage of its words, handed no earlier than it was (less SLACK_MS, a record's times being whole
 *              seconds), with a turnEnd after it that is neither a stop nor an error: nothing to do
 *   cut        the same, its turn ended 'aborted' or not at all, with nothing of the agent's after the message: its turn
 *              was begun and stopped with the program, which no one else could do (the host saw no abort for it, and
 *              the next host answers none before this): the next host goes on with it, by the conversation's
 *              resumeInterrupted() where it can resume the turn (Codex's, which Codex's own panel's Resume is), else by
 *              sending the message again
 *   partial    the same, but the agent had begun to answer: gone on with only by resumeInterrupted(), never sent again
 *   failed     its turn ended in an error: left as it is, as the user sees it
 *   later      another message of the user's comes after it: the conversation went on, and it is left as it is
 *   queued     not in the record, but in the conversation's queue (queued()), which its program starts by itself
 *   missing    in neither: sent again
 *   unsure     the conversation keeps a queue that could not be read, or its record has a message of these words with
 *              no time that is not its last: left as it is
 */
const fs = require('fs');
const path = require('path');
const { readJson, writeAtomic } = require('./files');

const FILE = 'carried.json';
const FORMAT = 1;
/* How long after the hand-over the next host still goes on with what it carried. */
const CARRY_MAX_MS = 120000;
/* How much earlier than it was handed a message's userMessage in the record may be: a record's turn times are whole
   seconds, and the clocks are the same machine's. */
const SLACK_MS = 2000;
/* The events of the agent's in a turn, which say it had begun to answer. */
const AGENT = new Set(['text', 'reasoning', 'toolCall', 'toolResult', 'permission', 'question']);

const fileOf = (d) => path.join(d.run, FILE);
const flat = (s) => String(s || '').replace(/\s+/g, '');

/* Whether a file of carried messages is there. */
function exists(d) {
  try { return fs.statSync(fileOf(d)).isFile(); } catch (_) { return false; }
}

/* Writes what a host that hands over carries: { at, from, to, conversations }. Returns whether it was written. */
function write(d, { at, from = '', to = '', conversations }) {
  const list = (Array.isArray(conversations) ? conversations : []).filter((c) => c && c.id && Array.isArray(c.messages) && c.messages.length);
  if (!list.length) return false;
  try {
    fs.mkdirSync(d.run, { recursive: true, mode: 0o700 });
    writeAtomic(fileOf(d), `${JSON.stringify({ format: FORMAT, at: Number(at) || 0, from: String(from || ''), to: String(to || ''), conversations: list })}\n`);
    return true;
  } catch (_) { return false; }
}

/* Takes the file an earlier host left, removing it: null when there is none or it cannot be read; { stale, age, count }
   when it is older than CARRY_MAX_MS at `now` (or from later than `now`); otherwise { at, from, to, conversations }, each
   message with its text. */
function take(d, now = Date.now()) {
  const file = fileOf(d);
  if (!exists(d)) return null;
  const v = readJson(file);
  try { fs.rmSync(file, { force: true }); } catch (_) { /* taken all the same: it is not gone on with twice */ }
  if (!v || v.format !== FORMAT || !Array.isArray(v.conversations)) return null;
  const conversations = v.conversations.filter((c) => c && typeof c.id === 'string' && c.id && Array.isArray(c.messages)).map((c) => ({
    key: String(c.key || ''), engine: String(c.engine || ''), id: c.id, cwd: String(c.cwd || ''),
    messages: c.messages.filter((m) => m && typeof m.text === 'string').map((m) => ({ text: m.text, at: Number(m.at) || 0,
      ...(m.extra && typeof m.extra === 'object' ? { extra: m.extra } : {}), ...(typeof m.op === 'string' && m.op ? { op: m.op } : {}) })),
  })).filter((c) => c.messages.length);
  const age = now - (Number(v.at) || 0);
  const count = conversations.reduce((n, c) => n + c.messages.length, 0);
  if (!(Number(v.at) > 0) || age < 0 || age > CARRY_MAX_MS) return { stale: true, age, count };
  return { at: Number(v.at), from: String(v.from || ''), to: String(v.to || ''), conversations, count };
}

/* What the record's `events` (a conversation's history and what came since, as plain events) say became of carried
   message `m` ({ text, at }); `queued` the texts of the conversation's queue, or null where it keeps a queue that
   could not be read. One of the fates above. */
function fateOf(events, m, { queued = [] } = {}) {
  const evs = Array.isArray(events) ? events : [];
  const want = flat(m && m.text);
  const from = (Number(m && m.at) || 0) - SLACK_MS;
  const user = (ev) => !!ev && ev.type === 'userMessage' && ev.synthetic !== true && ev.held !== true;
  let at = -1;
  /* Whether a message of its words with no time was passed over: whether it is this one is not known. */
  let untimed = false;
  for (let i = evs.length - 1; i >= 0; i--) {
    const ev = evs[i];
    if (!user(ev) || flat(ev.text) !== want) continue;
    const t = Number(ev.at) || 0;
    /* One with no time is taken only as the conversation's last message. */
    if (t ? t >= from : !evs.slice(i + 1).some(user)) { at = i; break; }
    if (!t) { untimed = true; continue; }
    break;
  }
  if (at < 0) {
    if (queued === null || untimed) return 'unsure';
    return queued.some((x) => flat(x) === want) ? 'queued' : 'missing';
  }
  const after = evs.slice(at + 1);
  if (after.some(user)) return 'later';
  const end = after.find((ev) => ev && ev.type === 'turnEnd');
  if (end && end.reason === 'error') return 'failed';
  if (end && end.reason !== 'aborted') return 'answered';
  const upTo = end ? after.slice(0, after.indexOf(end)) : after;
  return upTo.some((ev) => ev && AGENT.has(ev.type)) ? 'partial' : 'cut';
}

module.exports = { FILE, FORMAT, CARRY_MAX_MS, SLACK_MS, exists, write, take, fateOf };
