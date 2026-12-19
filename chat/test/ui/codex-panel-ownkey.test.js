// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window step codex-own (test/vscode/chat/lib/codex-own.js) answers its request with the key 3, which the page takes
 * only while it holds the focus itself (media/chat.js keysAnswer). VS Code gives a tab's page the focus in two steps,
 * the frame around the page first and the page a moment later, and after a tab in front of it closes the second step
 * at times does not come: the key then goes to the frame around the page and nothing answers. The step's pressInPage
 * puts the focus in the page first, as the user's click does, on the blank left edge of its log, since the request card
 * that waits takes the message box's place, and presses the key only once the page has it with no text field holding
 * it. These checks run it over stand-ins for the window and the page in that state. And the plan's tab the step opens
 * beside the conversation can exist a moment before it comes to the front, so the step reads the tabs until it does.
 * Before it clicks the plan's title, keyboardFound puts the keyboard in the page and waits until VS Code has found it
 * there: VS Code does that only some time after the page has the keyboard, and doing it after the plan's tab opened
 * would make the conversation's group active again. Both click the log where nothing is on it: the message pinned over
 * the log's top is not in the log and takes a click there.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const nodeVm = require('vm');
const os = require('os');

const STEP_FILE = path.join(__dirname, '..', '..', '..', 'test', 'vscode', 'chat', 'lib', 'codex-own.js');
const STEP = require(STEP_FILE);

/* The window and the page of a conversation tab as the step drives them. The page's document reports `focused` and
   its focused element; a click of the pointer on the page gives it the focus, on its message box `#input` the box's,
   unless `clickable` is false (something covers the page). The window's keyboard sends a key to the page while the
   page has the focus, else to the frame around it, and records where each went and what held the focus then. */
