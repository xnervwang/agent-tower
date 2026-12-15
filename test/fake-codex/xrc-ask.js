// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96zzx-codex-xrc-ask.js, loaded through FAKE_CODEX_EXTRA: a turn
 * whose model asks with request_user_input_async and then waits for the answer, as Codex 0.177 runs one.
 *
 *   turn/start          "ask and wait" asks Which color? (Red, Green, Blue) on an agentMessage item with delivery
 *                       "async" and stays in progress, as a model sleeping on clock.sleep does; "ask and end" asks
 *                       the same and ends the turn; a message that is the answers' reply starts a turn that says
 *                       which answer it got ("Got <answer>.") and ends
 *   turn/steer          into a turn "ask and wait" left running: the steered message as Codex echoes it (with the
 *                       clientUserMessageId it came with as clientId), then "Got <answer>." and the turn's end
 *   thread/turns/list   the turns each thread ran here, oldest first, their items as Codex keeps them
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

/* The turns still running here, by id: { threadId, items }. */
const waiting = new Map();
/* Each thread's turns, as thread/turns/list gives them. */
const turnsOf = new Map();
const keep = (threadId, turn) => { if (!turnsOf.has(threadId)) turnsOf.set(threadId, []); turnsOf.get(threadId).push(turn); };

function handle(method, params, fake) {
  const n = (threadId, turnId, m, p) => fake.send({ method: m, params: { threadId, turnId, ...p } });
  if (method === 'turn/start') {
    const text = textOf(params);
    const answer = answerOf(text);
    if (text !== 'ask and wait' && text !== 'ask and end' && !answer) return false;
    const turnId = `turn-${fake.uuid()}`;
    const { threadId } = params;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    const items = [userItem(`u-${turnId}`, text, params.clientUserMessageId)];
    setImmediate(() => {
      n(threadId, turnId, 'turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      n(threadId, turnId, 'item/completed', { item: items[0], completedAtMs: Date.now() });
      if (answer) {
        const said = { type: 'agentMessage', id: `m-${turnId}`, text: `Got ${answer}.`, phase: 'final_answer' };
        items.push(said);
        n(threadId, turnId, 'item/completed', { item: said, completedAtMs: Date.now() });
        keep(threadId, { id: turnId, items });
        n(threadId, turnId, 'turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
        return;
      }
      const asked = asksItem(`ask-${turnId}`);
      items.push(asked);
      n(threadId, turnId, 'item/started', { item: asked, startedAtMs: Date.now() });
      n(threadId, turnId, 'item/completed', { item: asked, completedAtMs: Date.now() });
      if (text === 'ask and end') {
        keep(threadId, { id: turnId, items });
        n(threadId, turnId, 'turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
        return;
      }
      waiting.set(turnId, { threadId, items });
    });
    return true;
  }
  if (method === 'turn/steer' && waiting.has(params.expectedTurnId)) {
    const turnId = params.expectedTurnId;
    const run = waiting.get(turnId);
    waiting.delete(turnId);
    const text = textOf(params);
    fake.reply({ turnId });
    setImmediate(() => {
      const steered = userItem(`s-${turnId}`, text, params.clientUserMessageId);
      const said = { type: 'agentMessage', id: `m-${turnId}`, text: `Got ${answerOf(text) || text}.`, phase: 'final_answer' };
      run.items.push(steered, said);
      n(run.threadId, turnId, 'item/completed', { item: steered, completedAtMs: Date.now() });
      n(run.threadId, turnId, 'item/completed', { item: said, completedAtMs: Date.now() });
      keep(run.threadId, { id: turnId, items: run.items });
      n(run.threadId, turnId, 'turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    });
    return true;
  }
  if (method === 'thread/turns/list' && turnsOf.has(params.threadId)) {
    fake.reply({ data: turnsOf.get(params.threadId).map((t) => ({ status: 'completed', startedAt: 1797000000, completedAt: 1797000001, error: null, ...t })), nextCursor: null });
    return true;
  }
  return false;
}

module.exports = { handle, ASKED };
