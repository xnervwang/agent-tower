// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the focus goes once a chat page has it back with nothing on it focused, as VS Code gives it back after the
 * focus was in another part of the window (media/chat.js focusBack), as the agent's own panel puts it: on Claude
 * Code's and OpenCode's pages, back on the card of the permission request that waits when the focus was last on that
 * card rather than in the message box (the answer it was last on, else the one the card lights, or the box of words to
 * deny with when it holds words), else in the message box; on Codex's page, in the message box while nothing waits
 * or while the focus was last in it, and nowhere while a request waits. A press on the log that brings the focus back
 * counts as nothing focused on Claude Code's and OpenCode's pages and keeps it on the log on Codex's, as each panel's
 * list of messages does, unless the press is on words selected in the log, which keeps it there. Once the right button
 * has gone down or a menu has been asked for since the page lost the focus, nothing moves, so that VS Code's menu for
 * the page stays open with the words selected for it. A character typed with the focus on the log or nowhere while no
 * request waits goes to the message box on Claude Code's and OpenCode's pages, as on Claude Code's panel.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/* Something listeners are added to, as a document or a window is, and that fires them. */
function target(extra = {}) {
  return {
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    fire(type, ev = {}) { for (const fn of (this.listeners[type] || []).slice()) fn({ type, ...ev }); },
    ...extra,
  };
}

/* A page of `agent` with a request card waiting: the document and window, the message box, an element outside the card
   (a button of the page's header), the log, and the card with its command, its three answers (the first lit), its box
   of words to deny with and the cover of the menu of places. Elements take the focus as a page's do, firing focusin. */
function page(agent, { kind = 'permission' } = {}) {
  const doc = target({ activeElement: null, focused: true, dialogs: [] });
  const view = target();
  const node = (tag, cls = '', parent = null) => {
    const e = { tagName: tag.toUpperCase(), className: cls, parent, hidden: false, disabled: false, value: '', shown: true,
      get isConnected() { for (let x = this; x; x = x.parent) if (x === doc.body) return true; return false; },
      get classList() { const self = this; return { contains: (c) => self.className.split(/\s+/).includes(c) }; },
      contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; },
      closest(sel) { const c = sel.replace(/^\./, ''); for (let x = this; x; x = x.parent) if (x.classList.contains(c)) return x; return null; },
      getClientRects() { return this.shown && this.isConnected ? [{}] : []; },
      focus() { if (!this.getClientRects().length || this.disabled) return; doc.activeElement = this; doc.fire('focusin', { target: this }); },
      dataset: {} };
    return e;
  };
  doc.body = node('body');
  doc.documentElement = node('html');
  doc.hasFocus = () => doc.focused;
  doc.querySelectorAll = (sel) => (sel === '[aria-modal="true"]' ? doc.dialogs : []);
  /* The page's selection, none at first; select() sets it. */
  doc.selection = { type: 'None', anchorNode: null, focusNode: null };
  doc.getSelection = () => doc.selection;
  const input = node('textarea', '', doc.body);
  const header = node('button', 'icon-btn', doc.body);
  const log = node('main', '', doc.body);
  /* Words of a reply in the log. */
  const words = node('p', 'reply-words', log);
  const card = node('div', kind === 'permission' ? 'permission' : 'question', doc.body);
  const command = node('div', 'perm-detail', card);
  const decide = ['allowOnce', 'allowSession', 'deny'].map((d, i) => {
    const b = node('button', i === 0 ? 'primary' : '', card);
    b.dataset.decision = d;
    return b;
  });
  const denyBox = node('input', 'perm-deny', card);
  const cover = node('div', 'cc-place-cover', doc.body);
  const placeItem = node('button', 'cc-place-item', cover);
  const entry = { el: card, item: { kind, decision: null }, sent: false, ...(kind === 'permission' ? { decide, denyBox } : {}) };
  const nodes = new Map([['req', entry]]);
  /* The page's lit answer follows the focus on Claude Code's card (paintLit), as the panel's does. */
  if (agent === 'Claude Code') {
    doc.addEventListener('focusin', ({ target: t }) => {
      if (!decide.includes(t)) return;
      for (const b of decide) b.className = b === t ? 'primary' : '';
    });
  }
  const from = PAGE.indexOf("  const lastFocus = { place: '', el: null };");
  const to = PAGE.indexOf('  /* The user\'s message before (`dir` -1) or after (1)', from);
  assert.ok(from > 0 && to > from, 'the page has its focus-back block');
  let now = 1000;
  const perf = { now: () => now };
  const run = new Function('document', 'window', 'performance', 'setTimeout', 'input', 'nodes', 'AGENT', 'RC', 'NEW_LOOK', 'log',
    `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${PAGE.slice(from, to)}\nreturn { focusBack, lastFocus };`);
  const api = run(doc, view, perf, (fn) => fn(), input, nodes, agent, agent === 'Claude Code' ? RC : null, true, log);
  /* VS Code's focus going to another part of the window, the page left with nothing focused, then given back. */
  const leave = () => { now += 10; doc.focused = false; doc.activeElement = doc.body; view.fire('blur'); };
  const back = () => { now += 10; doc.focused = true; view.fire('focus', { target: view }); return doc.activeElement; };
  const away = () => { leave(); return back(); };
  const press = () => { now += 1; view.fire('pointerdown'); };
  /* A press on the log's empty room, which gives the log the focus. */
  const pressLog = () => { press(); log.focus(); };
  /* The right button going down on the log, which gives the log the focus; and the menu asked for, as the contextmenu
     event asks for it (on macOS a press with Ctrl, its button the left one). */
  const rightPressLog = () => { now += 1; view.fire('pointerdown', { button: 2 }); log.focus(); };
  const menu = () => { now += 1; view.fire('contextmenu'); };
  /* Words selected from `from` to `to` (the same node when not given), or none: a collapsed selection when `type` is
     'Caret'. */
  const select = (from, to = from, type = 'Range') => { doc.selection = from ? { type, anchorNode: from, focusNode: to } : { type: 'None', anchorNode: null, focusNode: null }; };
  /* A key pressed where the focus is; the element that has the focus after. */
  const key = (k, ev = {}) => { view.fire('keydown', { key: k, defaultPrevented: false, ...ev }); return doc.activeElement; };
  return { doc, view, input, header, log, words, card, command, decide, denyBox, placeItem, entry, api, leave, back, away, press, pressLog, rightPressLog, menu, select, key };
}

