// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The first line of a message one of Agent Tower's own timers sends a conversation, as every reader tells such a
 * message from the user's words: a wake-up the conversation's model set (src/engines/codex/wakeup.js,
 * chat/src/host/wakeups.js), and a scheduled task the user made (src/agent-host/schedule-dispatch.js). The line says
 * that the timer sent it, not the user, and that it answers nothing that waits for an answer; the model reads that,
 * and the readers here leave the message out of what the user did: the turn's owner (chat/src/host/turn-owner.js),
 * the chat page's item (chat/src/ui/view-model.js), the reply files (chat/src/host/reply-file.js,
 * src/engines/codex/reply-unopened.js), each engine's reading of when the user last wrote (src/engines/claude/sessions.js,
 * src/engines/codex/session-list.js, chat/src/opencode/tower-turns.js), Codex's suggestion of Approve for me
 * (src/engines/codex/conversation.js) and the titles made from the user's words (chat/src/host/retitle.js).
 *
 *   WAKEUP_PREFIX          a wake-up's first line, newline included
 *   scheduledPrefix(name)  a scheduled task's, with its name on one line, without quotes or brackets (cleanName)
 *   timerLineOf(text)      { kind: 'wakeup' | 'scheduled', name, rest } for a message that begins with either line
 *                          (`rest` the message after it, `name` the task's, '' for a wake-up), else null
 *   isTimerMessage(text)   whether it does
 *   startsAsTimer(text)    whether it begins as either does, its line whole or not
 *   TIMER_LINE             the regular expression of either line
 *
 * The host loads it too (src/agent-host/install.js COPIED). No editor API here.
 */

const WAKEUP_HEAD = '[Wake-up set in this conversation:';
const WAKEUP_PREFIX = `${WAKEUP_HEAD} sent by its timer, not by the user, and not an answer to anything waiting for one.]\n`;
const SCHEDULED_HEAD = '[Scheduled task';
const SCHEDULED_TAIL = ': sent by its schedule, not by the user, and not an answer to anything waiting for one.]\n';
/* The longest a task's name is on the line. */
const NAME_MAX = 80;

/* Either first line: a wake-up's, or a scheduled task's with its name in double quotes, each with its own words after
   the colon as they are written above. A line the user typed with other words after the colon is the user's. */
const TIMER_LINE = /^\[(?:(Wake-up set in this conversation): sent by its timer|(Scheduled task)(?: "([^"\]\n]*)")?: sent by its schedule), not by the user, and not an answer to anything waiting for one\.\][ \t]*\r?\n/;
const TIMER_HEAD = /^\[(?:Wake-up set in this conversation|Scheduled task(?: "[^"\]\n]*")?):/;

/* A task's name as its line carries it: one line, no quotes, brackets or control characters, at most NAME_MAX long. */
function cleanName(name) {
  const s = String(name == null ? '' : name).replace(/[\u0000-\u001f\u007f-\u009f"[\]]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.length > NAME_MAX ? `${s.slice(0, NAME_MAX - 1).trimEnd()}…` : s;
}

function scheduledPrefix(name) {
  const n = cleanName(name);
  return `${SCHEDULED_HEAD}${n ? ` "${n}"` : ''}${SCHEDULED_TAIL}`;
}

const textOf = (t) => (typeof t === 'string' ? t : '');

function timerLineOf(text) {
  const t = textOf(text);
  const m = TIMER_LINE.exec(t);
  if (!m) return null;
  const scheduled = !!m[2];
  return { kind: scheduled ? 'scheduled' : 'wakeup', name: scheduled ? m[3] || '' : '', rest: t.slice(m[0].length) };
}

const isTimerMessage = (text) => !!timerLineOf(text);
const startsAsTimer = (text) => TIMER_HEAD.test(textOf(text));

module.exports = { WAKEUP_HEAD, WAKEUP_PREFIX, SCHEDULED_HEAD, TIMER_LINE, NAME_MAX, cleanName, scheduledPrefix, timerLineOf, isTimerMessage, startsAsTimer };
