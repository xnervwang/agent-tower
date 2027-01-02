// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Review changes in the header of a Claude Code conversation (media/claude-extras.js,
 * media/claude-page-head.css), placed after the title as the Claude Code panel's new look places its own. On a page
 * with a header the button comes first among the header's buttons, and only the prompt cache's clock is left after the
 * spacer of the message box's buttons. The button holds the Changes mark and the figures, which the header's sheet
 * draws as the panel does at each width.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/claude-extras.js');
const css = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-page-head.css'), 'utf8');
const RULES = css.rulesOf(SHEET);
const P = 'body[data-agent]';
const BTN = `${P} #pageHead.cc-head .page-acts > .cl-review`;

/* ---------- a document just large enough for the part (as in claude-extras.test.js) ---------- */
function makeDocument() {
  const docListeners = { capture: {}, bubble: {} };
  class Node {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.childNodes = [];
      this.parentNode = null;
      this.attrs = {};
      this.dataset = {};
      this.listeners = {};
      this.className = '';
      this.hidden = false;
      this.title = '';
      this.disabled = false;
      this.value = '';
      this._text = '';
      const self = this;
      this.classList = {
        contains: (c) => self.className.split(/\s+/).includes(c),
        add: (c) => { if (!self.classList.contains(c)) self.className = `${self.className} ${c}`.trim(); },
        remove: (c) => { self.className = self.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
        toggle: (c, on) => { const want = on === undefined ? !self.classList.contains(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); return want; },
      };
    }
    get textContent() { return this.tagName === '#TEXT' ? this._text : this._text + this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this._text = String(v); }
    append(...nodes) { for (const n of nodes) { const c = typeof n === 'string' ? doc.createTextNode(n) : n; if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); } }
    appendChild(n) { this.append(n); return n; }
    insertBefore(n, ref) { if (n.parentNode) n.remove(); const i = this.childNodes.indexOf(ref); n.parentNode = this; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n); return n; }
    after(...nodes) { const p = this.parentNode; let i = p.childNodes.indexOf(this) + 1; for (const n of nodes) { if (n.parentNode) n.remove(); n.parentNode = p; p.childNodes.splice(i++, 0, n); } }
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    focus() { doc.activeElement = this; }
    setSelectionRange() {}
    all(test, out = []) { for (const c of this.childNodes) { if (test(c)) out.push(c); c.all(test, out); } return out; }
    matcher(sel) { return sel.startsWith('.') ? (n) => n.classList && n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase(); }
    querySelectorAll(sel) { return this.all(this.matcher(sel)); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    /* Fires an event at this node in the order a browser uses: the document's capture listeners, then this node and
       its parents, then the document's bubble listeners. */
    fire(type, extra = {}) {
      const ev = Object.assign({ type, target: this, stopped: false, defaultPrevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.defaultPrevented = true; } }, extra);
      for (const fn of docListeners.capture[type] || []) fn(ev);
      for (let n = this; n && !ev.stopped; n = n.parentNode) for (const fn of n.listeners[type] || []) fn(ev);
      if (!ev.stopped) for (const fn of docListeners.bubble[type] || []) fn(ev);
      return ev;
    }
  }
  const doc = {
    createElement: (t) => new Node(t),
    createElementNS: (ns, t) => new Node(t),
    createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; (m[k] = m[k] || []).push(fn); },
    removeEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; m[k] = (m[k] || []).filter((x) => x !== fn); },
    activeElement: null,
  };
  doc.body = new Node('body');
  return doc;
}

/* A stand-in page with a header and what the part uses on it: the header's buttons, the message box's row with its
   spacer, the dock and the form. */
function page() {
  const doc = makeDocument();
  global.document = doc;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const headActs = el('div', 'page-acts');
  const bookmark = el('button', 'head-btn');
  headActs.append(bookmark);
  const tools = el('div');
  const spacer = el('span', 'spacer');
  tools.append(spacer, el('button', 'tool-btn'));
  const dock = el('div');
  const form = el('form');
  dock.append(form);
  doc.body.append(dock);
  const posted = [];
  const cl = X.create({ api: { postMessage: (x) => posted.push(x) }, el, icon, tools, spacer, dock, form, input: el('textarea'), modelBtn: el('button'),
    now: () => 60000, mode: () => 'default', openLink: () => {}, notice: () => {}, headActs });
  return { cl, headActs, bookmark, tools, spacer, posted };
}
const byClass = (root, cls) => root.querySelector(`.${cls}`);

test('the button is the first of the header\'s buttons, before Bookmarks, and only the clock follows the spacer', () => {
  const p = page();
  const btn = byClass(p.headActs, 'cl-review');
  assert.ok(btn, 'in the header');
  assert.equal(p.headActs.childNodes.indexOf(btn), 0);
  assert.equal(p.headActs.childNodes.indexOf(p.bookmark), 1);
  assert.equal(byClass(p.tools, 'cl-review'), null, 'not in the message box\'s row');
  assert.equal(p.tools.childNodes.indexOf(byClass(p.tools, 'cl-cache')), 1, 'the clock right after the spacer');
  assert.equal(btn.hidden, true, 'hidden until the session has changes');
});

