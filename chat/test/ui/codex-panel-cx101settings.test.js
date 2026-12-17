// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex Settings tab in a narrow editor group (media/codex-settings.css, and media/codex-settings.js for where it
 * puts a choice's list). Codex's page keeps its list of sections unfolded at any width, so this page does too; where a
 * column has no room for a row's words and its control side by side, the control goes under the words rather than
 * past the page's edge, so that the page never scrolls sideways and no button is cut: a row and its buttons, a
 * segmented choice, a group's head, a form's buttons, and a section's head, whose buttons go under the title in a
 * column under 360px, and which at 360px and wider keeps the title and the head's right side on one line, the right
 * side at most half the head. A page too narrow for the list of sections and 160px of section beside it has the list
 * give way, down to its icons' width. A choice's list that would stick out past the page's left or right edge is moved
 * into view. The window step cx-chrome-settings measures the page in groups 390 and 250 pixels wide.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { Doc } = require('./home-dom');
const S = require('../../media/codex-settings.js');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.css'), 'utf8');
const JS = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.js'), 'utf8');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of every rule whose selector list is `sel`, at the top level of `css` (or indented by `indent`
   inside a block), one after the other, or null. */
function rule(css, sel, indent = '') {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)${indent}${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
/* The value of `prop` among the declarations `body` (the last one if it is declared more than once), or null. */
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;\\n]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].trim() : null;
}
/* The rules inside the container query `query` ("(max-width: 359px)"), or ''. */
function within(query) {
  const at = CSS.indexOf(`@container ${query} {\n`);
  if (at < 0) return '';
  const end = CSS.indexOf('\n}\n', at);
  return CSS.slice(at, end < 0 ? undefined : end + 2);
}

test("a row's control goes under its words where the row has no room for both, and a row's buttons and a segmented choice wrap", () => {
  const row = rule(CSS, '.row');
  assert.equal(value(row, 'flex-wrap'), 'wrap', 'the control goes under the words, not past the page\'s edge');
  assert.equal(value(row, 'gap'), '8px 16px', '16px beside the words, 8px under them');
  const ctrl = rule(CSS, '.row-ctrl');
  assert.deepEqual([value(ctrl, 'flex'), value(ctrl, 'max-width'), value(ctrl, 'flex-wrap')], ['none', '100%', 'wrap'],
    'a control keeps its size, and its buttons wrap where the row is narrower than they are');
  const seg = rule(CSS, '.seg');
  assert.deepEqual([value(seg, 'flex-wrap'), value(seg, 'max-width')], ['wrap', '100%'], 'Inline and Detached wrap where the row is narrower than both');
  const text = rule(CSS, '.row-text');
  assert.deepEqual([value(text, 'flex'), value(text, 'min-width')], ['1 1 0', 'min(40%, 160px)'], 'the words keep their share beside a control');
  /* Where the section's column is under 300px, that share is under 120px: the words keep 120px and the control goes
     under them, so that they do not wrap at two or three words a line. */
  assert.equal(value(rule(within('(max-width: 299px)'), '.row > .row-text', '  '), 'min-width'), 'min(100%, 120px)');
  assert.match(rule(CSS, '#main') || '', /container-type: inline-size;/, 'the section\'s column is the container those widths are of');
});

test("the list of sections stays unfolded at any width, as Codex's does, and gives way in a narrow page; the section keeps 160px", () => {
  const nav = rule(CSS, '#nav');
  assert.deepEqual([value(nav, 'flex'), value(nav, 'width'), value(nav, 'min-width')], ['0 1 auto', '148px', '28px'],
    'unfolded it asks its 148px, and gives way down to the folded list\'s width');
  assert.equal(value(rule(CSS, '#nav.folded'), 'width'), '28px');
  assert.equal(value(rule(CSS, '.nav-item'), 'overflow'), 'hidden', 'a section\'s button narrower than its icon and name keeps them inside it');
  const main = rule(CSS, '#main');
  assert.deepEqual([value(main, 'flex'), value(main, 'min-width'), value(main, 'max-width')], ['1 1 0', 'min(160px, 100% - 52px)', '768px'],
    'the section takes the width the list leaves, at least 160px, or all the page has beside the folded list and the gap between them');
  assert.doesNotMatch(JS, /innerWidth|matchMedia|ResizeObserver/, 'the page does not fold the list by its width, as Codex\'s page does not');
});

