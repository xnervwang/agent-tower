// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how a Codex conversation's goal is set from the chat page and the questions Codex's own page asks about it:
 * goal mode in the box (/goal), the objective set as the goal with no message of its own (the engine gives the
 * objective as the user's message marked as a goal), Replace current goal? when it works toward another, no question
 * about a paused goal (Codex's panel leaves it paused), a complete goal cleared, and Sent as goal under the message
 * marked as a goal. The goals are made up in Codex's shape.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const T = require('../../media/codex-turn.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function until(ok) { for (let i = 0; i < 100 && !ok(); i++) await settle(); }

function setup(goal, answers = {}) {
  const vscode = createFakeVscode();
  const asked = [];
  vscode.window.showWarningMessage = async (title, opts, ...b) => { asked.push([title, b]); return answers.warn; };
  vscode.window.showInformationMessage = async (title, opts, ...b) => { asked.push([title, b]); return answers.info; };
  const panel = createFakePanel();
  const conv = createFakeConversation({ turns: [] });
  conv.engine = 'codex';
  conv.calls = [];
  conv.now = goal;
  conv.goal = () => conv.now;
  conv.send = async (text) => { conv.calls.push(['send', text]); };
  conv.setGoal = async (wish) => { conv.calls.push(['setGoal', wish]); };
  conv.resumeGoal = async () => { conv.calls.push(['resumeGoal']); };
  conv.clearGoal = async () => { conv.calls.push(['clearGoal']); };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond: () => {} });
  return { vscode, panel, conv, chat, asked };
}
const goal = (status, objective = 'Make every test pass') => ({ status, objective, actions: [] });

test('in a conversation with no message yet the goal is set active and no message is sent for it', async () => {
  const { panel, conv, chat } = setup(null);
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    assert.equal(panel.posted.filter((m) => m.type === 'caps').pop().goal, true);
    panel.fromPage({ type: 'setGoal', objective: 'Ship the parser' });
    await until(() => conv.calls.length >= 1);
    await settle();
    assert.deepEqual(conv.calls, [['setGoal', { objective: 'Ship the parser', status: 'active' }]]);
  } finally { chat.dispose(); }
});

test('a conversation that works toward another goal asks Replace current goal? first; No keeps the words in the box', async () => {
  const yes = setup(goal('active'), { warn: 'Replace goal' });
  try {
    yes.conv.emit({ type: 'userMessage', text: 'hi', at: 1 });
    yes.panel.fromPage({ type: 'ready' });
    yes.panel.fromPage({ type: 'setGoal', objective: 'Something else' });
    await until(() => yes.conv.calls.length);
    assert.deepEqual(yes.asked[0], ['Replace current goal?', ['Replace goal']]);
    assert.deepEqual(yes.conv.calls, [['setGoal', { objective: 'Something else', status: 'active' }]], 'no /goal message in a conversation that has one');
  } finally { yes.chat.dispose(); }
  const no = setup(goal('active'));
  try {
    no.panel.fromPage({ type: 'ready' });
    no.panel.fromPage({ type: 'setGoal', objective: 'Something else' });
    await until(() => no.panel.posted.some((m) => m.type === 'draft'));
    assert.deepEqual(no.conv.calls, []);
    assert.equal(no.panel.posted.filter((m) => m.type === 'draft').pop().text, 'Something else');
  } finally { no.chat.dispose(); }
  const same = setup(goal('active', 'Same one'));
  try {
    same.conv.emit({ type: 'userMessage', text: 'hi', at: 1 });
    same.panel.fromPage({ type: 'ready' });
    same.panel.fromPage({ type: 'setGoal', objective: 'Same one' });
    await until(() => same.conv.calls.length);
    assert.deepEqual(same.asked, [], 'the same objective asks nothing');
  } finally { same.chat.dispose(); }
});

