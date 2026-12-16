// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under the pointer, as the Claude Code panel's new look draws it, on a Claude Code or OpenCode page
 * (media/claude-look.css, media/claude-request-card.js rovePlaceMenu). In the menu of places the row under the pointer
 * is the one lit once the pointer has moved over the menu, which is then marked data-roving: the row with the focus
 * loses its fill and ring until the pointer leaves the menu or a key moves the focus, a key moving it on from the row
 * under the pointer and marking the menu data-roving="keys" (claude-place-keys.test.js). In a high contrast theme that row is on the list's hover fill inside a dashed 1px line of the
 * accent; an answer of the question card under the pointer is framed so too while the focus is not on it, and on the
 * list's hover fill in a light high contrast theme.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const { fakeEl, fire, fakeDocument } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* The parts of selector list `head` between its commas outside brackets. */
function topLevel(head) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  return cur.trim() ? [...out, cur] : out;
}
/* The style sheet's rules outside @media blocks, in order: { selector, decl, at } for each selector of each rule, `at`
   the rule's place in the sheet. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let i = 0, n = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open < 0) break;
    const head = text.slice(i, open).trim();
    let depth = 1, j = open + 1;
    while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
    if (!head.startsWith('@')) {
      const decl = {};
      for (const part of text.slice(open + 1, j - 1).split(';')) {
        const at = part.indexOf(':');
        if (at > 0) decl[part.slice(0, at).trim()] = part.slice(at + 1).trim().replace(/\s+/g, ' ');
      }
      n++;
      for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ selector, decl, at: n });
    }
    i = j;
  }
  return out;
}
const RULES = rulesOf(CSS);
const CHAT_RULES = rulesOf(CHAT_CSS);
/* What the rules for `selector` set, the later over the earlier. */
const of = (selector, rules = RULES) => Object.assign({}, ...rules.filter((r) => r.selector === selector).map((r) => r.decl));
/* The place in the sheet of the last rule for `selector`. */
const at = (selector) => Math.max(...RULES.filter((r) => r.selector === selector).map((r) => r.at));

/* The specificity [ids, classes, elements] of one selector, :not(), :is() and :has() counting their argument. */
function spec(sel) {
  let a = 0, b = 0, c = 0, i = 0;
  const word = () => { let w = ''; while (i < sel.length && /[\w-]/.test(sel[i])) w += sel[i++]; return w; };
  while (i < sel.length) {
    const ch = sel[i];
    if (ch === '#') { i++; word(); a++; } else if (ch === '.') { i++; word(); b++; } else if (ch === '[') { i = sel.indexOf(']', i) + 1; b++; } else if (ch === ':') {
      if (sel[i + 1] === ':') { i += 2; word(); c++; continue; }
      i++;
      const name = word();
      if (sel[i] !== '(') { b++; continue; }
      let depth = 1, j = i + 1;
      while (depth) { if (sel[j] === '(') depth++; else if (sel[j] === ')') depth--; j++; }
      const inner = sel.slice(i + 1, j - 1);
      i = j;
      if (name === 'where') continue;
      if (!/^(not|is|has)$/.test(name)) { b++; continue; }
      const best = topLevel(inner).map((x) => spec(x.trim().replace(/^[>+~]\s*/, ''))).reduce((p, q) => (cmp(p, q) >= 0 ? p : q));
      a += best[0]; b += best[1]; c += best[2];
    } else if (/[a-z]/i.test(ch)) { word(); c++; } else i++;
  }
  return [a, b, c];
}
const cmp = (p, q) => (p[0] - q[0]) || (p[1] - q[1]) || (p[2] - q[2]);
/* Whether the rule for `x` wins over the rule for `y` on an element both match. */
const beats = (x, y) => cmp(spec(x), spec(y)) > 0 || (cmp(spec(x), spec(y)) === 0 && at(x) > at(y));

const P = 'body:not([data-agent="Codex"])';
const HC = 'body.vscode-high-contrast:not([data-agent="Codex"])';
const HCL = 'body.vscode-high-contrast-light:not([data-agent="Codex"])';
const ROVING = `${P} .cc-place-menu[data-roving]`;
const POINTER = `${P} .cc-place-menu[data-roving="pointer"]`;
const ANSWER = '.question.cc-ask.cc-tabs:not(.settled) .q-field .q-option';
const FOCUSED = ':has(> input:not(.q-other):focus)';

