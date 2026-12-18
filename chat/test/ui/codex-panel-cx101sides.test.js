// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two parts of a Codex page that depend on its width. A reply's table (media/chat.js wrapTables) is measured again
 * whenever its scroll box or the table changes size, as Codex's own panel measures its tables with a resize observer
 * on both, so that the fade at its right appears when a narrower page hides part of the table and goes when a wider
 * one fits it all; the Claude Code and OpenCode pages are left as they are. And the window step composer-sides expects
 * the sides that a Codex page's style sheets lay out for its message box: the words 12px in from the box's outer edge
 * on each side, counting the 8px of their scroll bar, as in the Claude Code panel's box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const CODEX_COMPOSER = fs.readFileSync(path.join(ROOT, 'media', 'codex-composer.css'), 'utf8');
const SIDES_STEP = fs.readFileSync(path.join(REPO, 'test', 'vscode', 'chat', 'lib', 'composer-sides.js'), 'utf8');

/* A stand-in element with what wrapTables uses: class, attributes, children, listeners and a scroll box's sizes. */
function element(tag, cls = '') {
  const classes = new Set(String(cls).split(/\s+/).filter(Boolean));
  const e = {
    tagName: tag, children: [], attrs: {}, listeners: {}, tabIndex: -1, scrollLeft: 0, scrollWidth: 0, clientWidth: 0,
    get className() { return [...classes].join(' '); },
    classList: {
      contains: (c) => classes.has(c),
      toggle: (c, on) => { const want = on === undefined ? !classes.has(c) : !!on; if (want) classes.add(c); else classes.delete(c); return want; },
    },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    append(...kids) { this.children.push(...kids); },
    appendChild(kid) { this.children.push(kid); return kid; },
    /* A table's cells: none here. */
    querySelectorAll() { return []; },
  };
  return e;
}

/* The page's wrapTables, with the stand-ins it needs, run on a reply holding one table on the page of `agent`. The
   callbacks it queued for the next frame and the resize observers it made are kept so that the test can run them. */
function wrapOn(agent) {
  const start = PAGE.indexOf('  function wrapTables(target) {');
  const end = PAGE.indexOf('  /* How far a press of Left or Right scrolls a table. */');
  assert.ok(start >= 0 && end > start, 'wrapTables and the line after it are found');
  const frames = [];
  const observers = [];
  class FakeResizeObserver {
    constructor(cb) { this.cb = cb; this.targets = []; observers.push(this); }
    observe(target) { this.targets.push(target); }
    unobserve(target) { this.targets = this.targets.filter((x) => x !== target); }
    disconnect() { this.targets = []; }
    fire() { this.cb(this.targets.map((target) => ({ target })), this); }
  }
  const table = element('table');
  let box = null;
  table.replaceWith = (b) => { box = b; };
  const make = new Function('AGENT', 'el', 'requestAnimationFrame', 'ResizeObserver',
    `${PAGE.slice(start, end)}  const TABLE_STEP = 40;\n  return wrapTables;`);
  make(agent, (tag, cls) => element(tag, cls), (fn) => frames.push(fn), FakeResizeObserver)({ querySelectorAll: (sel) => (sel === 'table' ? [table] : []) });
  const scroll = box && box.children[0];
  return { box, scroll, table, frames, observers };
}

test('on a Codex page a reply\'s table is measured again whenever its box or the table changes size, so its fade follows the page\'s width, as Codex\'s panel measures its tables', () => {
  const { box, scroll, table, frames, observers } = wrapOn('Codex');
  assert.equal(box.className, 'md-table', 'a Codex page\'s box, with no boxed class');
  assert.equal(scroll.className, 'table-scroll');
  assert.deepEqual(scroll.children, [table]);
  /* Drawn while the page is narrow: the next frame finds more of it to the right. */
  scroll.scrollWidth = 640;
  scroll.clientWidth = 300;
  frames.forEach((fn) => fn());
  assert.ok(scroll.classList.contains('more-right'), 'narrow, it is faded at its right');
  assert.equal(observers.length, 1, 'one resize observer for the table');
  const [watch] = observers;
  assert.ok(watch.targets.includes(scroll), 'it watches the scroll box, whose width is the reply\'s');
  assert.ok(watch.targets.includes(table), 'and the table itself, as Codex\'s panel watches its table\'s wrapper too');
  /* The page made wide: the whole table fits, and the fade goes. */
  scroll.clientWidth = 900;
  scroll.scrollWidth = 900;
  watch.fire();
  assert.ok(!scroll.classList.contains('more-right') && !scroll.classList.contains('more-left'), 'wide, it fits and is not faded');
  /* Narrow again and scrolled to its end. */
  scroll.clientWidth = 300;
  scroll.scrollWidth = 640;
  watch.fire();
  assert.ok(scroll.classList.contains('more-right'), 'narrow again, faded at its right');
  scroll.scrollLeft = 340;
  watch.fire();
  assert.ok(scroll.classList.contains('more-left') && !scroll.classList.contains('more-right'), 'scrolled to its end, faded only at its left');
  /* With no resize observer in the page the table is measured only on the next frame. */
  const bare = new Function('AGENT', 'el', 'requestAnimationFrame',
    `${PAGE.slice(PAGE.indexOf('  function wrapTables(target) {'), PAGE.indexOf('  /* How far a press of Left or Right scrolls a table. */'))}  const TABLE_STEP = 40;\n  return wrapTables;`);
  const t2 = element('table');
  let b2 = null;
  t2.replaceWith = (b) => { b2 = b; };
  assert.doesNotThrow(() => bare('Codex', (tag, cls) => element(tag, cls), () => {})({ querySelectorAll: (sel) => (sel === 'table' ? [t2] : []) }));
  assert.equal(b2.className, 'md-table');
});