test('a paused goal is not asked about, opening with it or when it is paused later; a complete goal is cleared', async () => {
  const { panel, conv, chat, asked } = setup(goal('paused'), { info: 'Resume goal' });
  try {
    panel.fromPage({ type: 'ready' });
    await settle(60);
    conv.emit({ type: 'goal', goal: goal('active') });
    conv.emit({ type: 'goal', goal: goal('paused') });
    await settle(60);
    assert.deepEqual(asked, [], 'no Resume paused goal?');
    assert.deepEqual(conv.calls, [], 'and nothing resumed');
    conv.emit({ type: 'goal', goal: goal('complete') });
    await until(() => conv.calls.length >= 1);
    assert.deepEqual(conv.calls[0], ['clearGoal']);
  } finally { chat.dispose(); }
  const late = setup(null, { info: 'Resume goal' });
  try {
    late.panel.fromPage({ type: 'ready' });
    await settle();
    late.conv.emit({ type: 'goal', goal: goal('paused') });
    await settle(60);
    assert.deepEqual(late.asked, [], 'a paused goal read after the page opened');
  } finally { late.chat.dispose(); }
});

test('the page has goal mode with Codex\'s words, sends its words as the goal, and marks a message that set one', () => {
  assert.equal(T.GOAL_PLACEHOLDER, 'Describe your goal, define measurable outcomes for best results');
  assert.equal(T.GOAL_SENT, 'Sent as goal');
  assert.equal(T.sentAsGoal, undefined, 'whether a message set the goal is the engine\'s to say, not its words');
  assert.match(PAGE, /if \(menu\.kind === 'slash' && it\.page && it\.name === 'goal' && caps\.goal\) \{/);
  assert.match(PAGE, /if \(goalMode\) input\.placeholder = T\.GOAL_PLACEHOLDER;/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'setGoal', objective \}\);/);
  assert.match(PAGE, /const on = AGENT === 'Codex' && item\.goal === true;/);
  assert.match(PAGE, /entry\.goalMark\.append\(icon\('target'\), el\('span', null, T\.GOAL_SENT\)\);/);
});

test('the goal bar\'s Edit opens the page\'s Edit goal box with the objective, whose Save sets it without asking', async () => {
  let ran = 0;
  const { panel, conv, chat, asked } = setup(goal('active', 'Make every test pass'));
  chat.runPageCommand = () => { ran++; };
  try {
    conv.emit({ type: 'userMessage', text: 'hi', at: 1 });
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'pageCommand', name: 'goal', text: '' });
    await until(() => panel.posted.some((m) => m.type === 'editGoal'));
    assert.equal(panel.posted.filter((m) => m.type === 'editGoal').pop().objective, 'Make every test pass');
    assert.equal(ran, 0, 'not the host\'s input box');
    panel.fromPage({ type: 'setGoal', objective: 'Make every test pass, and lint', edit: true });
    await until(() => conv.calls.length);
    assert.deepEqual(conv.calls, [['setGoal', { objective: 'Make every test pass, and lint', status: 'active', edit: true }]], 'told it is an edit');
    assert.deepEqual(asked, [], 'Edit goal changes the goal it opened on, with no question');
  } finally { chat.dispose(); }
  assert.match(PAGE, /box\.append\(el\('div', 'goal-edit-title', 'Edit goal'\), area, row\);/);
  assert.match(PAGE, /const cancel = el\('button', 'secondary goal-edit-cancel', 'Cancel'\);/);
  assert.match(PAGE, /const save = el\('button', 'primary goal-edit-save', 'Save'\);/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'setGoal', objective: area\.value\.trim\(\), edit: true \}\);/);
  assert.match(PAGE, /\} else if \(m\.type === 'editGoal'\) \{\n\s*openGoalEdit\(m\.objective\);/);
});