function standIns({ focused = false, active = 'BODY', clickable = true, box = true } = {}) {
  const state = { focused, active };
  const keys = [];
  const clicks = [];
  const node = (tagName) => ({ tagName, blur() { if (state.active === tagName) state.active = 'BODY'; } });
  const nodes = { BODY: node('BODY'), TEXTAREA: node('TEXTAREA'), DIV: node('DIV') };
  /* The log: the pinned message covers its top 40px, and its left edge is empty below that. */
  const log = { getBoundingClientRect: () => ({ x: 0, y: 0, width: 400, height: 300 }) };
  const pinned = { tagName: 'DIV' };
  const document = { hasFocus: () => state.focused, get activeElement() { return nodes[state.active]; },
    getElementById: (id) => (id === 'log' ? log : null), elementFromPoint: (x, y) => (y < 40 ? pinned : log) };
  const chat = {
    click: async (sel, opts = {}) => {
      if (!clickable || (sel === '#input' && !box)) throw new Error(`nothing to click at ${sel}`);
      if (sel === '#log' && (!opts.position || opts.position.y < 40)) throw new Error('<div id="pinned"> intercepts pointer events');
      clicks.push(sel);
      state.focused = true;
      state.active = sel === '#input' ? 'TEXTAREA' : sel === '#log' ? 'DIV' : 'BODY';
    },
    evaluate: async (fn, arg) => nodeVm.runInNewContext(`(${fn.toString()})(arg)`, { document, arg }),
  };
  const page = { keyboard: { press: async (key) => { keys.push({ key, to: state.focused ? 'page' : 'frame', held: state.active }); } } };
  /* The bounded wait, without the clock: the condition is asked a set number of times. */
  const until = async (fn) => {
    for (let i = 0; i < 20; i++) { const v = await fn(); if (v) return v; }
    return null;
  };
  return { t: { page, until }, chat, keys, state, clicks };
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

test('with the request card in the message box\'s place, the click on the page\'s log gives it the focus and the key goes to it', async () => {
  const s = standIns({ focused: false, active: 'BODY', box: false });
  assert.equal(await STEP.pressInPage(s.t, s.chat, '3'), true);
  assert.deepEqual(s.keys, [{ key: '3', to: 'page', held: 'BODY' }]);
  assert.deepEqual(s.clicks, ['#log']);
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

/* The extension host and VS Code's editor groups as keyboardFound drives them: `front` is the active group's tab, 'chat'
   (the conversation's), 'file' (the file beside it) or ''. Opening the file moves the keyboard to it: the page has none
   and the file's group is the active one. A click on the page gives it the keyboard, and VS Code finds it there
   only after `lag` more reads of the groups, making the conversation's group the active one then. `late` reads after
   the file first opens, VS Code finds the keyboard where the page had it before, making the conversation's group
   active again while the page holds none. Records every opening, click and closing in `log`. */
function groupsStandIns({ lag = 2, late = 0 } = {}) {
  const st = { front: 'chat', focused: false, found: -1, late: -1 };
  const log = [];
  const logNode = { getBoundingClientRect: () => ({ x: 0, y: 0, width: 400, height: 300 }) };
  const document = { hasFocus: () => st.focused, getElementById: (id) => (id === 'log' ? logNode : null), elementFromPoint: (x, y) => (y < 40 ? {} : logNode) };
  const chat = {
    click: async (sel, opts = {}) => {
      if (sel === '#log' && (!opts.position || opts.position.y < 40)) throw new Error('<div id="pinned"> intercepts pointer events');
      log.push(`click ${sel}`); st.focused = true; st.found = lag;
    },
    evaluate: async (fn, arg) => nodeVm.runInNewContext(`(${fn.toString()})(arg)`, { document, arg }),
  };
  const call = async (body) => {
    if (/showTextDocument/.test(body)) {
      log.push('open file');
      st.front = 'file';
      st.focused = false;
      if (late && st.late < 0) st.late = late;
      return true;
    }
    if (/tabGroups\.close\(t, true\)/.test(body)) { log.push('close file, keyboard kept'); return 1; }
    if (/tabGroups\.close/.test(body)) { log.push('close file'); return 1; }
    if (/activeTabGroup/.test(body)) {
      if (st.late > 0 && --st.late === 0) st.front = 'chat';
      if (st.found > 0 && --st.found === 0) st.front = 'chat';
      return st.front;
    }
    return null;
  };
  const until = async (fn) => {
    for (let i = 0; i < 20; i++) { const v = await fn(); if (v) return v; }
    return null;
  };
  return { t: { call, until }, chat, log, st };
}

test('keyboardFound clicks the page after the file beside it takes the keyboard, and returns when VS Code finds the keyboard in the page', async () => {
  assert.equal(typeof STEP.keyboardFound, 'function', 'codex-own.js exports keyboardFound');
  const g = groupsStandIns({ lag: 3 });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ownkey-')), 'beside.txt');
  const r = await STEP.keyboardFound(g.t, g.chat, 'agenttowerchat-session:/x', file);
  assert.equal(r.found, true);
  assert.equal(r.held, true);
  assert.equal(r.click, '');
  assert.deepEqual(g.log, ['open file', 'click #log', 'close file, keyboard kept']);
  assert.equal(fs.readFileSync(file, 'utf8'), '');
});

test('keyboardFound gives the file the keyboard again when VS Code reports the page\'s earlier keyboard late, and only then clicks', async () => {
  const g = groupsStandIns({ lag: 2, late: 1 });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ownkey-')), 'beside.txt');
  const r = await STEP.keyboardFound(g.t, g.chat, 'agenttowerchat-session:/x', file);
  assert.equal(r.found, true);
  assert.deepEqual(g.log, ['open file', 'open file', 'click #log', 'close file, keyboard kept']);
});

test('keyboardFound returns found: false when VS Code never sees the keyboard in the page, and still closes the file', async () => {
  const g = groupsStandIns({ lag: 1000 });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ownkey-')), 'beside.txt');
  const r = await STEP.keyboardFound(g.t, g.chat, 'agenttowerchat-session:/x', file);
  assert.equal(r.found, false);
  assert.deepEqual(g.log, ['open file', 'click #log', 'close file, keyboard kept']);
});

test('the step clicks the plan\'s title only after keyboardFound, and checks its result', () => {
  const src = fs.readFileSync(STEP_FILE, 'utf8');
  const run = src.slice(src.indexOf('async function run('));
  const found = run.indexOf('await keyboardFound(t, chat, uri, ');
  const click = run.indexOf("await chat.click('#log .plan-row .plan-link'");
  assert.ok(found > 0 && click > found, 'keyboardFound comes before the click on the plan\'s title');
  assert.match(run.slice(found, click), /check\(keys\.found, "VS Code has found the keyboard in the conversation's page before the plan's title is clicked", keys\);/);
  assert.equal(run.slice(found, click).split('await ').length - 1, 1, 'nothing else is awaited between keyboardFound and the click');
});