test('Claude Code: the focus last on the card of the request that waits goes back to the answer the card lights', () => {
  const p = page('Claude Code');
  p.decide[1].focus();
  assert.equal(p.away(), p.decide[1], 'the second answer, which had the focus, has it again');
  p.decide[2].focus();
  assert.equal(p.away(), p.decide[2], 'No, as the focus was on it');
  p.decide[1].focus();
  p.command.focus();
  assert.equal(p.away(), p.decide[1], 'from the command on the card, the answer it lights: the second, where the focus was last on an answer');
  p.decide[1].focus();
  p.placeItem.focus();
  p.placeItem.shown = false;
  assert.equal(p.away(), p.decide[1], 'from the menu of places, closed as the focus left it, the answer the card lights');
});

test('Claude Code: the card keeps the focus when it was last there, wherever on the page it went after', () => {
  const p = page('Claude Code');
  p.decide[1].focus();
  p.header.focus();
  assert.equal(p.away(), p.decide[1], 'a button outside the card had it after the answer: the answer again');
  p.decide[1].focus();
  p.doc.activeElement = p.doc.body;
  assert.equal(p.away(), p.decide[1], 'the page had none after the answer: the answer again');
});

test('Claude Code: the message box, when the focus was last in it, or with no request waiting', () => {
  const p = page('Claude Code');
  p.input.focus();
  assert.equal(p.away(), p.input, 'from the message box, with a request waiting, the message box');
  p.input.focus();
  p.header.focus();
  assert.equal(p.away(), p.input, 'from a button outside the card, the box having had the focus last of the two, the box');
  p.decide[1].focus();
  p.entry.item.decision = 'allowOnce';
  assert.equal(p.away(), p.input, 'the request answered: the message box');
  const q = page('Claude Code');
  q.header.focus();
  assert.equal(q.away(), q.input, 'a request waiting but the focus on neither its card nor the box: the box');
});

test('Claude Code: the box of words to deny with, when the focus was last there and it holds words', () => {
  const p = page('Claude Code');
  p.decide[1].focus();
  p.denyBox.focus();
  p.denyBox.value = 'use another folder';
  assert.equal(p.away(), p.denyBox, 'with words in it: the box of words');
  p.denyBox.value = '  ';
  p.denyBox.focus();
  assert.equal(p.away(), p.decide[1], 'empty: the answer the card lights');
});

test('Claude Code: a folded card, a dialog open, the focus already on something, or a page without the focus move nothing to the card', () => {
  const p = page('Claude Code');
  p.decide[1].focus();
  p.card.className = 'permission folded';
  assert.equal(p.away(), p.input, 'a folded card: the message box');
  p.card.className = 'permission';
  p.decide[1].focus();
  const dialog = { hidden: false, getClientRects: () => [{}] };
  p.doc.dialogs = [dialog];
  assert.equal(p.away(), p.doc.body, 'a dialog of the page\'s open: nothing moves');
  p.doc.dialogs = [];
  p.decide[1].focus();
  p.leave();
  p.header.focus();
  p.doc.focused = true;
  p.api.focusBack();
  assert.equal(p.doc.activeElement, p.header, 'something on the page has the focus already: it keeps it');
  p.decide[1].focus();
  p.leave();
  p.api.focusBack();
  assert.equal(p.doc.activeElement, p.doc.body, 'the page without the focus: nothing moves');
});