test('Edit goal as Codex\'s own: 12 rows named Goal, Save only for other words, and the box waits for the save, saying when it failed', async () => {
  assert.match(PAGE, /area\.setAttribute\('aria-label', 'Goal'\);\n\s*area\.rows = 12;/);
  assert.doesNotMatch(PAGE, /area\.placeholder = T\.GOAL_PLACEHOLDER;/, 'no placeholder');
  assert.match(PAGE, /goalEdit\.save\.disabled = goalEdit\.saving \|\| !v \|\| v === goalEdit\.opened;/);
  assert.match(PAGE, /if \(m\.ok === true\) goalEdit\.close\(\);\n\s*else \{ goalEdit\.saving = false; goalEditPaint\(\); showNote\('Failed to save goal objective'\); \}/);
  const ok = setup(goal('active', 'Make every test pass'));
  try {
    ok.panel.fromPage({ type: 'ready' });
    await settle();
    ok.panel.fromPage({ type: 'setGoal', objective: 'Make every test pass, twice', edit: true });
    await until(() => ok.panel.posted.some((m) => m.type === 'goalSaved'));
    assert.equal(ok.panel.posted.find((m) => m.type === 'goalSaved').ok, true);
  } finally { ok.chat.dispose(); }
  const bad = setup(goal('active', 'Make every test pass'));
  bad.conv.setGoal = async () => { throw new Error('thread/goal/set failed'); };
  try {
    bad.panel.fromPage({ type: 'ready' });
    await settle();
    bad.panel.fromPage({ type: 'setGoal', objective: 'Other words', edit: true });
    await until(() => bad.panel.posted.some((m) => m.type === 'goalSaved'));
    assert.equal(bad.panel.posted.find((m) => m.type === 'goalSaved').ok, false);
  } finally { bad.chat.dispose(); }
});

test('Replace current goal? says what Codex\'s own does and shows the new goal', async () => {
  const s = setup(goal('active', 'Make every test pass'), { warn: undefined });
  const details = [];
  s.vscode.window.showWarningMessage = async (title, opts) => { details.push([title, opts.detail]); return undefined; };
  try {
    s.panel.fromPage({ type: 'ready' });
    await settle();
    s.panel.fromPage({ type: 'setGoal', objective: 'Ship the parser' });
    await until(() => details.length);
    assert.deepEqual(details[0], ['Replace current goal?', 'This will keep the chat but replace the saved goal with your current composer text\n\nShip the parser']);
  } finally { s.chat.dispose(); }
});

test('the goal mark is in the toolbar after the plan switch, its × is Clear goal, and going into goal mode turns plan mode off', () => {
  assert.match(PAGE, /off\.title = 'Clear goal';\n\s*off\.setAttribute\('aria-label', 'Clear goal'\);/);
  assert.match(PAGE, /planBtn\.after\(goalChip\);/);
  assert.match(PAGE, /if \(goalMode && !was && !planBtn\.hidden && T\.planOn\(lastOptions\)\) planBtn\.click\(\);/);
  assert.doesNotMatch(PAGE, /Leave goal mode|inputWrap\.before\(goalChip\)/);
});

test('Replace current goal? of a long composer text keeps to the screen, and Replace goal on the question asked again replaces it', async () => {
  const { MORE } = require('../../../src/long-dialog');
  const { probe, lines, problems } = require('../../../test/lib/long-dialog-probe');
  const s = setup(goal('active', 'Make every test pass'));
  const p = probe(s.vscode);
  const text = lines(300, 200, 'Goal step');
  try {
    s.panel.fromPage({ type: 'ready' });
    await settle();
    p.script(MORE, 'Replace goal');
    s.panel.fromPage({ type: 'setGoal', objective: text });
    await until(() => s.conv.calls.length);
    const [first, again] = p.calls;
    assert.deepEqual(problems(first), [], 'the question keeps to what fits on the screen');
    assert.ok(first.buttons.includes(MORE), `and has ${MORE}`);
    const set = (s.conv.calls[0] || [0, {}])[1].objective || '';
    assert.ok(set.length > 10000 && text.startsWith(set) && p.docs[0] && p.docs[0].text.includes(set), `${MORE} opens the whole text the box sent`);
    assert.deepEqual([again.message, again.detail, again.buttons], [first.message, first.detail, first.buttons], 'then the same question is asked again');
    assert.deepEqual(s.conv.calls, [['setGoal', { objective: set, status: 'active' }]], 'Replace goal there replaces the goal with the whole text');
  } finally { p.restore(); s.chat.dispose(); }
});
