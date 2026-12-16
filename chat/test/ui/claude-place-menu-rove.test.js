// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pointer and the keys taking turns over Claude Code's menu of places, as in the Claude Code panel's new look
 * (media/claude-request-card.js rovePlaceMenu, openPlaceMenu; media/claude-look.css). The menu is marked
 * data-roving="pointer" as the pointer moves over it and "keys" once a key moves the focus or picks a row, or the focus
 * comes into it shown as the keys put it; the pointer leaving it leaves "keys" while the focus is shown so, else no
 * mark. While it is marked "pointer", a key moves the focus on from the row under the pointer, the focus moving once,
 * and Enter or Space with no modifier clicks the row under the pointer in place of the one with the focus.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const { fakeEl, fire, fakeDocument } = require('./codex-fake-page');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-look.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const P = 'body:not([data-agent="Codex"])';
/* The parts of selector list `head` between its commas outside brackets. */
const topLevel = (head) => {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  return [...out, cur].map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean);
};
/* The sheet's rules, one { selector, decl } for each selector of each rule; the rules inside an @media block are read
   as if outside it. */
const RULES = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap((m) => {
  const decl = {};
  for (const part of m[2].split(';')) { const at = part.indexOf(':'); if (at > 0) decl[part.slice(0, at).trim()] = part.slice(at + 1).trim(); }
  return topLevel(m[1].replace(/^[\s\S]*@[^{]*$/, '')).map((selector) => ({ selector, decl }));
});
const of = (selector) => Object.assign({}, ...RULES.filter((r) => r.selector === selector).map((r) => r.decl));
const PLACES = ['localSettings', 'userSettings', 'projectSettings', 'session'];

/*
 * The menu of places opened in a page whose focus follows .focus(), the second of four rows checked. `hover(b)` puts the
 * pointer on row `b` (null: on none); `shown(yes)` makes the focus count as put there by the keys (:focus-visible).
 * Each row's click() records it and reaches the menu as a click on that row does; `moves` counts the focus's moves.
 */
function opened() {
  const doc = fakeDocument();
  doc.activeElement = null;
  doc.defaultView = { innerWidth: 1242, innerHeight: 899 };
  const state = { moves: 0, clicked: [], picked: [], closed: 0 };
  const el = (tag, cls, text) => {
    const e = fakeEl(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    e.focus = () => { doc.activeElement = e; state.moves++; };
    return e;
  };
  const anchor = fakeEl('span');
  RC.openPlaceMenu({ doc, el, anchor, places: PLACES, place: 'localSettings', tips: {},
    onPick: (p) => state.picked.push(p), onClose: () => { state.closed++; } });
  const menu = doc.body.children[0].children[0];
  const items = menu.children;
  let under = null;
  let visible = false;
  for (const b of items) {
    b.matches = (s) => (s === ':hover' && b === under) || (s === ':focus-visible' && visible && doc.activeElement === b);
    b.click = () => { state.clicked.push(b); fire(menu, 'click', { target: b }); };
  }
  state.moves = 0;
  return { doc, menu, items, state, hover: (b) => { under = b; }, shown: (yes) => { visible = !!yes; } };
}
const mark = (menu) => menu.getAttribute('data-roving');

test('opened by the pointer, the menu is not marked; opened by the keys, the focus coming in shown marks it keys', () => {
  const a = opened();
  assert.deepEqual(a.items.map((b) => b.dataset.place), ['session', 'localSettings', 'projectSettings', 'userSettings'], 'the panel\'s order');
  assert.equal(a.doc.activeElement, a.items[1], 'the focus on the checked row');
  fire(a.menu, 'focusin', { target: a.items[1] });
  assert.equal(mark(a.menu), null, 'a focus not shown as the keys put it leaves no mark');
  const b = opened();
  b.shown(true);
  fire(b.menu, 'focusin', { target: b.items[1] });
  assert.equal(mark(b.menu), 'keys');
});

test('Enter or Space while the pointer roves the menu clicks the row under the pointer, not the one with the focus', () => {
  for (const key of ['Enter', ' ']) {
    const { doc, menu, items, state, hover } = opened();
    fire(menu, 'pointermove');
    hover(items[3]);
    const ev = fire(menu, 'keydown', { key });
    assert.ok(ev.prevented, `${JSON.stringify(key)}: the row with the focus is not pressed as well`);
    assert.deepEqual(state.clicked, [items[3]], `${JSON.stringify(key)}: the row under the pointer clicked`);
    assert.deepEqual(state.picked, ['userSettings'], `${JSON.stringify(key)}: its place, All projects, picked`);
    assert.equal(state.closed, 1);
    assert.equal(mark(menu), 'keys');
    assert.equal(doc.activeElement, items[1], `${JSON.stringify(key)}: the focus not moved first`);
  }
});

test('Enter or Space on the row with the focus is left to that row while the pointer has not roved the menu, is between rows, or with a modifier', () => {
  const still = opened();
  still.hover(still.items[3]);
  const a = fire(still.menu, 'keydown', { key: 'Enter' });
  assert.ok(!a.prevented && still.state.clicked.length === 0 && mark(still.menu) === null, 'a pointer that has not moved over the menu');

  const between = opened();
  fire(between.menu, 'pointermove');
  between.hover(null);
  const b = fire(between.menu, 'keydown', { key: ' ' });
  assert.ok(!b.prevented && between.state.clicked.length === 0, 'the pointer between rows');
  assert.equal(mark(between.menu), 'keys', 'the keys take over all the same');

  for (const mod of ['shiftKey', 'ctrlKey', 'altKey', 'metaKey']) {
    const m = opened();
    fire(m.menu, 'pointermove');
    m.hover(m.items[0]);
    const c = fire(m.menu, 'keydown', { key: 'Enter', [mod]: true });
    assert.ok(!c.prevented && m.state.clicked.length === 0, `${mod}: the row under the pointer not clicked`);
    assert.equal(mark(m.menu), 'pointer', `${mod}: the pointer keeps the menu`);
  }
});

test('while the pointer roves, a key moves the focus once, on from the row under the pointer, and the keys take the menu over', () => {
  const { doc, menu, items, state, hover } = opened();
  fire(menu, 'pointermove');
  hover(items[3]);
  fire(menu, 'keydown', { key: 'ArrowUp' });
  assert.equal(doc.activeElement, items[2], 'the row before the one under the pointer');
  assert.equal(state.moves, 1, 'the focus moved straight there, not through the row under the pointer');
  assert.equal(mark(menu), 'keys');
  fire(menu, 'keydown', { key: 'ArrowUp' });
  assert.equal(doc.activeElement, items[1], 'with the keys in charge, on from the focus though the pointer is still on the last row');
  assert.equal(state.moves, 2);
  fire(menu, 'pointermove');
  assert.equal(mark(menu), 'pointer', 'the pointer moving again takes the menu back');
  fire(menu, 'keydown', { key: 'ArrowDown' });
  assert.equal(doc.activeElement, items[0], 'Down from the last row, the one under the pointer, rounds to the first');
});

test('the pointer leaving the menu leaves it marked keys while the focus there is shown as the keys put it, else unmarked', () => {
  const a = opened();
  fire(a.menu, 'pointermove');
  fire(a.menu, 'pointerleave');
  assert.equal(mark(a.menu), null);
  const b = opened();
  fire(b.menu, 'pointermove');
  b.hover(b.items[2]);
  fire(b.menu, 'keydown', { key: 'ArrowDown' });
  b.shown(true);
  fire(b.menu, 'pointermove');
  b.hover(null);
  fire(b.menu, 'pointerleave');
  assert.equal(mark(b.menu), 'keys');
  assert.equal(b.doc.activeElement, b.items[3], 'the pointer moves no focus');
});

test('the style sheet lights the row under the pointer only while the menu is marked pointer, and takes the fill and ring from the row with the focus while it is marked', () => {
  const lit = RULES.filter((r) => /\.cc-place-menu\[data-roving[^\]]*\] \.cc-place-item:hover/.test(r.selector) && 'background' in r.decl);
  assert.ok(lit.length >= 2, 'the row under the pointer is lit, in a high contrast theme too');
  for (const r of lit) assert.ok(r.selector.includes('.cc-place-menu[data-roving="pointer"] '), `${r.selector}: for the pointer's mark alone`);
  const lost = of(`${P} .cc-place-menu[data-roving] .cc-place-item:focus`);
  assert.deepEqual([lost.background, lost['box-shadow']], ['transparent', 'none'], 'the row with the focus without its fill and ring under either mark, the keys\' mark lighting it again');
  assert.equal(of(`${P} .cc-place-item:hover`).background, 'transparent', 'no fill under a pointer that has not moved over the menu');
});
