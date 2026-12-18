// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Find in session over the lines a call's row leaves out of its change, on a Claude Code or OpenCode page, as the
 * Claude Code panel's find has them (media/claude-find.js, claude-diff-fold.js and .css, the wiring in media/chat.js):
 * the rest's text, hidden until found, is looked in, and going to a match there shows it under the lines drawn, the
 * button for them left as it is; folding the row hides it again. The removed lines a row folds into "N more removed
 * lines" are in that text. Where the row does not fold its change (a Codex page) the bar does as it did. The page here is
 * a small stand-in; the ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('../../media/claude-find.js');
const D = require('../../media/claude-diff-fold.js');
const css = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const FOLD_CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-diff-fold.css'), 'utf8');
const P = 'body:not([data-agent="Codex"])';

/* ---------- a stand-in page whose hidden is its attribute, the page's style hiding what has it ---------- */

function page() {
  const observers = [];
  const timers = [];
  const winListeners = { capture: {}, bubble: {} };
  const touch = (node, type) => { for (const o of observers) if (o.roots.some((r) => r.contains(node))) o.records.push({ type, target: node }); };
  const sib = (n, d) => { const p = n.parentNode; if (!p) return null; return p.childNodes[p.childNodes.indexOf(n) + d] || null; };
  const connected = (n) => { for (let a = n; a; a = a.parentNode) if (a === doc.body) return true; return false; };
  class Text {
    constructor(data) { this.nodeType = 3; this.data = String(data); this.parentNode = null; }
    get length() { return this.data.length; }
    get parentElement() { return this.parentNode; }
    get nextSibling() { return sib(this, 1); }
    get textContent() { return this.data; }
    get isConnected() { return connected(this); }
  }
  class El {
    constructor(tag) {
      this.nodeType = 1; this.tagName = String(tag).toUpperCase(); this.childNodes = []; this.parentNode = null; this.attrs = {};
      this._cls = new Set(); this.dataset = {}; this.listeners = {}; this.id = ''; this.value = ''; this.scrollTop = 0; this.top = 0; this.clicks = 0;
    }
    get className() { return [...this._cls].join(' '); }
    set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); touch(this, 'attributes'); }
    get classList() {
      const self = this;
      return {
        contains: (c) => self._cls.has(c),
        add: (...c) => { for (const x of c) self._cls.add(x); touch(self, 'attributes'); },
        remove: (...c) => { for (const x of c) self._cls.delete(x); touch(self, 'attributes'); },
        toggle: (c, on) => { const want = on === undefined ? !self._cls.has(c) : !!on; if (want) self._cls.add(c); else self._cls.delete(c); touch(self, 'attributes'); return want; },
      };
    }
    /* As the browser reflects it: 'until-found' for that value, else whether the attribute is there. */
    get hidden() { const v = this.getAttribute('hidden'); return v === null ? false : v === 'until-found' ? 'until-found' : true; }
    set hidden(v) { if (v) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
    get parentElement() { return this.parentNode; }
    get firstChild() { return this.childNodes[0] || null; }
    get nextSibling() { return sib(this, 1); }
    get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
    get firstElementChild() { return this.children[0] || null; }
    get nextElementSibling() { let n = this.nextSibling; while (n && n.nodeType !== 1) n = n.nextSibling; return n; }
    get previousElementSibling() { let n = sib(this, -1); while (n && n.nodeType !== 1) n = sib(n, -1); return n; }
    get isConnected() { return connected(this); }
    get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; if (v !== '') this.append(String(v)); touch(this, 'childList'); }
    get offsetHeight() { return 40; }
    get clientHeight() { return 600; }
    get scrollHeight() { return 600; }
    append(...kids) {
      for (let k of kids) {
        if (typeof k === 'string') k = new Text(k);
        if (k.parentNode) k.parentNode.childNodes.splice(k.parentNode.childNodes.indexOf(k), 1);
        k.parentNode = this;
        this.childNodes.push(k);
      }
      touch(this, 'childList');
    }
    insertBefore(k, ref) {
      if (k.parentNode) k.parentNode.childNodes.splice(k.parentNode.childNodes.indexOf(k), 1);
      k.parentNode = this;
      this.childNodes.splice(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, 0, k);
      touch(this, 'childList');
    }
    contains(n) { for (let a = n; a; a = a.parentNode) if (a === this) return true; return false; }
    setAttribute(k, v) { this.attrs[k] = String(v); touch(this, 'attributes'); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; touch(this, 'attributes'); }
    hasAttribute(k) { return k in this.attrs; }
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
    dispatchEvent(ev) { ev.target = this; for (let n = this; n; n = ev.bubbles ? n.parentNode : null) for (const fn of (n.listeners && n.listeners[ev.type]) || []) fn(ev); return true; }
    click() { this.clicks++; fire(this, 'click', {}); }
    focus() { doc.activeElement = this; }
    select() {}
    /* Drawn: nothing from it up hidden. */
    checkVisibility() { for (let a = this; a && a !== doc.body; a = a.parentNode) if (a.nodeType === 1 && style(a).display === 'none') return false; return true; }
    getBoundingClientRect() {
      if (!this.checkVisibility()) return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
      if (this === doc.getElementById('log')) return { top: 50, bottom: 800, left: 0, right: 800, width: 800, height: 750 };
      let row = this;
      while (row.parentNode && row.parentNode.id !== 'log') row = row.parentNode;
      const top = row.top + (this.top || 0) - (doc.getElementById('log').scrollTop || 0);
      return { top, bottom: top + 20, left: 20, right: 600, width: 580, height: 20 };
    }
    getClientRects() { return this.checkVisibility() ? [this.getBoundingClientRect()] : []; }
  }
  /* What the page's style sheets say: anything with a hidden attribute, whatever its value, out of the layout
     (chat.css [hidden]). */
  function style(el) {
    return { display: el.hasAttribute('hidden') ? 'none' : 'block', visibility: 'visible', clipPath: 'none', overflowX: 'visible', overflowY: 'visible' };
  }
  function fire(target, type, init) {
    const ev = {
      type, target, timeStamp: 0, key: '', code: '', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, isComposing: false, repeat: false, keyCode: 0,
      ...init, defaultPrevented: false, stopped: false, stoppedNow: false,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.stopped = true; this.stoppedNow = true; },
    };
    for (const fn of winListeners.capture[type] || []) { fn(ev); if (ev.stoppedNow) return ev; }
    if (ev.stopped) return ev;
    for (let n = target; n && !ev.stopped; n = n.parentNode) for (const fn of (n.listeners && n.listeners[type]) || []) fn(ev);
    if (!ev.stopped) for (const fn of winListeners.bubble[type] || []) fn(ev);
    return ev;
  }
  class Range {
    setStart(n, o) { this.startContainer = n; this.startOffset = o; }
    setEnd(n, o) { this.endContainer = n; this.endOffset = o; }
    getBoundingClientRect() { return this.startContainer.parentNode.getBoundingClientRect(); }
  }
  const doc = {
    body: null, activeElement: null,
    createElement: (t) => new El(t),
    createRange: () => new Range(),
    hasFocus: () => true,
    getElementById(id) { const walk = (n) => { if (n.id === id) return n; for (const c of n.children || []) { const f = walk(c); if (f) return f; } return null; }; return walk(doc.body); },
  };
  doc.body = new El('body');
  const lights = new Map();
  const win = {
    navigator: { platform: 'Linux x86_64' },
    CSS: { highlights: lights },
    Highlight: class { constructor(...ranges) { this.ranges = ranges; this.priority = 0; } },
    StaticRange: class { constructor(o) { Object.assign(this, o); } },
    Event: class { constructor(type, init = {}) { this.type = type; this.bubbles = !!init.bubbles; } },
    MutationObserver: class {
      constructor(fn) { this.fn = fn; this.roots = []; this.records = []; observers.push(this); }
      observe(root) { this.roots.push(root); }
      disconnect() { this.roots = []; this.records = []; }
      takeRecords() { const r = this.records; this.records = []; return r; }
    },
    getComputedStyle: style,
    getSelection: () => ({ isCollapsed: true, rangeCount: 0 }),
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: () => {},
    addEventListener(type, fn, capture) { const at = capture ? winListeners.capture : winListeners.bubble; (at[type] = at[type] || []).push(fn); },
    ChatPage: { inputText: (raw) => String(raw || '') },
  };
  const el = (tag, cls, ...kids) => { const e = new El(tag); if (cls) e.className = cls; e.append(...kids); return e; };
  return { doc, win, el, fire, lights, timers, flush: () => { for (const o of observers) if (o.records.length) o.fn(o.takeRecords()); } };
}