test('a Claude Code or OpenCode page\'s reply table keeps its own observer, which watches the box only and not the table as on a Codex page', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const { box, scroll, table, observers } = wrapOn(agent);
    assert.equal(box.className, 'md-table boxed', `${agent}: the Claude Code panel's box`);
    /* The box is measured again once it has a size, as those pages do for a reply's table added to the log after its
       first frame. */
    assert.equal(observers.length, 1, `${agent}: one resize observer, its own`);
    assert.ok(observers[0].targets.includes(scroll) && !observers[0].targets.includes(table), `${agent}: it watches the scroll box, not the table`);
  }
  assert.match(PAGE, /\n    wrapTables\(target\);\n/, 'every page wraps its replies\' tables');
});

test('the window step composer-sides expects the sides a Codex page\'s style sheets lay out: 12px in from each of the box\'s outer edges, with the 8px of the scroll bar', () => {
  const rule = (css, sel) => { const at = css.indexOf(`\n${sel} {\n`); assert.ok(at >= 0, sel); return css.slice(at, css.indexOf('\n}', at)); };
  const px = (s) => Number(String(s).replace(/px$/, ''));
  const edge = /\n {2}border: (\d+(?:\.\d+)?)px solid /.exec(rule(CSS, '#composer'));
  assert.ok(edge, 'the box\'s edge');
  const pad = /\n {2}padding: ([\d.]+px) ([\d.]+px) ([\d.]+px) ([\d.]+px);/.exec(rule(CODEX_COMPOSER, 'body[data-agent="Codex"] #input'));
  assert.ok(pad, 'a Codex page\'s padding round the words');
  const bar = /\n {2}width: (\d+)px;/.exec(rule(CODEX_COMPOSER, 'body[data-agent="Codex"] #input::-webkit-scrollbar'));
  assert.ok(bar, 'the words\' scroll bar');
  assert.ok(rule(CODEX_COMPOSER, 'body[data-agent="Codex"] #input').includes('scrollbar-gutter: stable;'), 'the scroll bar\'s space is kept whether or not the words scroll');
  const left = px(edge[1]) + px(pad[4]);
  const right = px(edge[1]) + px(pad[2]) + px(bar[1]);
  assert.deepEqual([left, right], [12, 12], 'the Claude Code panel\'s 12px a side');
  /* The step's check for a Codex page is the else branch after the Claude Code and OpenCode pages' check. It compares
     the room left of the words with the room right of them and the @ marks with the words, with no fixed length. */
  const at = SIDES_STEP.indexOf('if (ownSides) {');
  assert.ok(at >= 0);
  const codex = SIDES_STEP.slice(SIDES_STEP.indexOf('} else {', at), SIDES_STEP.indexOf('/* The picture:', at));
  assert.match(codex, /SP\.near\(v\.textStart, v\.textEnd, dot, 1\)/, 'the Codex page\'s check compares the room left of the words with the room right of them');
  assert.match(codex, /SP\.near\(v\.marks\.start, v\.textStart, dot, 1\) && SP\.near\(v\.marks\.end, v\.textEnd, dot, 1\)/, 'and the @ marks with the words');
  assert.match(codex, /v\.gutter > 0 && v\.gutterRule === 'stable'/, 'and the scroll bar\'s room');
  assert.doesNotMatch(codex, /SP\.near\(v\.[\w.]+, \d/, 'and no fixed length');
  assert.doesNotMatch(SIDES_STEP, /15px/, 'no 15px a side left in the step');
});
