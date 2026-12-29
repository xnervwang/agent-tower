// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * run/<host>/carried.json: the messages a conversation host leaves for the next host when it hands over to a newer
 * build (handoff.js). A conversation whose engine cannot leave its programs to the next host (one without suspend())
 * loses its program with the hand-over, and with it a turn it had begun for a message the host took. The host waits for
 * such turns (host.js holdsHandover()), a message queued behind one too, but stops waiting for a turn that its program
 * has not started within host.js TURN_DUE_MS of the previous turn's end, and that message may be in the program as it
 * is stopped. So the host notes, as it hands over, each message it took that no turn has answered, of each such
 * conversation, unless an abort reached the conversation after the message was handed: the user's stop is never undone.
 * The restart command notes nothing of that kind: the user asked for that restart. Either way the host also notes each
 * message a conversation holds behind its turn whose engine's suspend() leaves the program to the next host but not those
 * messages (host.js heldAtClose()), with the id its row has on a page.
 *
 *   { format, at, from, to, conversations: [{ key, engine, id, cwd, messages: [{ text, extra?, at, op?, id? }] }] }
 *
 * `at` is the time of the hand-over, `from` and `to` the old and the new build; a message's `at` is when it was
 * handed to the conversation, or held behind its turn, `op` the window's operation id for it, and `id` the messageId of
 * a held one's row, which the next host withdraws (an older reader goes by the other fields alone). The file is written
 * before the host lets go of its lock, so the next host reads it once it has the lock.
 *
 * The next host takes the file once (take(), which removes it), and goes on with it only within CARRY_MAX_MS of `at`:
 * an older file is from a host the next one did not take over from at once, and what became of its messages meanwhile
 * is not known. Of such a file it still withdraws each held message's row (`id`), as not sent: that message never
 * reached a program, which dropped it, and is sent by no one. For each message, the conversation's record gives one of these fates:
 *
 *   answered   a userMessage with the same words, dated no earlier than the message was handed (less SLACK_MS, a
 *              record's times being whole seconds), with a turnEnd after it that is neither a stop nor an error:
 *              nothing to do
 *   cut        the same, its turn ended 'aborted' or not at all, with nothing of the agent's after the message: its
 *              turn was begun and stopped with the program, which no one else could do (the host saw no abort for it,
 *              and the next host answers none before this): the next host goes on with it, by the conversation's
 *              resumeInterrupted() where it can resume the turn (Codex's, the same as the Resume in Codex's own panel),
 *              else by sending the message again
 *   partial    the same, but the agent had begun to answer: resumed only by resumeInterrupted(), never sent again
 *   failed     its turn ended in an error: left as the user sees it
 *   later      another message of the user's comes after it: left as it is
 *   queued     not in the record, but in the conversation's queue (queued()), which its program starts by itself
 *   missing    in neither: sent again
 *   unsure     the conversation keeps a queue that could not be read, or its record has a message of these words with
 *              no time, followed by another message of the user's: left as it is
 */
const fs = require('fs');
const path = require('path');
const { readJson, writeAtomic } = require('./files');

const FILE = 'carried.json';
const FORMAT = 1;
/* How long after the hand-over the next host still takes up the carried messages. */
const CARRY_MAX_MS = 120000;
/* A record's turn times are whole seconds, and the clocks are the same machine's. */
const SLACK_MS = 2000;
/* The agent's events in a turn, any of which says it had begun to answer. */
const AGENT = new Set(['text', 'reasoning', 'toolCall', 'toolResult', 'permission', 'question']);

const fileOf = (d) => path.join(d.run, FILE);
const flat = (s) => String(s || '').replace(/\s+/g, '');

function exists(d) {
  try { return fs.statSync(fileOf(d)).isFile(); } catch (_) { return false; }
}

/* Writes the file for a host that hands over: { at, from, to, conversations }. Returns false when there is nothing
   to write or the write failed. */
function write(d, { at, from = '', to = '', conversations }) {
  const list = (Array.isArray(conversations) ? conversations : []).filter((c) => c && c.id && Array.isArray(c.messages) && c.messages.length);
  if (!list.length) return false;
  try {
    fs.mkdirSync(d.run, { recursive: true, mode: 0o700 });
    writeAtomic(fileOf(d), `${JSON.stringify({ format: FORMAT, at: Number(at) || 0, from: String(from || ''), to: String(to || ''), conversations: list })}\n`);
    return true;
  } catch (_) { return false; }
}

/* Takes the file an earlier host left, removing it: null when there is none or it cannot be read; { stale, age, count,
   conversations } when it is older than CARRY_MAX_MS at `now` (or from later than `now`); otherwise { at, from, to,
   conversations }, each message with its text. A file of a higher format than FORMAT, a newer build's, is left as it
   is: null. */
function take(d, now = Date.now()) {
  const file = fileOf(d);
  if (!exists(d)) return null;
  const v = readJson(file);
  if (v && Number(v.format) > FORMAT) return null;
  try { fs.rmSync(file, { force: true }); } catch (_) { /* taken all the same: it is not gone on with twice */ }
  if (!v || v.format !== FORMAT || !Array.isArray(v.conversations)) return null;
  const conversations = v.conversations.filter((c) => c && typeof c.id === 'string' && c.id && Array.isArray(c.messages)).map((c) => ({
    key: String(c.key || ''), engine: String(c.engine || ''), id: c.id, cwd: String(c.cwd || ''),
    messages: c.messages.filter((m) => m && typeof m.text === 'string').map((m) => ({ text: m.text, at: Number(m.at) || 0,
      ...(m.extra && typeof m.extra === 'object' ? { extra: m.extra } : {}), ...(typeof m.op === 'string' && m.op ? { op: m.op } : {}),
      ...(typeof m.id === 'string' && m.id ? { id: m.id } : {}) })),
  })).filter((c) => c.messages.length);
  const age = now - (Number(v.at) || 0);
  const count = conversations.reduce((n, c) => n + c.messages.length, 0);
  if (!(Number(v.at) > 0) || age < 0 || age > CARRY_MAX_MS) return { stale: true, age, count, conversations };
  return { at: Number(v.at), from: String(v.from || ''), to: String(v.to || ''), conversations, count };
}

/* What became of carried message `m` ({ text, at }), going by `events` (the conversation's history and what came
   since); `queued` holds the texts queued in the conversation, or null when its queue could not be read. Returns one of
   the fates above. */
function fateOf(events, m, { queued = [] } = {}) {
  const evs = Array.isArray(events) ? events : [];
  const want = flat(m && m.text);
  const from = (Number(m && m.at) || 0) - SLACK_MS;
  const user = (ev) => !!ev && ev.type === 'userMessage' && ev.synthetic !== true && ev.held !== true;
  let at = -1;
  /* Set once a message of these words with no time is skipped: it may be this one. */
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