/* The panel's 24-line Write as a row draws it: the first 6 lines, "item 7" to "item 42", the other 18 in the rest's text
   hidden until found, the button for them under it; and the message that asked for it. */
const ITEMS = Array.from({ length: 24 }, (_, i) => `item ${7 * (i + 1)}`);
function conversation(p) {
  const { doc, el } = p;
  const middle = el('div');
  const log = el('main');
  log.id = 'log';
  middle.append(log);
  const input = el('textarea');
  input.id = 'input';
  doc.body.append(middle, input);
  const ask = el('div', 'msg user', el('p', '', 'Write the list'));
  ask.top = 100;
  const tool = el('div', 'tool tl open');
  tool.top = 140;
  tool.dataset.id = 'w1';
  const rows = el('div', 'diff-rows', ...ITEMS.slice(0, 6).map((t, i) => { const r = el('div', 'diff-row d-add', el('span', 'diff-n', String(i + 1)), el('span', 'diff-text', t)); r.top = 20 * i; return r; }));
  const rest = el('div', 'diff-rest', ITEMS.slice(6).join('\n'));
  rest.setAttribute('hidden', 'until-found');
  const more = el('button', 'diff-fold-more', '18 more lines');
  const box = el('div', 'tool-diff cc-row', rows, rest, el('div', 'diff-foot', more));
  tool.append(el('div', 'tool-head', el('span', 'tool-name', 'Write')), el('div', 'tool-body', box));
  log.append(ask, tool);
  input.focus();
  return { log, input, tool, box, rows, rest, more };
}
const key = (p, target, init) => p.fire(target, 'keydown', init);
const typeIn = (p, find, words) => { find.field.value = words; p.fire(find.field, 'input', {}); };
function mount(untilFound) {
  const p = page();
  const c = conversation(p);
  const seen = [];
  c.rest.addEventListener('beforematch', (e) => seen.push([e.type, e.target === c.rest, e.bubbles]));
  const bar = F.create({ log: c.log, item: () => null, back: () => c.input.focus(), untilFound, doc: p.doc, win: p.win });
  const field = bar.bar.firstElementChild.children.find((e) => e.tagName === 'INPUT');
  const count = bar.bar.firstElementChild.children.find((e) => e.className === 'cf-count');
  key(p, c.input, { key: 'f', code: 'KeyF', ctrlKey: true });
  return { p, c, bar, seen, find: { field, count } };
}
const now = (p) => { const h = p.lights.get('claude-found-now'); return h && h.ranges[0] ? h.ranges[0].startContainer : null; };

