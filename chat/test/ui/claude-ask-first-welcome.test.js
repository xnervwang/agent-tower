// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The empty page and the auto mode line of a Claude Code page while its log holds only requests waiting for their
 * answer, as before the conversation's first message, as the Claude Code panel's new look shows them: its requests are
 * not among its messages, so its empty page, the mark and "What to do first?…", stays, over the request, and ends at
 * the request's top (media/claude-command-cap.js asksTop, media/chat.js paintAsksRoom). Once a request is answered and
 * its card stays in the log, saying how it was answered, the log has a row: the empty page and the line go at once,
 * though no other row comes, as the page watches the log's request cards for being answered (watchRows).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/claude-command-cap.js');
const PM = require('../../media/claude-permission-mode.js');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = chatText.script();
const CAP_CSS = fs.readFileSync(path.join(MEDIA, 'claude-command-cap.css'), 'utf8');

/* An element with what the scripts read of one: its class, hidden, its place on the page, its children. */
function node(tag, cls = '', id = '') {
  const e = {
    nodeType: 1, tagName: tag.toUpperCase(), id, className: cls, children: [], parentNode: null, hidden: false, top: 0, attrs: {}, dataset: {}, _text: '',
    style: { props: {}, setProperty(k, v) { this.props[k] = v; }, getPropertyValue(k) { return this.props[k] || ''; } },
    get classList() {
      const list = () => this.className.split(/\s+/).filter(Boolean);
      return { contains: (c) => list().includes(c), add: (c) => { if (!list().includes(c)) this.className = [...list(), c].join(' '); },
        remove: (c) => { this.className = list().filter((x) => x !== c).join(' '); } };
    },
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    get firstElementChild() { return this.children[0] || null; },
    append(...kids) { for (const k of kids) { if (typeof k === 'string') { this._text += k; continue; } if (k.parentNode) k.remove(); k.parentNode = this; this.children.push(k); } },
    prepend(k) { if (k.parentNode) k.remove(); k.parentNode = this; this.children.unshift(k); },
    replaceChildren(...kids) { for (const k of this.children) k.parentNode = null; this.children = []; this._text = ''; this.append(...kids); },
    remove() { const p = this.parentNode; if (p) p.children.splice(p.children.indexOf(this), 1); this.parentNode = null; },
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, removeAttribute(k) { delete this.attrs[k]; },
    addEventListener() {}, removeEventListener() {},
    querySelector() { return null; },
    getBoundingClientRect() { return { top: this.top, bottom: this.top, left: 0, right: 0, width: 0, height: 0 }; },
    getClientRects() { return this.hidden ? [] : [{}]; },
  };
  return e;
}

/* A page whose log holds the working line and the queue; its MutationObserver records what each watch observes, and
   tell(records) gives each watch the records of the targets it observes. */
function page() {
  const log = node('main', '', 'log');
  const status = node('div', '', 'status');
  const queued = node('div', '', 'queued');
  log.append(status, queued);
  const ids = { log, status, queued };
  const watches = [];
  const doc = { getElementById: (id) => ids[id] || null };
  doc.defaultView = {
    MutationObserver: class {
      constructor(cb) { this.cb = cb; this.targets = new Map(); watches.push(this); }
      observe(target, options) { this.targets.set(target, options); }
      disconnect() { this.targets.clear(); }
    },
  };
  const tell = (...records) => { for (const w of watches) { const mine = records.filter((r) => w.targets.has(r.target)); if (mine.length) w.cb(mine); } };
  /* A card or a row put before the working line, as the page puts its rows; its record, for tell(). */
  const add = (cls) => {
    const e = node('div', cls);
    log.children.splice(log.children.indexOf(status), 0, e);
    e.parentNode = log;
    return { e, record: { type: 'childList', target: log, addedNodes: [e], removedNodes: [] } };
  };
  const changed = (e, attributeName = 'class') => ({ type: 'attributes', target: e, attributeName });
  return { doc, ids, watches, tell, add, changed };
}

test('the top of the first request waiting, while the log holds nothing else', () => {
  const p = page();
  assert.equal(C.asksTop(p.ids.log), null, 'an empty log');
  const a = p.add('permission');
  a.e.top = 144.11;
  const b = p.add('question');
  b.e.top = 400;
  assert.equal(C.asksTop(p.ids.log), 144.11);
  a.e.className = 'permission settled tl decision-allowOnce';
  a.e.hidden = true;
  assert.equal(C.asksTop(p.ids.log), 400, 'an answered request that leaves no row is passed over');
  a.e.hidden = false;
  assert.equal(C.asksTop(p.ids.log), null, 'one that stays as a row is the conversation\'s');
  assert.equal(C.asksTop(null), null);
});