test('the specificity of a selector counts the argument of :not() and :has()', () => {
  assert.deepEqual(spec(`${P} .cc-place-item:hover`), [0, 3, 1]);
  assert.deepEqual(spec(`${P} ${ANSWER}${FOCUSED}`), [0, 9, 2]);
  assert.deepEqual(spec('a:where(.x, #y) b'), [0, 0, 2]);
});

test('the menu of places: the row under the pointer is filled only once the pointer has moved over the menu, which then takes the fill and ring from the row with the focus', () => {
  assert.equal(of(`${P} .cc-place-item:hover`).background, 'transparent', 'no fill under a pointer that has not moved over the menu');
  const focus = of(`${P} .cc-place-item:focus`);
  assert.deepEqual([focus.background, focus['box-shadow']], ['var(--at-fill)', 'inset 0 0 0 1px var(--at-accent)'], 'the row with the focus filled and ringed');
  const lost = of(`${ROVING} .cc-place-item:focus`);
  assert.deepEqual([lost.background, lost['box-shadow']], ['transparent', 'none'], 'while the pointer roves, the row with the focus without either');
  assert.equal(of(`${POINTER} .cc-place-item:hover`).background, 'var(--at-fill)', 'and the row under it on the faint fill');
  assert.ok(beats(`${POINTER} .cc-place-item:hover`, `${ROVING} .cc-place-item:focus`), 'the row with the focus under the pointer keeps the fill');
  assert.ok(beats(`${ROVING} .cc-place-item:focus`, `${P} .cc-place-item:focus`));
  assert.ok(beats(`${P} .cc-place-item:hover`, '.cc-place-item:hover'), 'the base sheet\'s own fill under the pointer is not drawn');
  assert.equal(of('.cc-place-item:hover', CHAT_RULES).background, 'var(--vscode-menu-selectionBackground, var(--at-fill-hover))');
});

test('the menu of places in a high contrast theme: the row under the pointer on the list\'s hover fill, inside a dashed 1px line of the accent unless the keys put the focus on it', () => {
  assert.equal(of(`${HC} .cc-place-menu[data-roving="pointer"] .cc-place-item:hover`).background, 'var(--vscode-list-hoverBackground)');
  const dashed = of(`${HC} .cc-place-item:hover:not(:focus-visible)`);
  assert.deepEqual([dashed.outline, dashed['outline-offset']], ['1px dashed var(--at-accent)', '-1px']);
  assert.equal(of('body.vscode-high-contrast', CHAT_RULES)['--at-accent'], 'var(--vscode-focusBorder)', 'the accent there the focus colour');
  assert.equal(of(`${HC} .cc-place-item:focus`).background, 'var(--vscode-list-hoverBackground)', 'the row with the focus on the same fill while the pointer is away');
  assert.ok(beats(`${HC} .cc-place-menu[data-roving="pointer"] .cc-place-item:hover`, `${ROVING} .cc-place-item:focus`), 'under the pointer the row with the focus keeps the fill');
  assert.ok(beats(`${ROVING} .cc-place-item:focus`, `${HC} .cc-place-item:focus`), 'away from the pointer it loses it');
  assert.ok(beats(`${HC} .cc-place-item:hover:not(:focus-visible)`, `${P} .cc-place-item:focus`), 'the dashed line drawn on the row with the focus too');
  assert.equal(RULES.filter((r) => /:hover/.test(r.selector) && /cc-place-item/.test(r.selector) && 'outline' in r.decl && !r.selector.startsWith(HC)).length, 0, 'no dashed line in a dark or light theme');
});

