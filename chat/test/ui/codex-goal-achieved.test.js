// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex goal on the chat page: the objective of a goal the user set is a message marked as a goal (Sent as goal), and
 * a goal achieved labels the turn that achieved it with "Goal achieved in <time>" under its reply, as Codex's own panel
 * has them; live, after the turn ended, without a turn named, again when the conversation is opened, and with the
 * label moving to the goal achieved last. The events are made up in the shapes src/engines/contract.js gives.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const T0 = Date.parse('2026-12-01T10:00:00Z');

const run = (events) => vm.reduceAll([{ type: 'ui.agent', engine: 'codex' }, ...events], vm.initialState(), T0 + 600000);
const turn = (id, at, text, more = [], start = {}) => [
  { type: 'turnStart', turnId: id, at, ...start },
  { type: 'text', delta: text, at: at + 1000 },
  ...more,
  { type: 'turnEnd', turnId: id, reason: 'endTurn', at: at + 2000 },
];
const achieved = (o = {}) => ({ objective: 'Keep the totals right', tokensUsed: 300, tokenBudget: null, timeUsedSeconds: 9, at: T0 + 21500, turnId: 'tB', ...o });
const marks = (s) => s.items.filter((it) => it.kind === 'figures').map((it) => [it.turn, it.goalAchieved == null ? null : it.goalAchieved]);

test("the objective of a goal the user set is the user's message, marked as a goal; another message is not", () => {
  const s = run([
    ...turn('tA', T0, 'Hello.'),
    { type: 'userMessage', text: 'Keep the totals right', at: T0 + 10000, goal: true },
    ...turn('tB', T0 + 10500, 'Working on the totals goal.', [], { unsolicited: true }),
    { type: 'userMessage', text: 'and one more thing', at: T0 + 30000 },
  ]);
  const users = s.items.filter((it) => it.kind === 'user');
  assert.deepEqual(users.map((u) => [u.text, u.goal === true]), [['Keep the totals right', true], ['and one more thing', false]]);
  assert.equal(users[0].turn, 'tB', 'it belongs to the turn Codex starts toward the goal');
  assert.equal(s.items.some((it) => it.kind === 'notice' && it.unsolicited), false, 'the turn Codex starts toward it has the message to explain it');
});

test('a goal marked complete in a turn labels that turn once it ends, and one heard after the turn ended labels it at once', () => {
  const live = run([
    ...turn('tA', T0, 'Goal set.'),
    { type: 'turnStart', turnId: 'tB', at: T0 + 20000 },
    { type: 'text', delta: 'All tests pass.', at: T0 + 21000 },
    { type: 'goal', goal: { status: 'complete', objective: 'Keep the totals right' }, achieved: achieved() },
    { type: 'turnEnd', turnId: 'tB', reason: 'endTurn', at: T0 + 22000 },
    { type: 'goal', goal: null },
  ]);
  assert.deepEqual(marks(live), [['tA', null], ['tB', 9]]);
  const late = run([...turn('tA', T0, 'Goal set.'), ...turn('tB', T0 + 20000, 'All tests pass.'), { type: 'goal', goal: null, achieved: achieved() }]);
  assert.deepEqual(marks(late), [['tA', null], ['tB', 9]]);
});

test('without a turn named, the turn that ran when it was marked, or the last that began before then', () => {
  const running = run([
    ...turn('tA', T0, 'Goal set.'),
    { type: 'turnStart', turnId: 'tB', at: T0 + 20000 },
    { type: 'goal', goal: null, achieved: achieved({ turnId: '' }) },
    { type: 'text', delta: 'Done.', at: T0 + 21800 },
    { type: 'turnEnd', turnId: 'tB', reason: 'endTurn', at: T0 + 22000 },
  ]);
  assert.deepEqual(marks(running), [['tA', null], ['tB', 9]]);
  const replayed = run([...turn('tA', T0, 'Goal set.'), ...turn('tB', T0 + 20000, 'Done.'), ...turn('tC', T0 + 40000, 'Later.'),
    { type: 'goal', achieved: achieved({ turnId: '', at: T0 + 21900 }) }]);
  assert.deepEqual(marks(replayed), [['tA', null], ['tB', 9], ['tC', null]]);
});

test('only the goal achieved last is shown, and a goal event without an achievement leaves the label', () => {
  const s = run([
    ...turn('tA', T0, 'First goal done.'),
    { type: 'goal', goal: null, achieved: achieved({ turnId: 'tA', timeUsedSeconds: 3 }) },
    { type: 'goal', goal: { status: 'active', objective: 'Next' } },
    ...turn('tB', T0 + 20000, 'Second goal done.'),
    { type: 'goal', goal: null, achieved: achieved({ turnId: 'tB', timeUsedSeconds: 27 }) },
    { type: 'goal', goal: null },
  ]);
  assert.deepEqual(marks(s), [['tA', null], ['tB', 27]]);
  assert.deepEqual(marks(run([...turn('tA', T0, 'x'), { type: 'goal', goal: null }])), [['tA', null]]);
});

test('the page draws the label in the reply\'s action row and Sent as goal from the message\'s mark; the window replays what the engine kept', () => {
  assert.match(PAGE, /placeFigures\(entry, item\);\n\s+endedTurns\.add\(item\.turn\);\n\s+placeChanges\(\);\n\s+paintAchieved\(entry, item\);/);
  assert.match(PAGE, /const cxMarks = hook\('marksGoal'\);\n\s*const on = \(cxMarks \? cxMarks\(\) : false\) && item\.goalAchieved != null && !!GBar;/);
  assert.match(PAGE, /\.\.\.\(AGENT === 'Codex' \? \{ callWord, marksGoal: cxYes \} : \{\}\)/);
  assert.match(PAGE, /entry\.achieved\.lastChild\.textContent = GBar\.achievedText\(item\.goalAchieved\);/);
  assert.match(PAGE, /const row = host && host\.acts \? host\.acts : entry\.row;/);
  assert.match(INDEX, /typeof inner\.achievedGoal === 'function'/);
  assert.match(INDEX, /events = \[\.\.\.\(Array\.isArray\(events\) \? events : \[\]\), \{ type: 'goal', achieved \}\];/);
});

test('the engine contract states the shapes the page reads: the goal mark of a message, the goal event and what was achieved', () => {
  const CONTRACT = fs.readFileSync(path.join(ROOT, '..', 'src', 'engines', 'contract.js'), 'utf8');
  assert.match(CONTRACT, /\{ type: 'userMessage', text: string, at: number, [^}]*goal\?: true \}/);
  assert.match(CONTRACT, /\{ type: 'goal', goal: Goal \| null, achieved\?: Achievement \}/);
  assert.match(CONTRACT, /@typedef \{\{ objective: string, tokensUsed: number, tokenBudget: number \| null, timeUsedSeconds: number, at: number, turnId: string \}\} Achievement/);
  assert.match(CONTRACT, /achievedGoal\?\(\): Achievement \| null \| Promise<Achievement \| null>,/);
  assert.match(CONTRACT, /'resume' while it is\n \* paused, blocked or at the usage limit/);
});
