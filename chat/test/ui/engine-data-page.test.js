// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the page makes of the data a Claude Code conversation's engine gives beside its events: a usage event outside any
 * turn that gives the newest reply its window, an edit's result numbered as in the file (`display.patch`), the level of
 * a line the program gave the user, and a compaction's summary as the panel's new look shows it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
const T0 = Date.UTC(2026, 11, 14, 12, 0, 0);
const MODEL = { id: 'claude/opus-5-5', name: 'Opus 5.5', contextWindow: 0 };

function claude(events) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduce(s, { type: 'ui.model', model: MODEL });
  let t = T0;
  for (const ev of events) { t += 1000; s = vm.reduce(s, ev, t); }
  return s;
}
const turn = (used) => [
  { type: 'turnStart', turnId: 't1', at: T0, modelId: 'claude/opus-5-5' },
  { type: 'userMessage', text: 'hi', at: T0 },
  { type: 'text', delta: 'Hello' },
  { type: 'usage', input: used, output: 10, cacheRead: 0, cacheWrite: 0, contextUsed: used, costUsd: 0.1 },
  { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: T0 + 2000 },
];
const lastFigures = (s) => s.items.filter((it) => it.kind === 'figures').pop();

test('a usage event after the turns, with the window, gives the newest reply its share of the context', () => {
  const before = claude(turn(150100));
  assert.match(lastFigures(before).text, /ctx 150\.1k/, 'no window yet: the reply says the tokens');
  const s = claude([...turn(150100), { type: 'usage', input: 0, output: 0, cacheRead: 0, cacheWrite: 0, contextUsed: 150100, contextWindow: 1000000 }]);
  const f = lastFigures(s);
  assert.equal(f.contextWindow, 1000000);
  assert.equal(f.contextPct, 15);
  assert.match(f.text, /ctx 15%/);
  assert.doesNotMatch(f.text, /150\.1k/);
});

test('that usage event leaves alone a reply that had its window, and one whose context it is not', () => {
  const had = claude([...turn(150100).slice(0, 3),
    { type: 'usage', input: 150100, output: 10, contextUsed: 150100, contextWindow: 200000, costUsd: 0.1 }, turn(0)[4],
    { type: 'usage', input: 0, output: 0, contextUsed: 150100, contextWindow: 1000000 }]);
  assert.equal(lastFigures(had).contextPct, 75, 'the window the reply was given stays');
  const other = claude([...turn(150100), { type: 'usage', input: 0, output: 0, contextUsed: 9000, contextWindow: 1000000 }]);
  assert.ok(!(lastFigures(other).contextWindow > 0));
  assert.match(lastFigures(other).text, /ctx 150\.1k/);
  const inTurn = claude([...turn(150100), { type: 'turnStart', turnId: 't2', at: T0 + 5000 },
    { type: 'usage', input: 0, output: 0, contextUsed: 150100, contextWindow: 1000000 }]);
  assert.match(lastFigures(inTurn).text, /ctx 150\.1k/, 'inside a turn the usage is that turn\'s');
});

const EDIT = { type: 'toolCall', id: 'e1', name: 'Edit', input: { file_path: '/w/a.txt', old_string: 'line5', new_string: 'LINE FIVE' }, at: T0 };
const PATCH = { path: '/w/a.txt', added: 1, removed: 1, rows: [
  { k: ' ', t: 'line4', o: 4, n: 4 }, { k: '-', t: 'line5', o: 5 }, { k: '+', t: 'LINE FIVE', n: 5 }, { k: ' ', t: 'line6', o: 6, n: 6 },
  { k: '@', t: '' }, { k: ' ', t: 'line9', o: 9, n: 9 }, { k: 'x', t: 'not a row' }, { k: ' ', t: 7 }] };

test("an edit's result with display.patch numbers the call's change as in the file", () => {
  const s = claude([turn(0)[0], EDIT, { type: 'toolResult', id: 'e1', content: 'updated', isError: false, display: { patch: PATCH }, at: T0 }]);
  const c = s.items.find((it) => it.kind === 'tool').change;
  assert.deepEqual(c.rows, [{ k: ' ', t: 'line4', o: 4, n: 4 }, { k: '-', t: 'line5', o: 5 }, { k: '+', t: 'LINE FIVE', n: 5 },
    { k: ' ', t: 'line6', o: 6, n: 6 }, { k: '@', t: '' }, { k: ' ', t: 'line9', o: 9, n: 9 }]);
  assert.deepEqual([c.kind, c.path, c.added, c.removed], ['edit', '/w/a.txt', 1, 1]);
});

