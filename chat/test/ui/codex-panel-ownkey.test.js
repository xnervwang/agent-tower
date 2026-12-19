// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window step codex-own (test/vscode/chat/lib/codex-own.js) answers its request with the key 3, which the page takes
 * only while it holds the focus itself (media/chat.js keysAnswer). VS Code gives a tab's page the focus in two steps,
 * the frame around the page first and the page a moment later, and after a tab in front of it closes the second step
 * at times does not come: the key then goes to the frame around the page and nothing answers. The step's pressInPage
 * puts the focus in the page first, as the user's click does, on the blank top left of its log, since the request card
 * that waits takes the message box's place, and presses the key only once the page has it with no text field holding
 * it. These checks run it over stand-ins for the window and the page that start as VS Code leaves them then. And the
 * plan's tab the step opens beside the conversation can be there a moment before it is in front, so the step reads the
 * tabs until it is; before it clicks the plan's title, keyboardFound puts the keyboard in the page with VS Code having
 * found it there, which VS Code does only some time after the page has it, and a finding that comes after the plan's tab
 * opened would make the conversation's group active again. Both click the log where nothing is on it: the message
 * pinned over the log's top is not in the log and takes a click there. Then groupBack makes the conversation's group
 * active itself, with a click on the conversation's tab, a moment after the plan's tab took the keyboard, as VS Code does
 * when it finds the page's keyboard late, and the step checks that the tab comes to the front again
 * (src/host/plan-preview.js frontAgain).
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
  /* The log, whose left edge has nothing on it below the top, where the pinned message is (not in the log). */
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

