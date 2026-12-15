// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96zzx-codex-turn-asks.js, loaded through FAKE_CODEX_EXTRA: turns
 * whose model asks with request_user_input_async, as Codex 0.178 runs them.
 *
 *   turn/start          "ask and wait" asks Which color? (Red, Green, Blue) on an agentMessage item with delivery
 *                       "async" and stays in progress, as a model sleeping on clock.sleep does; "ask and end" asks
 *                       the same and ends the turn; a message that is the answers' reply, or a single capital letter
 *                       (a plain answer), starts a turn that says what it got ("Got <answer>.") and ends
 *   turn/steer          into a turn "ask and wait" left running: the steered message as Codex echoes it (with the
 *                       clientUserMessageId it came with as clientId), then "Got <answer>." and the turn's end
 *   turn/interrupt      of such a turn: its end, interrupted
 *   thread/turns/list   the turns each thread ran here, oldest first, their items as Codex keeps them; a turn still
 *                       in progress is listed as inProgress
 */
const OPEN = '<send_user_message_question_reply>';

const ASKED = Object.freeze([{ title: 'Which color?', options: ['Red', 'Green', 'Blue'] }]);
const asksItem = (id) => ({ type: 'agentMessage', id, text: 'Which color?\n- Red\n- Green\n- Blue', phase: 'commentary', delivery: 'async', questions: ASKED });
const userItem = (id, text, clientId) => ({ type: 'userMessage', id, content: [{ type: 'text', text, text_elements: [] }], ...(clientId ? { clientId } : {}) });
const textOf = (params) => ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';
/* The first answer a reply carries, or '' for a message that is not one. */
function answerOf(text) {
  const t = String(text || '').trim();
  if (!t.startsWith(OPEN)) return '';
  try { const list = JSON.parse(t.slice(OPEN.length, t.lastIndexOf('<')).trim()); return String((list[0] || {}).answer || ''); } catch (_) { return ''; }
}

/* Each thread's turns, oldest first, as thread/turns/list gives them: { id, items, status }. */
const turnsOf = new Map();
/* The turns still running here, by id: the same objects. */
const waiting = new Map();
const keep = (threadId, turn) => { if (!turnsOf.has(threadId)) turnsOf.set(threadId, []); turnsOf.get(threadId).push(turn); };

function handle(method, params, fake) {
  const n = (threadId, turnId, m, p) => fake.send({ method: m, params: { threadId, turnId, ...p } });
  const end = (threadId, turn, status) => {
    turn.status = status;
    waiting.delete(turn.id);
    n(threadId, turn.id, 'turn/completed', { turn: { id: turn.id, items: [], status, error: null } });
  };
  if (method === 'turn/start') {
    const text = textOf(params);
    const answer = answerOf(text) || (/^[A-Z]$/.test(text) ? text : '');
    if (text !== 'ask and wait' && text !== 'ask and end' && !answer) return false;
    const turnId = `turn-${fake.uuid()}`;
    const { threadId } = params;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    const turn = { id: turnId, items: [userItem(`u-${turnId}`, text, params.clientUserMessageId)], status: 'inProgress', threadId };
    keep(threadId, turn);
    setImmediate(() => {
      n(threadId, turnId, 'turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      n(threadId, turnId, 'item/completed', { item: turn.items[0], completedAtMs: Date.now() });
      if (answer) {
        const said = { type: 'agentMessage', id: `m-${turnId}`, text: `Got ${answer}.`, phase: 'final_answer' };
        turn.items.push(said);
        n(threadId, turnId, 'item/completed', { item: said, completedAtMs: Date.now() });
        end(threadId, turn, 'completed');
        return;
      }
      const asked = asksItem(`ask-${turnId}`);
      turn.items.push(asked);
      n(threadId, turnId, 'item/started', { item: asked, startedAtMs: Date.now() });
      n(threadId, turnId, 'item/completed', { item: asked, completedAtMs: Date.now() });
      if (text === 'ask and end') { end(threadId, turn, 'completed'); return; }
      waiting.set(turnId, turn);
    });
    return true;
  }
  if (method === 'turn/steer' && waiting.has(params.expectedTurnId)) {
    const turn = waiting.get(params.expectedTurnId);
    const text = textOf(params);
    fake.reply({ turnId: turn.id });
    setImmediate(() => {
      const steered = userItem(`s-${turn.id}`, text, params.clientUserMessageId);
      const said = { type: 'agentMessage', id: `m-${turn.id}`, text: `Got ${answerOf(text) || text}.`, phase: 'final_answer' };
      turn.items.push(steered, said);
      n(turn.threadId, turn.id, 'item/started', { item: steered, startedAtMs: Date.now() });
      n(turn.threadId, turn.id, 'item/completed', { item: steered, completedAtMs: Date.now() });
      n(turn.threadId, turn.id, 'item/completed', { item: said, completedAtMs: Date.now() });
      end(turn.threadId, turn, 'completed');
    });
    return true;
  }
  if (method === 'turn/interrupt' && waiting.has(params.turnId)) {
    const turn = waiting.get(params.turnId);
    fake.reply({});
    setImmediate(() => end(turn.threadId, turn, 'interrupted'));
    return true;
  }
  if (method === 'thread/turns/list' && turnsOf.has(params.threadId)) {
    fake.reply({ data: turnsOf.get(params.threadId).map((t) => ({ id: t.id, items: t.items.slice(), status: t.status, error: null,
      startedAt: 1797000000, completedAt: t.status === 'inProgress' ? null : 1797000001 })), nextCursor: null });
    return true;
  }
  return false;
}

module.exports = { handle, ASKED, asksItem, userItem };
