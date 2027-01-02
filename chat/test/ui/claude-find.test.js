// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Find in session on a Claude Code page (media/claude-find.js), as the Claude Code panel has it: Ctrl+F (Cmd+F on a
 * Mac) opens the page's own bar in place of VS Code's find box, the count says "N of M" or "No results", Enter and
 * Shift+Enter go round the matches, Esc closes it; matches in what the page folds (Focus view's folded calls, a call's
 * box not open, the rest of a long output, a plan card folded or cut short) are counted and opened when gone to, all but
 * an MCP call's input folded under Request, which the panel does not draw, and what the page never shows is not. An
 * OpenCode and a Codex page have the same bar. A long conversation's rows kept in blocks are looked in as the same rows
 * laid flat, each match gone to in its own row. The page here is a small stand-in; the ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('../../media/claude-find.js');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CODEX = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-find.css'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));

/* ---------- a stand-in page: elements, text, events with a capture and a bubble phase, mutations ---------- */

function page({ mac = false } = {}) {
  const observers = [];
  const timers = [];
  const winListeners = { capture: {}, bubble: {} };
  const touch = (node, type) => {
    for (const o of observers) if (o.roots.some((r) => r.contains(node))) o.records.push({ type, target: node });
  };
  class Text {
    constructor(data) { this.nodeType = 3; this._data = String(data); this.parentNode = null; }
    get data() { return this._data; }
    set data(v) { this._data = String(v); touch(this, 'characterData'); }
    get length() { return this._data.length; }
    get parentElement() { return this.parentNode; }
    get nextSibling() { return sib(this, 1); }
    get textContent() { return this._data; }
    get isConnected() { return connected(this); }
  }
  const sib = (n, d) => { const p = n.parentNode; if (!p) return null; return p.childNodes[p.childNodes.indexOf(n) + d] || null; };
  const connected = (n) => { for (let a = n; a; a = a.parentNode) if (a === doc.body) return true; return false; };
  class El {
    constructor(tag) {
      this.nodeType = 1; this.tagName = String(tag).toUpperCase(); this.childNodes = []; this.parentNode = null; this.attrs = {};
      this._cls = new Set(); this._hidden = false; this._open = false; this.dataset = {}; this.listeners = {}; this.id = '';
      this.value = ''; this.scrollTop = 0; this.top = 0; this.clicks = 0;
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
    get hidden() { return this._hidden; }
    set hidden(v) { this._hidden = !!v; touch(this, 'attributes'); }
    get open() { return this._open; }
    set open(v) { this._open = !!v; touch(this, 'attributes'); }
    get parentElement() { return this.parentNode; }
    get firstChild() { return this.childNodes[0] || null; }
    get nextSibling() { return sib(this, 1); }
    get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
    get firstElementChild() { return this.children[0] || null; }
    get lastElementChild() { const c = this.children; return c[c.length - 1] || null; }
    get nextElementSibling() { let n = this.nextSibling; while (n && n.nodeType !== 1) n = n.nextSibling; return n; }
    get previousElementSibling() { let n = sib(this, -1); while (n && n.nodeType !== 1) n = sib(n, -1); return n; }
    get isConnected() { return connected(this); }
    get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; if (v !== '') this.append(String(v)); touch(this, 'childList'); }
    get offsetHeight() { return this._hidden ? 0 : 40; }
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
    click() { this.clicks++; fire(this, 'click', {}); }
    focus() { doc.activeElement = this; }
    select() {}
    /* Drawn: nothing above it hidden, out of Focus view, in a closed box or a closed call's box. */
    checkVisibility() {
      for (let a = this; a && a !== doc.body; a = a.parentNode) {
        if (a.nodeType !== 1) continue;
        if (style(a).display === 'none') return false;
        const p = a.parentNode;
        if (p && p.tagName === 'DETAILS' && !p.open && a.tagName !== 'SUMMARY') return false;
      }
      return true;
    }
    getBoundingClientRect() {
      if (!this.checkVisibility()) return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
      if (this === doc.getElementById('log')) return { top: 50, bottom: 800, left: 0, right: 800, width: 800, height: 750 };
      /* Where its row is: a child of the log, or of a block of the log's rows. */
      let row = this;
      while (row.parentNode && row.parentNode.id !== 'log' && !row.parentNode._cls.has('log-block')) row = row.parentNode;
      const top = row.top - (doc.getElementById('log').scrollTop || 0);
      return { top, bottom: top + 20, left: 20, right: 600, width: 580, height: 20 };
    }
    getClientRects() { return this.checkVisibility() ? [this.getBoundingClientRect()] : []; }
  }
  /* What the page's style sheets would say: a hidden element, a row out of Focus view, a call's box not open. */
  function style(el) {
    const hiddenBody = el._cls.has('tool-body') && el.parentNode && el.parentNode._cls.has('tool') && !el.parentNode._cls.has('open') && !el.parentNode._cls.has('has-prompt');
    const out = el._cls.has('focus-out') && doc.body._cls.has('focus-view');
    return { display: el._hidden || out || hiddenBody ? 'none' : 'block', visibility: 'visible', clipPath: 'none', overflowX: 'visible', overflowY: 'visible' };
  }
  /* An event at `target`: the window's capture listeners, then up from the target to the page and the window's. */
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
    get commonAncestorContainer() { return this.startContainer.parentNode; }
    cloneRange() { return this; }
    comparePoint() { return 0; }
  }
  const doc = {
    body: null, activeElement: null,
    createElement: (t) => new El(t),
    createTextNode: (t) => new Text(t),
    createRange: () => new Range(),
    hasFocus: () => true,
    getElementById(id) { const walk = (n) => { if (n.id === id) return n; for (const c of n.children || []) { const f = walk(c); if (f) return f; } return null; }; return walk(doc.body); },
  };
  doc.body = new El('body');
  const lights = new Map();
  const win = {
    navigator: { platform: mac ? 'MacIntel' : 'Linux x86_64' },
    CSS: { highlights: lights },
    Highlight: class { constructor(...ranges) { this.ranges = ranges; this.priority = 0; } },
    StaticRange: class { constructor(o) { Object.assign(this, o); } },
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

/* A conversation: a reply, a turn's call Focus view folds under its line, a call whose box is not open. */
function conversation(p, { earlier = false } = {}) {
  const { doc, el } = p;
  const middle = el('div');
  middle.id = 'middle';
  const log = el('main');
  log.id = 'log';
  middle.append(log);
  const input = el('textarea');
  input.id = 'input';
  doc.body.append(middle, input);
  doc.body.classList.add('focus-view');
  const rows = [];
  const row = (e) => { e.top = 100 + rows.length * 30; rows.push(e); log.append(e); return e; };
  if (earlier) { const e = el('div', 'earlier', el('button', 'earlier-btn', 'Load older messages')); row(e); }
  row(el('div', 'msg reply', el('p', '', 'An apple a day')));
  const line = row(el('div', 'focus-line tl', el('label', 'focus-words', 'Ran a command')));
  const folded = row(el('div', 'msg reply focus-out', el('p', '', 'A hidden apple')));
  line.addEventListener('click', () => { line.classList.add('open'); folded.classList.remove('focus-out'); });
  const tool = row(el('div', 'tool tl'));
  tool.dataset.id = 'i7';
  const head = el('div', 'tool-head', el('span', 'tool-name', 'Bash'), el('span', 'tool-summary', 'Run the tests'));
  const body = el('div', 'tool-body');
  tool.append(head, body);
  const items = { i7: { kind: 'tool', name: 'Bash', input: 'npm test apple', result: 'apple pie\nok' } };
  /* The page draws a call's box once it is opened (chat.js setOpen and fill). */
  log.addEventListener('click', (e) => {
    if (e.target !== head || tool.classList.contains('open')) return;
    tool.classList.add('open');
    body.append(el('div', 'tool-row tool-in', el('div', 'tool-row-label', 'IN'), el('pre', '', items.i7.input)),
      el('div', 'tool-row tool-out', el('div', 'tool-row-label', 'OUT'), el('pre', '', items.i7.result)));
  });
  input.focus();
  return { log, input, line, folded, tool, head, body, items };
}

const key = (p, target, init) => p.fire(target, 'keydown', init);
const typeIn = (p, find, words) => { find.field.value = words; p.fire(find.field, 'input', {}); };
function mount(opts) {
  const p = page(opts);
  const c = conversation(p, opts);
  const bar = F.create({ log: c.log, item: (id) => c.items[id] || null, back: () => c.input.focus(), doc: p.doc, win: p.win });
  const field = bar.bar.firstElementChild.children.find((e) => e.tagName === 'INPUT');
  const count = bar.bar.firstElementChild.children.find((e) => e.className === 'cf-count');
  const note = bar.bar.firstElementChild.children.find((e) => e.className === 'cf-note');
  return { p, c, bar, find: { field, count, note } };
}

/* ---------- the parts that need no page ---------- */

test('words are compared case aside, a space for any blank, each character at its own place', () => {
  assert.equal(F.fold('Apple\tPIE\nok'), 'apple pie ok');
  assert.equal(F.fold('İstanbul'), 'istanbul', 'the dotted capital I is one character, as the panel folds it');
  for (const s of ['ÀÉÎ ß ǅ', 'Σ x', '𝐀b']) assert.equal(F.fold(s).length, s.length);
  assert.deepEqual(F.places(F.fold('An apple, an APPLE'), 'apple'), [3, 13]);
  assert.deepEqual(F.places('aaaa', 'aa'), [0, 2], 'matches follow one another, not overlapping');
  assert.deepEqual(F.places('apple', '   '), [], 'blank words find nothing');
  assert.deepEqual(F.places('a a a a', 'a', 2), [0, 2], 'at most so many');
});

test('the count says N of M, No results, nothing while the field is empty, and + past the most it counts', () => {
  assert.equal(F.WORDS, 'Find in session');
  assert.equal(F.countWords('', 0, -1), '');
  assert.equal(F.countWords('  ', 3, 0), '');
  assert.equal(F.countWords('apple', 0, -1), 'No results');
  assert.equal(F.countWords('apple', 12, 2), '3 of 12');
  assert.equal(F.countWords('apple', F.MOST, 0), `1 of ${F.MOST}+`);
  assert.deepEqual([F.step(0, 1, 3), F.step(2, 1, 3), F.step(0, -1, 3), F.step(1, -1, 3), F.step(0, 1, 0)], [1, 0, 2, 0, -1], 'round from the last to the first');
});

test('the Find key is Ctrl+F, Cmd+F on a Mac, by where the key is on a layout without Latin letters; a chord after Ctrl+K is VS Code\'s', () => {
  const k = (o) => ({ key: 'f', code: 'KeyF', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, timeStamp: 0, ...o });
  assert.equal(F.isFindKey(k({ ctrlKey: true }), false), true);
  assert.equal(F.isFindKey(k({ metaKey: true }), true), true);
  assert.equal(F.isFindKey(k({ metaKey: true }), false), false);
  assert.equal(F.isFindKey(k({ ctrlKey: true }), true), false);
  assert.equal(F.isFindKey(k({ ctrlKey: true, shiftKey: true }), false), false, 'Ctrl+Shift+F is VS Code\'s search');
  assert.equal(F.isFindKey(k({ ctrlKey: true, key: 'а' }), false), true, 'a Cyrillic layout');
  assert.equal(F.isFindKey(k({ ctrlKey: true, key: 'g', code: 'KeyG' }), false), false);
  const chord = F.chords(false);
  assert.equal(chord(k({ ctrlKey: true, key: 'k', code: 'KeyK', timeStamp: 100 })), false);
  assert.equal(chord(k({ key: 'Control', code: 'ControlLeft', ctrlKey: true, timeStamp: 200 })), false, 'a modifier alone neither starts nor ends it');
  assert.equal(chord(k({ ctrlKey: true, timeStamp: 300 })), true, 'Ctrl+K Ctrl+F');
  assert.equal(chord(k({ ctrlKey: true, timeStamp: 400 })), false, 'once ended, Ctrl+F is the Find key again');
  assert.equal(chord(k({ ctrlKey: true, key: 'k', code: 'KeyK', timeStamp: 500 })), false);
  assert.equal(chord(k({ ctrlKey: true, timeStamp: 6000 })), false, 'too long after Ctrl+K');
  const macChord = F.chords(true);
  macChord(k({ metaKey: true, key: 'k', code: 'KeyK', timeStamp: 0 }));
  assert.equal(macChord(k({ metaKey: true, timeStamp: 10 })), true);
});

test('the match to start at is the first wholly in view, else the first below the view\'s top, else the last above it', () => {
  const view = { top: 100, bottom: 500 };
  const at = (list) => F.nearest(list.length, (i) => list[i], view);
  assert.equal(at([{ top: 20, bottom: 40, shown: true }, { top: 200, bottom: 220, shown: true }, { top: 300, bottom: 320, shown: true }]), 1);
  assert.equal(at([{ top: 20, bottom: 40, shown: true }, { top: 60, bottom: 80, shown: true }, null]), 1, 'all above it');
  assert.equal(at([null, { top: 490, bottom: 510, shown: true }, { top: 900, bottom: 920, shown: true }]), 1, 'cut by the view\'s bottom');
  assert.equal(at([null, null]), 0, 'none drawn: the first');
  assert.equal(at([]), -1);
  assert.equal(at([{ top: 200, bottom: 220, shown: false }, { top: 250, bottom: 270, shown: true }]), 1, 'one the page put out of sight is passed over');
});

test('what a part of a row is to the search, and the words of what the page has not drawn', () => {
  const p = page();
  const { el } = p;
  const closed = el('div', 'tool', el('div', 'tool-head'), el('div', 'tool-body'));
  const opened = el('div', 'tool open', el('div', 'tool-body'));
  const prompt = el('div', 'tool has-prompt', el('div', 'tool-body'));
  assert.equal(F.partKind(closed.children[1]), 'body');
  assert.equal(F.partKind(opened.children[0]), '');
  assert.equal(F.partKind(prompt.children[0]), '', 'a prompt shown folded is drawn');
  const more = el('button', 'out-more');
  assert.equal(F.partKind(more), 'more');
  more.hidden = true;
  assert.equal(F.partKind(more), 'skip');
  assert.equal(F.partKind(el('div', 'tool-row-label')), 'skip', 'a box\'s IN and OUT');
  assert.equal(F.partKind(el('div', 'earlier')), 'skip');
  const status = el('div');
  status.id = 'status';
  assert.equal(F.partKind(status), 'skip', 'the working line');
  assert.equal(F.partKind(el('style')), 'skip');
  assert.deepEqual(F.bodyOf({ kind: 'tool', input: '{"command":"ls"}', result: 'a\nb' }, (raw) => JSON.parse(raw).command), ['ls', 'a\nb']);
  assert.deepEqual(F.bodyOf({ kind: 'user', text: 'x' }), []);
  assert.deepEqual(F.bodyOf(null), []);
  assert.equal(F.restOf({ result: 'l1\nl2\nl3\nl4\n' }, 'l1\nl2'), 'l3\nl4', 'the lines past the ones shown');
  assert.equal(F.restOf({ result: 7 }, ''), '');
});

test('a row is read block by block, so that no match runs from one block into the next; undrawn words are parts of their own', () => {
  const p = page();
  const { el } = p;
  const make = () => el('div', 'tool msg', el('p', '', 'red ', el('b', '', 'apple')), el('p', '', 'pie'), el('div', 'tool-body'));
  const row = make();
  const other = make();
  const env = { kind: F.partKind, shown: () => true, undrawn: () => ['apple tart', ''] };
  const r = F.readRow(row, env);
  assert.equal(r.text, '\nred apple\npie\napple tart');
  assert.equal(r.parts.length, 4);
  assert.equal(r.parts[3].box, row.children[2]);
  const all = F.readAll([row, other], (x) => F.readRow(x, env));
  assert.deepEqual(F.matchesIn(all, 'red apple').map((m) => [m.row === row, m.k, m.drawn, m.start, m.end]), [[true, 0, true, 0, 5], [false, 0, true, 0, 5]],
    'across the text of two nodes of a block, once in each row');
  assert.equal(F.matchesIn(all, 'apple pie').length, 0, 'not from one block into the next');
  const apples = F.matchesIn(all, 'apple');
  assert.deepEqual(apples.map((m) => [m.k, m.drawn]), [[0, true], [1, false], [0, true], [1, false]], 'each match numbered in its row');
  assert.equal(F.inRow(apples, other, 1), 3);
  assert.equal(F.inRow(apples, row, 5), 1, 'the row\'s last when it has fewer');
  assert.equal(F.inRow(apples, {}, 0), -1);
  const hidden = F.readRow(row, { ...env, shown: (e) => e.tagName !== 'B' });
  assert.equal(hidden.text, '\nred \npie\napple tart', 'words out of sight are left out');
});

/* ---------- the bar on a page ---------- */

test('Ctrl+F opens Find in session before VS Code hears of the key, and the count goes round with Enter and Shift+Enter', () => {
  const { p, c, bar, find } = mount();
  assert.equal(bar.bar.id, 'claudeFind');
  assert.equal(bar.bar.nextElementSibling, c.log.parentNode, 'a row over the conversation');
  assert.equal(find.field.getAttribute('placeholder'), 'Find in session');
  assert.equal(find.field.getAttribute('aria-label'), 'Find in session');
  assert.equal(find.count.getAttribute('role'), 'status');
  assert.deepEqual(bar.bar.firstElementChild.children.filter((e) => e.tagName === 'BUTTON').map((b) => b.getAttribute('title')), ['Previous match', 'Next match', 'Close']);
  assert.equal(bar.bar.hidden, true);
  const ev = key(p, c.input, { key: 'f', code: 'KeyF', ctrlKey: true });
  assert.equal(ev.defaultPrevented, true);
  assert.equal(ev.stoppedNow, true, 'the key goes no further: VS Code, which hears of it from the page after the page\'s own listeners, opens no find box');
  assert.equal(bar.isOpen, true);
  assert.equal(bar.bar.hidden, false);
  assert.equal(p.doc.activeElement, find.field);
  assert.equal(find.count.textContent, '', 'nothing while the field is empty');
  typeIn(p, find, 'APPLE');
  assert.equal(find.count.textContent, '1 of 4', 'a reply, a call Focus view folds and a closed call\'s input and output');
  const now = p.lights.get('claude-found-now');
  assert.equal(now.priority, 1);
  assert.equal(now.ranges[0].startContainer.data, 'An apple a day');
  assert.equal(now.ranges[0].startOffset, 3);
  assert.equal(p.lights.get('claude-found').ranges.length, 2, 'the matches the page drew are lit');
  key(p, find.field, { key: 'Enter' });
  assert.equal(find.count.textContent, '2 of 4');
  assert.equal(c.line.clicks, 1, 'Focus view\'s line of the turn is opened');
  assert.equal(c.folded.classList.contains('focus-out'), false);
  assert.equal(p.lights.get('claude-found-now').ranges[0].startContainer.data, 'A hidden apple');
  key(p, find.field, { key: 'Enter' });
  assert.equal(find.count.textContent, '3 of 4');
  assert.equal(c.tool.classList.contains('open'), true, 'the call\'s box is opened, as a click on its row opens it');
  assert.equal(p.lights.get('claude-found-now').ranges[0].startContainer.data, 'npm test apple');
  assert.equal(p.doc.activeElement, find.field, 'the keyboard stays in the field');
  key(p, find.field, { key: 'Enter' });
  assert.equal(find.count.textContent, '4 of 4');
  assert.equal(p.lights.get('claude-found-now').ranges[0].startContainer.data, 'apple pie\nok');
  assert.equal(c.head.clicks, 1, 'an open box is not clicked again');
  key(p, find.field, { key: 'Enter' });
  assert.equal(find.count.textContent, '1 of 4', 'round to the first');
  key(p, find.field, { key: 'Enter', shiftKey: true });
  assert.equal(find.count.textContent, '4 of 4', 'Shift+Enter, the one before');
  assert.equal(p.lights.get('claude-found').ranges.length, 4);
  typeIn(p, find, 'pear');
  assert.equal(find.count.textContent, 'No results');
  assert.equal(p.lights.has('claude-found'), false);
  assert.equal(find.note.hidden, true, 'no older messages left out');
});

test('as words are typed in the field, the count and the note change their text alone, none of their nodes', () => {
  /* The browser ends a run of letters typed in the field as one step of Undo's history when the page's nodes change,
     and not when only their text does. */
  const { p, c, bar, find } = mount();
  key(p, c.input, { key: 'f', code: 'KeyF', ctrlKey: true });
  typeIn(p, find, 'a');
  const seen = [];
  const watch = new p.win.MutationObserver((list) => seen.push(...list));
  watch.observe(bar.bar);
  const said = ['ap', 'app', 'appl', 'apple', 'applex', 'apple'].map((w) => { typeIn(p, find, w); return find.count.textContent; });
  assert.deepEqual(said, ['1 of 4', '1 of 4', '1 of 4', '1 of 4', 'No results', '1 of 4'], 'the count follows the words');
  p.flush();
  const nodes = [...seen, ...watch.takeRecords()].filter((r) => r.type === 'childList' && (r.target === find.count || r.target === find.note));
  assert.ok(seen.some((r) => r.type === 'characterData'), 'the count\'s text changed where the page was watched');
  assert.equal(nodes.length, 0, 'no node of the count or the note was put in or taken out');
});

test('Esc closes the bar and gives the keyboard back; Esc elsewhere closes it first unless something took it; what is typed in the field stays there', () => {
  const { p, c, bar, find } = mount();
  key(p, c.input, { key: 'f', code: 'KeyF', ctrlKey: true });
  typeIn(p, find, 'apple');
  const esc = key(p, find.field, { key: 'Escape' });
  assert.equal(esc.stopped, true, 'the page does not stop the turn for it');
  assert.equal(bar.isOpen, false);
  assert.equal(bar.bar.hidden, true);
  assert.equal(p.doc.activeElement, c.input);
  assert.equal(p.lights.has('claude-found'), false);
  bar.open();
  assert.equal(bar.isOpen, true);
  assert.equal(find.field.value, 'apple', 'the words are kept');
  assert.equal(find.count.textContent, '1 of 4');
  c.input.focus();
  const taken = key(p, c.input, { key: 'Escape' });
  assert.equal(taken.stopped, true);
  assert.equal(bar.isOpen, false, 'Esc in the message box closes the bar before it stops the turn');
  bar.open();
  c.input.focus();
  c.input.addEventListener('keydown', (e) => { if (e.key === 'Escape' && c.input.value) e.preventDefault(); });
  c.input.value = '/he';
  key(p, c.input, { key: 'Escape' });
  assert.equal(bar.isOpen, true, 'a list open over the message box takes Esc first');
  const typed = key(p, find.field, { key: 'ArrowDown' });
  assert.equal(typed.stopped, true, 'what is typed in the field is not a page key');
  assert.equal(typed.defaultPrevented, false);
});

test('keys in the bar are its own before the page\'s other listeners hear them, even ones on the window added before the bar was made', () => {
  /* The file loaded on the page's window, as the page loads it before chat.js. */
  const p = page();
  const FILE = require.resolve('../../media/claude-find.js');
  const was = Object.getOwnPropertyDescriptor(global, 'window');
  let G;
  try {
    global.window = p.win;
    delete require.cache[FILE];
    G = require(FILE);
  } finally {
    if (was) Object.defineProperty(global, 'window', was); else delete global.window;
    delete require.cache[FILE];
  }
  /* A script of the page that takes Esc, Enter and the arrows wherever the keyboard is, as a question waiting for its
     answer or a Codex request does, its listener added before the bar is made. */
  const heard = [];
  p.win.addEventListener('keydown', (e) => heard.push(e.key), true);
  const c = conversation(p);
  const bar = G.create({ log: c.log, item: (id) => c.items[id] || null, back: () => c.input.focus(), doc: p.doc, win: p.win });
  const field = bar.bar.firstElementChild.children.find((e) => e.tagName === 'INPUT');
  key(p, c.input, { key: 'f', code: 'KeyF', ctrlKey: true });
  assert.equal(bar.isOpen, true);
  typeIn(p, { field }, 'apple');
  for (const k of ['ArrowDown', 'a', 'Enter']) key(p, field, { key: k });
  assert.deepEqual(heard, [], 'the page hears neither Ctrl+F, nor what is typed in the field, nor Enter there');
  key(p, field, { key: 'Escape' });
  assert.deepEqual([heard, bar.isOpen], [[], false], 'Esc in the field closes the bar and goes no further');
  key(p, c.input, { key: 'Escape' });
  assert.deepEqual(heard, ['Escape'], 'a key outside the bar is the page\'s');
});

test('Esc closes an open bar before a question waiting on the page or a Codex request takes it', () => {
  const PAGE_ASK = /\n {2}document\.addEventListener\('keydown', \(e\) => \{\n {4}if \(!pageAsk [^\n]*\n {4}\/\*[^\n]*\*\/\n {4}if \(e\.key === 'Escape' && findBarOpen\(\)\) return;\n/;
  assert.match(PAGE, PAGE_ASK, "the page's question");
  assert.match(PAGE, /\n {2}function findBarOpen\(\) \{\n {4}const bar = document\.getElementById\('claudeFind'\);\n {4}return !!bar && !bar\.hidden;\n {2}\}\n/);
  const TL = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(TL, /if \(e\.key !== 'Escape' && e\.key !== 'Enter'\) return;\n[^\n]*\n[^\n]*\n {8}const bar = e\.key === 'Escape' && typeof document !== 'undefined' \? document\.getElementById\('claudeFind'\) : null;\n {8}if \(bar && !bar\.hidden\) return;\n/, "a Codex page's request");
});

test('the host\'s Find in Conversation opens the bar; keys while composing and a chord after Ctrl+K are left alone', () => {
  const p = page();
  const heard = [];
  const add = p.win.addEventListener;
  p.win.addEventListener = (type, fn, capture) => { if (type === 'message') heard.push(fn); add.call(p.win, type, fn, capture); };
  const c = conversation(p);
  const bar = F.create({ log: c.log, item: () => null, doc: p.doc, win: p.win });
  for (const fn of heard) fn({ data: { type: 'draftText' } });
  assert.equal(bar.isOpen, false);
  for (const fn of heard) fn({ data: { type: 'find' } });
  assert.equal(bar.isOpen, true);
  bar.close();
  assert.equal(key(p, c.input, { key: 'f', code: 'KeyF', ctrlKey: true, isComposing: true }).defaultPrevented, false);
  key(p, c.input, { key: 'k', code: 'KeyK', ctrlKey: true, timeStamp: 1 });
  const chord = key(p, c.input, { key: 'f', code: 'KeyF', ctrlKey: true, timeStamp: 2 });
  assert.equal(chord.defaultPrevented, false, 'Ctrl+K Ctrl+F is VS Code\'s');
  assert.equal(bar.isOpen, false);
  const mac = page({ mac: true });
  const mc = conversation(mac);
  const mbar = F.create({ log: mc.log, doc: mac.doc, win: mac.win });
  assert.equal(key(mac, mc.input, { key: 'f', code: 'KeyF', ctrlKey: true }).defaultPrevented, false, 'Ctrl+F on a Mac is not the Find key');
  assert.equal(key(mac, mc.input, { key: 'f', code: 'KeyF', metaKey: true }).defaultPrevented, true);
  assert.equal(mbar.isOpen, true);
});

test('with nothing found, the bar says older messages not read yet are not searched; the page changing is searched again', () => {
  const { p, c, find } = mount({ earlier: true });
  key(p, c.input, { key: 'f', code: 'KeyF', ctrlKey: true });
  assert.equal(p.timers.length, 1, 'the rows are read ahead once the bar opens');
  p.timers.shift()();
  assert.equal(p.timers.length, 0, 'a short conversation is read in one slice');
  typeIn(p, find, 'older');
  assert.equal(find.count.textContent, 'No results', 'the button\'s words are not the conversation\'s');
  assert.equal(find.note.hidden, false);
  assert.equal(find.note.textContent, 'Older messages are not searched');
  typeIn(p, find, 'apple');
  assert.equal(find.note.hidden, true);
  assert.equal(find.count.textContent, '1 of 4');
  c.log.children[1].firstElementChild.firstChild.data = 'An apple and an apple a day';
  p.flush();
  assert.equal(p.timers.length, 1, 'searched again once things settle');
  p.timers.shift()();
  assert.equal(find.count.textContent, '1 of 5');
});

test('what the page never shows is not looked in; a plan card folded to its title or cut short is, and opens when gone to', () => {
  const { p, c, find } = mount();
  const { el } = p;
  const add = (e) => { e.top = 400 + c.log.children.length * 30; c.log.append(e); return e; };
  /* A call whose box opens: the arrow on its head shows. */
  c.head.append(el('span', 'chev'));
  c.items.i7 = { ...c.items.i7, result: 'kiwi pie' };
  /* A call drawn as a line with nothing to open, its arrow out of sight, as a command in Codex's everyday detail mode. */
  const line = add(el('div', 'tool tl cx-noopen'));
  line.dataset.id = 'i8';
  const shut = el('span', 'chev');
  shut.hidden = true;
  line.append(el('div', 'tool-head', el('span', 'tool-name', 'Shell')), el('div', 'tool-body'));
  line.firstElementChild.append(shut);
  c.items.i8 = { kind: 'tool', name: 'exec_command', input: 'echo kiwi', result: 'kiwi' };
  /* A closed box that is out of sight itself, as Codex's page keeps a row's raw output. */
  const raw = add(el('div', 'tool other'));
  const kept = el('details', 'other-raw', el('summary', '', 'Raw'), el('pre', '', 'kiwi raw'));
  kept.hidden = true;
  raw.append(el('div', 'tool-head', el('span', 'tool-name', 'Warning')), kept);
  raw.classList.add('open');
  /* A plan card folded to its title, cut short at its height once it opens. */
  const card = add(el('div', 'plan-card tl plan-folded'));
  const fold = el('button', 'plan-act plan-fold');
  const md = el('div', 'md plan-md', el('p', '', 'Step one: buy a kiwi'), el('p', '', 'Step two: eat the kiwi'));
  md.hidden = true;
  md.getBoundingClientRect = () => ({ top: card.top, bottom: card.top + 5, left: 20, right: 600, width: 580, height: 5 });
  const more = el('button', 'plan-more', 'Expand plan');
  fold.addEventListener('click', () => { card.classList.remove('plan-folded'); md.hidden = false; });
  more.addEventListener('click', () => card.classList.add('plan-whole'));
  card.append(el('div', 'plan-box', el('div', 'plan-head', el('span', 'plan-title', 'Plan'), fold), md, more));

  key(p, c.input, { key: 'f', code: 'KeyF', ctrlKey: true });
  typeIn(p, find, 'kiwi');
  assert.equal(find.count.textContent, '1 of 3', "the closed call that opens and the plan's two lines: not the line with nothing to open, nor the box out of sight");
  assert.equal(c.tool.classList.contains('open'), true, 'the call is opened');
  assert.equal(line.firstElementChild.clicks, 0, 'the line with nothing to open is not clicked');
  key(p, find.field, { key: 'Enter' });
  assert.equal(find.count.textContent, '2 of 3');
  assert.deepEqual([fold.clicks, card.classList.contains('plan-folded'), more.clicks, card.classList.contains('plan-whole')], [1, false, 1, true],
    'the plan opens from its title, and shows whole as the match is past its cut');
  assert.equal(p.lights.get('claude-found-now').ranges[0].startContainer.data, 'Step one: buy a kiwi');
  key(p, find.field, { key: 'Enter' });
  assert.equal(find.count.textContent, '3 of 3');
  assert.equal(more.clicks, 1, 'a plan shown whole is not cut again');
  assert.equal(p.lights.get('claude-found-now').ranges[0].startContainer.data, 'Step two: eat the kiwi');
});

test('a page that cannot light words keeps VS Code\'s find box: no bar and the key left alone', () => {
  const p = page();
  const c = conversation(p);
  delete p.win.CSS.highlights;
  assert.equal(F.create({ log: c.log, doc: p.doc, win: p.win }), null);
  assert.equal(key(p, c.input, { key: 'f', code: 'KeyF', ctrlKey: true }).defaultPrevented, false);
});

/* ---------- a long conversation's rows in blocks ---------- */

/* The rows of a log some of whose rows are in blocks, as a long conversation's page keeps them: `rows` in order, a
   block's in its place; `rowOf` the row a node is in; `prev` the row before one, across blocks. The page's own
   (chat.js ChatPage.logBlocks) where it has them, else a stand-in that does as they do. */
const PAGE_API = require('../../media/chat.js');
function blockRows(log) {
  if (typeof PAGE_API.logBlocks === 'function') {
    const lb = PAGE_API.logBlocks(log);
    return { rows: () => lb.kids(), rowOf: (n) => lb.rowOf(n), prev: (n) => lb.prev(n) };
  }
  const isBlock = (n) => !!n && n.nodeType === 1 && n.parentNode === log && n.classList.contains('log-block');
  const rows = () => log.children.flatMap((c) => (isBlock(c) ? c.children : [c]));
  const rowOf = (node) => {
    for (let a = node; a && a !== log; a = a.parentNode) if (a.parentNode === log ? !isBlock(a) : isBlock(a.parentNode)) return a;
    return null;
  };
  const last = (s) => { while (s && isBlock(s)) { if (s.lastElementChild) return s.lastElementChild; s = s.previousElementSibling; } return s || null; };
  const prev = (n) => {
    if (!n) return null;
    const s = n.previousElementSibling;
    if (n.parentNode === log) return last(s);
    if (s) return s;
    return isBlock(n.parentNode) ? last(n.parentNode.previousElementSibling) : null;
  };
  return { rows, rowOf, prev };
}

/* A long conversation's page: its earlier rows in two blocks, its latest the log's own. The first block holds a reply,
   two messages folded to their first lines (the second with a quince past its fold) with a reply between, and the line
   of a turn whose call Focus view folds, that call being the second block's first row; the second block, a reply and
   the line of a turn whose folded call is the first of the log's own rows; then a call whose box is not open and a
   reply. `flat` has the same rows all the log's own. */
function longConversation(p, { flat = false } = {}) {
  const { doc, el } = p;
  const middle = el('div');
  middle.id = 'middle';
  const log = el('main');
  log.id = 'log';
  middle.append(log);
  const input = el('textarea');
  input.id = 'input';
  doc.body.append(middle, input);
  doc.body.classList.add('focus-view');
  let n = 0;
  const row = (e) => { e.top = 100 + n++ * 30; return e; };
  const reply = (words) => row(el('div', 'msg reply', el('p', '', words)));
  /* A message folded to its first lines: the words past them are below its clip's bottom. */
  const folded = (words) => {
    const clip = el('div', 'fold-clip folded', el('div', 'bubble', el('p', '', words)));
    const more = el('button', 'fold-more', 'Show more');
    more.addEventListener('click', () => { clip.classList.remove('folded'); more.hidden = true; });
    const r = row(el('div', 'msg user', el('div', 'user-box', el('div', 'fold', clip, more))));
    clip.getBoundingClientRect = () => ({ top: r.top, bottom: r.top + 5, left: 20, right: 600, width: 580, height: 5 });
    return { row: r, clip, more };
  };
  const turn = (words) => row(el('div', 'focus-line tl', el('label', 'focus-words', words)));
  const under = (line, words) => {
    const r = row(el('div', 'msg reply focus-out', el('p', '', words)));
    line.addEventListener('click', () => { line.classList.add('open'); r.classList.remove('focus-out'); });
    return r;
  };
  const first = reply('An apple a day');
  const one = folded('A first long message, folded');
  const between = reply('Some words between them');
  const two = folded('A second long message, with a quince past its fold');
  const line1 = turn('Ran 2 commands');
  const hidden1 = under(line1, 'A hidden apple');
  const inBlock = reply('An apple in a block');
  const line2 = turn('Ran a command');
  const hidden2 = under(line2, 'A hidden apple in the latest rows');
  const tool = row(el('div', 'tool tl'));
  tool.dataset.id = 'i7';
  const head = el('div', 'tool-head', el('span', 'tool-name', 'Bash'), el('span', 'tool-summary', 'Run the tests'));
  const body = el('div', 'tool-body');
  tool.append(head, body);
  const end = reply('The last apple');
  const items = { i7: { kind: 'tool', name: 'Bash', input: 'npm test apple', result: 'apple pie\nok' } };
  log.addEventListener('click', (e) => {
    if (e.target !== head || tool.classList.contains('open')) return;
    tool.classList.add('open');
    body.append(el('div', 'tool-row tool-in', el('div', 'tool-row-label', 'IN'), el('pre', '', items.i7.input)),
      el('div', 'tool-row tool-out', el('div', 'tool-row-label', 'OUT'), el('pre', '', items.i7.result)));
  });
  const blocks = [[first, one.row, between, two.row, line1], [hidden1, inBlock, line2]];
  const own = [hidden2, tool, end];
  if (flat) log.append(...blocks.flat(), ...own);
  else log.append(...blocks.map((rows) => el('div', 'log-block', ...rows)), ...own);
  input.focus();
  return { log, input, one, two, line1, line2, hidden1, hidden2, inBlock, tool, head, items };
}

/* The bar over a long conversation, given the page's rows (blockRows) unless `given` is false. */
function longMount({ flat = false, given = true } = {}) {
  const p = page();
  const c = longConversation(p, { flat });
  const bar = F.create({ log: c.log, item: (id) => c.items[id] || null, back: () => c.input.focus(), doc: p.doc, win: p.win, ...(given ? blockRows(c.log) : {}) });
  const field = bar.bar.firstElementChild.children.find((e) => e.tagName === 'INPUT');
  const count = bar.bar.firstElementChild.children.find((e) => e.className === 'cf-count');
  return { p, c, bar, find: { field, count } };
}
/* The words of the current match. */
const nowWords = (p) => { const h = p.lights.get('claude-found-now'); return h && h.ranges[0] ? h.ranges[0].startContainer.data : null; };
/* `words` looked for, and gone round once with Enter: the count and the current match's words at each, then how often
   each turn's line and the call's head were clicked. */
function goRound(m, words, times) {
  key(m.p, m.c.input, { key: 'f', code: 'KeyF', ctrlKey: true });
  typeIn(m.p, m.find, words);
  const seen = [[m.find.count.textContent, nowWords(m.p)]];
  for (let i = 0; i < times; i++) {
    key(m.p, m.find.field, { key: 'Enter' });
    seen.push([m.find.count.textContent, nowWords(m.p)]);
  }
  seen.push([m.c.line1.clicks, m.c.line2.clicks, m.c.head.clicks]);
  return seen;
}
const APPLES = ['An apple a day', 'A hidden apple', 'An apple in a block', 'A hidden apple in the latest rows', 'npm test apple', 'apple pie\nok', 'The last apple'];

test('rows in blocks are looked in as the same rows laid flat: the same matches in the same order, each gone to as it is there', () => {
  const kept = longMount();
  assert.deepEqual(kept.c.log.children.map((e) => e.className), ['log-block', 'log-block', 'msg reply focus-out', 'tool tl', 'msg reply'], 'the earlier rows are in blocks');
  const flat = goRound(longMount({ flat: true }), 'apple', 7);
  const blocks = goRound(kept, 'apple', 7);
  assert.deepEqual(blocks, flat);
  assert.deepEqual(blocks.slice(0, 8).map((s) => s[0]), [1, 2, 3, 4, 5, 6, 7, 1].map((k) => `${k} of 7`),
    'the call Focus view folds at the top of a block is counted, as the same call is in a flat log');
  assert.deepEqual(blocks.slice(0, 7).map((s) => s[1]), APPLES);
  assert.deepEqual(blocks[8], [1, 1, 1], 'each turn\'s line opened once, and the call\'s box');
});

test('a call Focus view folds is opened by its turn\'s line across a block\'s edge: the line ending one block, the call starting the next or the log\'s own rows', () => {
  const m = longMount();
  const { c } = m;
  assert.notEqual(c.line1.parentNode, c.hidden1.parentNode);
  assert.equal(c.line2.parentNode.className, 'log-block');
  assert.equal(c.hidden2.parentNode, c.log);
  key(m.p, c.input, { key: 'f', code: 'KeyF', ctrlKey: true });
  typeIn(m.p, m.find, 'hidden apple');
  assert.equal(m.find.count.textContent, '1 of 2');
  assert.deepEqual([c.line1.clicks, c.hidden1.classList.contains('focus-out'), nowWords(m.p)], [1, false, 'A hidden apple'],
    'the line at the end of the block before is found and opened');
  key(m.p, m.find.field, { key: 'Enter' });
  assert.deepEqual([m.find.count.textContent, c.line2.clicks, c.hidden2.classList.contains('focus-out'), nowWords(m.p)], ['2 of 2', 1, false, 'A hidden apple in the latest rows'],
    'the line at the end of the last block, over the log\'s own row');
  key(m.p, m.find.field, { key: 'Enter' });
  assert.deepEqual([m.find.count.textContent, c.line1.clicks, c.line2.clicks], ['1 of 2', 1, 1], 'an open line is not clicked again');
});

test('a match in a row of a block is gone to in that row: a message folded to its first lines shows its own rest, not another\'s in the block', () => {
  const m = longMount();
  const { c } = m;
  assert.equal(c.one.row.parentNode, c.two.row.parentNode, 'both messages in one block');
  key(m.p, c.input, { key: 'f', code: 'KeyF', ctrlKey: true });
  typeIn(m.p, m.find, 'quince');
  assert.equal(m.find.count.textContent, '1 of 1');
  assert.deepEqual([c.two.more.clicks, c.two.clip.classList.contains('folded')], [1, false], 'the message the match is in shows the rest');
  assert.deepEqual([c.one.more.clicks, c.one.clip.classList.contains('folded')], [0, true], 'the other message in the block stays folded');
});

test('a row of a block that changes while the bar is open is read again, and the count follows it', () => {
  const m = longMount();
  key(m.p, m.c.input, { key: 'f', code: 'KeyF', ctrlKey: true });
  typeIn(m.p, m.find, 'apple');
  while (m.p.timers.length) m.p.timers.shift()();
  assert.equal(m.find.count.textContent, '1 of 7');
  m.c.inBlock.firstElementChild.firstChild.data = 'An apple and an apple in a block';
  m.p.flush();
  assert.equal(m.p.timers.length, 1, 'searched again once things settle');
  m.p.timers.shift()();
  assert.equal(m.find.count.textContent, '1 of 8');
});

test('without the page\'s rows the bar takes the log\'s own children for its rows, as it did; given them over a log with no blocks it does just the same', () => {
  assert.deepEqual(goRound(longMount({ flat: true }), 'apple', 7), goRound(longMount({ flat: true, given: false }), 'apple', 7));
  const m = longMount({ given: false });
  key(m.p, m.c.input, { key: 'f', code: 'KeyF', ctrlKey: true });
  typeIn(m.p, m.find, 'apple');
  assert.equal(m.find.count.textContent, '1 of 6', 'a block is one row to it: the call Focus view folds at the top of a block is not its row\'s, and out of sight');
});

/* ---------- the wiring ---------- */

/* The names create() takes, read from its signature. */
const FIND_SRC = fs.readFileSync(path.join(ROOT, 'media', 'claude-find.js'), 'utf8');
function createTakes() {
  const m = /\n {2}function create\(\{([\s\S]*?)\} = \{\}\) \{\n/.exec(FIND_SRC);
  assert.ok(m, 'create\'s signature');
  return m[1].split(',').map((s) => s.trim().split(/\s*=/)[0]).filter(Boolean);
}

/* Whether the page's line that turns the bar on does so on `agent`'s page, and what it gives the bar. */
function turnsOn(agent) {
  const m = /\n {2}if \([^\n]*window\.ClaudeFind\) window\.ClaudeFind\.create\([^\n]*\);\n/.exec(PAGE);
  assert.ok(m, 'the line in chat.js');
  const made = [];
  const win = { ClaudeFind: { create: (o) => { made.push(o); return null; } } };
  new Function('AGENT', 'window', 'log', 'nodes', 'input', 'boxBack', m[0])(agent, win, { id: 'log' }, new Map([['r-1', { item: { id: 'r-1', kind: 'tool' } }]]), { focus() {} }, () => {});
  return made;
}

test('every agent\'s page turns the bar on; the page loads it before chat.js, with its style', () => {
  for (const agent of ['Claude Code', 'OpenCode', 'Codex']) {
    const made = turnsOn(agent);
    assert.equal(made.length, 1, `${agent}: the bar is made`);
    assert.deepEqual([made[0].log, made[0].item('r-1'), made[0].item('gone')], [{ id: 'log' }, { id: 'r-1', kind: 'tool' }, null], `${agent}: over the log, with the items of its rows`);
    /* What the page gives is all the bar's to take, so that none of it, such as the rows of a log kept in blocks, goes unheard. */
    const takes = createTakes();
    for (const k of Object.keys(made[0])) assert.ok(takes.includes(k), `${agent}: create takes ${k}`);
    const lb = ['rows', 'rowOf', 'prev'].filter((k) => k in made[0]);
    assert.ok(lb.length === 0 || lb.length === 3, `${agent}: the page's rows, the row a node is in and the row before one, given together or not at all`);
    /* A page that gives them keeps rows in blocks: the checks of rows in blocks above go through its own. */
    if (lb.length) assert.equal(typeof PAGE_API.logBlocks, 'function', `${agent}: the page's blocks of rows`);
  }
  assert.equal((PAGE.match(/ClaudeFind\.create\(/g) || []).length, 1);
  /* Closing the bar puts the focus back in the message box. */
  assert.match(PAGE, /window\.ClaudeFind\.create\(\{[^\n]*back: boxBack,/);
  assert.match(PAGE, /\n {2}function boxBack\(\) \{\n {4}if \(CX && typeof CX\.focusInPlace === 'function' && CX\.focusInPlace\(\)\) return;\n {4}input\.focus\(\);\n {2}\}/);
  assert.ok(pageAt('claude-find.js') > 0 && pageAt('claude-find.js') < pageAt('chat.js'));
  assert.ok(pageAt('claude-find.css') > 0 && pageAt('claude-find.css') < pageAt('chat.js'));
  assert.doesNotMatch(CSS, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'only theme colours');
  assert.match(CSS, /::highlight\(claude-found\) \{\n  background-color: var\(--vscode-editor-findMatchHighlightBackground\);/);
  assert.match(CSS, /::highlight\(claude-found-now\) \{\n  background-color: var\(--vscode-button-background\);\n  color: var\(--vscode-button-foreground\);/);
});

test('an OpenCode and a Codex page open Find in session for Ctrl+F, also from the tab\'s title, as a Claude Code page does', () => {
  /* Each page turns the bar on, and its tab is one whose Find in Conversation key passes Ctrl+F to the page. */
  const { findBarTab } = require('../../src/host/find-bar-tab.js');
  const tabs = [{ panel: {}, conversation: { id: 'cc_1', engine: 'claude' } }, { panel: {}, conversation: { id: 'ses_o1', engine: 'opencode' } }, { panel: {}, conversation: { id: 'th_c1', engine: 'codex' } }];
  for (const [agent, id] of [['Claude Code', 'cc_1'], ['OpenCode', 'ses_o1'], ['Codex', 'th_c1']]) {
    assert.equal(turnsOn(agent).length, 1, `the bar on a ${agent} page`);
    assert.equal(findBarTab(id, tabs), true, `a ${agent} tab in front sets the key the binding waits on`);
  }
  const binding = PKG.contributes.keybindings.find((b) => b.command === 'agentTower.chat.findInConversation');
  assert.equal(binding.key, 'ctrl+f');
  assert.match(binding.when, /agentTower\.chat\.findBarTabInFront/);
  assert.doesNotMatch(binding.when, /codexOwnFind/, 'one condition for the three');
  /* Codex's chrome says nothing of a find of its own. */
  assert.doesNotMatch(CODEX, /type: 'ownFind'/);
  /* VS Code takes its find box for the view type, every agent's tab: it is there for a page without the bar. */
  const { createTrustGate } = require('../../src/host/trust-gate.js');
  let opts = null;
  const none = { dispose() {} };
  createTrustGate({
    vscode: { window: { registerCustomEditorProvider: (type, provider, o) => { opts = o; return none; }, registerWebviewViewProvider: () => none },
      commands: { registerCommand: () => none, executeCommand: async () => {} }, workspace: { isTrusted: true } },
    viewType: 'agentTower.chat.chat', commands: [],
  });
  assert.equal(opts.webviewOptions.enableFindWidget, true);
});

/* ---------- an MCP call's input folded under Request ---------- */

/* A reply and a closed MCP call row, as chat.js keeps one: its box holds the input's row, hidden while Request is
   folded (paintRequest), and the output's, both drawn once the box opens. */
function mcpMount({ requestOpen = false } = {}) {
  const p = page();
  const { doc, el } = p;
  const middle = el('div');
  middle.id = 'middle';
  const log = el('main');
  log.id = 'log';
  middle.append(log);
  const input = el('textarea');
  input.id = 'input';
  doc.body.append(middle, input);
  const reply = el('div', 'msg reply', el('p', '', 'The pear is ripe'));
  reply.top = 100;
  const tool = el('div', 'tool tl mcp-row');
  tool.top = 130;
  tool.dataset.id = 'm1';
  const head = el('div', 'tool-head', el('span', 'tool-name', 'import_details'));
  const inPre = el('pre');
  const outPre = el('pre');
  const inBox = el('div', 'tool-row tool-in', el('div', 'tool-row-label', 'IN'), inPre);
  inBox.hidden = !requestOpen;
  const outBox = el('div', 'tool-row tool-out', el('div', 'tool-row-label', 'OUT'), outPre);
  tool.append(head, el('div', 'tool-body', inBox, outBox));
  log.append(reply, tool);
  const items = { m1: { kind: 'tool', name: 'mcp__importer__import_details', input: '{"query":"pear tart"}', result: 'one pear found' } };
  log.addEventListener('click', (e) => {
    if (e.target !== head || tool.classList.contains('open')) return;
    tool.classList.add('open');
    inPre.textContent = items.m1.input;
    outPre.textContent = items.m1.result;
  });
  input.focus();
  const bar = F.create({ log, item: (id) => items[id] || null, back: () => input.focus(), doc, win: p.win });
  const count = bar.bar.firstElementChild.children.find((e) => e.className === 'cf-count');
  const field = bar.bar.firstElementChild.children.find((e) => e.tagName === 'INPUT');
  const now = () => { const h = p.lights.get('claude-found-now'); return h && h.ranges[0] ? h.ranges[0].startContainer.parentNode : null; };
  return { p, bar, tool, inBox, inPre, outPre, count, field, now };
}

test('an MCP call\'s input folded under Request is not looked in, its row open or not, as the panel draws none there; an open Request\'s is', () => {
  const p = page();
  const { el } = p;
  const row = (cls, inHidden) => { const r = el('div', 'tool-row tool-in'); r.hidden = inHidden; return el('div', cls, el('div', 'tool-head'), el('div', 'tool-body', r)); };
  assert.equal(F.inputFolded(row('tool mcp-row', true)), true, 'Request folded: the input\'s row hidden');
  assert.equal(F.inputFolded(row('tool mcp-row', false)), false, 'Request open');
  assert.equal(F.inputFolded(row('tool', true)), false, 'not an MCP call\'s row');
  assert.equal(F.inputFolded(el('div', 'tool mcp-row', el('div', 'tool-head'))), false, 'no box');
  assert.equal(F.inputFolded(null), false);
  assert.deepEqual(F.bodyOf({ kind: 'tool', input: '{"q":"x"}', result: 'r' }, null, false), ['', 'r'], 'the output alone');

  const m = mcpMount();
  m.bar.open();
  typeIn(m.p, { field: m.field }, 'pear');
  assert.equal(m.count.textContent, '1 of 2', 'the reply and the output, not the input');
  key(m.p, m.field, { key: 'Enter' });
  assert.equal(m.tool.classList.contains('open'), true, 'going to the output opens the row');
  assert.equal(m.count.textContent, '2 of 2', 'the count stays as it was');
  assert.equal(m.now(), m.outPre, 'the output\'s match is the current one');
  assert.equal(m.inBox.hidden, true, 'Request stays folded');
  key(m.p, m.field, { key: 'Enter' });
  assert.equal(m.count.textContent, '1 of 2', 'round to the reply: the open row\'s folded input is not looked in either');

  const o = mcpMount({ requestOpen: true });
  o.bar.open();
  typeIn(o.p, { field: o.field }, 'pear');
  assert.equal(o.count.textContent, '1 of 3', 'Request open: the input too');
  key(o.p, o.field, { key: 'Enter' });
  assert.deepEqual([o.tool.classList.contains('open'), o.count.textContent, o.now()], [true, '2 of 3', o.inPre], 'its match opens the row and is in sight');
});
