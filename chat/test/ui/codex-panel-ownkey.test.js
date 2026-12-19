// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window step codex-own (test/vscode/chat/lib/codex-own.js) answers its request with the key 3, which a Codex page
 * takes only while the focus is in the request's card (media/chat.js numberInCard). VS Code gives a tab's page the focus
 * in two steps, the frame around the page first and the page a moment later, and after a tab in front of it closes the
 * second step at times does not come: the key then goes to the frame around the page and nothing answers. The step's
 * pressInPage first clicks a spot of the card that has nothing to press, as the user would, and presses the key only
 * once the card has the focus and no text field holds it. These checks run pressInPage against
 * stand-ins for the window and the page, set up in the state VS Code leaves them in after such a close. And the
 * plan's tab the step opens beside the conversation can be there a moment before it is in front, so the step reads the
 * tabs until it is; before it clicks the plan's title, keyboardFound puts the keyboard in the page with VS Code having
 * found it there, which VS Code does only some time after the page has it, and a finding that comes after the plan's tab
 * opened would make the conversation's group active again. Both click the log where nothing is on it: the message
 * pinned over the log's top is not in the log and takes a click there. Then groupBack clicks the conversation's tab a
 * moment after the plan's tab took the keyboard, making the conversation's group active the way VS Code does when it
 * registers the page's focus late, and the step checks that the plan's tab comes to the front again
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
   its focused element; a click of the pointer on the waiting request's card gives the page the focus, on the card,
   unless `clickable` is false (something covers the page), and with `card` false there is no card. The card's top
   left is its fold button, which a click there would press. The window's keyboard sends a key to the page while the
   page has the focus, else to the frame around it, and records where each went and what held the focus then. */
function standIns({ focused = false, active = 'BODY', clickable = true, card = true } = {}) {
  const state = { focused, active };
  const keys = [];
  const clicks = [];
  const cardNode = { tagName: 'DIV', getBoundingClientRect: () => ({ x: 0, y: 100, width: 400, height: 120 }) };
  const fold = { tagName: 'BUTTON', parentElement: cardNode, matches: () => true };
  cardNode.contains = (n) => n === cardNode || n === fold;
  const nodes = { BODY: { tagName: 'BODY' }, TEXTAREA: { tagName: 'TEXTAREA' }, CARD: cardNode };
  const document = { hasFocus: () => state.focused, get activeElement() { return nodes[state.active]; },
    querySelector: (sel) => (card && sel === STEP.CARD ? cardNode : null), elementFromPoint: (x, y) => (y < 112 ? fold : cardNode) };
  const chat = {
    click: async (sel, opts = {}) => {
      if (!clickable || !card || sel !== STEP.CARD) throw new Error(`nothing to click at ${sel}`);
      if (!opts.position || opts.position.y < 12) throw new Error('the click pressed the card\'s fold button');
      clicks.push(sel);
      state.focused = true;
      state.active = 'CARD';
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

test('with the frame around the page holding the focus, as VS Code leaves it, a click on an empty spot of the card focuses the card, and the key goes there', async () => {
  assert.equal(typeof STEP.pressInPage, 'function', 'codex-own.js exports pressInPage');
  assert.equal(STEP.CARD, '.permission:not(.settled)');
  const s = standIns({ focused: false, active: 'BODY' });
  assert.equal(await STEP.pressInPage(s.t, s.chat, '3'), true);
  assert.deepEqual(s.keys, [{ key: '3', to: 'page', held: 'CARD' }]);
  assert.deepEqual(s.clicks, ['.permission:not(.settled)'], 'the card, below its fold button');
});

test('with the focus in the page\'s message box, the key is pressed once the card has it', async () => {
  const s = standIns({ focused: true, active: 'TEXTAREA' });
  assert.equal(await STEP.pressInPage(s.t, s.chat, '3'), true);
  assert.deepEqual(s.keys, [{ key: '3', to: 'page', held: 'CARD' }]);
});

test('with no card, or a card that cannot get the focus, pressInPage returns false and presses nothing', async () => {
  const covered = standIns({ focused: false, clickable: false });
  assert.equal(await STEP.pressInPage(covered.t, covered.chat, '3'), false);
  assert.deepEqual(covered.keys, []);
  const none = standIns({ focused: true, active: 'BODY', card: false });
  assert.equal(await STEP.pressInPage(none.t, none.chat, '3'), false, 'the page holding the focus is not enough');
  assert.deepEqual(none.keys, []);
});

test('the step presses its number key through pressInPage, and no key straight to the window', () => {
  const src = fs.readFileSync(STEP_FILE, 'utf8');
  const run = src.slice(src.indexOf('async function run('));
  assert.match(run, /const pressed = await pressInPage\(t, chat, '3'\);\n\s*const answered = pressed && await until\(/);
  assert.doesNotMatch(run, /page\.keyboard\.press\(/);
});

test('the plan\'s tab is checked once it is in front again after the conversation\'s group came forward; it reaches the front a moment after it opens, so it is not checked as soon as it exists', () => {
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

/* Stand-ins for the page and the window in groupBack: the page holds the keyboard for `held` reads, then the plan's tab
   has it; the tab bar has the conversation's tab `tab` in front of its group (none when null). Each pointer click is
   recorded with whether the page held the keyboard at that moment, and so are the bounds of each wait. */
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

test("groupBack polls until the plan's tab has the keyboard, then clicks the conversation's tab in front of its group, and clicks nothing if the plan's tab never gets it", async () => {
  assert.equal(typeof STEP.groupBack, 'function', 'codex-own.js exports groupBack');
  const s = backStandIns({ held: 3 });
  assert.deepEqual(await STEP.groupBack(s.t, s.chat, 'Codex'), { taken: true, clicked: true });
  assert.deepEqual(s.clicks, [{ x: 340, y: 55, pageHeld: false }], 'the middle of the tab, after the page lost the keyboard');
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

test('keyboardFound clicks the page once the file beside it has the keyboard, and returns when VS Code registers the keyboard in the page', async () => {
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

test('keyboardFound gives the file the keyboard again when VS Code belatedly reports the keyboard the page held before, and only then clicks', async () => {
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
