// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The answers sent to one question, for the list of them in the Answer view (src/answer-view.js). They come from two
 * places. The conversation's own record, read through its source's userMessages() (docs/protocol.md), has every answer
 * that reached the conversation, whichever window sent it. This window knows what it sent itself, including the
 * answers that never got there or were only put in the conversation's input box, which no record has.
 *
 * In the record, an answer is a message whose first line is the one src/answers.js message() writes, in either
 * language (answerMessage in src/conversations-text.js), naming the row and the question as it was asked then. A
 * message another conversation sent (src/message-line.js) counts as well when the text after its first line is such an
 * answer: that is how a supervisor passes on an answer of the user's.
 *
 * No editor API here: the tests load it directly.
 */
const { TEXT } = require('./conversations-text');
const { messageFrom } = require('./message-line');

/* What is read of a source's answer: its latest messages, each cut to a length no answer reaches. */
const MAX_MESSAGES = 5000;
const MAX_TEXT = 50000;
/* How far the record's time of an answer this window sent can be from the time it was sent, and the two still be one
   answer. The record is written once the conversation takes the message, which for a conversation that had to be
   opened first is up to two minutes later, and a record that keeps whole seconds can put it a second early. An answer
   left in the conversation's input box, or copied to the clipboard, reaches the record when the reader sends it from
   there, however much later. */
const BEFORE_MS = 5000;
const AFTER_MS = 10 * 60e3;
/* The states in which this window's answer was handed over or is on its way, and so is in the record within AFTER_MS.
   They are matched with the record first, so that an answer that did not get there is not taken for one sent again. */
const EXPECTED = ['submitted', 'uncertain', 'waiting', 'opening'];

/* A source's userMessages() answer as [{ text, at }], oldest first; null when it is not a list. */
function messagesOf(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (const m of raw.slice(-MAX_MESSAGES)) {
    if (!m || typeof m !== 'object' || typeof m.text !== 'string') continue;
    const at = Number(m.at);
    out.push({ text: m.text.slice(0, MAX_TEXT), at: Number.isFinite(at) && at > 0 ? at : 0 });
  }
  return out;
}

/* What an answer to row `row` asking `question` starts with, in each language: answerMessage() up to the answer. */
const headsOf = (row, question) => [...new Set(Object.values(TEXT).map((t) => t.answerMessage(row, String(question || '').trim(), '')))];

/*
 * The answers to row `row` asking `question` among `messages` (messagesOf()), oldest first, as [{ text, at, via }]:
 * `text` the answer as typed, without its first line, and `via` the title of the conversation that passed it on, ''
 * for one that came from the user.
 */
function answersIn(messages, row, question) {
  const heads = headsOf(row, question);
  const out = [];
  for (const m of messages || []) {
    const relayed = messageFrom(m.text);
    const text = (relayed ? relayed.body : m.text).replace(/\r\n/g, '\n');
    const head = heads.find((h) => text.startsWith(h));
    if (head === undefined) continue;
    const said = text.slice(head.length).trim();
    if (said) out.push({ text: said, at: m.at, via: relayed ? relayed.title : '' });
  }
  return out;
}

/*
 * The list shown for one asking of a question, oldest first, as [{ text, at, kind, reason, via }]. `logged` is what the
 * record has (answersIn()), of which the answers since `since`, when the question was asked, are shown: one with no
 * time only while that is not known either. `local` is what this window sent ([{ text, at, kind, reason }], `kind` as
 * AnswerView.setState() has it). One of this window's that the record has is shown once, as sent, at the record's
 * time: it reached the conversation, whatever this window was told. One the record has and this window did not send
 * came from another window, a supervisor, or the clipboard, and is shown as sent.
 */
function merge(logged, local, since = 0) {
  const from = Number(since) || 0;
  const rec = (logged || []).filter((a) => (a.at > 0 ? a.at >= from : !from)).map((a) => Object.assign({ taken: false }, a));
  const mine = (local || []).map((e, i) => ({ e, i, got: null }));
  const order = [...mine.filter((x) => EXPECTED.includes(x.e.kind)), ...mine.filter((x) => !EXPECTED.includes(x.e.kind))];
  for (const x of order) {
    const at = Number(x.e.at) || 0;
    const upTo = EXPECTED.includes(x.e.kind) ? at + AFTER_MS : Infinity;
    const r = rec.find((a) => !a.taken && a.text === String(x.e.text || '').trim() && (!a.at || !at || (a.at >= at - BEFORE_MS && a.at <= upTo)));
    if (r) { r.taken = true; x.got = r; }
  }
  const out = mine.map((x) => (x.got
    ? { text: x.got.text, at: x.got.at || x.e.at, kind: 'submitted', reason: '', via: x.got.via, seq: x.i }
    : { text: String(x.e.text || ''), at: Number(x.e.at) || 0, kind: x.e.kind, reason: x.e.reason || '', via: '', seq: x.i }));
  for (const a of rec) if (!a.taken) out.push({ text: a.text, at: a.at, kind: 'submitted', reason: '', via: a.via, seq: -1 });
  /* By time; this window's in the order sent when the times are equal, the record's before them. */
  return out.sort((a, b) => (a.at - b.at) || (a.seq - b.seq)).map(({ seq, ...rest }) => rest);
}

module.exports = { messagesOf, answersIn, merge, headsOf, MAX_MESSAGES, BEFORE_MS, AFTER_MS };
