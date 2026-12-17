// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The figures over a Claude Code or OpenCode page's rows of words and thinking, as Claude Code Plus writes them over every row of
 * the official panel: the official panel draws each block of a reply as a message of its own, so the context share,
 * the cost and the model stand over each row, a row of words between two calls included, as they stand over each
 * call. From the view model (chat/src/ui/view-model.js rowFigures) and the page's code (chat/media/chat.js), with
 * made-up ids. The rows of a Codex page keep the model alone.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const PAGE = fs.readFileSync(path.join(root, 'chat', 'media', 'chat.js'), 'utf8');
  const CSS = fs.readFileSync(path.join(root, 'chat', 'media', 'chat.css'), 'utf8');
  const use = (contextUsed, more = {}) => ({ type: 'usage', input: 10, output: 5, cacheRead: contextUsed - 15, cacheWrite: 0, contextUsed, contextWindow: 1000000, model: 'claude-opus-5-5', ...more });
  const reduce = (engine, evs) => VM.reduceAll([{ type: 'ui.agent', engine }, ...evs], null, () => 9000);
  /* Each row of words, thinking or a call with the figures over it, and the turn's own figures. */
  const lines = (s) => s.items.filter((it) => ['text', 'reasoning', 'tool', 'figures'].includes(it.kind))
    .map((it) => [it.kind === 'tool' ? it.name : it.kind === 'figures' ? 'turn' : `${it.kind}:${it.text}`, it.kind === 'tool' ? it.callFigures : it.kind === 'figures' ? it.text : it.rowModel]);
  const start = (id, at) => ({ type: 'turnStart', turnId: id, at, modelId: 'claude/claude-opus-5-5', effort: 'medium' });
  /* A turn of three replies: words and two calls side by side; a thought without words, words and a command; words. */
  const first = [start('T1', 1000),
    { type: 'text', delta: 'Step one.', replyId: 'm1', at: 1100 },
    { type: 'toolCall', id: 'ra', name: 'Read', input: { file_path: '/w/a.txt' }, replyId: 'm1', at: 1200 },
    { type: 'toolCall', id: 'rb', name: 'Read', input: { file_path: '/w/b.txt' }, replyId: 'm1', at: 1210 }, use(20000),
    { type: 'toolResult', id: 'ra', content: 'alpha', isError: false, at: 1300 }, { type: 'toolResult', id: 'rb', content: 'beta', isError: false, at: 1310 },
    { type: 'reasoning', delta: '', durationMs: 12000, replyId: 'm2', at: 1400 },
    { type: 'text', delta: 'Step two.', replyId: 'm2', at: 1500 },
    { type: 'toolCall', id: 'ls', name: 'Bash', input: { command: 'ls' }, replyId: 'm2', at: 1600 }, use(31000),
    { type: 'toolResult', id: 'ls', content: 'a.txt', isError: false, at: 1700 },
    { type: 'text', delta: 'Done.', replyId: 'm3', at: 1800 }, use(32000), use(32000, { costUsd: 0.05 }),
    { type: 'turnEnd', turnId: 'T1', reason: 'endTurn', at: 1900 }];

  /* ---------- a Claude Code page ---------- */
  const one = reduce('claude', first);
  eq(lines(one), [
    ['text:Step one.', 'ctx 2% · opus-5-5 medium'], ['Read', 'ctx 2% · opus-5-5 medium'], ['Read', 'ctx 2% · opus-5-5 medium'],
    ['reasoning:', 'ctx 3% · opus-5-5 medium'], ['text:Step two.', 'ctx 3% · opus-5-5 medium'], ['Bash', 'ctx 3% · opus-5-5 medium'],
    ['text:Done.', 'ctx 3% · opus-5-5 medium'], ['turn', 'ctx 3% · cost $0.050 · opus-5-5 medium']],
  'each row of words and thinking has the figures of the reply it came from, as each call of that reply has: both calls side by side, and the words between two calls');
  const second = reduce('claude', [...first, start('T2', 3000),
    { type: 'text', delta: 'Again.', replyId: 'm4', at: 3100 },
    { type: 'toolCall', id: 'r2', name: 'Read', input: { file_path: '/w/a.txt' }, replyId: 'm4', at: 3200 }, use(33000),
    { type: 'toolResult', id: 'r2', content: 'alpha', isError: false, at: 3300 },
    { type: 'reasoning', delta: 'Looking at it once more.', replyId: 'm5', at: 3400 },
    { type: 'text', delta: 'Done again.', replyId: 'm5', at: 3500 }, use(34000), use(34000, { costUsd: 0.02 }),
    { type: 'turnEnd', turnId: 'T2', reason: 'endTurn', at: 3600 }]);
  eq(lines(second).slice(8), [
    ['text:Again.', 'ctx 3% · cost $0.050 · opus-5-5 medium'], ['Read', 'ctx 3% · cost $0.050 · opus-5-5 medium'],
    ['reasoning:Looking at it once more.', 'ctx 3% · cost $0.050 · opus-5-5 medium'], ['text:Done again.', 'ctx 3% · cost $0.050 · opus-5-5 medium'],
    ['turn', 'ctx 3% · cost $0.070 · opus-5-5 medium']],
  'in a later turn a row of words or thinking has the cost so far, as the call beside it has');
  eq(lines(second).slice(0, 8), lines(one), 'the rows of the turn before keep their figures');

  /* While a reply streams, its row of words has the figures as they stand, and the reply's own once its usage comes. */
  const streaming = reduce('claude', first.slice(0, 7).concat([{ type: 'reasoning', delta: '', durationMs: 12000, replyId: 'm2', at: 1400 }, { type: 'text', delta: 'Step', replyId: 'm2', at: 1500 }]));
  eq(lines(streaming).slice(3), [['reasoning:', 'ctx 2% · opus-5-5 medium'], ['text:Step', 'ctx 2% · opus-5-5 medium']],
    'a row of words that is still coming has the figures of the reply before it until its own reply\'s usage');
  eq(lines(reduce('claude', [start('T1', 1000), { type: 'text', delta: 'Hello.', replyId: 'm1', at: 1100 }]))[0], ['text:Hello.', 'opus-5-5 medium'],
    'before any usage of the conversation a row of words has the model alone');

  /* A window not known yet: the share waits, as a call's does, and comes once the window is known. */
  const unwindowed = (more) => [start('T1', 1000), { type: 'text', delta: 'Looking.', replyId: 'm1', at: 1100 },
    { type: 'toolCall', id: 'ra', name: 'Read', input: { file_path: '/w/a.txt' }, replyId: 'm1', at: 1200 }, use(20000, { contextWindow: undefined }), ...more];
  const waits = reduce('claude', unwindowed([]));
  eq(lines(waits), [['text:Looking.', 'opus-5-5 medium'], ['Read', 'opus-5-5 medium']], 'with no window known, no share over the words, as over the call');
  const known = reduce('claude', unwindowed([{ type: 'toolResult', id: 'ra', content: 'x', isError: false, at: 1300 }, use(21000)]));
  eq(lines(known).slice(0, 2), [['text:Looking.', 'ctx 2% · opus-5-5 medium'], ['Read', 'ctx 2% · opus-5-5 medium']],
    'once the window is known the words have their share of it, as the call has');
  eq(known.items.filter((it) => it.callFacts).length, 0, 'and nothing waits for it any more');

  /* A pick that resolves to the model without the [1m] mark: the words' figures name it without the mark. */
  const marked = [{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 'T1', at: 1000, modelId: 'claude/claude-opus-5-5[1m]', effort: 'medium' },
    { type: 'text', delta: 'Looking.', replyId: 'm1', at: 1100 }, use(20000, { model: 'claude/claude-opus-5-5[1m]', contextWindow: undefined })];
  const pick = { type: 'ui.pick', resolvedModel: 'global.anthropic.claude-opus-5-5' };
  const pickedLate = VM.reduceAll([...marked, pick, use(21000, { model: 'claude/claude-opus-5-5[1m]' })], null, () => 9000);
  eq(pickedLate.items.find((it) => it.kind === 'text').rowModel, 'ctx 2% · opus-5-5 medium', 'the share it waited for comes with the model named without the mark');
  const pickedAfter = VM.reduceAll([...marked, use(21000, { model: 'claude/claude-opus-5-5[1m]' }), pick], null, () => 9000);
  eq(pickedAfter.items.find((it) => it.kind === 'text').rowModel, 'ctx 2% · opus-5-5 medium', 'words written before the pick resolves name the model without the mark once it does');

  /* The program's count read as a request is answered goes on the calls of the newest reply, as before; its row of
     words keeps the figures it had, as Claude Code Plus keeps the figures of a row once a newer one shows. */
  const asked = reduce('claude', [start('T1', 1000), { type: 'text', delta: 'Editing.', replyId: 'm1', at: 1100 },
    { type: 'toolCall', id: 'e1', name: 'Edit', input: { file_path: '/w/c.txt', old_string: 'x', new_string: 'y' }, replyId: 'm1', at: 1200 },
    { type: 'toolCall', id: 'e2', name: 'Edit', input: { file_path: '/w/d.txt', old_string: 'x', new_string: 'y' }, replyId: 'm1', at: 1210 }, use(20000),
    { type: 'usage', input: 0, output: 0, cacheRead: 0, cacheWrite: 0, contextUsed: 20000, contextWindow: 1000000, costUsd: 0.12 }]);
  eq(lines(asked), [['text:Editing.', 'ctx 2% · opus-5-5 medium'], ['Edit', 'ctx 2% · cost $0.120 · opus-5-5 medium'], ['Edit', 'ctx 2% · cost $0.120 · opus-5-5 medium']],
    'a cost read after the reply\'s usage goes on its calls and not on its words');
  const later = reduce('claude', [start('T1', 1000),
    { type: 'toolCall', id: 'e1', name: 'Edit', input: { file_path: '/w/c.txt', old_string: 'x', new_string: 'y' }, replyId: 'm1', at: 1200 }, use(20000),
    { type: 'toolResult', id: 'e1', content: 'ok', isError: false, at: 1300 }, { type: 'text', delta: 'Next', replyId: 'm2', at: 1400 },
    { type: 'usage', input: 0, output: 0, cacheRead: 0, cacheWrite: 0, contextUsed: 20000, contextWindow: 1000000, costUsd: 0.04 }]);
  eq(lines(later), [['Edit', 'ctx 2% · opus-5-5 medium'], ['text:Next', 'ctx 2% · cost $0.040 · opus-5-5 medium']],
    'a cost that comes while the next reply\'s words are coming goes on those words, the newest row, and not on the calls before them');

  /* ---------- the other agents' pages ---------- */
  /* An OpenCode page writes the figures of each reply over its rows of words and thinking as over its calls. */
  const oc = reduce('opencode', first);
  eq(lines(oc), [
    ['text:Step one.', 'ctx 2% · claude-opus-5-5 medium'], ['Read', 'ctx 2% · claude-opus-5-5 medium'], ['Read', 'ctx 2% · claude-opus-5-5 medium'],
    ['reasoning:', 'ctx 3% · claude-opus-5-5 medium'], ['text:Step two.', 'ctx 3% · claude-opus-5-5 medium'], ['Bash', 'ctx 3% · claude-opus-5-5 medium'],
    ['text:Done.', 'ctx 3% · claude-opus-5-5 medium'], ['turn', 'ctx 3% · cost $0.05 · claude-opus-5-5 medium']],
  'on an OpenCode page each row of words and thinking has the figures of the reply it came from, as each call of that reply has');
  const ocSecond = reduce('opencode', [...first, start('T2', 3000),
    { type: 'text', delta: 'Again.', replyId: 'm4', at: 3100 },
    { type: 'toolCall', id: 'r2', name: 'Read', input: { file_path: '/w/a.txt' }, replyId: 'm4', at: 3200 }, use(33000),
    { type: 'toolResult', id: 'r2', content: 'alpha', isError: false, at: 3300 }]);
  eq(lines(ocSecond).slice(8, 10).map(([, f]) => f), lines(ocSecond).slice(8, 10).map(() => lines(ocSecond)[9][1]), 'in a later turn an OpenCode row of words has what the call beside it has');
  for (const [engine, model] of [['codex', 'claude-opus-5-5 medium']]) {
    const s = reduce(engine, first);
    const words = s.items.filter((it) => it.kind === 'text' || it.kind === 'reasoning');
    eq(words.slice(1).map((it) => it.rowModel), words.slice(1).map(() => model), `on a page of ${engine} the rows of words and thinking keep the model alone`);
    eq(s.items.filter((it) => it.kind === 'tool').map((it) => it.callFigures), ['ctx 2% · claude-opus-5-5 medium', 'ctx 2% · claude-opus-5-5 medium', 'ctx 3% · claude-opus-5-5 medium'],
      `on a page of ${engine} the calls keep their figures`);
  }

  /* ---------- the page ---------- */
  eq(/if \(AGENT !== 'Codex'\) P\.figuresInto\(entry\.rowModel, \{ text, durationMs: 0 \}, partsOff\(\)\);\n\s*else put\(entry\.rowModel, text\);/.test(PAGE), true,
    'a Claude Code or OpenCode page writes a thinking row\'s figures part by part, without those a setting turns off, as a call\'s; a Codex page writes the model as it was');
  eq(PAGE.includes("if (AGENT !== 'Codex') for (const e of nodes.values()) if (e.rowModel && e.item && e.item.kind === 'reasoning') thoughtModelInto(e, e.item);"), true,
    'and writes them again when a setting turns a part off or on');
  eq(/\ndetails\.reasoning:not\(\.aside\) > summary > \.call-figures > \.fig-sep::after \{\n\s*content: '\\200b';\n\s*white-space: normal;\n\}/.test(CSS), true,
    'a thinking row whose figures are written part by part may break after the dot that follows each of them');
  const narrow = CSS.indexOf('\n@container (max-width: 600px) {\n  body .msg.reply.tl > .meta {');
  const words = narrow >= 0 ? CSS.slice(narrow, CSS.indexOf('\n}\n', narrow)) : '';
  eq(/\n  body:is\(\[data-agent="Claude Code"\], \[data-agent="OpenCode"\]\) \.msg\.reply\.tl > \.meta:not\(\.with-figures\) \{\n\s*line-height: 16px;\n\s*\}/.test(words), true,
    'in a narrow log a Claude Code or OpenCode page\'s row of words has its line\'s lines as far apart as a call\'s (.tool > .meta), the turn\'s line under the last reply as it was');
  eq(/\n\.tool > \.meta \{\n\s*float: none;\n\s*display: block;\n\s*line-height: 16px;/.test(CSS), true, 'a call\'s line is 16px a line');
  eq(/const text = String\(\(item && \(item\.kind === 'text' \? item\.rowModel : item\.callFigures\)\) \|\| ''\);/.test(PAGE), true,
    'a row of words writes its figures where a call writes its own');
};