test('an edit without display.patch, or one that failed, keeps the change its call gave', () => {
  const plain = claude([turn(0)[0], EDIT, { type: 'toolResult', id: 'e1', content: 'updated', isError: false, at: T0 }]);
  const was = plain.items.find((it) => it.kind === 'tool').change;
  assert.ok(was.rows.every((r) => r.o === undefined && r.n === undefined));
  const failed = claude([turn(0)[0], EDIT, { type: 'toolResult', id: 'e1', content: 'no', isError: true, display: { patch: PATCH }, at: T0 }]);
  assert.deepEqual(failed.items.find((it) => it.kind === 'tool').change.rows, was.rows);
  const empty = claude([turn(0)[0], EDIT, { type: 'toolResult', id: 'e1', content: 'updated', isError: false, display: { patch: { rows: [{ k: '@', t: '' }] } }, at: T0 }]);
  assert.deepEqual(empty.items.find((it) => it.kind === 'tool').change.rows, was.rows);
});

test("a line the program gave the user keeps its level, and the page draws a warning one with its sign", () => {
  const s = claude([{ type: 'other', kind: 'localCommand', id: 'informational:1:a', title: 'x is restricted', text: 'x is restricted. Using y instead.', level: 'warning', at: T0 },
    { type: 'other', kind: 'localCommand', id: 'informational:2:b', title: 'hello', text: 'hello', level: 'bogus', at: T0 }]);
  const [warn, other] = s.items.filter((it) => it.kind === 'other');
  assert.equal(warn.level, 'warning');
  assert.equal('level' in other, false);
  assert.match(PAGE, /const warned = NEW_LOOK && !rewound && item\.level === 'warning';/);
  assert.match(PAGE, /entry\.el\.replaceChildren\(entry\.lineTime, icon\('warning'\), entry\.lineBody\);/);
  assert.match(PAGE, /\} else if \(warned\) \{ warningLine\(entry, said, spans\); \} else entry\.lineBody\.replaceChildren/);
  assert.match(CSS, /\.notice\.level-local\.line-warning > \.codicon \{/);
  assert.equal(P.warningLead("claude-opus-5-5 is restricted by your organization's settings. Using claude-sonnet-5-5 instead."),
    "claude-opus-5-5 is restricted by your organization's settings");
  assert.equal(P.warningLead("Couldn't switch \"to\" it"), "Couldn't switch");
  assert.equal(P.warningLead(''), '');
});

const LEAD = 'This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.';
const VERBATIM = '\n\nThe messages after this summary are the most recent messages from before compaction, kept verbatim. The summary was written without seeing them, so something it says has not happened yet may already have happened in them.';
const GO_ON = '\nContinue the conversation from where it left off without asking the user any further questions. Resume directly — do not acknowledge the summary, do not recap what was happening, do not preface with "I\'ll continue" or similar. Pick up the last task as if the break never happened.';

test("a compaction's summary shows without the program's words around it in the new look", () => {
  const tools = '<system-reminder>\n<tools-used-before-summary>Bash, mcp__x__y, Read</tools-used-before-summary>\n</system-reminder>\n';
  assert.equal(P.compactShown(`${LEAD}\n\n${tools}Summary:\nThe user asked for X.${VERBATIM}`), 'The user asked for X.');
  assert.equal(P.compactShown(`${LEAD}\n\nSummary:\nDone Y.${GO_ON}`), 'Done Y.');
  assert.equal(P.compactShown(`${LEAD}\n\nJust this.`), 'Just this.');
  assert.equal(P.compactShown('A summary of its own.'), 'A summary of its own.');
  assert.equal(P.compactShown(`${LEAD}\n\n${VERBATIM}`), `${LEAD}\n\n${VERBATIM}`, 'nothing left: the whole text');
  assert.match(PAGE, /const summary = item\.summary && NEW_LOOK \? P\.compactShown\(item\.summary\) : item\.summary;/);
});