test("at 360px and wider a section's head keeps its right side to at most half its width, the buttons wrapping there; under 360px they go under the title", () => {
  const head = rule(CSS, '.head');
  assert.equal(value(head, 'flex-wrap'), null, 'one line at 360px and wider');
  const side = rule(CSS, '.head-side');
  assert.deepEqual([value(side, 'flex'), value(side, 'max-width'), value(side, 'flex-wrap')], ['none', '50%', 'wrap'],
    'at most half the head; buttons that do not fit wrap onto a second line');
  assert.deepEqual([value(rule(CSS, '.for'), 'flex'), value(rule(CSS, '.for'), 'min-width')], ['1 1 0', '0'],
    'the conversation\'s name shrinks on its line and never takes a line of its own');
  const narrow = within('(max-width: 359px)');
  assert.ok(narrow, 'a rule for a column under 360px');
  assert.equal(value(rule(narrow, '.head', '  '), 'flex-wrap'), 'wrap');
  assert.deepEqual([value(rule(narrow, '.head > .titles', '  '), 'flex'), value(rule(narrow, '.head > .titles', '  '), 'min-width')], ['1 1 100%', '0'],
    'the title takes the column\'s first line, narrower than a long word where it has to be');
  assert.equal(value(rule(narrow, '.head > .head-side', '  '), 'max-width'), '100%', 'the buttons have the whole column under it');
  assert.equal(value(rule(CSS, 'h1'), 'overflow-wrap'), 'break-word', 'Personalization breaks rather than run past a narrow column');
});

test("a group's head and a form's buttons wrap, a form's inputs shrink, and Codex instructions keeps Save beside its words", () => {
  assert.equal(value(rule(CSS, '.group-head'), 'flex-wrap'), 'wrap', 'Add server goes under Servers in a narrow column');
  assert.equal(value(rule(CSS, '.instructions-head'), 'flex-wrap'), 'nowrap', 'Save stays beside Codex instructions, whose words shrink instead');
  assert.equal(value(rule(CSS, '.form-bar'), 'flex-wrap'), 'wrap', 'Cancel and Add marketplace one under the other where both do not fit');
  assert.equal(value(rule(CSS, '.text'), 'min-width'), '0', 'a key and a value field and the remove button beside them fit a narrow column');
  assert.deepEqual([value(rule(CSS, '.menu.choices'), 'min-width'), value(rule(CSS, '.menu.choices'), 'max-width')], ['min(220px, 100vw - 40px)', 'min(320px, 100vw - 40px)'],
    'a choice\'s list fits within a narrow page');
  assert.equal(value(rule(CSS, '.menu'), 'min-width'), 'min(160px, 100vw - 40px)');
});

/* The page on the stand-in DOM, `room` pixels wide; `menuAt` gives the box of each list it opens. */
function page(room, menuAt) {
  const doc = new Doc();
  for (const id of ['nav', 'main']) { const e = doc.createElement(id === 'nav' ? 'nav' : 'main'); e.id = id; doc.body.append(e); }
  Object.defineProperty(doc.documentElement, 'clientWidth', { value: room, configurable: true });
  doc.sizer = (el) => (el.classList.contains('menu') ? menuAt : null);
  const listeners = [];
  const win = {
    document: doc,
    navigator: { platform: 'Linux x86_64' },
    Node: { [Symbol.hasInstance]: (x) => !!x && (x.nodeType === 1 || x.nodeType === 3) },
    acquireVsCodeApi: () => ({ postMessage() {} }),
    addEventListener: (type, fn) => listeners.push({ type, fn }),
    crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000000' },
  };
  doc.defaultView = win;
  S.run(win);
  const say = (data) => { for (const l of listeners.filter((x) => x.type === 'message')) l.fn({ data }); };
  return { doc, main: doc.getElementById('main'), say };
}
const GENERAL = { reviewDelivery: 'inline', followUp: 'queue', contextMeter: true, send: 'enter', threeSends: true, language: 'auto', platform: 'linux' };

test("a choice's list that would stick out past the page's left or right edge is moved into view; one in view stays where it opens", () => {
  const opened = (menuAt) => {
    const p = page(235, menuAt);
    p.say({ type: 'section', section: 'general', data: GENERAL });
    p.main.querySelector('button.pick').click();
    const m = p.main.querySelector('.menu.choices');
    assert.ok(m, 'App language opens its list');
    return m.style.right;
  };
  assert.equal(opened({ left: -70, top: 0, width: 228, height: 40 }), '-70px', 'past the left edge by 70px, it moves 70px to the right');
  assert.equal(opened({ left: 100, top: 0, width: 228, height: 40 }), '93px', 'past the right edge of a page 235px wide, it moves back 93px');
  assert.equal(opened({ left: 4, top: 0, width: 228, height: 40 }), undefined, 'in view, it opens at its button\'s right');
});

test("Plugins' Add menu that would stick out past the page's left edge is moved into view", () => {
  const p = page(235, { left: -30, top: 0, width: 170, height: 60 });
  p.say({ type: 'show', section: 'plugins' });
  p.say({ type: 'section', section: 'plugins', data: { can: {}, plugins: [] } });
  p.main.querySelector('button.primary.add').click();
  const m = p.main.querySelector('.menu');
  assert.ok(m, 'Add opens its menu');
  assert.equal(m.style.right, '-30px');
});
