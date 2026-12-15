// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The answers to questions the model asks with request_user_input_async, sent as Codex's panel sends them. That tool
 * returns at once and the model goes on, typically sleeping on Codex's clock.sleep, which ends early when new input
 * comes for the turn; the answer is that input. Codex's panel sends it at once, never through the queue: steered into
 * the running turn, or as a turn of trigger send_user_message_async_question once the turn that asked is over. Its
 * text is the answers as JSON between <send_user_message_question_reply> and </send_user_message_question_reply>, each
 * { questionItemId, question, answer }, questionItemId naming the question by its agent message and place
 * (questionItemId). A question left without an answer is not in it.
 *
 * answerQuestions(itemId, answers) is the conversation's call: `itemId` the agent message's (the `detail.itemId` of the
 * `other` row of kind agentMessage that holds its questions, src/engines/codex/native.js), `answers` the questions
 * answered, [{ index, question, answer }], `index` the question's place in the message (its row's id 'q0', 'q1'...
 * gives it), `question` its title. The message goes as the user's (send(), followUp 'steer'), and the page shows it,
 * live and when the conversation is read again, as the questions and their answers (replyShown, which
 * src/engines/codex/mapper.js goalShown asks): the userMessage's `text` each question and its answer, and
 * `questionReply` [{ question, answer }]. Promise of true once it is handed on, false for nothing to send.
 */

const OPEN = '<send_user_message_question_reply>';
const CLOSE = '</send_user_message_question_reply>';
const TRIGGER = 'send_user_message_async_question';
/* The most answers one reply carries and the longest answer kept, as the page's questions are bounded. */
const MAX_ANSWERS = 20;
const MAX_ANSWER = 20000;

/* A question's id in the reply, as Codex's panel names it: its tool, its agent message and its place. */
const questionItemId = (itemId, index) => JSON.stringify(['request_user_input_async', String(itemId), Number(index)]);

/* The reply's text for `list`, [{ questionItemId, question, answer }]. */
const replyPrompt = (list) => `${OPEN}\n${JSON.stringify(list)}\n${CLOSE}`;

const isAnswer = (x) => !!x && typeof x === 'object' && typeof x.questionItemId === 'string' && typeof x.question === 'string' && typeof x.answer === 'string';

/* The answers a user message's text carries, as Codex's panel reads them back: the text, trimmed, from the opening tag
   to the closing one, the JSON a list of answers or one answer; null for any other text. */
function replyOf(text) {
  const t = String(text == null ? '' : text).trim();
  if (!t.startsWith(OPEN) || !t.endsWith(CLOSE)) return null;
  let v;
  try { v = JSON.parse(t.slice(OPEN.length, t.length - CLOSE.length)); } catch (_) { return null; }
  const list = Array.isArray(v) ? v : [v];
  if (!list.length || !list.every(isAnswer)) return null;
  return list;
}

/* How the reply's message reads on the page: { text, questionReply }, each question on a line over its answer, as
   Codex's page shows the message, a blank line between one answer and the next question; null for a message that is
   not one. */
function replyShown(text) {
  const list = replyOf(text);
  if (!list) return null;
  const questionReply = list.map((a) => ({ question: a.question, answer: a.answer }));
  return { text: questionReply.map((a) => (a.question ? `${a.question}\n${a.answer}` : a.answer)).join('\n\n'), questionReply };
}

/* The reply's answers for `itemId` from the page's `answers`: those with words, in the order given, each question once. */
function answersOf(itemId, answers) {
  const seen = new Set();
  const out = [];
  for (const a of Array.isArray(answers) ? answers : []) {
    if (!a || typeof a !== 'object') continue;
    const index = Number(a.index);
    const answer = String(a.answer == null ? '' : a.answer).trim().slice(0, MAX_ANSWER);
    if (!Number.isInteger(index) || index < 0 || seen.has(index) || !answer) continue;
    seen.add(index);
    out.push({ questionItemId: questionItemId(itemId, index), question: String(a.question == null ? '' : a.question), answer });
    if (out.length === MAX_ANSWERS) break;
  }
  return out;
}

function create(api) {
  return {
    conversation(conv) {
      return {
        /* See the head of this file. */
        answerQuestions: async (itemId, answers) => {
          const id = String(itemId == null ? '' : itemId);
          const list = id ? answersOf(id, answers) : [];
          if (!list.length || typeof conv.send !== 'function') return false;
          Promise.resolve(conv.send(replyPrompt(list), { followUp: 'steer', turnTrigger: TRIGGER }))
            .catch((e) => api.log(`answers to the questions of ${id}: ${(e && e.message) || e}`));
          return true;
        },
      };
    },
  };
}

module.exports = { create, replyOf, replyShown, replyPrompt, questionItemId, answersOf, OPEN, CLOSE, TRIGGER };