test('with changes it shows the Changes mark and the figures +N and \u2212M, and a press opens the changes', () => {
  const p = page();
  const btn = byClass(p.headActs, 'cl-review');
  p.cl.onMessage({ type: 'claudeChanges', count: 3, added: 3, removed: 2 });
  assert.equal(btn.hidden, false);
  assert.deepEqual(btn.childNodes.map((n) => n.className), ['cl-review-mark', 'cl-review-stats']);
  assert.equal(btn.childNodes[0].getAttribute('aria-hidden'), 'true');
  assert.deepEqual(btn.childNodes[1].childNodes.map((n) => [n.className, n.textContent]), [['n-add', '+3'], ['n-del', '\u22122']]);
  assert.equal(btn.getAttribute('aria-label'), 'Review changes: 3 files, 3 lines added, 2 lines removed');
  btn.fire('click');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeReview'), [{ type: 'claudeReview' }]);
  p.cl.onMessage({ type: 'claudeChanges', count: 1, added: 0, removed: 0 });
  assert.deepEqual(btn.childNodes[1].childNodes.map((n) => n.textContent), ['1 file'], 'a file whose lines did not move');
  p.cl.onMessage({ type: 'claudeChanges', count: 0, added: 0, removed: 0 });
  assert.equal(btn.hidden, true);
});

test('the header draws it as the panel does: at least 24px, 5px on each side inside a 1px hairline, 2px before Bookmarks', () => {
  const r = css.of(RULES, BTN);
  assert.equal(r.display, 'flex');
  assert.equal(r.height, 'max(24px, 1em + 8px)');
  assert.equal(r.margin, 'auto 2px auto 0');
  assert.equal(r.padding, '0 5px');
  assert.equal(r.border, '1px solid var(--at-hairline)');
  assert.equal(r['border-radius'], '6px');
  assert.equal(r.background, 'none');
  assert.equal(css.of(RULES, `${BTN}[hidden]`).display, 'none', 'hidden stays hidden');
  assert.equal(css.of(RULES, `${BTN}:is(:hover, :focus-visible)`)['border-color'], 'transparent');
  assert.equal(css.of(RULES, `${BTN}:focus-visible`)['outline-offset'], '-2px');
  const s = css.of(RULES, '#pageHead.cc-head .cl-review > .cl-review-stats');
  assert.equal(s.gap, '4px');
  assert.equal(s['font-size'], 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)');
  assert.equal(s['font-variant-numeric'], 'tabular-nums');
  assert.equal(css.of(RULES, '#pageHead.cc-head .cl-review .n-add').color, 'var(--cc-added-text)');
  assert.equal(css.of(RULES, '#pageHead.cc-head .cl-review .n-del').color, 'var(--cc-removed-text)');
});

test('the Changes mark is the panel\'s drawing, shown in place of the figures only at widths up to 360px; at 249px or less the button stays out of sight until focused', () => {
  const m = css.of(RULES, '#pageHead.cc-head .cl-review > .cl-review-mark');
  assert.equal(m.display, 'none');
  const svg = decodeURIComponent(String(m.mask).replace(/^url\("data:image\/svg\+xml,/, '').replace(/"\).*$/, ''));
  assert.match(svg, /stroke-width='1.25'/);
  assert.match(svg, /<path d='M11.475 2.125L4.525 2.125C3.685/);
  assert.match(svg, /<path d='M6.625 6.625L9.375 6.625M8 5.25L8 8M6.625 10.375L9.375 10.375'\/>/);
  const narrow = SHEET.slice(SHEET.indexOf('@media (max-width: 360px) {'));
  assert.match(narrow, /^@media \(max-width: 360px\) \{\n\s*body\[data-agent\] #pageHead\.cc-head \.page-acts > \.cl-review:not\(:hover, :focus-visible\) \{\n\s*border-color: transparent;/);
  assert.match(narrow, /\.cl-review > \.cl-review-stats \{\n\s*display: none;\n\s*\}\n\s*#pageHead\.cc-head \.cl-review > \.cl-review-mark \{\n\s*display: block;/);
  const tiny = SHEET.slice(SHEET.indexOf('@media (max-width: 249px) {'));
  assert.match(tiny, /^@media \(max-width: 249px\) \{\n\s*body\[data-agent\] #pageHead\.cc-head \.page-acts > \.cl-review:not\(:focus\) \{\n\s*position: absolute;\n\s*clip-path: inset\(50%\);/);
});

test('the handbook says what the button shows with no lines counted and on a narrow page, as the page draws it', () => {
  const b = X.changesButton({ count: 2, added: 0, removed: 0 });
  assert.equal(b.files, '2 files', 'changed files with no lines added or removed show their number');
  assert.match(SHEET, /@media \(max-width: 360px\) \{[\s\S]*?\.cl-review-stats \{\s*display: none;[\s\S]*?\.cl-review-mark \{\s*display: block;/, 'at 360px or less, the mark in place of the figures');
  assert.match(SHEET, /@media \(max-width: 249px\) \{[\s\S]*?\.cl-review:not\(:focus\) \{\s*position: absolute;\s*clip-path: inset\(50%\);/, 'at 249px or less, out of sight until it has the focus');
  const doc = fs.readFileSync(path.join(ROOT, '..', 'docs', 'claude.md'), 'utf8');
  const at = doc.indexOf('### Changed files');
  const part = doc.slice(at, doc.indexOf('\n### ', at + 1));
  assert.match(part, /`\d+ files`/, 'docs/claude.md names the files form');
  assert.match(part, /\b360 pixels\b/);
  assert.match(part, /\b249 pixels\b/);
});