/* ---------- the bar ---------- */

test('the lines a row leaves out are counted; going to one shows them where they are, the button left as it is', () => {
  const { p, c, seen, find } = mount(true);
  typeIn(p, find, 'item 1');
  assert.equal(find.count.textContent, '1 of 11', 'item 14 drawn, and the ten in the rest from item 105 to item 168');
  assert.equal(c.rest.getAttribute('hidden'), 'until-found', 'the match gone to first is the one drawn: the rest stays hidden');
  assert.equal(now(p).data, 'item 14');
  key(p, find.field, { key: 'Enter' });
  assert.equal(find.count.textContent, '2 of 11');
  assert.equal(c.rest.getAttribute('hidden'), null, 'going to item 105 shows the rest');
  assert.deepEqual(seen, [['beforematch', true, true]], 'told first, as a browser\'s find tells it');
  assert.equal(now(p), c.rest.firstChild, 'the match lit is in the rest\'s text');
  assert.deepEqual([c.more.clicks, c.rows.children.length, c.more.textContent], [0, 6, '18 more lines'], 'the lines drawn and their button as they were');
  for (let i = 3; i <= 11; i++) { key(p, find.field, { key: 'Enter' }); assert.equal(find.count.textContent, `${i} of 11`); }
  assert.equal(seen.length, 1, 'shown once');
  key(p, find.field, { key: 'Enter' });
  assert.equal(find.count.textContent, '1 of 11', 'round to the first');
  key(p, find.field, { key: 'Escape' });
  assert.equal(c.rest.getAttribute('hidden'), null, 'closing the bar leaves it shown, as the panel does');
});

