// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window step codex-own (test/vscode/chat/lib/codex-own.js) answers its request with the key 3, which the page takes
 * only while it holds the focus itself (media/chat.js keysAnswer). VS Code gives a tab's page the focus in two steps,
 * the frame around the page first and the page a moment later, and after a tab in front of it closes the second step
 * at times does not come: the key then goes to the frame around the page and nothing answers. The step's pressInPage
 * puts the focus in the page first, as the user's click does, and presses the key only once the page has it with no
 * text field holding it. These checks run it over stand-ins for the window and the page that start as VS Code leaves
 * them then. And the plan's tab the step opens beside the conversation can be there a moment before it is in front, so
 * the step reads the tabs until it is.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const nodeVm = require('vm');

const STEP_FILE = path.join(__dirname, '..', '..', '..', 'test', 'vscode', 'chat', 'lib', 'codex-own.js');
const STEP = require(STEP_FILE);

/* The window and the page of a conversation tab as the step drives them. The page's document reports `focused` and
   its focused element; a click of the pointer on the page gives it the focus, on its message box `#input` the box's,
   unless `clickable` is false (something covers the page). The window's keyboard sends a key to the page while the
   page has the focus, else to the frame around it, and records where each went and what held the focus then. */
function standIns({ focused = false, active = 'BODY', clickable = true } = {}) {
  const state = { focused, active };
  const keys = [];
  const node = (tagName) => ({ tagName, blur() { if (state.active === tagName) state.active = 'BODY'; } });
  const nodes = { BODY: node('BODY'), TEXTAREA: node('TEXTAREA') };
  const document = { hasFocus: () => state.focused, get activeElement() { return nodes[state.active]; } };
  const chat = {
    click: async (sel) => {
      if (!clickable) throw new Error(`nothing to click at ${sel}`);
      state.focused = true;
      state.active = sel === '#input' ? 'TEXTAREA' : 'BODY';
    },
    evaluate: async (fn, arg) => nodeVm.runInNewContext(`(${fn.toString()})(arg)`, { document, arg }),
  };
  const page = { keyboard: { press: async (key) => { keys.push({ key, to: state.focused ? 'page' : 'frame', held: state.active }); } } };
  /* The bounded wait, without the clock: the condition is asked a set number of times. */
  const until = async (fn) => {
    for (let i = 0; i < 20; i++) { const v = await fn(); if (v) return v; }
    return null;
  };
  return { t: { page, until }, chat, keys, state };
}

test('with the frame around the page holding the focus, as VS Code leaves it, the key goes to the page, out of its text fields', async () => {
  assert.equal(typeof STEP.pressInPage, 'function', 'codex-own.js exports pressInPage');
  const s = standIns({ focused: false, active: 'BODY' });
  assert.equal(await STEP.pressInPage(s.t, s.chat, '3'), true);
  assert.deepEqual(s.keys, [{ key: '3', to: 'page', held: 'BODY' }]);
});

test('with the focus in the page\'s message box, the key is pressed once the box has given it up', async () => {
  assert.equal(typeof STEP.pressInPage, 'function', 'codex-own.js exports pressInPage');
  const s = standIns({ focused: true, active: 'TEXTAREA' });
  assert.equal(await STEP.pressInPage(s.t, s.chat, '3'), true);
  assert.deepEqual(s.keys, [{ key: '3', to: 'page', held: 'BODY' }]);
});

test('a page that does not get the focus gets no key: false, and nothing pressed', async () => {
  assert.equal(typeof STEP.pressInPage, 'function', 'codex-own.js exports pressInPage');
  const s = standIns({ focused: false, clickable: false });
  assert.equal(await STEP.pressInPage(s.t, s.chat, '3'), false);
  assert.deepEqual(s.keys, []);
});

test('the step presses its number key through pressInPage, and no key straight to the window', () => {
  const src = fs.readFileSync(STEP_FILE, 'utf8');
  const run = src.slice(src.indexOf('async function run('));
  assert.match(run, /const pressed = await pressInPage\(t, chat, '3'\);\n\s*const answered = pressed && await until\(/);
  assert.doesNotMatch(run, /page\.keyboard\.press\(/);
});

test('the plan\'s tab is checked once it is in front, as it comes there a moment after it opens, not as soon as it is there', () => {
  const src = fs.readFileSync(STEP_FILE, 'utf8');
  assert.match(src, /const tab = await until\(async \(\) => \{ planTabs = await call\(PLAN_TABS\); return planTabs\.length === 1 && planTabs\[0\]\.active \? planTabs : null; \}, 10000\);/);
  assert.match(src, /check\(!!tab && tab\[0\]\.label === 'Fix x\.js', "a click on the plan's title opens the plan's tab, Fix x\.js, in front", tab \|\| planTabs\);/);
});
