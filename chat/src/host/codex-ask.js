// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of the card a Codex page answers the model's questions in (chat/media/codex-ask.js): the answers
 * the page sends ('codexAnswerQuestions' { itemId, answers }) go to the conversation's answerQuestions (the Codex
 * engine's, src/engines/codex/async-answers.js), which sends them at once, never through the queue; when it cannot
 * take them, the page is told ('codexAnswerFailed' { itemId }) and says so in the card.
 *
 * answerPage(part, { conversation, post, log }) wraps `part`'s onMessage (the Codex page's host part, which the chat
 * panel hands the messages it does not take itself) to take that message first, and returns the part.
 */

const MAX_ANSWERS = 20;

/* The page's answers as the conversation takes them: [{ index, question, answer }], strings and whole indexes only. */
function answersOf(list) {
  return (Array.isArray(list) ? list : []).slice(0, MAX_ANSWERS).filter((a) => a && typeof a === 'object' && Number.isInteger(a.index) && a.index >= 0)
    .map((a) => ({ index: a.index, question: String(a.question == null ? '' : a.question), answer: String(a.answer == null ? '' : a.answer) }));
}

function answerPage(part, { conversation = null, post = () => {}, log = () => {} } = {}) {
  if (!part) return part;
  const inner = part.onMessage;
  part.onMessage = (msg) => {
    if (!msg || msg.type !== 'codexAnswerQuestions') return typeof inner === 'function' ? inner.call(part, msg) : false;
    const itemId = String(msg.itemId == null ? '' : msg.itemId);
    const failed = () => { try { post({ type: 'codexAnswerFailed', itemId }); } catch (_) { /* the page is gone */ } };
    if (!conversation || typeof conversation.answerQuestions !== 'function' || !itemId) { failed(); return true; }
    Promise.resolve().then(() => conversation.answerQuestions(itemId, answersOf(msg.answers)))
      .then((ok) => { if (ok !== true) failed(); }, (e) => { log(`answers to the questions of ${itemId}: ${(e && e.message) || e}`); failed(); });
    return true;
  };
  return part;
}

module.exports = { answerPage, answersOf };