test('hidden again by its row folding, the rest is still looked in, and shown again when gone to', () => {
  const { p, c, seen, find } = mount(true);
  typeIn(p, find, 'item 1');
  key(p, find.field, { key: 'Enter' });
  c.rest.setAttribute('hidden', 'until-found');
  p.flush();
  p.timers.splice(0).forEach((fn) => fn());
  assert.equal(find.count.textContent, '2 of 11', 'searched again, the same matches');
  key(p, find.field, { key: 'Enter' });
  assert.deepEqual([find.count.textContent, c.rest.getAttribute('hidden'), seen.length], ['3 of 11', null, 2]);
});

test('what is plainly hidden is still not looked in, nor what is hidden until found where the page does not ask', () => {
  const { p, c, find } = mount(true);
  c.rest.setAttribute('hidden', '');
  typeIn(p, find, 'item 1');
  assert.equal(find.count.textContent, '1 of 1', 'hidden="" is out of sight, not a fold');
  const off = mount(false);
  typeIn(off.p, off.find, 'item 1');
  assert.equal(off.find.count.textContent, '1 of 1', 'a page that does not ask: only the line drawn');
  key(off.p, off.find.field, { key: 'Enter' });
  assert.deepEqual([off.c.rest.getAttribute('hidden'), off.seen.length], ['until-found', 0], 'and the rest stays hidden');
});

/* ---------- the row's fold ---------- */

