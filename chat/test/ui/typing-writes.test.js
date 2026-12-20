// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a key typed into the message box writes (media/chat.js): the send button's state (paintSend), the list under the
 * box closed when no list is open (closeMenu) and a Claude Code page's "Esc to stop" (paintStopHint) run on every key,
 * and each writes an element's `hidden` only when it changes. The row's and the dock's mutation observers
 * (media/composer-fit.js, media/dock-yield.js) see every write of `hidden`, even one that leaves its value as it was,
 * and each reads the row or the whole page again for it: on a long conversation's page that took milliseconds a key.
 * The window step typing-lag times the keys themselves.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/* The text of the page's function `name`, up to the closing brace at its indent. */
function pageFn(name) {
  const at = PAGE.indexOf(`\n  function ${name}(`);
  assert.ok(at > 0, `the page has ${name}()`);
  return PAGE.slice(at + 1, PAGE.indexOf('\n  }\n', at) + 4);
}

/* An element whose `hidden` counts its writes. */
function counted(hidden) {
  const e = { writes: 0, h: !!hidden };
  Object.defineProperty(e, 'hidden', { get: () => e.h, set: (v) => { e.writes++; e.h = !!v; } });
  return e;
}

test('on each agent\'s page, typing that changes nothing writes neither button\'s hidden, and a change writes each once', () => {
  for (const agent of ['Claude Code', 'Codex', 'OpenCode']) {
    const make = new Function('AGENT', 'running', 'input', 'attached', 'stopBtn', 'sendBtn', 'caps', 'composerSet', 'paintStopHintNow',
      `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${pageFn('paintSend')}\nreturn paintSend;`);
    const classes = new Set();
    const stopBtn = counted(true);
    const sendBtn = Object.assign(counted(false), { disabled: true, classList: { contains: (c) => classes.has(c), toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); } },
      setAttribute() {} });
    const input = { value: '' };
    const s = { busy: false };
    const paint = make(agent, () => s.busy, input, () => false, stopBtn, sendBtn, { queue: agent === 'Codex' }, { followUp: 'queue' }, () => {});
    paint();
    const was = [stopBtn.writes, sendBtn.writes];
    for (const w of ['f', 'fi', 'fix', 'fix t', 'fix th']) { input.value = w; paint(); }
    assert.deepEqual([stopBtn.writes, sendBtn.writes], was, `${agent}: five keys with no turn running`);
    assert.deepEqual([stopBtn.hidden, sendBtn.hidden], [true, false], `${agent}: Send shows, Stop does not`);
    s.busy = true;
    input.value = '';
    paint();
    assert.deepEqual([stopBtn.hidden, sendBtn.hidden], [false, true], `${agent}: a turn running with the box empty, Stop shows in Send's place`);
    assert.deepEqual([stopBtn.writes, sendBtn.writes], [was[0] + 1, was[1] + 1], `${agent}`);
  }
});

test('a key typed with no list open does not write the closed list\'s hidden', () => {
  const make = new Function('menuEl', 'state', `let menu = state.menu, slashAsked = false, fileTimer = 0;\n${pageFn('closeMenu')}\nreturn () => { menu = state.menu; closeMenu(); state.menu = menu; };`);
  const menuEl = Object.assign(counted(true), { dataset: {}, replaceChildren() {} });
  const state = { menu: null };
  const close = make(menuEl, state);
  for (let i = 0; i < 5; i++) close();
  assert.equal(menuEl.writes, 0, 'no list open: five keys write nothing');
  menuEl.h = false;
  state.menu = { kind: 'slash', items: [] };
  close();
  assert.deepEqual([menuEl.hidden, menuEl.writes, state.menu], [true, 1, null], 'an open list is closed with one write');
});

test('a Claude Code page\'s "Esc to stop" is written only as it shows or hides', () => {
  const make = new Function('AGENT', 'input', 'attached', 'running', 'workingParts', 'statusEl', 'escStopsTurn', 'el', 'document', 'state',
    `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\nlet stopSaid = state.stopSaid, stopHint = state.stopHint, composingInBox = false;\n${pageFn('paintStopHint')}\nreturn () => { paintStopHint(); state.stopSaid = stopSaid; state.stopHint = stopHint; };`);
  const statusEl = { hidden: false, classList: { contains: (c) => c === 'working' }, appendChild(n) { n.parentNode = statusEl; } };
  const dots = { parentNode: statusEl };
  const input = { value: '' };
  const state = { stopSaid: counted(true), stopHint: counted(true) };
  const doc = { hasFocus: () => true, activeElement: input };
  const paint = make('Claude Code', input, () => false, () => true, { dots, word: { textContent: 'Working…' } }, statusEl, () => true, () => ({}), doc, state);
  for (const v of ['', '']) { input.value = v; paint(); }
  assert.deepEqual([state.stopSaid.writes, state.stopHint.writes], [0, 0], 'the box empty: neither is shown or written');
  input.value = 'a';
  paint();
  assert.deepEqual([state.stopSaid.hidden, state.stopHint.hidden], [false, false], 'words in the box while the turn runs: the hint shows');
  const was = [state.stopSaid.writes, state.stopHint.writes];
  for (const v of ['ab', 'abc', 'abcd']) { input.value = v; paint(); }
  assert.deepEqual([state.stopSaid.writes, state.stopHint.writes], was, 'further keys while it shows write nothing');
});
