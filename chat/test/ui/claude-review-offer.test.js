// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Review PR #N on a Claude Code page's empty page, as the Claude Code panel offers it (media/claude-review-offer.js and
 * its wiring in chat.js and chat-panel.js): when the page asks the host, how the row looks and where it stands, and what
 * its button and close button do.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const O = require('../../media/claude-review-offer.js');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-review-offer.css'), 'utf8');

/* Just enough of the page's elements for the row. */
class Node {
  constructor(tag) {
    this.tag = tag; this.id = ''; this.className = ''; this.hidden = false; this.kids = []; this.attrs = {}; this.on = {}; this._text = '';
    this.value = ''; this.focused = 0; this.sel = null; this.parent = null;
    const self = this;
    this.classList = {
      contains: (c) => self.className.split(/\s+/).includes(c),
      toggle: (c, want) => {
        const has = self.classList.contains(c);
        const on = want === undefined ? !has : !!want;
        if (on && !has) self.className = `${self.className} ${c}`.trim();
        if (!on && has) self.className = self.className.split(/\s+/).filter((x) => x !== c).join(' ');
        return on;
      },
    };
  }
  get textContent() { return this._text + this.kids.map((k) => k.textContent).join(''); }
  set textContent(t) { this._text = String(t); this.kids = []; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  append(...ns) { for (const n of ns) { n.parent = this; this.kids.push(n); } }
  insertBefore(n, ref) { n.parent = this; const i = this.kids.indexOf(ref); this.kids.splice(i < 0 ? this.kids.length : i, 0, n); }
  querySelector(sel) {
    for (const k of this.kids) {
      if ((sel.startsWith('#') && k.id === sel.slice(1)) || (sel.startsWith('.') && k.classList.contains(sel.slice(1)))) return k;
      const deep = k.querySelector(sel);
      if (deep) return deep;
    }
    return null;
  }
  addEventListener(type, fn) { (this.on[type] = this.on[type] || []).push(fn); }
  dispatchEvent(ev) { for (const fn of this.on[ev.type] || []) fn(ev); return true; }
  fire(type) { this.dispatchEvent({ type }); }
  focus() { this.focused++; }
  setSelectionRange(a, b) { this.sel = [a, b]; }
}
const el = (tag, cls, text) => { const n = new Node(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const icon = (name) => el('i', `codicon codicon-${name}`);

/* An empty Claude Code page with its welcome (#recent, #learn) and box; `commands` the program's. */
function page({ commands = [{ name: 'code-review', description: 'Review a PR' }], empty = true, visible = true } = {}) {
  const box = el('div');
  box.id = 'welcome';
  const recent = el('div');
  recent.id = 'recent';
  const learn = el('div');
  learn.id = 'learn';
  box.append(el('div', 'wordmark'), el('p'), recent, learn);
  const input = el('textarea');
  const posted = [];
  let hear = null;
  const queued = [];
  const s = { empty, visible, commands };
  let changed = null;
  const offer = O.create({ el, icon, input, box, post: (m) => posted.push(m), listen: (fn) => { hear = fn; },
    empty: () => s.empty, visible: () => s.visible, commands: () => s.commands, observe: (fn) => { changed = fn; }, later: (fn) => queued.push(fn) });
  const host = (m) => hear(m);
  const flush = () => { while (queued.length) queued.shift()(); };
  const row = () => box.querySelector('.cl-review-offer');
  return { box, input, posted, offer, host, flush, row, s, changed: () => changed(), learn };
}
const asks = (p) => p.posted.filter((m) => m.type === 'claudeReviewOffer').length;

test('an empty page in view with nothing typed asks the host; a page that is not asks nothing', () => {
  const p = page();
  assert.equal(asks(p), 1);
  assert.deepEqual(p.posted[0], { type: 'claudeReviewOffer' });
  p.offer.check();
  assert.equal(asks(p), 1, 'not again while the host answers');
  for (const opts of [{ empty: false }, { visible: false }]) assert.equal(asks(page(opts)), 0, JSON.stringify(opts));
  const q = page({ empty: false });
  q.s.empty = true;
  q.host({ type: 'reset' });
  assert.equal(asks(q), 0, 'after the reset is handled, not while it is heard');
  q.flush();
  assert.equal(asks(q), 1);
});

test('the answer draws "Review PR #N" and a close button under the recent sessions, as the panel does', () => {
  const p = page();
  p.host({ type: 'claudeReviewOffer', number: 1287 });
  const row = p.row();
  assert.ok(row, 'the row is there');
  assert.equal(row.getAttribute('data-testid'), 'code-review-offer');
  assert.equal(row.hidden, false);
  assert.equal(row.kids[0].textContent, 'Review PR #1287');
  assert.equal(row.kids[0].type, 'button');
  assert.equal(row.kids[1].getAttribute('aria-label'), 'Close');
  assert.ok(row.kids[1].kids[0].classList.contains('codicon-close'));
  assert.ok(p.box.kids.indexOf(row) === p.box.kids.indexOf(p.learn) - 1, 'after the recent sessions, before the checklist');
  assert.equal(p.offer.shown(), true);
});

test('no pull request, or a page that is no longer empty: no row', () => {
  const p = page();
  p.host({ type: 'claudeReviewOffer', number: null });
  assert.equal(p.row(), null);
  const q = page();
  q.host({ type: 'claudeReviewOffer', number: 3 });
  q.s.empty = false;
  q.changed();
  assert.equal(q.row().hidden, true);
  assert.equal(q.offer.shown(), false);
});

test('while something is typed the row keeps its place unseen, and the page asks again once the box is empty', () => {
  const p = page();
  p.host({ type: 'claudeReviewOffer', number: 3 });
  p.input.value = 'fix the';
  p.input.fire('input');
  assert.equal(p.row().classList.contains('typing'), true);
  assert.equal(p.row().hidden, false);
  assert.equal(asks(p), 1);
  p.input.value = '';
  p.input.fire('input');
  assert.equal(p.row().classList.contains('typing'), false);
  assert.equal(asks(p), 2);
  assert.match(CSS, /\n\.cl-review-offer\.typing \{\n\s*visibility: hidden;\n\}/);
});

test('Review PR puts /code-review <N> in the box without sending it, and the offer goes', () => {
  const p = page();
  p.host({ type: 'claudeReviewOffer', number: 42 });
  let heard = 0;
  p.input.addEventListener('input', () => { heard++; });
  p.row().kids[0].fire('click');
  assert.equal(p.input.value, '/code-review 42');
  assert.equal(heard, 1, 'the box hears its new words');
  assert.deepEqual(p.input.sel, [15, 15]);
  assert.ok(p.input.focused > 0);
  assert.equal(p.row().hidden, true);
  assert.deepEqual(p.posted.map((m) => m.type), ['claudeReviewOffer'], 'nothing is sent');
  assert.equal(O.commandFor(42), '/code-review 42');
});

test('without /code-review among the program\'s commands the button only takes the offer away and focuses the box', () => {
  const p = page({ commands: [{ name: 'review' }] });
  p.host({ type: 'claudeReviewOffer', number: 42 });
  p.row().kids[0].fire('click');
  assert.equal(p.input.value, '');
  assert.ok(p.input.focused > 0);
  assert.equal(p.row().hidden, true);
  assert.equal(O.listed([{ name: 'code-review' }]), true);
  assert.equal(O.listed([{ name: 'code-reviewer' }, null]), false);
});

test('Close puts the offer away for as long as the page is open', () => {
  const p = page();
  p.host({ type: 'claudeReviewOffer', number: 42 });
  p.row().kids[1].fire('click');
  assert.equal(p.row().hidden, true);
  assert.ok(p.input.focused > 0);
  p.changed();
  p.host({ type: 'claudeReviewOffer', number: 42 });
  assert.equal(p.row().hidden, true);
  assert.equal(asks(p), 1, 'not asked again');
});

test('chat.js makes it on a Claude Code page once drawnOnce exists, with the empty page and the program\'s commands', () => {
  const at = PAGE.indexOf('window.ClaudeReviewOffer.create(');
  assert.ok(at > 0);
  assert.ok(PAGE.indexOf('  let drawnOnce = false;') < at, 'after drawnOnce, which empty() reads at once');
  const call = PAGE.slice(PAGE.lastIndexOf('\n', at), PAGE.indexOf('} });', at));
  assert.match(call, /if \(AGENT === 'Claude Code' && window\.ClaudeReviewOffer && welcomeEl\)/);
  assert.match(call, /box: welcomeEl, commands: \(\) => commands,/);
  assert.match(PAGE.slice(at, at + 800), /empty: \(\) => drawnOnce && !welcomeEl\.classList\.contains\('log-has-rows'\), visible: \(\) => document\.visibilityState !== 'hidden',/);
  assert.match(PAGE.slice(at, at + 800), /document\.addEventListener\('visibilitychange', fn\);/);
});

test('the page loads its script before chat.js and its style sheet', () => {
  assert.ok(pageAt('claude-review-offer.js') > 0 && pageAt('claude-review-offer.js') < pageAt('chat.js'));
  assert.ok(pageAt('claude-review-offer.css') > 0);
});

test('the row is drawn as the panel draws it: a line taking clicks, the button centred by a space as wide as the close button and its gap', () => {
  const rule = (sel) => { const m = new RegExp(`\\n${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(CSS); assert.ok(m, sel); return m[1]; };
  const row = rule('.cl-review-offer');
  for (const d of ['pointer-events: auto;', 'display: flex;', 'align-items: center;', 'gap: 4px;', 'margin: 15px 0 12px;']) assert.ok(row.includes(d), d);
  const space = rule('.cl-review-offer::before');
  assert.ok(space.includes('width: 28px;') && space.includes('flex: 0 1000 auto;'));
  const press = rule('.cl-review-offer .cl-review-press');
  for (const d of ['padding: 4px 14px;', 'border-radius: 2px;', 'font-weight: 500;', 'background: var(--vscode-input-background);']) assert.ok(press.includes(d), d);
  assert.ok(rule('.cl-review-offer[hidden]').includes('display: none;'));
});

test("an offer that comes in after the page showed takes its height and the gap before it off the room over the empty page's words, as the panel's does, and gives it back once it goes", () => {
  const props = {};
  const saved = globalThis.getComputedStyle;
  Node.prototype.getBoundingClientRect = function rect() { return { height: this.classList.contains('cl-review-offer') ? 28 : 0 }; };
  try {
    const p = page();
    p.box.style = { setProperty: (k, v) => { props[k] = v; }, removeProperty: (k) => { delete props[k]; } };
    globalThis.getComputedStyle = (e) => ({ rowGap: e === p.box ? '12px' : 'normal' });
    p.offer.check();
    assert.deepEqual(props, {}, 'nothing while there is no offer');
    p.host({ type: 'claudeReviewOffer', number: 7 });
    assert.deepEqual(props, { '--late-offer': '40px' }, "the row's 28px and the empty page's 12px gap before it");
    p.input.value = 'fix the';
    p.input.fire('input');
    assert.deepEqual(props, { '--late-offer': '40px' }, 'kept while the row keeps its place unseen');
    p.input.value = '';
    p.input.fire('input');
    p.row().kids[1].fire('click');
    assert.deepEqual(props, {}, 'given back once the offer is closed');
  } finally {
    delete Node.prototype.getBoundingClientRect;
    globalThis.getComputedStyle = saved;
  }
});
