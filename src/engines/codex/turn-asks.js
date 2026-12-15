// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the questions the model asks with request_user_input_async are answered at each point, given on their row (the
 * `other` row of kind agentMessage, src/engines/codex/native.js questions) as `answer`, with `turnId` the turn that
 * asked them:
 *
 *   'turn'      the turn that asked still runs. As on Codex's page, the questions are answered into that turn, from
 *               the card over the message box (answerQuestions, src/engines/codex/async-answers.js); a message the
 *               user writes meanwhile does not answer them while the turn runs. `status` 'running'.
 *   'answered'  answered: by the reply answerQuestions sends, which names the questions' message, in the turn that
 *               asked or in a turn of its own once that turn was over; or, once the turn that asked has ended, by a
 *               message of the user's that came into that turn after them. `status` 'done'.
 *   'message'   the turn that asked ended, however it ended, with no answer to them: the user's next message answers
 *               them, and answers already picked in the card can still go as a turn of their own (the row is then
 *               'answered'). `status` 'done'.
 *
 * A message of the user's is any user message but this extension's notices (src/engines/codex/conversation.js
 * NOTICE_HEAD), as the conversation's wait for the questions counts it.
 *
 * Live, a row is 'turn' as its message comes, 'answered' as soon as Codex reports the user message of a reply that
 * names it (started or completed, whichever comes first), and 'answered' or 'message' just before the turnEnd of a turn
 * that ends with it still 'turn'. Each change gives the row again with its id. A replay gives each row as the stored
 * turns leave it: 'answered' when a user message of the thread is a reply that names it, else 'turn' while its turn is
 * in progress, else 'answered' when a message of the user's came after it in its turn, else 'message'. A conversation
 * opened while a turn of its runs takes the rows of its replay that wait (note()), so that the turn's live end and a
 * reply still move them on; a replay read before Codex stored an answer or a turn's end that came live does not open
 * those questions again.
 */
const { replyOf } = require('./async-answers');

/* The rows kept waiting at most; the oldest are forgotten first. */
const KEPT = 64;

/* Whether a user message's text is this extension's notice, which answers nothing. Required when called: the
   conversation's module requires this one while it loads. */
const isNotice = (text) => String(text == null ? '' : text).startsWith(require('./conversation').NOTICE_HEAD);

/* The agent messages a user message's text answers, as answerQuestions writes the reply: each answer's
   questionItemId, ["request_user_input_async", <itemId>, <place>]. An empty list for a message that is no reply. */
function repliedIds(text) {
  const list = replyOf(text);
  if (!list) return [];
  const out = new Set();
  for (const a of list) {
    let v;
    try { v = JSON.parse(a.questionItemId); } catch (_) { continue; }
    if (Array.isArray(v) && v[0] === 'request_user_input_async' && v[1] != null && String(v[1])) out.add(String(v[1]));
  }
  return [...out];
}

/* The message a questions row belongs to, or '' for any other event. */
function itemIdOf(ev) {
  if (!ev || ev.type !== 'other' || ev.kind !== 'agentMessage' || !ev.detail || !Array.isArray(ev.detail.questions) || !ev.detail.questions.length) return '';
  return typeof ev.detail.itemId === 'string' ? ev.detail.itemId : '';
}

/* `row` as it stands at `answer`, given again at `at` when one is named. */
const as = (row, answer, at) => ({ ...row, status: answer === 'turn' ? 'running' : 'done', answer, ...(at ? { at } : {}) });

/* The text of a stored user message item. */
const textOfItem = (item) => (Array.isArray(item && item.content) ? item.content : []).filter((c) => c && c.type === 'text').map((c) => String(c.text || '')).join('');

/* The ids of the messages a stored thread's user messages reply to (thread/read's turns, their items). */
function repliedIn(turns) {
  const out = new Set();
  for (const t of Array.isArray(turns) ? turns : []) {
    for (const item of (t && Array.isArray(t.items) ? t.items : [])) {
      if (item && item.type === 'userMessage') for (const id of repliedIds(textOfItem(item))) out.add(id);
    }
  }
  return out;
}

/* The ids of the messages of questions among one stored turn's `items` that a message of the user's came after. */
function followedIn(items) {
  const asked = [];
  const out = new Set();
  for (const item of Array.isArray(items) ? items : []) {
    if (!item) continue;
    if (item.type === 'agentMessage' && Array.isArray(item.questions) && item.questions.length) asked.push(String(item.id));
    else if (item.type === 'userMessage' && !isNotice(textOfItem(item))) for (const id of asked.splice(0)) out.add(id);
  }
  return out;
}

/* The answer a replayed row has: `replied` the messages some reply of the thread names, `running` whether its turn is
   still in progress, `followed` the messages of its turn a message of the user's came after. */
function replayAnswer(itemId, { replied, running, followed }) {
  const id = String(itemId);
  if (replied && replied.has(id)) return 'answered';
  if (running) return 'turn';
  return followed && followed.has(id) ? 'answered' : 'message';
}

/* The rows of one conversation that still wait: 'turn' or 'message'. */
function create() {
  /* itemId -> { row, followed }, oldest first: `followed` once a message of the user's came into its turn after it. */
  const open = new Map();
  /* The messages answered and the turns ended here, so that a replay read before Codex stored them opens nothing
     again. */
  const answered = new Set();
  const endedTurns = new Set();
  const remember = (set, key) => { set.add(key); while (set.size > KEPT) set.delete(set.values().next().value); };
  const settle = (id) => { open.delete(id); remember(answered, id); };
  return {
    /* A row given, live or by a replay: kept while it waits, forgotten once it does not. */
    note(row) {
      const id = itemIdOf(row);
      if (!id) return;
      if (row.answer !== 'turn' && row.answer !== 'message') { settle(id); return; }
      if (answered.has(id) || (row.answer === 'turn' && endedTurns.has(String(row.turnId || '')))) return;
      open.delete(id);
      open.set(id, { row, followed: false });
      while (open.size > KEPT) open.delete(open.keys().next().value);
    },
    /* A user message with `text` came, in turn `turnId`: the rows its reply names, as 'answered'. Any other message of
       the user's answers the rows of turn `turnId` once that turn ends, and those left for the next message now. */
    message(text, turnId, at) {
      const named = repliedIds(text);
      const out = [];
      for (const id of named) {
        const o = open.get(id);
        if (!o) continue;
        settle(id);
        out.push(as(o.row, 'answered', at));
      }
      if (named.length || isNotice(text)) return out;
      for (const [id, o] of [...open]) {
        if (o.row.answer === 'message') open.delete(id);
        else if (!turnId || !o.row.turnId || String(o.row.turnId) === String(turnId)) o.followed = true;
      }
      return out;
    },
    /* The rows a turn's end settles: those still 'turn' of turn `turnId`, or of every turn when `all` (no other turn
       runs once it is over), as 'answered' when a message of the user's came after them, else left to the next
       message. */
    ended(turnId, at, all = false) {
      if (turnId) remember(endedTurns, String(turnId));
      const out = [];
      for (const [id, o] of [...open]) {
        if (o.row.answer !== 'turn' || (!all && String(o.row.turnId || '') !== String(turnId || ''))) continue;
        if (o.followed) {
          settle(id);
          out.push(as(o.row, 'answered', at));
        } else {
          const next = as(o.row, 'message', at);
          open.set(id, { row: next, followed: false });
          out.push(next);
        }
      }
      return out;
    },
  };
}

module.exports = { create, repliedIds, repliedIn, followedIn, replayAnswer, itemIdOf, isNotice, as };
