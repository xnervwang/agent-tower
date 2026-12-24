// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the conversation host hands a message to a Codex conversation (module-api.js deliver()), in the way and the words
 * of Codex's own extension, which hands it a message the same way whether it is from another conversation, a
 * supervisor or the Answer view:
 *
 *   extra(engine, text) what goes with message `text` to the conversation's send(): a Codex conversation takes it into
 *                       the turn that runs (turn/steer), whatever the follow-up setting says for what the user types, and
 *                       a turn starts when none runs; a message under a scheduled task's first line (chat/src/timer-line.js)
 *                       starts it with turnTrigger agent_tower_schedule (SCHEDULE_TRIGGER), Codex's field for what began
 *                       a turn, which Codex ignores for a message taken into a turn that runs; undefined for another
 *                       engine's
 *   waiting(engine, conv)
 *                       why a Codex conversation that waits for an approval or an answer takes no message now, naming
 *                       neither the tool nor the question; '' when it does not wait, and for another engine's
 *   notOpen(engine)     why a Codex conversation the host does not have open takes no message: no window took it, in
 *                       the words a window gives when none takes a message (src/answers.js TAKE_MS); '' for another
 *                       engine's
 *   unstarted(engine, { named, lastUserAt, lastReplyAt }, kept, hasThread)
 *                       whether a Codex conversation has had no message yet, so that Codex keeps no thread of it: a new
 *                       tab of Codex's own extension has none until its first message, and a message from another
 *                       conversation does not reach it; it is refused at once, saying so (UNSTARTED). When the
 *                       conversation says whether Codex keeps a thread of it (`hasThread` true or false, its
 *                       hasThread()), that decides. Otherwise it has no title (`named` false; not known counts as named),
 *                       no message or reply time, and `kept()` says nothing of Codex keeping it (a message among its
 *                       events, or Codex listing it): a title alone cannot tell, since Codex gives one whose first
 *                       message was only a file it mentions, with no words, no preview and no name, and a sub-agent
 *                       none either; false for another engine's
 *   unstartedRecord(rec) the same for a conversation the host has open, from its record (host.js), whose events, its
 *                       history first, take the place of the title
 *
 * No editor API here.
 */
const STEER = Object.freeze({ followUp: 'steer' });
/* Codex's turnTrigger for the turn a scheduled task's message starts: Agent Tower's own value, not Codex's
   automation_heartbeat_scheduled, whose handling is Codex's own and may change with it. */
const SCHEDULE_TRIGGER = 'agent_tower_schedule';
const WAITING = 'it is waiting for its user to approve a tool or answer a question';
const NOT_OPEN = 'no VS Code window that has the conversation open took it within 15 seconds';
/* Why a Codex conversation with no message yet takes none from another conversation. */
const UNSTARTED = 'it has had no message yet, and Codex keeps no thread of it until its user sends the first one';
/* Why a Codex conversation whose plan asks the user a question it has not answered yet takes no message from another
   conversation, in the words given for any other wait. */
const PLAN_ASKS = WAITING;

const isCodex = (engine) => engine === 'codex';

function extra(engine, text) {
  if (!isCodex(engine)) return undefined;
  let line = null;
  try { line = require('../../chat/src/timer-line').timerLineOf(text); } catch (_) { line = null; }
  return line && line.kind === 'scheduled' ? { ...STEER, turnTrigger: SCHEDULE_TRIGGER } : { ...STEER };
}

function waiting(engine, conv) {
  return isCodex(engine) && !!conv && conv.status === 'waiting' ? WAITING : '';
}

const notOpen = (engine) => (isCodex(engine) ? NOT_OPEN : '');

function unstarted(engine, c, kept, hasThread) {
  if (!isCodex(engine)) return false;
  if (typeof hasThread === 'boolean') return !hasThread;
  if (!c || c.named !== false || Number(c.lastUserAt) > 0 || Number(c.lastReplyAt) > 0) return false;
  try { return !(typeof kept === 'function' && kept()); } catch (_) { return false; }
}

/* A turn's start or a message among the events: Codex has saved the conversation, or is saving it. */
const STARTED = new Set(['turnStart', 'userMessage']);
function unstartedRecord(rec) {
  if (!rec || !rec.conv) return false;
  const c = rec.conv;
  /* The record has every event of the conversation, its history first, which say more than a title would. Its ring
     tells their types without reading back the events it keeps only in the journal (ring.js has()). */
  const started = (ring) => (typeof ring.has === 'function' ? [...STARTED].some((t) => ring.has(t)) : ring.all().some((ev) => !!ev && STARTED.has(ev.type)));
  return unstarted(rec.engine, { named: false, lastUserAt: c.lastUserAt, lastReplyAt: c.lastReplyAt },
    () => !rec.ring || typeof rec.ring.all !== 'function' || started(rec.ring));
}

/* The engine of host key `<engine>:<id>`. */
const engineOfKey = (hostKey) => { const s = String(hostKey || ''); const i = s.indexOf(':'); return i > 0 ? s.slice(0, i) : ''; };

module.exports = { extra, waiting, notOpen, unstarted, unstartedRecord, engineOfKey, WAITING, NOT_OPEN, UNSTARTED, PLAN_ASKS, SCHEDULE_TRIGGER };
