// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message box's keys around Enter on every agent's page and on the side bar's home page (media/enter-keys.js,
 * media/composer.js enterAction, media/chat.js, src/host/chat-sidebar.js), as Claude Code's panel and Codex's composer
 * have them:
 *   Alt+Enter     a new line (Option+Enter on a Mac); the key also goes on to VS Code. On a Codex page with the list
 *                 under the box open, it is left to the list
 *   Ctrl+J        a new line on Claude Code and OpenCode pages while agentTower.chat.ctrlJInsertsNewline is on;
 *                 VS Code gets the key only on a Mac or as the second key of one of its chords. A Codex page does
 *                 not take it
 *   a list open   Ctrl or Cmd with Enter picks the list's row on Claude Code and OpenCode pages, as Enter does
 *   the home page its box sends as agentTower.chat.useCtrlEnterToSend says, or as Codex's Enter setting says on
 *                 Codex's home page; new lines work as on a conversation's page, and the box handles Select All,
 *                 Undo and Redo itself
 * The window step box-enter-keys presses them on each page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const EK = require('../../media/enter-keys.js');
const C = require('../../media/composer.js');
const CodexCmds = require('../../media/codex-cmds.js');
const sidebar = require('../../src/host/chat-sidebar.js');
const chatText = require('./page-text');
const ROOT = path.join(__dirname, '..', '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const PAGE = chatText.script();

/* A keydown event, Enter with no modifier by default, that records whether it was prevented and stopped. */
function key(o = {}) {
  const e = { key: 'Enter', keyCode: 13, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, isComposing: false, timeStamp: 0,
    prevented: false, stopped: false, ...o };
  e.preventDefault = () => { e.prevented = true; };
  e.stopPropagation = () => { e.stopped = true; };
  return e;
}
const ctrlJ = (o = {}) => key({ key: 'j', keyCode: 74, ctrlKey: true, ...o });
const altEnter = (o = {}) => key({ altKey: true, ...o });

/* A textarea holding `value` with the caret at its end. */
function box(value = 'one') {
  const b = { value, selectionStart: value.length, selectionEnd: value.length, scrollHeight: 40, scrollTop: 0, inputs: 0, selected: false,
    setSelectionRange(s, e) { this.selectionStart = s; this.selectionEnd = e; }, dispatchEvent() { this.inputs += 1; return true; }, focus() {}, select() { this.selected = true; } };
  return b;
}
/* A document whose execCommand edits `b` the way a browser's does, and fails for the commands in `refuse`. */
function doc(b, refuse = []) {
  return {
    cmds: [],
    body: { dataset: {} },
    listeners: [],
    addEventListener(type, fn, capture) { this.listeners.push({ type, fn, capture: capture === true }); },
    execCommand(cmd, _ui, arg) {
      this.cmds.push(cmd);
      if (refuse.includes(cmd)) return false;
      const put = cmd === 'insertLineBreak' ? '\n' : cmd === 'insertText' ? String(arg) : cmd === 'delete' ? '' : null;
      if (put === null) return true;
      b.value = b.value.slice(0, b.selectionStart) + put + b.value.slice(b.selectionEnd);
      b.selectionStart = b.selectionEnd = b.selectionStart + put.length;
      b.scrollHeight += put === '\n' ? 18 : 0;
      return true;
    },
  };
}

test('Alt+Enter is Enter with Alt alone, and not while an input method is composing', () => {
  assert.equal(EK.altEnterKey(altEnter()), true);
  assert.equal(EK.altEnterKey(altEnter({ shiftKey: true })), false);
  assert.equal(EK.altEnterKey(altEnter({ ctrlKey: true })), false);
  assert.equal(EK.altEnterKey(altEnter({ metaKey: true })), false);
  assert.equal(EK.altEnterKey(altEnter({ isComposing: true })), false);
  assert.equal(EK.altEnterKey(altEnter({ keyCode: 229 })), false);
  assert.equal(EK.altEnterKey(key()), false);
  assert.equal(EK.altEnterKey(null), false);
});

test('Ctrl+J is J with Ctrl alone, found by its key or its key code', () => {
  assert.equal(EK.ctrlJKey(ctrlJ()), true);
  assert.equal(EK.ctrlJKey(ctrlJ({ key: 'J' })), true, 'with Caps Lock on');
  assert.equal(EK.ctrlJKey(ctrlJ({ key: '\u043e' })), true, 'a layout giving another letter, by its key code');
  assert.equal(EK.ctrlJKey(ctrlJ({ shiftKey: true })), false);
  assert.equal(EK.ctrlJKey(ctrlJ({ altKey: true })), false);
  assert.equal(EK.ctrlJKey(ctrlJ({ metaKey: true })), false, 'Cmd+J is VS Code\'s on a Mac');
  assert.equal(EK.ctrlJKey(ctrlJ({ ctrlKey: false })), false);
  assert.equal(EK.ctrlJKey(ctrlJ({ isComposing: true })), false);
});

test('Ctrl+J is a new line on a Claude Code and an OpenCode page while the setting is on, never on a Codex page', () => {
  assert.equal(EK.takesCtrlJ('panel', true), true);
  assert.equal(EK.takesCtrlJ('panel', undefined), true, 'an unset setting counts as on');
  assert.equal(EK.takesCtrlJ('panel', false), false);
  assert.equal(EK.takesCtrlJ('panel', false), false);
  assert.equal(EK.takesCtrlJ('codex', true), false);
});

test('a key within CHORD_MS (five seconds) of Ctrl+K, Ctrl+M or Ctrl+; is the second of a chord; a modifier pressed alone does not count', () => {
  const watch = EK.chordWatch();
  assert.equal(watch(key({ key: 'k', keyCode: 75, ctrlKey: true, timeStamp: 1000 })), false);
  assert.equal(watch(key({ key: 'Control', keyCode: 17, ctrlKey: true, timeStamp: 1500 })), false, 'Ctrl held again');
  assert.equal(watch(ctrlJ({ timeStamp: 2000 })), true, 'Ctrl+K Ctrl+J');
  assert.equal(watch(ctrlJ({ timeStamp: 2100 })), false, 'a second Ctrl+J is not');
  watch(key({ key: 'm', keyCode: 77, ctrlKey: true, timeStamp: 3000 }));
  assert.equal(watch(ctrlJ({ timeStamp: 7999 })), true, 'Ctrl+M, within five seconds');
  watch(key({ key: ';', keyCode: 186, ctrlKey: true, timeStamp: 9000 }));
  assert.equal(watch(ctrlJ({ timeStamp: 14000 })), false, 'Ctrl+; five seconds before');
  watch(key({ key: 'k', keyCode: 75, ctrlKey: true, timeStamp: 20000 }));
  watch(key({ key: 'a', keyCode: 65, timeStamp: 20100 }));
  assert.equal(watch(ctrlJ({ timeStamp: 20200 })), false, 'another key between them ends the chord');
  assert.equal(EK.startsChord(key({ key: 'k', keyCode: 75, ctrlKey: true, shiftKey: true })), false, 'Ctrl+Shift+K does not start one');
});

test('a Ctrl+J taken as a new line goes on to VS Code only on a Mac or as the second key of a chord', () => {
  assert.equal(EK.ctrlJGoesOn(false, false), false);
  assert.equal(EK.ctrlJGoesOn(true, false), true);
  assert.equal(EK.ctrlJGoesOn(false, true), true);
});

test('a new line is inserted at the caret with the browser\'s editing commands, and the box scrolls down by the height it gained', () => {
  const b = box('ab');
  b.setSelectionRange(1, 2);
  const d = doc(b);
  assert.equal(EK.newLineIn(b, d), true);
  assert.deepEqual(d.cmds, ['insertLineBreak']);
  assert.equal(b.value, 'a\n');
  assert.equal(b.scrollTop, 18);
  /* A browser that refuses the command: newLineIn sets the value itself and fires an input event. */
  const r = box('ab');
  r.setSelectionRange(1, 1);
  assert.equal(EK.newLineIn(r, doc(r, ['insertLineBreak'])), true);
  assert.equal(r.value, 'a\nb');
  assert.equal(r.selectionStart, 2);
  assert.equal(r.inputs, 1);
});

test('with a list open, Ctrl or Cmd with Enter takes its row when the page passes modsPick, and sends otherwise', () => {
  const at = (o) => C.enterAction({ key: 'Enter', menu: true, ...o });
  assert.equal(at({ ctrlKey: true, modsPick: true }), 'accept');
  assert.equal(at({ metaKey: true, modsPick: true }), 'accept');
  assert.equal(at({ ctrlKey: true }), 'send', 'a Codex page, as before');
  assert.equal(at({ metaKey: true, ctrlEnter: true }), 'send');
  assert.equal(at({ shiftKey: true, ctrlKey: true, modsPick: true }), null, 'Shift with it stays a new line');
  assert.equal(at({}), 'accept');
  assert.equal(C.enterAction({ key: 'Enter', ctrlKey: true, modsPick: true }), 'send', 'no list: it sends');
});

/* Runs the part of the chat page's message box keydown handler that handles Alt+Enter and Ctrl+J (from the Alt+Enter
   check up to the Esc check) on `e`, with the page's state set from the options. `left` is true when that part passed
   the key on to the rest of the handler. */
function pageKeys(e, { agent = 'Claude Code', menu = null, ctrlJOn = true, mac = false, second = false, value = 'one' } = {}) {
  const at = PAGE.indexOf('    if (EK.altEnterKey(e)');
  const end = PAGE.indexOf('    /* Only Esc counts toward the two', at);
  assert.ok(at > 0 && end > at, 'the box\'s new line keys');
  const input = box(value);
  const document = doc(input);
  const run = new Function('e', 'EK', 'AGENT', 'menu', 'composerSet', 'MAC_KEYS', 'chordSecond', 'input', 'document', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${PAGE.slice(at, end)}\nreturn 'on';`);
  const out = run(e, EK, agent, menu, { ctrlJ: ctrlJOn }, mac, second, input, document);
  return { left: out === 'on', value: input.value, cmds: document.cmds, prevented: e.prevented, stopped: e.stopped };
}
const LIST = { items: [{ name: 'README.md' }], index: 0 };

test('Alt+Enter starts a new line on every page and goes on to VS Code; on a Codex page an open list takes it', () => {
  for (const agent of ['Claude Code', 'Codex', 'OpenCode']) {
    const r = pageKeys(altEnter(), { agent });
    assert.deepEqual([r.left, r.value, r.prevented, r.stopped], [false, 'one\n', true, false], agent);
  }
  for (const agent of ['Claude Code', 'OpenCode']) assert.equal(pageKeys(altEnter(), { agent, menu: LIST }).value, 'one\n', `${agent}, a list open`);
  const cx = pageKeys(altEnter(), { agent: 'Codex', menu: LIST });
  assert.deepEqual([cx.left, cx.value, cx.prevented], [true, 'one', false]);
  assert.equal(pageKeys(altEnter({ shiftKey: true })).left, true, 'Alt+Shift+Enter is Shift+Enter\'s');
});

test('Ctrl+J starts a new line on a Claude Code and an OpenCode page, and VS Code gets it only on a Mac or as the second key of a chord', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const r = pageKeys(ctrlJ(), { agent });
    assert.deepEqual([r.left, r.value, r.prevented, r.stopped], [false, 'one\n', true, true], agent);
    assert.equal(pageKeys(ctrlJ(), { agent, menu: LIST }).value, 'one\n', `${agent}, a list open`);
  }
  const mac = pageKeys(ctrlJ(), { mac: true });
  assert.deepEqual([mac.value, mac.stopped], ['one\n', false], 'on a Mac VS Code gets it too');
  const chord = pageKeys(ctrlJ(), { second: true });
  assert.deepEqual([chord.value, chord.stopped], ['one\n', false], 'Ctrl+K Ctrl+J goes on to VS Code');
  const off = pageKeys(ctrlJ(), { ctrlJOn: false });
  assert.deepEqual([off.left, off.value, off.prevented, off.stopped], [true, 'one', false, false], 'the setting off');
  const cx = pageKeys(ctrlJ(), { agent: 'Codex' });
  assert.deepEqual([cx.left, cx.value, cx.prevented, cx.stopped], [true, 'one', false, false], 'a Codex page leaves it to VS Code');
});

test('the box\'s keys: the new lines come before the list\'s keys and Enter, and Ctrl or Cmd+Enter takes the list\'s row except on a Codex page', () => {
  const start = PAGE.indexOf("  input.addEventListener('keydown', (e) => {\n    const composing");
  const alt = PAGE.indexOf('if (EK.altEnterKey(e)', start);
  const cj = PAGE.indexOf('if (EK.ctrlJKey(e)', start);
  const list = PAGE.indexOf('if (menu && menu.items.length && !composing) {', start);
  const enter = PAGE.indexOf('const act = C.enterAction(', start);
  assert.ok(start > 0 && alt > start && cj > alt && list > cj && enter > list);
  assert.match(PAGE.slice(enter, PAGE.indexOf('\n', enter)), /modsPick: LOOK === 'panel' \}\);$/);
  /* The chord watch sees every key, in the capture phase, before the box acts on it. */
  const watch = PAGE.indexOf("  document.addEventListener('keydown', (e) => { chordSecond = chords(e); }, true);");
  assert.ok(watch > 0 && watch < start && PAGE.indexOf('  const chords = EK.chordWatch();') < watch);
  assert.match(PAGE, /let composerSet = \{ ctrlEnter: false, ctrlJ: true,/);
  assert.match(PAGE, /composerSet = \{ ctrlEnter: m\.ctrlEnter === true, ctrlJ: m\.ctrlJ !== false,/);
});

test('the ctrlJInsertsNewline setting is on by default and reaches every page; enter-keys.js loads before chat.js', () => {
  const pkg = JSON.parse(read('package.json'));
  const props = Object.assign({}, ...[].concat(pkg.contributes.configuration).map((c) => c.properties || {}));
  const s = props['agentTower.chat.ctrlJInsertsNewline'];
  assert.ok(s, 'the setting');
  assert.equal(s.type, 'boolean');
  assert.equal(s.default, true);
  assert.match(s.description, /Ctrl\+J in the message box inserts a newline/);
  const index = read('chat', 'index.js');
  assert.match(index, /ctrlJ: cfg\(\)\.get\('ctrlJInsertsNewline'\) !== false/);
  assert.match(index, /\['useCtrlEnterToSend', 'ctrlJInsertsNewline', 'escapeStops',/);
  assert.match(read('chat', 'src', 'ui', 'chat-panel.js'), /type: 'composer', ctrlEnter: c\.ctrlEnter === true, ctrlJ: c\.ctrlJ !== false,/);
  const files = require('../../src/ui/page-files.js');
  const list = files.SCRIPTS.map((f) => f[1]);
  /* enter-keys.js needs none of the other page scripts; chat.js reads window.EnterKeys. */
  assert.ok(list.indexOf('enter-keys.js') > 0 && list.indexOf('enter-keys.js') < list.indexOf('chat.js'), list.join(' '));
});

function home({ keys, codex = false, listed = false, mac = false, value = 'one' } = {}) {
  const html = sidebar.emptyPage('n', null, 1, keys);
  const at = html.indexOf('let boxKeys = ');
  const end = html.indexOf("\nconst recent = document.getElementById('recent')", at);
  assert.ok(at > 0 && end > at, 'the home page\'s box keys');
  const b = box(value);
  const handlers = {};
  b.addEventListener = (type, fn) => { handlers[type] = fn; };
  const d = doc(b);
  if (codex) { d.body.dataset.agent = 'Codex'; d.body.dataset.look = 'codex'; }
  const win = { CodexCmds, listeners: [], addEventListener(type, fn) { this.listeners.push({ type, fn }); } };
  let sent = 0;
  new Function('window', 'document', 'box', 'C', 'EK', 'MAC', 'CX', 'go', html.slice(at, end))(win, d, b, C, EK, mac, { menuOpen: () => listed }, () => { sent += 1; });
  const press = (e) => { d.listeners.filter((l) => l.type === 'keydown').forEach((l) => l.fn(e)); handlers.keydown(e); return e; };
  const tell = (m) => win.listeners.filter((l) => l.type === 'message').forEach((l) => l.fn({ data: m }));
  return { b, d, press, tell, sent: () => sent };
}

test('the home page\'s box sends with Enter, or with Ctrl or Cmd+Enter when useCtrlEnterToSend is on, and Shift+Enter is a new line', () => {
  const h = home();
  h.press(key({ shiftKey: true }));
  assert.equal(h.sent(), 0);
  h.press(key());
  assert.equal(h.sent(), 1);
  h.press(key({ ctrlKey: true }));
  assert.equal(h.sent(), 2, 'Ctrl+Enter sends as Enter does');
  const c = home({ keys: { ctrlEnter: true } });
  const e = c.press(key());
  assert.deepEqual([c.sent(), e.prevented], [0, false], 'with useCtrlEnterToSend, Enter is left to the box');
  c.press(key({ metaKey: true }));
  assert.equal(c.sent(), 1);
  /* The settings changed while the page is up. */
  h.tell({ type: 'homeKeys', ctrlEnter: true, ctrlJ: true, behavior: 'enter' });
  h.press(key());
  assert.equal(h.sent(), 2);
  h.press(key({ ctrlKey: true }));
  assert.equal(h.sent(), 3);
});

test('the home page\'s box handles Alt+Enter and Ctrl+J as a conversation\'s page does, except Ctrl+J on Codex\'s home page', () => {
  const h = home();
  const e = h.press(altEnter());
  assert.deepEqual([h.sent(), h.b.value, e.prevented, e.stopped], [0, 'one\n', true, false]);
  const j = h.press(ctrlJ());
  assert.deepEqual([h.b.value, j.prevented, j.stopped], ['one\n\n', true, true]);
  const m = home({ mac: true });
  assert.equal(m.press(ctrlJ()).stopped, false, 'on a Mac VS Code gets it too');
  const off = home({ keys: { ctrlJ: false } });
  assert.deepEqual([off.press(ctrlJ()).prevented, off.b.value], [false, 'one']);
  const cx = home({ codex: true });
  assert.deepEqual([cx.press(ctrlJ()).prevented, cx.b.value], [false, 'one'], 'Codex\'s home page leaves it to VS Code');
  assert.equal(cx.press(altEnter()).prevented, true);
  /* An open Codex list takes Enter and Alt+Enter itself. */
  const listed = home({ codex: true, listed: true });
  assert.deepEqual([listed.press(altEnter()).prevented, listed.press(key()).prevented, listed.sent(), listed.b.value], [false, false, 0, 'one']);
});

test('Codex\'s home page sends by Codex\'s Enter setting', () => {
  const one = home({ codex: true, keys: { behavior: 'cmdIfMultiline' } });
  one.press(key());
  assert.equal(one.sent(), 1, 'one line: Enter sends');
  const two = home({ codex: true, keys: { behavior: 'cmdIfMultiline' }, value: 'one\ntwo' });
  two.press(key());
  assert.equal(two.sent(), 0, 'two lines: Enter is a new line');
  two.press(key({ ctrlKey: true }));
  assert.equal(two.sent(), 1);
  const always = home({ codex: true, keys: { behavior: 'cmdAlways' } });
  always.press(key());
  assert.equal(always.sent(), 0);
  /* Other home pages ignore the Codex setting. */
  const oc = home({ keys: { behavior: 'cmdAlways' } });
  oc.press(key());
  assert.equal(oc.sent(), 1);
});

test('the home page\'s box handles Select All, Undo and Redo itself and keeps the keys from VS Code', () => {
  const h = home();
  const a = h.press(key({ key: 'a', keyCode: 65, ctrlKey: true }));
  assert.deepEqual([h.b.selected, a.prevented, a.stopped], [true, true, true]);
  const z = h.press(key({ key: 'z', keyCode: 90, ctrlKey: true }));
  assert.deepEqual([z.prevented, z.stopped, h.d.cmds.at(-1)], [true, true, 'undo']);
  h.press(key({ key: 'y', keyCode: 89, ctrlKey: true }));
  assert.equal(h.d.cmds.at(-1), 'redo');
  const mac = home({ mac: true });
  mac.press(key({ key: 'z', keyCode: 90, metaKey: true, shiftKey: true }));
  assert.equal(mac.d.cmds.at(-1), 'redo');
  const y = mac.press(key({ key: 'y', keyCode: 89, metaKey: true }));
  assert.equal(y.prevented, false, 'Cmd+Y is not Redo on a Mac');
  const cx = home({ mac: true, codex: true });
  cx.press(key({ key: 'y', keyCode: 89, metaKey: true }));
  assert.equal(cx.d.cmds.at(-1), 'redo', 'but on Codex\'s home page, as Codex\'s composer has it');
});

test('the home page embeds the scripts its box keys use ahead of its own script, and Codex\'s picks go in through putIn', () => {
  const html = sidebar.emptyPage('n', null, 1);
  const pos = (s) => html.indexOf(s);
  assert.ok(pos('root.ChatComposer = api') > 0 && pos('root.EnterKeys = api') > 0 && pos('root.CodexCmds = api') > 0);
  assert.ok(pos('root.EnterKeys = api') < pos('const putIn = '), 'before the page\'s own script');
  assert.match(html, /window\.CodexHome\.create\(\{ api: vscode, box, put: putIn, icons: .*, kit: \(\) => window\.agentTowerKit,\n/);
  /* putIn makes the change from the old words to the new ones with the browser's editing commands. */
  const at = html.indexOf('const putIn = ');
  const end = html.indexOf('\n/* Codex\'s part of the page', at);
  const b = box('@READ');
  const d = doc(b);
  const putIn = new Function('box', 'C', 'document', `${html.slice(at, end)}\nreturn putIn;`)(b, C, d);
  assert.equal(putIn('@README.md ', 11), true);
  assert.deepEqual([b.value, b.selectionStart, d.cmds], ['@README.md ', 11, ['insertText']]);
  const home = read('chat', 'media', 'codex-home.js');
  assert.match(home, /try \{ done = typeof deps\.put === 'function' && deps\.put\(r\.text, r\.caret\) === true; \} finally \{ putting = false; \}/);
  assert.match(home, /function onInput\(\) \{\n {6}if \(!H\.codex \|\| putting\) return;/);
  assert.match(read('chat', 'index.js'), /boxKeys: \(\) => \(\{ ctrlEnter: composerSettings\(\)\.ctrlEnter, ctrlJ: composerSettings\(\)\.ctrlJ, behavior: enterBehavior\(cfg\(\)\) \}\)/);
});