test('the question card in a high contrast theme: an answer under the pointer framed by a dashed 1px line of the accent while the focus is not on it, on the list\'s hover fill in a light one', () => {
  const sel = `${HC} ${ANSWER}:hover:not(${FOCUSED})`;
  const dashed = of(sel);
  assert.deepEqual([dashed.outline, dashed['outline-offset']], ['1px dashed var(--at-accent)', '-1px']);
  assert.deepEqual([of(`${HC} ${ANSWER}${FOCUSED}`).outline, of(`${HC} ${ANSWER}${FOCUSED}`)['outline-offset']], ['2px solid var(--vscode-focusBorder)', '-2px'],
    'the answer with the focus keeps its 2px ring under the pointer, which this rule leaves out');
  assert.equal(of(`${HCL} ${ANSWER}:hover`).background, 'var(--vscode-list-hoverBackground)');
  assert.equal(of('body.vscode-high-contrast', CHAT_RULES)['--at-fill-hover'], 'transparent', 'a dark high contrast theme leaves it unfilled');
  assert.ok(beats(`${HCL} ${ANSWER}:hover`, `${ANSWER}:has(input:checked)`) && beats(`${HCL} ${ANSWER}:hover`, `${ANSWER}:hover`), 'the fill over a picked answer\'s too');
  assert.equal(of(`${ANSWER}:hover`, CHAT_RULES).background, 'var(--at-fill-hover, var(--pill-hover))', 'the fill every theme gives an answer under the pointer');
  for (const s of [sel, `${HCL} ${ANSWER}:hover`, `${HC} .cc-place-item:hover:not(:focus-visible)`, `${HC} .cc-place-menu[data-roving="pointer"] .cc-place-item:hover`]) {
    assert.ok(/^body[.\w-]*:not\(\[data-agent="Codex"\]\) /.test(s) && RULES.some((r) => r.selector === s), `${s}: in the sheet, and not for a Codex page`);
  }
});

/* A page whose focus follows .focus(), and the menu of places opened in it with the second of four rows checked. */
function opened() {
  const doc = fakeDocument();
  doc.activeElement = null;
  doc.defaultView = { innerWidth: 1242, innerHeight: 899 };
  const el = (tag, cls, text) => {
    const e = fakeEl(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    e.focus = () => { doc.activeElement = e; };
    return e;
  };
  const anchor = fakeEl('span');
  RC.openPlaceMenu({ doc, el, anchor, places: ['localSettings', 'userSettings', 'projectSettings', 'session'], place: 'localSettings', tips: {}, onPick() {}, onClose() {} });
  const menu = doc.body.children[0].children[0];
  const items = menu.children;
  let under = null;
  for (const b of items) b.matches = (s) => s === ':hover' && b === under;
  return { doc, menu, items, hover: (b) => { under = b; } };
}

test('the menu of places is marked data-roving from the pointer\'s first move over it until the pointer leaves it', () => {
  const { doc, menu, items } = opened();
  assert.equal(items.length, 4);
  assert.equal(doc.activeElement, items[1], 'the focus on the checked row');
  assert.equal(menu.getAttribute('data-roving'), null, 'not marked while the pointer has not moved over it');
  fire(menu, 'pointermove');
  assert.equal(menu.getAttribute('data-roving'), 'pointer');
  fire(menu, 'pointermove');
  assert.equal(menu.getAttribute('data-roving'), 'pointer');
  fire(menu, 'pointerleave');
  assert.equal(menu.getAttribute('data-roving'), null, 'no longer once the pointer leaves it');
  assert.equal(doc.activeElement, items[1], 'the pointer moves no focus');
});

test('while the pointer roves a key moves the focus on from the row under it, and the menu is marked "keys"', () => {
  const { doc, menu, items, hover } = opened();
  fire(menu, 'pointermove');
  hover(items[2]);
  fire(menu, 'keydown', { key: 'ArrowDown' });
  assert.equal(doc.activeElement, items[3], 'the row after the one under the pointer, not after the one with the focus');
  assert.equal(menu.getAttribute('data-roving'), 'keys');
  fire(menu, 'keydown', { key: 'ArrowDown' });
  assert.equal(doc.activeElement, items[0], 'and on from the focus once it is marked "keys"');

  fire(menu, 'pointermove');
  hover(items[3]);
  fire(menu, 'keydown', { key: 'ArrowUp' });
  assert.equal(doc.activeElement, items[2]);
  fire(menu, 'pointermove');
  hover(null);
  fire(menu, 'keydown', { key: 'Home' });
  assert.equal(doc.activeElement, items[0], 'with no row under the pointer the keys move the focus as before');
  assert.equal(menu.getAttribute('data-roving'), 'keys');
});

test('a key that moves nothing leaves the mark and the focus', () => {
  const { doc, menu, items, hover } = opened();
  fire(menu, 'pointermove');
  hover(items[0]);
  fire(menu, 'keydown', { key: 'x' });
  assert.equal(menu.getAttribute('data-roving'), 'pointer');
  assert.equal(doc.activeElement, items[1]);
});