test('Claude Code: on a question\'s card, what the focus was last on there', () => {
  const p = page('Claude Code', { kind: 'question' });
  p.command.focus();
  assert.equal(p.away(), p.command);
  p.command.shown = false;
  assert.equal(p.away(), p.doc.body, 'gone from the card: nothing moves');
});

test('OpenCode: the answer the focus was last on, else the first, the one its card lights', () => {
  const p = page('OpenCode');
  p.decide[2].focus();
  assert.equal(p.away(), p.decide[2], 'Deny had it: Deny');
  p.command.focus();
  assert.equal(p.away(), p.decide[0], 'from the command: Allow once, lit');
  p.input.focus();
  assert.equal(p.away(), p.input, 'from the message box: the message box');
});

test('Codex: the message box while nothing waits, nothing while a request waits or once a press brought the focus back', () => {
  const p = page('Codex');
  p.decide[0].focus();
  assert.equal(p.away(), p.doc.body, 'a request waits: nothing is focused, as Codex\'s panel, whose approval takes the box\'s place');
  p.entry.item.decision = 'allowOnce';
  p.header.focus();
  assert.equal(p.away(), p.input, 'nothing waits: the message box');
  p.header.focus();
  p.leave();
  p.press();
  assert.equal(p.back(), p.doc.body, 'a press on the page brought the focus back: it stays where the press put it');
  p.leave();
  assert.equal(p.back(), p.input, 'and the next time back without a press, the message box');
});

test('Claude Code: a press on the log that brought the focus back counts as nothing focused, as on the panel', () => {
  const p = page('Claude Code');
  p.decide[1].focus();
  p.leave();
  p.pressLog();
  assert.equal(p.back(), p.decide[1], 'the answer the focus was last on');
  p.denyBox.focus();
  p.denyBox.value = 'use another folder';
  p.leave();
  p.pressLog();
  assert.equal(p.back(), p.denyBox, 'the box of words to deny with, holding words');
  p.denyBox.value = '';
  p.input.focus();
  p.leave();
  p.pressLog();
  assert.equal(p.back(), p.input, 'the message box, the focus last in it');
  p.decide[1].focus();
  p.pressLog();
  p.leave();
  p.pressLog();
  assert.equal(p.back(), p.decide[1], 'the log between the answer and the leaving does not count');
  p.entry.item.decision = 'allowOnce';
  p.leave();
  p.pressLog();
  assert.equal(p.back(), p.input, 'nothing waits: the message box');
  const q = page('Claude Code');
  q.decide[1].focus();
  q.pressLog();
  assert.equal(q.doc.activeElement, q.log, 'a press on the log with the page focused leaves the focus on the log');
  q.leave();
  assert.equal(q.back(), q.decide[1], 'and back by the tab, the answer the focus was last on');
});

test('OpenCode: a press on the log that brought the focus back counts as nothing focused too', () => {
  const p = page('OpenCode');
  p.decide[2].focus();
  p.leave();
  p.pressLog();
  assert.equal(p.back(), p.decide[2], 'Deny had it: Deny');
  p.input.focus();
  p.leave();
  p.pressLog();
  assert.equal(p.back(), p.input, 'the message box had it: the message box');
});

test('Codex: a press on the log keeps the focus there; while a request waits, the message box when the focus was last in it', () => {
  const p = page('Codex');
  p.decide[0].focus();
  p.leave();
  p.pressLog();
  assert.equal(p.back(), p.log, "a request waits: the log keeps the focus the press gave it, as on Codex's panel");
  p.input.focus();
  assert.equal(p.away(), p.input, 'a request waits, the focus last in the box this page keeps under it: the box');
  p.decide[0].focus();
  assert.equal(p.away(), p.doc.body, 'the focus last on the card: nothing');
  p.entry.item.decision = 'allowOnce';
  p.input.focus();
  p.leave();
  p.pressLog();
  assert.equal(p.back(), p.log, 'nothing waits: the log keeps it too');
});

