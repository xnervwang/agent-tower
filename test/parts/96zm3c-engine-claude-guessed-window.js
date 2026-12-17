// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The share over a Claude Code page's calls in a conversation's first turn, when the model list gives the window
 * Claude Code's list gives a model it knows no window of (200,000) and the model's own is a million: the calls wait
 * for the window the program reports (chat/src/ui/view-model.js callWindow, the turn's windowGuessed) and then have
 * their share of it, as Claude Code Plus writes no share without a window. A turn after one that reported its window
 * counts in it at once; an OpenCode page counts in its list's window. With made-up ids.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const use = (contextUsed, more = {}) => ({ type: 'usage', input: 2, output: 76, cacheRead: contextUsed - 78, cacheWrite: 0, contextUsed, model: 'claude-stand-in-1', ...more });
  const listed = { type: 'ui.model', model: { id: 'claude/claude-stand-in-1', name: 'Stand-in 1', vendor: 'anthropic', contextWindow: 200000 } };
  const reduce = (engine, evs) => VM.reduceAll([{ type: 'ui.agent', engine }, listed, ...evs], null, () => 9000);
  const calls = (s) => s.items.filter((it) => it.kind === 'tool').map((it) => it.callFigures);
  const start = (id, at) => ({ type: 'turnStart', turnId: id, at, modelId: 'claude/claude-stand-in-1' });
  const turn = (id, at, more) => [start(id, at),
    { type: 'toolCall', id: `${id}-read`, name: 'Read', input: { file_path: '/w/notes.txt' }, replyId: `${id}-m1`, at: at + 100 }, use(21146),
    { type: 'toolResult', id: `${id}-read`, content: 'first line', isError: false, at: at + 200 },
    { type: 'text', delta: 'Done.', replyId: `${id}-m2`, at: at + 300 }, use(21146), ...more];
  const ended = (id, at) => [use(21146, { contextWindow: 1000000, costUsd: 0.01 }), { type: 'turnEnd', turnId: id, reason: 'endTurn', at: at + 400 }];

  const running = reduce('claude', turn('T1', 1000, []));
  eq(calls(running), ['stand-in-1'], 'while the first turn runs on the list\'s window alone, the call shows no share, not 11% of 200,000');
  const one = reduce('claude', turn('T1', 1000, ended('T1', 1000)));
  eq(calls(one), ['ctx 2% · stand-in-1'], 'once the program reports the model\'s million, the call has its share of it');
  eq(one.items.filter((it) => it.callFacts).length, 0, 'and nothing waits for it any more');
  const two = reduce('claude', [...turn('T1', 1000, ended('T1', 1000)), ...turn('T2', 3000, [])]);
  eq(calls(two)[1], 'ctx 2% · cost $0.010 · stand-in-1', 'in the next turn the call counts in the window the first turn reported, at once');

  /* The model list comes once the turn has begun, as when the program starts with the conversation's first message. */
  const late = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, evs[0], listed, ...evs.slice(1)], null, () => 9000);
  eq(calls(late(turn('T1', 1000, []))), ['stand-in-1'], 'a model list that comes after the turn began gives it no window to count the call in either');
  eq(calls(late(turn('T1', 1000, ended('T1', 1000)))), ['ctx 2% · stand-in-1'], 'and the call has its share once the program reports the window');

  const other = reduce('opencode', turn('T1', 1000, []));
  eq(calls(other)[0].startsWith('ctx 11%'), true, 'an OpenCode page counts in its list\'s window at once, as before');
};
