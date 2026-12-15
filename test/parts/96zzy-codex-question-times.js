// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The times of the questions a Codex conversation's model asks (request_user_input), between which the page's Question
 * row runs, as a Claude Code question's call row does:
 *   - the question and each way it is settled (answered, taken back by Codex, closed with the conversation) carry the
 *     time it happened (src/engines/codex/conversation.js), so a page drawn again from the events the window kept has
 *     them as the page that saw them come did;
 *   - a conversation read back from its rollout gives an answered question's settling the time Codex gave the model the
 *     answers, the time of the call's output (src/engines/codex/items.js, mapper.js); a question left without an output
 *     has no settling and no end.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createConversation } = require(path.join(dir, 'conversation.js'));
  const { historyEvents } = require(path.join(dir, 'mapper.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const { historyFor } = require(path.join(root, 'chat', 'src', 'host', 'history.js'));
  const T0 = Date.UTC(2026, 11, 15, 10, 0, 0);
  const questions = [{ id: 'color', header: 'Color', question: 'Which color should the chart use?', isOther: false,
    options: [{ label: 'Blue', description: 'Calm' }, { label: 'Red', description: 'Loud' }] }];
  const codexPage = (events) => vm.reduceAll([{ type: 'ui.agent', engine: 'codex' }, ...events], vm.initialState(), T0 + 600000);
  const rows = (s) => s.items.filter((it) => it.kind === 'question').map((it) => [it.at, it.doneAt === undefined ? null : it.doneAt, it.decision]);

  /* ── asked and settled live ── */
  {
    let clock = T0;
    const tid = '01a2dddd-0000-7000-8000-000000000001';
    const conv = createConversation({ server: { request: async () => ({}), pid: 1 }, thread: { id: tid, cwd: '/w' }, channel: 'Test', channels: () => ['Test'], now: () => clock });
    const evs = [];
    conv.on((ev) => evs.push(ev));
    const ask = (n) => conv._onServerRequest('item/tool/requestUserInput', { threadId: tid, turnId: 't1', itemId: `q${n}`, isBlocking: true, autoResolutionMs: null, questions }, n);
    const answered = ask(1);
    clock = T0 + 9000;
    conv.respondQuestion('1', { action: 'accept', content: { color: 'Blue' } });
    await answered;
    clock = T0 + 10000;
    const takenBack = ask(2);
    clock = T0 + 12000;
    conv._onNotification('serverRequest/resolved', { threadId: tid, requestId: 2 });
    await takenBack;
    clock = T0 + 13000;
    const closed = ask(3);
    clock = T0 + 15000;
    conv.dispose();
    await closed;
    const asked = evs.filter((e) => e.type === 'question' || e.type === 'questionSettled');
    eq(asked.map((e) => [e.type, e.requestId, e.action || '', e.at]), [
      ['question', '1', '', T0], ['questionSettled', '1', 'accept', T0 + 9000],
      ['question', '2', '', T0 + 10000], ['questionSettled', '2', 'cancel', T0 + 12000],
      ['question', '3', '', T0 + 13000], ['questionSettled', '3', 'cancel', T0 + 15000],
    ], 'each question and each way it is settled, by the user, by Codex taking it back or with the conversation closed, carries the time it happened');
    const kept = historyFor([{ type: 'userMessage', text: 'Make the chart.', at: T0 - 1000 }, { type: 'turnStart', turnId: 't1', at: T0 - 1000 }, ...asked]).events;
    eq(rows(codexPage(kept)), [[T0, T0 + 9000, 'answered'], [T0 + 10000, T0 + 12000, 'dismissed'], [T0 + 13000, T0 + 15000, 'dismissed']],
      'so a page drawn again from the events the window kept has each Question row run from the question to how it was settled');
  }

  /* ── read back from the rollout ── */
  {
    const rollout = path.join(tmp('codex-question-times'), 'rollout.jsonl');
    const at = (s) => new Date(T0 + s * 1000).toISOString();
    const ask = (id, s) => ({ timestamp: at(s), type: 'response_item', payload: { type: 'function_call', name: 'request_user_input', call_id: id,
      arguments: JSON.stringify({ questions }), internal_chat_message_metadata_passthrough: { turn_id: 'turn-q' } } });
    const output = (id, s, answers) => ({ timestamp: at(s), type: 'response_item', payload: { type: 'function_call_output', call_id: id, output: JSON.stringify({ answers }) } });
    const done = (id, s) => ({ timestamp: at(s), type: 'event_msg', payload: { type: 'item_completed', turn_id: 'turn-q', item: { type: 'X', id } } });
    fs.writeFileSync(rollout, [
      { timestamp: at(0), type: 'session_meta', payload: { id: 'th-times' } },
      { timestamp: at(0), type: 'event_msg', payload: { type: 'task_started', turn_id: 'turn-q' } },
      done('u1', 1),
      ask('ask1', 2), output('ask1', 9, { color: { answers: ['Blue'] } }),
      { timestamp: at(10), type: 'response_item', payload: { type: 'message', id: 'a1', role: 'assistant', content: [] } }, done('a1', 10),
      ask('ask2', 11),
    ].map((r) => JSON.stringify(r)).join('\n') + '\n');
    const thread = { id: 'th-times', cwd: '/w', path: rollout, turns: [{ id: 'turn-q', status: 'completed', startedAt: T0 / 1000, completedAt: T0 / 1000 + 12, items: [
      { type: 'userMessage', id: 'u1', content: [{ type: 'text', text: 'Make the chart.' }] },
      { type: 'agentMessage', id: 'a1', text: 'Asking once more.' },
    ] }] };
    const evs = historyEvents(thread);
    eq(evs.filter((e) => e.type === 'question' || e.type === 'questionSettled').map((e) => [e.type, e.requestId, e.at]), [
      ['question', 'ask:turn-q:ask1', T0 + 2000], ['questionSettled', 'ask:turn-q:ask1', T0 + 9000], ['question', 'ask:turn-q:ask2', T0 + 11000],
    ], 'read back, an answered question is followed by its settling at the time of the call\'s output; one with no output has none');
    eq(rows(codexPage(evs)), [[T0 + 2000, T0 + 9000, 'answered'], [T0 + 11000, null, 'answered']],
      'and its Question row runs from the question to the answer, as live; the one with no output has no end');
  }
};