test('the log\'s request cards are watched for being answered or hidden, each as it comes, and nothing else of the log', () => {
  const p = page();
  const first = p.add('permission');
  const row = p.add('msg assistant');
  let calls = 0;
  const w = C.watchRows(p.doc, () => { calls++; });
  const watch = p.watches[0];
  assert.deepEqual(watch.targets.get(p.ids.log), { childList: true });
  assert.deepEqual(watch.targets.get(p.ids.queued), { childList: true });
  assert.deepEqual(watch.targets.get(first.e), { attributes: true, attributeFilter: ['class', 'hidden'] }, 'a card the log holds already');
  assert.equal(watch.targets.has(row.e), false, 'a row that is not a request');
  const later = p.add('question');
  assert.equal(watch.targets.has(later.e), false);
  p.tell(later.record);
  assert.equal(calls, 1, 'a row came');
  assert.deepEqual(watch.targets.get(later.e), { attributes: true, attributeFilter: ['class', 'hidden'] }, 'the card that came');
  p.tell(p.changed(first.e));
  assert.equal(calls, 2, 'a card answered');
  const elsewhere = node('div', 'permission');
  p.tell({ type: 'childList', target: p.ids.log, addedNodes: [elsewhere], removedNodes: [] });
  assert.equal(watch.targets.has(elsewhere), false, 'a card no longer in the log is not watched');
  assert.equal(w, watch);
});

/* The auto mode line wired as media/chat.js wires it: empty while the log holds no row or only waiting requests. */
function modeLine(p) {
  const form = node('form', '', 'composer');
  const el = (tag, cls = '', text) => { const e = node(tag, cls); if (text !== undefined) e.textContent = text; return e; };
  const line = PM.create({ el, icon: (name) => el('span', `codicon codicon-${name}`), form, mode: () => 'auto', focus: () => {},
    empty: () => p.ids.log.children.every((e) => e.id === 'status' || e.id === 'queued') || C.asksOnly(p.ids.log),
    store: null, media: null, observe: (fn) => C.watchRows(p.doc, fn) });
  line.onAuto({ auto: { fromDefaultFallback: false, noticeSeen: false }, mode: 'auto' });
  return { shown: () => form.children.some((c) => c.classList.contains('cl-mode-line')) };
}

test('a request answered whose card stays takes the auto mode line away at once, with no other row coming', () => {
  const p = page();
  const m = modeLine(p);
  const a = p.add('permission');
  p.tell(a.record);
  assert.equal(m.shown(), true, 'a request alone before the first message');
  /* Denied: the card stays, saying how it was answered, and the program writes nothing. */
  a.e.className = 'permission settled tl decision-deny';
  p.tell(p.changed(a.e));
  assert.equal(m.shown(), false, 'the line goes as the card is answered');
});

test('the page keeps its empty page over requests alone on a Claude Code page, down to the first one\'s top', () => {
  assert.match(PAGE, /const ASKS_CAP = AGENT === 'Claude Code' \? window\.ClaudeCommandCap \|\| null : null;/, 'only a Claude Code page');
  const paint = PAGE.slice(PAGE.indexOf('  function paintWelcome() {'), PAGE.indexOf('  paintWelcome();\n'));
  assert.match(paint, /asksNow = rows && !!ASKS_CAP && ASKS_CAP\.asksOnly\(log\);\n\s*if \(asksNow\) rows = false;/, 'requests alone are no row');
  assert.match(paint, /const top = asksNow \? ASKS_CAP\.asksTop\(log\) : null;/);
  assert.match(paint, /`\$\{Math\.max\(0, Math\.round\(mid\.getBoundingClientRect\(\)\.bottom - top\)\)\}px`/, 'from the foot of the log\'s part of the page');
  assert.match(paint, /welcomeEl\.style\.setProperty\('--asks-h', room\)/);
  assert.match(paint, /new ResizeObserver\(paintAsksRoom\)/, 'again as a card\'s height or the log\'s changes');
  assert.match(paint, /if \(ASKS_CAP\) ASKS_CAP\.watchRows\(document, paintWelcome\);\n\s*else \{\n\s*const rowsWatch = new MutationObserver\(paintWelcome\);/,
    'a Claude Code page watches the cards for being answered; other pages watch the rows as before');
  assert.match(CAP_CSS, /#welcome\.asks-room \{\n\s*bottom: var\(--asks-h, 0px\);\n\}/);
});
