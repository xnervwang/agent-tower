// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An open Codex conversation's lastReplyAt (src/engines/codex/conversation.js) is when it last said something: a turn
 * whose reply after its last tool call is a dash or [[quiet]] (chat/src/host/quiet-turn.js) leaves it where it was
 * before that turn, while the turn runs and once it ends, so that the session list does not mark the conversation
 * unread for it. A tool call with no reply after it yet, and a reply that says more than a dash, move it. Codex's
 * notifications are given to the conversation one by one, with its clock set for each.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { createConversation } = require(path.join(root, 'src', 'engines', 'codex', 'conversation.js'));
  let clock = 1797000000000;
  const server = { exited: false, pid: 1, request: async () => ({}) };
  const conv = createConversation({ server, thread: { id: 'th', cwd: '/w' }, model: 'gpt-test', now: () => clock });
  let seq = 0;
  let turnId = '';
  const n = (method, params) => conv._onNotification(method, { threadId: 'th', turnId, ...params });
  const at = (ms) => { clock = ms; };
  const start = (ms) => { at(ms); turnId = `t${++seq}`; n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } }); };
  /* The model's message, streamed in `parts`, each at the next second. */
  const say = (ms, ...parts) => {
    const item = `m${++seq}`;
    at(ms);
    n('item/started', { item: { type: 'agentMessage', id: item, text: '' }, startedAtMs: clock });
    for (const [k, delta] of parts.entries()) { at(ms + k * 1000); n('item/agentMessage/delta', { itemId: item, delta }); }
    n('item/completed', { item: { type: 'agentMessage', id: item, text: parts.join('') }, completedAtMs: clock });
  };
  const run = (ms) => {
    const cmd = { type: 'commandExecution', id: `c${++seq}`, command: 'true', cwd: '/w', status: 'inProgress', commandActions: [], aggregatedOutput: null, exitCode: null, durationMs: null, processId: null, source: 'agent' };
    at(ms);
    n('item/started', { item: cmd, startedAtMs: clock });
    n('item/completed', { item: { ...cmd, status: 'completed', aggregatedOutput: '', exitCode: 0, durationMs: 5 }, completedAtMs: clock });
  };
  const end = (ms) => { at(ms); n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } }); };
  try {
    start(1797000010000); say(1797000011000, 'Here is the plan.'); end(1797000012000);
    eq(conv.lastReplyAt, 1797000011000, 'a turn that says something sets the last reply');

    start(1797000020000); say(1797000021000, '-'); end(1797000022000);
    eq(conv.lastReplyAt, 1797000011000, 'a turn that answers only with a dash leaves it as it was');

    start(1797000030000); say(1797000031000, '[[quiet]]'); end(1797000032000);
    eq(conv.lastReplyAt, 1797000011000, 'and so does one that answers only with [[quiet]]');

    start(1797000040000); say(1797000041000, 'Looking.'); run(1797000042000);
    const midTurn = conv.lastReplyAt;
    say(1797000043000, '-');
    const afterDash = conv.lastReplyAt;
    end(1797000044000);
    eq([midTurn, afterDash, conv.lastReplyAt], [1797000042000, 1797000011000, 1797000011000],
      'a tool call with nothing after it yet moves it while the turn runs; a dash after the call takes that back, and the turn leaves it as it was');

    start(1797000050000); say(1797000051000, '-', ' one more thing to check'); end(1797000053000);
    eq(conv.lastReplyAt, 1797000052000, 'a reply that starts with a dash and says more moves it');

    start(1797000060000); say(1797000061000, '-'); run(1797000062000); end(1797000063000);
    eq(conv.lastReplyAt, 1797000062000, 'a turn that ends with a tool call and no reply after it moves it, as the page shows that call');

    /* A reply streamed in pieces: `parts` given one by one, each at the next second, with lastReplyAt read after each. */
    const stream = (ms, ...parts) => {
      const item = `m${++seq}`;
      const seen = [];
      at(ms);
      n('item/started', { item: { type: 'agentMessage', id: item, text: '' }, startedAtMs: clock });
      for (const [k, delta] of parts.entries()) { at(ms + k * 1000); n('item/agentMessage/delta', { itemId: item, delta }); seen.push(conv.lastReplyAt); }
      n('item/completed', { item: { type: 'agentMessage', id: item, text: parts.join('') }, completedAtMs: clock });
      return seen;
    };
    start(1797000070000);
    const quietPieces = stream(1797000071000, '[[qu', 'iet]]');
    end(1797000073000);
    eq([...quietPieces, conv.lastReplyAt], [1797000062000, 1797000062000, 1797000062000],
      'a [[quiet]] streamed in pieces leaves it as it was between its pieces too, so that a list read then marks nothing unread');

    start(1797000080000);
    const wordPieces = stream(1797000081000, '[[qu', 'estion]] is the word');
    end(1797000083000);
    eq([...wordPieces, conv.lastReplyAt], [1797000062000, 1797000082000, 1797000082000],
      'a reply that starts like [[quiet]] and then says something else moves it once it does');

    start(1797000090000);
    stream(1797000091000, '[[qu');
    end(1797000093000);
    eq(conv.lastReplyAt, 1797000091000, 'a turn that ends on the start of [[quiet]] said those words after all, and moves it to when it said them');
  } finally {
    conv.dispose();
  }
};