test('Claude Code and OpenCode: a character typed with the focus on the log or nowhere goes to the message box while no request waits', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const p = page(agent);
    p.entry.item.decision = 'allowOnce';
    p.log.focus();
    assert.equal(p.key('b'), p.input, `${agent}: a letter on the log`);
    p.doc.activeElement = p.doc.body;
    assert.equal(p.key('B', { shiftKey: true }), p.input, `${agent}: one with Shift, nowhere`);
    p.log.focus();
    assert.equal(p.key(','), p.input, `${agent}: a comma no handler took`);
    for (const [k, ev, why] of [['7', {}, 'a digit'], [' ', {}, 'a space'], ['Enter', {}, 'Enter'], ['b', { ctrlKey: true }, 'one with Ctrl'],
      ['b', { metaKey: true }, 'one with Cmd'], ['b', { altKey: true }, 'one with Alt'], ['b', { isComposing: true }, 'one composing'],
      ['.', { defaultPrevented: true }, 'one a handler took']]) {
      p.log.focus();
      assert.equal(p.key(k, ev), p.log, `${agent}: not ${why}`);
    }
    p.header.focus();
    assert.equal(p.key('b'), p.header, `${agent}: on a button the key stays there`);
    p.doc.dialogs = [{ hidden: false, getClientRects: () => [{}] }];
    p.log.focus();
    assert.equal(p.key('b'), p.log, `${agent}: nor while a dialog of the page's is open`);
    p.doc.dialogs = [];
    p.entry.item.decision = null;
    p.log.focus();
    assert.equal(p.key('b'), p.log, `${agent}: nor while a request waits`);
  }
  const c = page('Codex');
  c.entry.item.decision = 'allowOnce';
  c.log.focus();
  assert.equal(c.key('b'), c.log, "Codex: the key stays on the log, as on Codex's panel");
});

test('Claude Code and OpenCode: the right button down on the log as the focus comes back leaves the focus on the log, for the menu it opens', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const p = page(agent);
    p.entry.item.decision = 'allowOnce';
    p.input.focus();
    p.leave();
    p.select(p.words);
    p.rightPressLog();
    assert.equal(p.back(), p.log, `${agent}: words selected in a reply, the right button down on them: the log keeps the focus`);
    assert.equal(p.doc.selection.anchorNode, p.words, `${agent}: and the words stay selected`);
    p.leave();
    p.select(null);
    p.rightPressLog();
    assert.equal(p.back(), p.log, `${agent}: nothing selected, the right button down on the log: the log keeps it too`);
    p.leave();
    assert.equal(p.back(), p.input, `${agent}: the menu gone and the page given the focus back with nothing focused: the message box again`);
    const q = page(agent);
    q.decide[1].focus();
    q.leave();
    q.rightPressLog();
    assert.equal(q.back(), q.log, `${agent}: a request waiting, the focus last on its answer: the log keeps the focus the right button gave it`);
    q.leave();
    assert.equal(q.back(), q.decide[1], `${agent}: the menu gone, given back with nothing focused: the answer the focus was last on`);
  }
});

test('Claude Code and OpenCode: a menu asked for with the left button, as Ctrl and a click ask for it on macOS, moves nothing either', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const p = page(agent);
    p.entry.item.decision = 'allowOnce';
    p.input.focus();
    p.leave();
    p.pressLog();
    p.menu();
    assert.equal(p.back(), p.log, `${agent}: the log keeps the focus`);
    p.leave();
    p.menu();
    assert.equal(p.back(), p.doc.body, `${agent}: nothing focused, the menu asked for: nothing is focused, the menu opening over the page`);
    p.leave();
    assert.equal(p.back(), p.input, `${agent}: once the menu has gone, the message box`);
  }
});

test('Claude Code and OpenCode: a press on words selected in the log keeps the focus there; one with no words selected there still counts as nothing focused', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const p = page(agent);
    p.entry.item.decision = 'allowOnce';
    p.input.focus();
    p.leave();
    p.select(p.words);
    p.pressLog();
    assert.equal(p.back(), p.log, `${agent}: words of a reply selected: the log keeps the focus and the words stay selected`);
    assert.equal(p.doc.selection.type, 'Range', `${agent}: the selection is still there`);
    p.leave();
    p.select(p.header, p.words);
    p.pressLog();
    assert.equal(p.back(), p.log, `${agent}: a selection that ends in the log counts too`);
    p.leave();
    p.select(p.words, p.words, 'Caret');
    p.pressLog();
    assert.equal(p.back(), p.input, `${agent}: only a caret in the log: the message box`);
    p.leave();
    p.select(p.input);
    p.pressLog();
    assert.equal(p.back(), p.input, `${agent}: words selected outside the log: the message box`);
    p.select(null);
    p.leave();
    p.pressLog();
    assert.equal(p.back(), p.input, `${agent}: nothing selected: the message box, as before`);
  }
});

test('Codex: the right button down on the log as the focus comes back leaves it there, as any press does on Codex\'s page', () => {
  const p = page('Codex');
  p.entry.item.decision = 'allowOnce';
  p.input.focus();
  p.leave();
  p.select(p.words);
  p.rightPressLog();
  assert.equal(p.back(), p.log, 'the log keeps the focus');
  p.leave();
  assert.equal(p.back(), p.input, 'given back with nothing focused and no press: the message box');
});
