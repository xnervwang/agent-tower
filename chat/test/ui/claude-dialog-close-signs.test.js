// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The close button in the head of every dialog of a Claude Code or OpenCode page as the Claude Code panel's new look
 * draws it, the one cross its dialogs share: the cross drawn in lines (media/claude-signs.js) rather than the icon
 * font's glyph, in Status and the other dialogs of claude-extras.js, Slash commands, Context usage and Claude in Chrome
 * as in Export session; claude-look.css sizes and strokes it, and the page loads claude-signs.js before the files that
 * take it. None of it reaches a Codex page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../../media/claude-signs.js');
const X = require('../../media/claude-extras.js');
const SD = require('../../media/claude-slash-dialog.js');
const U = require('../../media/context-usage.js');
const R = require('../../media/claude-chrome.js');
const E = require('../../media/claude-export.js');
const { at } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
const SVG_NS = 'http://www.w3.org/2000/svg';

/* ---------- a document just large enough for the dialogs to open on ---------- */

function makeDocument() {
  const listeners = { capture: {}, bubble: {} };
  class Node {
    constructor(tag, ns) {
      this.tagName = ns === SVG_NS ? String(tag) : String(tag).toUpperCase();
      this.namespaceURI = ns || 'http://www.w3.org/1999/xhtml';
      this.childNodes = [];
      this.parentNode = null;
      this.attrs = {};
      this.dataset = {};
      this.style = {};
      this.listeners = {};
      this._class = '';
      this._text = '';
      this.hidden = false;
      this.disabled = false;
      this.title = '';
      this.value = '';
      this.scrollTop = 0;
      const self = this;
      this.classList = {
        contains: (c) => self.className.split(/\s+/).includes(c),
        add: (...cs) => { for (const c of cs) if (!self.classList.contains(c)) self.className = `${self.className} ${c}`.trim(); },
        remove: (...cs) => { self.className = self.className.split(/\s+/).filter((x) => x && !cs.includes(x)).join(' '); },
        toggle: (c, on) => { const want = on === undefined ? !self.classList.contains(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); return want; },
      };
    }
    get className() { return this._class; }
    set className(v) { this._class = String(v); }
    get children() { return this.childNodes.filter((c) => c.tagName !== '#TEXT'); }
    get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === doc.body; }
    get textContent() { return this.tagName === '#TEXT' ? this._text : this._text + this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = String(v); }
    append(...nodes) {
      for (const n of nodes) {
        const c = typeof n === 'string' ? doc.createTextNode(n) : n;
        if (c.parentNode) c.remove();
        c.parentNode = this;
        this.childNodes.push(c);
      }
    }
    prepend(...nodes) { const rest = this.childNodes; this.childNodes = []; this.append(...nodes); for (const c of rest) this.childNodes.push(c); }
    appendChild(n) { this.append(n); return n; }
    after(...nodes) { const p = this.parentNode; let i = p.childNodes.indexOf(this) + 1; for (const n of nodes) { const c = typeof n === 'string' ? doc.createTextNode(n) : n; if (c.parentNode) c.remove(); c.parentNode = p; p.childNodes.splice(i++, 0, c); } }
    before(...nodes) { const p = this.parentNode; for (const n of nodes) { const c = typeof n === 'string' ? doc.createTextNode(n) : n; if (c.parentNode) c.remove(); c.parentNode = p; p.childNodes.splice(p.childNodes.indexOf(this), 0, c); } }
    insertBefore(n, ref) { if (n.parentNode) n.remove(); const i = this.childNodes.indexOf(ref); n.parentNode = this; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n); return n; }
    removeChild(n) { n.remove(); return n; }
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = String(v); }
    getAttribute(k) { return k === 'class' ? this.className : k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    hasAttribute(k) { return k in this.attrs; }
    toggleAttribute(k, on) { const want = on === undefined ? !(k in this.attrs) : !!on; if (want) this.attrs[k] = ''; else delete this.attrs[k]; return want; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    removeEventListener(k, fn) { this.listeners[k] = (this.listeners[k] || []).filter((x) => x !== fn); }
    focus() { doc.activeElement = this; }
    blur() {}
    select() {}
    setSelectionRange() {}
    scrollIntoView() {}
    getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
    contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
    all(pick, out = []) { for (const c of this.childNodes) { if (pick(c)) out.push(c); c.all(pick, out); } return out; }
    matcher(sel) { return sel.startsWith('.') ? (n) => n.classList && n.classList.contains(sel.slice(1)) : (n) => n.tagName.toUpperCase() === sel.toUpperCase(); }
    matches(sel) { return this.matcher(sel)(this); }
    closest(sel) { for (let n = this; n; n = n.parentNode) if (n.matches && n.matches(sel)) return n; return null; }
    querySelectorAll(sel) { return this.all(this.matcher(sel)); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  const doc = {
    createElement: (t) => new Node(t),
    createElementNS: (ns, t) => new Node(t, ns),
    createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener: (k, fn, capture) => { const m = capture ? listeners.capture : listeners.bubble; (m[k] = m[k] || []).push(fn); },
    removeEventListener: (k, fn, capture) => { const m = capture ? listeners.capture : listeners.bubble; m[k] = (m[k] || []).filter((x) => x !== fn); },
    activeElement: null,
  };
  doc.body = new Node('body');
  doc.querySelector = (sel) => doc.body.querySelector(sel);
  doc.querySelectorAll = (sel) => doc.body.querySelectorAll(sel);
  return doc;
}

/* A page with the document in place: its builders, and `done()` to put the global document back. */
function page() {
  const was = { document: global.document, window: global.window };
  const doc = makeDocument();
  global.document = doc;
  global.window = { addEventListener: () => {}, removeEventListener: () => {}, innerWidth: 800, innerHeight: 600 };
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => { const i = el('i', `codicon codicon-${name}`); i.setAttribute('aria-hidden', 'true'); return i; };
  const posted = [];
  const api = { postMessage: (m) => posted.push(m) };
  return { doc, el, icon, posted, api, done: () => { global.document = was.document; global.window = was.window; } };
}

/* The points of an SVG path made only of moves and straight lines, as lists of [x, y] for each move. */
function strokes(d) {
  return d.trim().split(/(?=M)/).map((part) => {
    const nums = part.slice(1).trim().split(/[\s,]+/).map(Number);
    assert.ok(nums.length >= 4 && nums.length % 2 === 0 && nums.every(Number.isFinite), `only numbers after M in ${part}`);
    const pts = [];
    for (let i = 0; i < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
    return pts;
  });
}

/* The dialog's close button: the head's last button, and what it holds. */
function closeOf(box) {
  const head = box.querySelector('.cl-dialog-head');
  assert.ok(head, 'the dialog has its head');
  const buttons = head.querySelectorAll('button');
  const x = buttons[buttons.length - 1];
  assert.ok(x && x.classList.contains('cl-icon-btn'), 'the head ends in its close button');
  return { head, x };
}

/* The cross in the close button, checked as the one Export session draws. */
function assertCross(box, name) {
  const { head, x } = closeOf(box);
  assert.equal(x.getAttribute('aria-label'), 'Close', `${name}: the button's name`);
  assert.equal(x.title, 'Close', `${name}: its tip`);
  assert.equal(x.childNodes.length, 1, `${name}: the button holds the cross alone`);
  const cross = x.childNodes[0];
  assert.equal(cross.namespaceURI, SVG_NS, `${name}: the cross is an SVG element`);
  assert.equal(cross.tagName, 'svg', name);
  assert.deepEqual(cross.className.split(' '), ['cl-sign', 'cl-sign-close'], name);
  assert.equal(cross.getAttribute('viewBox'), '0 0 16 16', name);
  assert.equal(cross.getAttribute('aria-hidden'), 'true', `${name}: hidden from a screen reader, as the button has its own name`);
  assert.equal(cross.childNodes.length, 1, name);
  assert.equal(cross.childNodes[0].tagName, 'path', name);
  assert.equal(cross.childNodes[0].getAttribute('d'), S.SIGNS.close, `${name}: the same cross as every other dialog's`);
  assert.equal(head.querySelector('.codicon-close'), null, `${name}: no glyph of the icon font for it`);
}

test('claude-signs.js draws the cross as two strokes corner to corner of a 16-unit square, as the panel\'s X icon', () => {
  const p = page();
  try {
    const cross = S.sign('close');
    assert.equal(cross.namespaceURI, SVG_NS);
    assert.deepEqual(cross.className.split(' '), ['cl-sign', 'cl-sign-close']);
    assert.equal(cross.getAttribute('viewBox'), '0 0 16 16');
    assert.equal(cross.getAttribute('aria-hidden'), 'true');
    /* The panel's 16-unit X: from 3.625 in at the top left to 12.375 at the bottom right, and across the other way. */
    const panel = [[[3.625, 3.62], [12.375, 12.38]], [[12.375, 3.62], [3.625, 12.38]]];
    const ours = strokes(cross.childNodes[0].getAttribute('d'));
    assert.equal(ours.length, panel.length);
    ours.forEach((line, i) => line.forEach((pt, j) => pt.forEach((v, k) => assert.ok(Math.abs(v - panel[i][j][k]) <= 0.01, `point ${i}.${j}.${k}: ${v}`))));
    assert.deepEqual(strokes(S.sign('check').childNodes[0].getAttribute('d')), [[[2.625, 8], [6.75, 12.375], [13.375, 3.625]]]);
    assert.ok(Object.isFrozen(S.SIGNS));
    assert.equal(E.SIGNS, S.SIGNS, 'Export session draws the same marks');
  } finally {
    p.done();
  }
});

test('Status and the other dialogs of claude-extras.js close with the cross drawn in lines', () => {
  for (const kind of ['status', 'plugins', 'hooks', 'permissions', 'memory', 'usage', 'sandbox', 'outputStyle', 'tags']) {
    const p = page();
    try {
      const tools = p.el('div');
      const spacer = p.el('span', 'spacer');
      tools.append(spacer, p.el('button', 'tool-btn'));
      const dock = p.el('div');
      const form = p.el('form');
      dock.append(form);
      p.doc.body.append(dock);
      p.doc.body.dataset.cwd = '/w';
      const modelBtn = p.el('button');
      const input = p.el('textarea');
      const cl = X.create({ api: p.api, el: p.el, icon: p.icon, tools, spacer, dock, form, input, modelBtn, now: () => 0, mode: () => 'default',
        openLink: () => {}, notice: () => {} });
      cl.onMessage({ type: 'claudeOpenDialog', kind });
      if (kind === 'outputStyle') {
        /* /output-style opens the Output styles menu; its dialog opens from the menu's Build a custom style row. */
        const asked = p.posted.filter((m) => m.type === 'claudeDialog').pop();
        cl.onMessage({ type: 'claudeDialog', kind, seq: asked.seq, data: { outputStyle: '', availableStyles: ['default'] } });
        p.doc.body.querySelector('.cl-style-build').listeners.click[0]({ type: 'click' });
      }
      const box = p.doc.body.querySelector('.cl-dialog-box');
      assert.ok(box, `${kind} opens`);
      assertCross(box, kind);
      /* The button still closes the dialog. */
      closeOf(box).x.listeners.click[0]({ type: 'click', preventDefault() {}, stopPropagation() {} });
      assert.equal(p.doc.body.querySelector('.cl-cover'), null, `${kind}: × closes it`);
    } finally {
      p.done();
    }
  }
});

test('Slash commands closes with the same cross', () => {
  const p = page();
  try {
    const sd = SD.create({ el: p.el, icon: p.icon, post: (m) => p.posted.push(m), commands: () => [{ name: 'compact', description: 'Compact the conversation' }], pick: () => {} });
    sd.open();
    const box = p.doc.body.querySelector('.cl-slash-box');
    assert.ok(box);
    assertCross(box, 'Slash commands');
    closeOf(box).x.listeners.click[0]({ type: 'click' });
    assert.equal(sd.isOpen(), false, '× closes it');
  } finally {
    p.done();
  }
});

test('Context usage closes with the same cross, needing no glyph of the icon font', () => {
  const p = page();
  try {
    /* No icon() among its builders: the dialog draws no glyph of the icon font. */
    const usage = U.create({ el: p.el, head: () => ({ contextUsed: 1200, contextWindow: 200000 }), ask: () => null, breakdown: () => false, request: () => {},
      state: () => ({}), near: (s) => s, memoryHint: () => '', compact: () => {}, focusInput: () => {} });
    usage.open(null);
    const box = p.doc.body.querySelector('.cu-box');
    assert.ok(box);
    assertCross(box, 'Context usage');
    closeOf(box).x.listeners.click[0]({ type: 'click' });
    assert.equal(usage.isOpen(), false, '× closes it');
  } finally {
    p.done();
  }
});

test('Claude in Chrome closes with the same cross; its banner keeps its own close button', () => {
  const p = page();
  try {
    const dock = p.el('div', 'dock');
    const form = p.el('form', 'composer');
    dock.append(form);
    p.doc.body.append(dock);
    const input = p.el('textarea', 'input');
    const cr = R.create({ api: p.api, el: p.el, icon: p.icon, dock, form, input });
    cr.onMessage({ type: 'claudeChromeOpen' });
    const box = p.doc.body.querySelector('.cl-chrome-box');
    assert.ok(box);
    assertCross(box, 'Claude in Chrome');
    closeOf(box).x.listeners.click[0]({ type: 'click' });
    assert.equal(p.doc.body.querySelector('.cl-chrome-box'), null, '× closes it');
  } finally {
    p.done();
  }
});

test('the page loads claude-signs.js before each file that takes it as it starts, and each takes it from there', () => {
  assert.ok(at('claude-signs.js') >= 0, 'a page file');
  for (const file of ['claude-extras.js', 'claude-slash-dialog.js', 'claude-chrome.js', 'claude-export.js', 'context-usage.js']) {
    assert.ok(at(file) > at('claude-signs.js'), `${file} after claude-signs.js`);
    const text = read(file);
    assert.match(text, /node \? require\('\.\/claude-signs\.js'\) : root\.ClaudeSigns/, `${file} takes the marks as it starts`);
  }
  assert.match(read('claude-signs.js'), /else root\.ClaudeSigns = api;/);
  /* No head of these dialogs draws its close button with the icon font any more. */
  for (const file of ['claude-slash-dialog.js', 'claude-chrome.js', 'context-usage.js', 'claude-export.js']) {
    const text = read(file);
    const heads = text.split(/el\('div', 'cl-dialog-head'\)/).slice(1).map((s) => s.slice(0, 600));
    assert.ok(heads.length >= 1, `${file} builds a dialog head`);
    for (const h of heads) assert.doesNotMatch(h, /icon\('close'\)/, `${file}: the head's close button`);
  }
});

test('a mark is the panel\'s icon size, stroked 1.25 of its 16 units with round ends in the colour of the words, and no Codex page has the rule', () => {
  const look = read('claude-look.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const m = /\nbody\[data-look="panel"\] \.cl-sign \{([^}]*)\}/.exec(look);
  assert.ok(m, 'claude-look.css has the rule, for Claude Code and OpenCode pages');
  const decl = Object.fromEntries(m[1].split(';').map((s) => s.trim()).filter(Boolean).map((s) => [s.slice(0, s.indexOf(':')).trim(), s.slice(s.indexOf(':') + 1).trim()]));
  assert.deepEqual(decl, {
    flex: 'none', width: 'var(--cc-icon)', height: 'var(--cc-icon)', fill: 'none', stroke: 'currentColor',
    'stroke-width': '1.25', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  });
  /* The panel's icon size: the words' size and 3px, down to an even number, from 16 to 20px. */
  assert.match(look, /\n {2}--cc-icon: clamp\(16px, round\(down, var\(--vscode-chat-font-size, 13px\) \+ 3px, 2px\), 20px\);/);
  /* The × in a dialog's header uses the button's colour: the dialog's quiet text colour, or the text colour on hover,
     when the button gets the panel's hover background. */
  assert.match(look, /\nbody\[data-look="panel"\] \.cl-cover \.cl-dialog-head > \.cl-icon-btn \{\s*color: var\(--cc-dialog-quiet\);\s*\}/);
  assert.match(look, /\nbody\[data-look="panel"\] \.cl-cover \.cl-dialog-head > \.cl-icon-btn:hover \{\s*color: var\(--cc-primary\);\s*(?:\/\*[^*]*\*\/\s*)?background: var\(--at-fill-hover\);\s*\}/);
  /* The one rule for the marks: none is left in Export session's own sheet, nor anywhere else. */
  for (const sheet of fs.readdirSync(path.join(ROOT, 'media')).filter((f) => f.endsWith('.css') && f !== 'claude-look.css')) {
    assert.doesNotMatch(read(sheet).replace(/\/\*[\s\S]*?\*\//g, ''), /\.cl-sign\s*[{,]/, `${sheet} has no rule of its own for a mark`);
  }
});

test('the dialogs that draw it are on a Claude Code or OpenCode page only, and a Codex page\'s own dialogs keep theirs', () => {
  const chat = chatText.script();
  assert.match(chat, /const CL = AGENT === 'Claude Code' && window\.ClaudeExtras \? window\.ClaudeExtras\.create\(/);
  assert.match(chat, /const CR = AGENT === 'Claude Code' && window\.ClaudeChrome \? window\.ClaudeChrome\.create\(/);
  assert.match(chat, /const EX = AGENT === 'Claude Code' && window\.ClaudeExport \? window\.ClaudeExport\.create\(/);
  assert.match(chat, /const SD = AGENT === 'Claude Code' && window\.ClaudeSlashDialog \? window\.ClaudeSlashDialog\.create\(/);
  assert.match(chat, /const usage = LOOK === 'panel' && CU \? CU\.create\(/);
  for (const f of fs.readdirSync(path.join(ROOT, 'media')).filter((n) => /^codex-.*\.js$/.test(n))) {
    assert.doesNotMatch(read(f), /ClaudeSigns|claude-signs/, `${f} draws its own marks`);
  }
});
