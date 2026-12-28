// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower src/title-marks.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * The marks shown with a conversation's title: before it, the hourglass of a temporary conversation, then the alarm
 * clock of one a scheduled task will send its prompt to (src/scheduled-tasks/alarms.js says which); after it, the
 * bell of a reply not read yet (named the envelope in the code, after the mark earlier builds drew). With all three a
 * title reads "⏳ ⏰ Title 🔔", whichever of withTemporary() and withAlarm() is put on first. A supervisor's title has
 * no mark: its letter icon shows it (chat/src/host/logo.js). Earlier builds put a crown after a supervisor's title, and
 * before that a service bell. The marks are drawn, never stored: a title typed in a rename box, written by an earlier
 * build, or set by Claude Code is stripped of all of them, the crown and the service bell included, wherever they
 * stand, and withMarks(), withTemporary() and withAlarm() put back one of each that applies. So an hourglass or an
 * alarm clock the user types into a title is taken off with the drawn one. No dependency on Claude Code or VS Code. The
 * mark to draw is passed in (src/envelope.js). The envelopes that earlier builds drew for a reply not read, the one
 * with an arrow and the plain one in both its forms, are taken off as well, since titles saved then still carry them.
 */

/* The crown earlier builds put after a supervisor's title, which titles they wrote may still carry. */
const CROWN = '\u{1F451}';
const HOURGLASS = '\u23F3';
const ALARM = '\u23F0';
const ENVELOPE = require('./envelope').BELL;
/* Each mark with the emoji or the text variation selector after it, or neither. */
const ENVELOPES = /(?:\u{1F514}|\u{1F4E9}|\u2709)[\uFE0E\uFE0F]?/gu;
const HOURGLASSES = /\u23F3[\uFE0E\uFE0F]?/gu;
const ALARMS = /\u23F0[\uFE0E\uFE0F]?/gu;
const MARKS = /(?:\u{1F451}|\u{1F6CE}|\u{1F514}|\u{1F4E9}|\u2709|\u23F3|\u23F0)[\uFE0E\uFE0F]?/gu;
/* The hourglass a title starts with, and the space after it, once strip() has closed up the spaces. */
const FIRST_HOURGLASS = /^\u23F3[\uFE0E\uFE0F]?(?: |$)/u;

/* `text` with what `re` matches taken out, each run of spaces left in it joined into one, and the ends trimmed. */
function strip(text, re) {
  const s = String(text == null ? '' : text);
  re.lastIndex = 0;
  if (!re.test(s)) return s;
  re.lastIndex = 0;
  return s.split(re).map((p) => p.trim()).filter(Boolean).join(' ').replace(/\s{2,}/g, ' ');
}

/** `title` without the bell of a reply not read, or an envelope an earlier build drew for one. */
function withoutEnvelope(title) {
  return strip(title, ENVELOPES);
}

/** `title` without any hourglass, alarm clock, crown, bell or envelope. */
function withoutMarks(title) {
  return strip(title, MARKS);
}

/** `title`, stripped of those marks, with one (`envelope`, the bell unless given) last when `unseen`. */
function withEnvelope(title, unseen, envelope = ENVELOPE) {
  const t = withoutEnvelope(title);
  return unseen ? (t ? t + ' ' + envelope : envelope) : t;
}

/** `title` stripped of every mark, with one bell (`envelope`, the bell unless given) last when `unseen`. */
function withMarks(title, { unseen = false, envelope = ENVELOPE } = {}) {
  return withEnvelope(withoutMarks(title), unseen, envelope);
}

/** Puts one hourglass before `title`, which may already carry the other marks. */
function withTemporary(title) {
  const t = strip(title, HOURGLASSES);
  return t ? HOURGLASS + ' ' + t : HOURGLASS;
}

/** Puts one alarm clock before `title`, after the hourglass when it starts with one; the other marks stay. */
function withAlarm(title) {
  const t = strip(title, ALARMS);
  const first = FIRST_HOURGLASS.exec(t);
  if (!first) return t ? ALARM + ' ' + t : ALARM;
  const rest = t.slice(first[0].length);
  return HOURGLASS + ' ' + (rest ? ALARM + ' ' + rest : ALARM);
}

module.exports = { CROWN, HOURGLASS, ALARM, ENVELOPE, withoutEnvelope, withoutMarks, withEnvelope, withMarks, withTemporary, withAlarm };