test('the plan\'s tab is checked once it is in front again after the conversation\'s group came forward, as it comes there a moment after it opens, not as soon as it is there', () => {
  const src = fs.readFileSync(STEP_FILE, 'utf8');
  assert.match(src, /const tab = await until\(async \(\) => \{ planTabs = await call\(PLAN_TABS\); fronts = await call\(FRONTS_READ\)\.catch\(\(\) => \[\]\);\n\s*return planTabs\.length === 1 && planTabs\[0\]\.active && order\(fronts\)\.again > 0 \? planTabs : null; \}, 10000\);/);
  assert.match(src, /check\(back\.taken && back\.clicked && made\.chat > 0 && fronts\[made\.chat\]\.at - fronts\[made\.plan\]\.at < REFRONT_MS,/,
    'the step checks that it made the conversation\'s group active again within the time the host waits for it');
  assert.match(src, /check\(!!tab && tab\[0\]\.label === 'Fix x\.js', "a click on the plan's title opens the plan's tab, Fix x\.js, in front, and brings it to the front again when the conversation's group is made active a moment later",/);
  const run = src.slice(src.indexOf('async function run('));
  const click = run.indexOf("await chat.click('#log .plan-row .plan-link'");
  const back = run.indexOf('const back = await groupBack(t, chat, convTab);');
  assert.ok(click > 0 && back > click, 'groupBack comes after the click on the plan\'s title');
  assert.equal(run.slice(click, back).split('await ').length - 1, 1, 'nothing else is awaited between the click and groupBack');
  assert.ok(run.indexOf('const convTab = await call(FRONTS, uri)') < run.indexOf('await keyboardFound(t, chat, uri, '), 'what comes to the front is read from before keyboardFound');
});

/* The page and the window as groupBack drives them: the page holds the keyboard for `held` reads, then the plan's tab
   has it; the tab bar has the conversation's tab `tab` in front of its group (none when null). The clicks of the pointer
   are recorded with whether the page held the keyboard then, and the wait's bounds. */
function backStandIns({ held = 3, tab = 'Codex' } = {}) {
  const st = { reads: 0 };
  const clicks = [];
  const document = { hasFocus: () => st.reads++ < held };
  const chat = { evaluate: async (fn, arg) => nodeVm.runInNewContext(`(${fn.toString()})(arg)`, { document, arg }) };
  /* A locator over the tab bar: '.tabs-container .tab.active' filtered by a name that matches `tab`. */
  const locator = (sel, opts = {}) => ({ sel, opts, filter(f) { return locator(sel, { ...opts, ...f }); }, first() { return this; },
    boundingBox: async () => {
      if (sel !== '.tabs-container .tab.active' || !opts.has || tab == null) return null;
      const re = opts.has.opts.hasText;
      return opts.has.sel === '.label-name' && re instanceof RegExp && re.test(tab) && !re.test(`${tab} 2`) ? { x: 300, y: 40, width: 80, height: 30 } : null;
    } });
  const page = { locator, mouse: { click: async (x, y) => { clicks.push({ x, y, pageHeld: st.reads <= held }); } } };
  const waits = [];
  const until = async (fn, ms, every) => {
    waits.push([ms, every]);
    for (let i = 0; i < 20; i++) { const v = await fn(); if (v) return v; }
    return null;
  };
  return { t: { page, until }, chat, clicks, waits };
}

test("groupBack clicks the conversation's tab in front of its group once the plan's tab has taken the keyboard, read often, and clicks nothing when it never does", async () => {
  assert.equal(typeof STEP.groupBack, 'function', 'codex-own.js exports groupBack');
  const s = backStandIns({ held: 3 });
  assert.deepEqual(await STEP.groupBack(s.t, s.chat, 'Codex'), { taken: true, clicked: true });
  assert.deepEqual(s.clicks, [{ x: 340, y: 55, pageHeld: false }], 'the middle of the tab, after the page gave up the keyboard');
  assert.deepEqual(s.waits, [[5000, 10]], 'read every 10 ms, so that the click comes well within the time the host waits');
  const never = backStandIns({ held: 1000 });
  assert.deepEqual(await STEP.groupBack(never.t, never.chat, 'Codex'), { taken: false, clicked: false });
  assert.deepEqual(never.clicks, []);
  const notab = backStandIns({ held: 0, tab: null });
  assert.deepEqual(await STEP.groupBack(notab.t, notab.chat, 'Codex'), { taken: true, clicked: false }, 'no such tab in front: no click');
  assert.deepEqual(notab.clicks, []);
  const nolabel = backStandIns({ held: 0 });
  assert.deepEqual(await STEP.groupBack(nolabel.t, nolabel.chat, ''), { taken: true, clicked: false }, 'the conversation\'s tab not found: no click');
  const odd = backStandIns({ held: 0, tab: 'a.b (1)' });
  assert.deepEqual(await STEP.groupBack(odd.t, odd.chat, 'a.b (1)'), { taken: true, clicked: true }, 'a label is matched as it is, its . and ( included');
  assert.doesNotMatch(STEP.groupBack.toString(), /keyboard/, 'no key: a Cmd+1 pressed from the window does not switch groups on macOS');
});

/* The extension host and VS Code's editor groups as keyboardFound drives them: `front` is the active group's tab, 'chat'
   (the conversation's), 'file' (the file beside it) or ''. Opening the file gives it the keyboard: the page holds none
   and the file's group is the active one. A click on the page gives the page the keyboard, and VS Code finds it there
   only after `lag` more reads of the groups, making the conversation's group the active one then. `late` reads after
   the first opening of the file, VS Code finds the keyboard the page held before, making the conversation's group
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

test('keyboardFound clicks the page once the file beside it has the keyboard, and is done once VS Code has found the page holding it', async () => {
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

test('keyboardFound gives the file the keyboard again when VS Code finds the page\'s earlier keyboard late, and clicks only after that', async () => {
  const g = groupsStandIns({ lag: 2, late: 1 });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ownkey-')), 'beside.txt');
  const r = await STEP.keyboardFound(g.t, g.chat, 'agenttowerchat-session:/x', file);
  assert.equal(r.found, true);
  assert.deepEqual(g.log, ['open file', 'open file', 'click #log', 'close file, keyboard kept']);
});

test('keyboardFound says not found when VS Code never finds the page holding the keyboard, and still closes the file', async () => {
  const g = groupsStandIns({ lag: 1000 });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ownkey-')), 'beside.txt');
  const r = await STEP.keyboardFound(g.t, g.chat, 'agenttowerchat-session:/x', file);
  assert.equal(r.found, false);
  assert.deepEqual(g.log, ['open file', 'click #log', 'close file, keyboard kept']);
});

test('the step clicks the plan\'s title only after keyboardFound, and checks what it gave', () => {
  const src = fs.readFileSync(STEP_FILE, 'utf8');
  const run = src.slice(src.indexOf('async function run('));
  const found = run.indexOf('await keyboardFound(t, chat, uri, ');
  const click = run.indexOf("await chat.click('#log .plan-row .plan-link'");
  assert.ok(found > 0 && click > found, 'keyboardFound comes before the click on the plan\'s title');
  assert.match(run.slice(found, click), /check\(keys\.found, "the conversation's page holds the keyboard, and VS Code has found that it does, before the plan's title is clicked", keys\);/);
  assert.equal(run.slice(found, click).split('await ').length - 1, 1, 'nothing else is awaited between keyboardFound and the click');
});