/* A stand-in box for the fold: its children, and the one child of a class. */
function foldPage() {
  class El {
    constructor(tag) { Object.assign(this, { nodeType: 1, tagName: tag.toUpperCase(), className: '', children: [], attrs: {}, dataset: {}, on: {}, parentElement: null, type: '', text: '' }); }
    get classList() { return { contains: (c) => this.className.split(/\s+/).includes(c) }; }
    get textContent() { return this.text + this.children.map((c) => c.textContent).join(''); }
    set textContent(v) { this.text = String(v); this.children = []; }
    append(...xs) { for (const x of xs) if (x && x.nodeType === 1) { this.children.push(x); x.parentElement = this; } }
    appendChild(x) { this.append(x); return x; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    addEventListener(k, fn) { (this.on[k] = this.on[k] || []).push(fn); }
    querySelector(sel) {
      const m = /^:scope > \.([\w-]+)$/.exec(sel);
      return m ? this.children.find((c) => c.classList.contains(m[1])) || null : null;
    }
  }
  const doc = { activeElement: null, createElement: (t) => new El(t), createElementNS: (ns, t) => new El(t), createTextNode: (data) => ({ nodeType: 3, data }) };
  doc.body = new El('body');
  const win = { document: doc, innerWidth: 1242, innerHeight: 899, navigator: { userAgent: 'Linux' },
    getComputedStyle: (e) => (e === doc.body ? { fontSize: '13px', getPropertyValue: () => '' } : { overflowY: 'visible' }) };
  const box = new El('div');
  box.clientWidth = 1169;
  return { win, box };
}

test('the row hides again the rest a find showed; with nothing shown, or no rest, it does nothing', () => {
  const { win, box } = foldPage();
  const DF = D.folds(win);
  const change = { kind: 'write', rows: ITEMS.map((t, i) => ({ k: '+', t, n: i + 1 })) };
  DF.hold(box, () => false);
  const kept = DF.fold(box, change, false, false);
  DF.foot(box, kept, () => {});
  const rest = box.querySelector(':scope > .diff-rest');
  assert.equal(rest.getAttribute('hidden'), 'until-found', 'drawn hidden until found');
  rest.removeAttribute('hidden');
  DF.hideRest(box);
  assert.equal(rest.getAttribute('hidden'), 'until-found', 'hidden again, still for the find');
  rest.setAttribute('hidden', 'until-found');
  DF.hideRest(box);
  assert.equal(rest.getAttribute('hidden'), 'until-found');
  assert.doesNotThrow(() => { DF.hideRest(foldPage().box); DF.hideRest(null); }, 'a box with no rest, or none');
});

test('the removed lines a row folds into "N more removed lines" are in the rest the find looks in', () => {
  const lines = (k, word) => Array.from({ length: 14 }, (_, i) => ({ k, t: `value_${i + 1} = ${word}(${i + 1})`, ...(k === '-' ? { o: i + 1 } : { n: i + 1 }) }));
  const change = { kind: 'edit', rows: [...lines('-', 'compute'), ...lines('+', 'evaluate')] };
  for (const width of [294, 1169]) {
    const kept = D.fold(change, { width, fontSize: 11.05 });
    const folded = kept.change.rows.filter((r) => r.k === 'r').reduce((n, r) => n + r.count, 0);
    assert.ok(folded > 0, `${width}px: some removed lines folded`);
    const drawn = new Set(kept.index.filter((i) => i >= 0));
    const out = change.rows.filter((r, i) => !drawn.has(i)).map((r) => `${r.k === '-' ? '−' : '+'}${r.t}`);
    assert.deepEqual(kept.rest.split('\n'), out, `${width}px: every line not drawn, the folded removed ones among them, in the rest`);
  }
});

/* ---------- the wiring ---------- */

test('the page asks the bar to look in the rest only where a row folds its change; folding a row hides it again; showing it leaves the log\'s end', () => {
  const m = /\n {2}if \([^\n]*window\.ClaudeFind\) window\.ClaudeFind\.create\([^\n]*\);\n/.exec(PAGE);
  assert.ok(m, 'the line that turns the bar on');
  const made = [];
  const win = { ClaudeFind: { create: (o) => { made.push(o); return null; } } };
  const args = [win, { id: 'log' }, new Map(), { focus() {} }, () => {}];
  new Function('window', 'log', 'nodes', 'input', 'boxBack', 'DF', m[0])(...args, {});
  new Function('window', 'log', 'nodes', 'input', 'boxBack', 'DF', m[0])(...args, null);
  new Function('window', 'log', 'nodes', 'input', 'boxBack', m[0])(...args);
  assert.deepEqual(made.map((o) => o.untilFound), [true, false, false], 'with the fold; without it; where the line runs on its own');
  assert.match(PAGE, /\n {2}const DF = AGENT !== 'Codex' && CD && window\.ClaudeDiffFold \?/, 'no fold on a Codex page');

  const at = PAGE.indexOf('\n  function setOpen(entry, open) {');
  const end = PAGE.indexOf('\n  }\n', at);
  assert.ok(at > 0 && end > at, 'setOpen');
  const setOpen = new Function('EFOLD', 'DF', `${PAGE.slice(at, end + 4)}\nreturn setOpen;`);
  const hid = [];
  const entry = (diffBox) => ({ el: { classList: { toggle() {} } }, head: { setAttribute() {} }, diffBox });
  const run = setOpen(null, { hideRest: (b) => hid.push(b) });
  const box = { id: 'box' };
  run(entry(box), true);
  assert.deepEqual(hid, [], 'opened: left as it is');
  run(entry(box), false);
  run(entry(undefined), false);
  assert.deepEqual(hid, [box], 'folded: the row\'s box, once; a row with no change\'s box, nothing');
  assert.doesNotThrow(() => setOpen(null, null)(entry(box), false), 'a page with no fold');

  /* What the bar shows tells the log first (beforematch): it stops following its end, as the panel's does, so that the
     log the bar then moves to the match is not taken for the browser keeping a row in place and sent back to the end. */
  const follow = /\n {2}log\.addEventListener\('beforematch', \(\) => \{ stick = false; \}\);\n/.exec(PAGE);
  assert.ok(follow, 'the log leaves its end on beforematch');
  const scroller = PAGE.indexOf("\n  log.addEventListener('scroll', () => {\n    if (stick && log.scrollTop === endTop) return;");
  assert.ok(scroller > 0 && follow.index > scroller, 'beside the log\'s own scroll handling, after it');
  let stick = true;
  const heard = {};
  new Function('log', 'set', follow[0].replace('stick = false', 'set(false)'))({ addEventListener: (t, fn) => { heard[t] = fn; } }, (v) => { stick = v; });
  heard.beforematch();
  assert.equal(stick, false);
});

/* ---------- the rest's look once shown ---------- */

/* The rules inside the sheet's `@container cc-diff (width >= 448px)` blocks. */
function wideRules(text) {
  const out = [];
  const head = '@container cc-diff (width >= 448px) {';
  for (let i = text.indexOf(head); i >= 0; i = text.indexOf(head, i + 1)) {
    let depth = 1, j = i + head.length;
    while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
    out.push(...css.rulesOf(text.slice(i + head.length, j - 1)));
  }
  return out;
}

test('shown, the rest is in the lines\' size by the box\'s width, left to right, with an 8px scrollbar past 21 lines', () => {
  const chat = css.rulesOf(CHAT_CSS);
  const fold = css.rulesOf(FOLD_CSS);
  const REST = `${P} .tool-diff.cc-row > .diff-rest:not([hidden])`;
  const rest = css.of(fold, REST);
  assert.equal(rest['font-size'], css.of(chat, '.tool-diff.cc-row > .diff-rows')['font-size'], 'in a narrow box, the lines\' size');
  const wideChat = wideRules(CHAT_CSS);
  const wideFold = wideRules(FOLD_CSS);
  assert.equal(css.of(wideFold, REST)['font-size'], css.of(wideChat, '.tool-diff.cc-row > .diff-rows')['font-size'], 'in a box 448px wide or more');
  assert.equal(css.of(wideFold, `${P} .tool-diff.cc-row.not-applied > .diff-rest:not([hidden])`)['font-size'],
    css.of(wideChat, '.tool-diff.cc-row.not-applied > .diff-rows')['font-size'], 'and there for a change not applied');
  assert.deepEqual([rest['max-height'], rest['line-height'], rest.direction, rest['scrollbar-color']], ['21lh', '1.5', 'ltr', 'auto']);
  const bar = css.of(fold, `${P} .tool-diff.cc-row > .diff-rest::-webkit-scrollbar`);
  assert.deepEqual([bar.width, bar.height], ['8px', '8px']);
  const thumb = css.of(fold, `${P} .tool-diff.cc-row > .diff-rest::-webkit-scrollbar-thumb`);
  assert.deepEqual([thumb['min-height'], thumb.border, thumb['border-radius'], thumb['background-clip']], ['24px', '2px solid transparent', '4px', 'padding-box']);
});
