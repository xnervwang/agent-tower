// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things a Codex conversation's page does as the panels it follows do:
 *   /status      the card of Codex's /status, over the message box where Codex shows its cards, not over the page:
 *                Status with Close at its right, then label and value rows holding what Codex's /status shows
 *                (media/codex-composer.js), the context row giving the last call's whole count; Close and Esc close it
 *   "/" + Enter  Enter on a command typed in part takes the row the menu lights, as in Codex's composer
 *                (media/composer.js slashEnter), the rule of every page's menu
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CX = require('../../media/codex-composer.js');
const C = require('../../media/composer.js');
const CH = require('../../media/codex-chrome.js');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-composer.css'), 'utf8');

/* A small stand-in for the elements the part makes: children, classes, attributes, listeners and the text in them. */
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', id: '', dataset: {}, attrs: {}, listeners: {}, hidden: false,
    disabled: false, title: '', type: '', tabIndex: 0, _text: '', style: {}, focused: 0,
    get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    set innerHTML(t) { this._html = String(t); },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want && !has) self.classList.add(c); if (!want && has) self.classList.remove(c); return want; },
        contains: (c) => list().includes(c),
      };
    },
    append(...kids) { for (const k of kids) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.push(k); } },
    prepend(...kids) { for (const k of kids.reverse()) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.unshift(k); } },
    replaceChildren(...kids) { for (const k of this.children) if (k && typeof k === 'object') k.parent = null; this.children = []; this._text = ''; this.append(...kids); },
    insertBefore(k, ref) { if (k.parent) k.remove(); k.parent = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); },
    before(k) { if (this.parent) this.parent.insertBefore(k, this); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    get lastChild() { return this.children[this.children.length - 1] || null; },
    get firstChild() { return this.children[0] || null; },
    get isConnected() { let p = this; while (p.parent) p = p.parent; return p === BODY || !!p.root; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    fire(t, ev) { for (const fn of this.listeners[t] || []) fn({ target: this, preventDefault() {}, stopPropagation() {}, ...ev }); },
    click() { if (!this.disabled) this.fire('click'); },
    focus() { this.focused++; },
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
    all(pred, out = []) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) out.push(c); c.all(pred, out); } return out; },
  };
  return e;
}
const BODY = fakeEl('body');
/* The document's keydown listeners, as the page's Esc reaches them. */
const docKeys = [];
global.document = {
  body: BODY, createElement: (tag) => fakeEl(tag),
  addEventListener: (t, fn) => { if (t === 'keydown') docKeys.push(fn); },
  removeEventListener: (t, fn) => { const i = docKeys.indexOf(fn); if (i >= 0) docKeys.splice(i, 1); },
};
global.self = global;
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (name) => el('span', `codicon codicon-${name}`);
const byClass = (root, c) => root.find((x) => x.classList.contains(c));
const allClass = (root, c) => root.all((x) => x.classList.contains(c));
const pressEsc = () => {
  let stopped = false;
  const ev = { key: 'Escape', isComposing: false, preventDefault() {}, stopPropagation() { stopped = true; }, stopImmediatePropagation() { stopped = true; } };
  for (const fn of docKeys.slice()) { fn(ev); if (stopped) break; }
  return stopped;
};

/* The part as chat.js makes it, its dock holding the message box. */
function makePart() {
  const dock = el('div', 'dock');
  dock.root = true;
  const form = el('form', 'form');
  dock.append(form);
  const input = el('textarea');
  const api = { postMessage() {}, getState: () => ({}), setState() {} };
  const part = CX.create({ api, input, dock, form, el, icon, matchName: (lead, n) => el('span', 'menu-name', `${lead}${n}`), showNote() {},
    stamp: () => '12:00:00', images: () => false, attachImages() {}, refresh() {}, openMenu() {} });
  return { part, dock, form, input };
}
const STATUS = { sessionId: 'thread-1', threadIds: [], context: { used: 9668, window: 828000, percentLeft: 99 },
  limits: [{ section: '', label: '5 hour limit', remainingPercent: 58, resetsAt: 0 }, { section: 'gpt-spark limit:', label: 'Weekly limit', remainingPercent: 8, resetsAt: 0 }] };
const cardOf = (dock) => dock.find((c) => c.id === 'codexStatus');
/* Each check starts on an empty page, its own part's Esc the one that answers. */
test.beforeEach(() => { BODY.replaceChildren(); docKeys.length = 0; });

/* ---- /status ---- */

/* The card's rows, label and value, in order. */
const rowsOf = (card) => {
  const grid = byClass(card, 'cx-status-rows');
  const out = [];
  for (const c of grid.children) {
    if (c.classList.contains('cx-status-label')) out.push([c.textContent]);
    else if (c.classList.contains('cx-status-value')) out[out.length - 1].push(c.textContent);
    else if (c.classList.contains('cx-status-section')) out.push(['§', c.textContent]);
  }
  return out;
};

test("/status opens Codex's card in the dock right before the message box, not as a dialog over the page", () => {
  const { part, dock, form, input } = makePart();
  part.onMessage({ type: 'codexStatus', now: Date.now(), status: STATUS });
  const card = cardOf(dock);
  assert.ok(card && card.classList.contains('cx-status'), 'the card is in the dock');
  assert.equal(dock.children.indexOf(card), dock.children.indexOf(form) - 1, 'right over the message box');
  assert.equal(BODY.find((c) => c.classList.contains('cl-cover')), null, 'no veil over the page');
  assert.deepEqual([card.getAttribute('role'), card.getAttribute('aria-label'), card.getAttribute('aria-modal')], ['region', 'Status', null], 'a region named Status, no dialog');
  assert.equal(input.focused, 0, 'the focus stays where it was, in the box the command was typed in');
  const head = byClass(card, 'cx-status-head');
  assert.equal(byClass(head, 'cx-status-title').textContent, 'Status');
  const close = byClass(head, 'cx-status-close');
  assert.deepEqual([close.tagName, close.textContent], ['BUTTON', 'Close'], 'a Close button, as Codex labels it');
});

test("the card's rows are what Codex's /status shows, each label with its colon: the chat, the context, then each limit", () => {
  const { part, dock } = makePart();
  part.onMessage({ type: 'codexStatus', now: Date.now(), status: STATUS });
  const card = cardOf(dock);
  assert.deepEqual(rowsOf(card), [['Session/Chat:', 'thread-1'], ['Context:', '99% left(9,668 used / 828K)'], ['5 hour limit:', '58% leftreset time unavailable'],
    ['§', 'gpt-spark limit:'], ['Weekly limit:', '8% leftreset time unavailable']]);
  assert.deepEqual(allClass(card, 'cx-status-fill').map((f) => [f.style.width, f.classList.contains('low')]), [['58%', false], ['8%', true]], "Codex's bars, low at 10% or less");
});

test('before a conversation has its first message, /status has no Session/Chat row, as Codex\'s has none', () => {
  const empty = { sessionId: '', threadIds: [], context: null, limits: [], why: 'Rate limits show once you are signed in with ChatGPT.' };
  assert.deepEqual(CX.statusRows(empty).map((r) => r.label), ['Rate limit:'], 'only the limits');
  const { part, dock } = makePart();
  part.onMessage({ type: 'codexStatus', now: Date.now(), status: empty });
  assert.deepEqual(rowsOf(cardOf(dock)), [['Rate limit:', 'Unavailable']]);
  assert.deepEqual(CX.statusRows({ ...empty, sessionId: 'thread-1' }).map((r) => r.label), ['Session/Chat:', 'Rate limit:'], 'the row back once there is a conversation');
});

test('without limits the card says Unavailable, with its reason on hover and an Alert after a gap, and it lists five subagents, then +N', () => {
  const { part, dock } = makePart();
  part.onMessage({ type: 'codexStatus', now: Date.now(), status: { sessionId: 's', threadIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], context: null, limits: [],
    why: 'Codex reads rate limits only for a ChatGPT sign-in', alert: { remainingPercent: 7, window: 'Weekly limit' } } });
  const card = cardOf(dock);
  assert.deepEqual(rowsOf(card).map((r) => r[0]), ['Session:', 'Chats:', 'Rate limit:', 'Alert:']);
  const unavailable = allClass(card, 'cx-status-value')[2];
  assert.deepEqual([unavailable.textContent, unavailable.title], ['Unavailable', 'Codex reads rate limits only for a ChatGPT sign-in']);
  assert.ok(byClass(card, 'cx-status-gap'), 'the gap before the Alert');
  const ids = () => allClass(card, 'cx-status-id').map((c) => c.textContent);
  assert.deepEqual(ids(), ['a', 'b', 'c', 'd', 'e'], 'five subagents, then +N');
  byClass(card, 'cx-status-more').click();
  assert.deepEqual(ids(), ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
});

test('Close and Esc close the card and give the message box the focus; one card at a time', () => {
  const { part, dock, input } = makePart();
  const open = () => { part.onMessage({ type: 'codexStatus', now: Date.now(), status: STATUS }); return cardOf(dock); };
  byClass(open(), 'cx-status-close').click();
  assert.equal(cardOf(dock), null, 'Close closes it');
  assert.equal(input.focused, 1);
  open();
  assert.equal(pressEsc(), true, 'Esc is taken before the page would stop a turn with it');
  assert.equal(cardOf(dock), null, 'Esc closes it');
  assert.equal(input.focused, 2);
  assert.equal(pressEsc(), false, 'with the card gone Esc is the page\'s again');
  open();
  open();
  assert.equal(dock.all((c) => c.id === 'codexStatus').length, 1, 'one card at a time');
  byClass(cardOf(dock), 'cx-status-close').click();
});

test('an error says Codex could not be asked, as an alert in the card', () => {
  const { part, dock } = makePart();
  part.onMessage({ type: 'codexStatus', error: 'Codex has not started yet.' });
  const msg = byClass(cardOf(dock), 'cx-status-error');
  assert.deepEqual([msg.textContent, msg.getAttribute('role')], ['Codex could not be asked: Codex has not started yet.', 'alert']);
});

test('the stylesheet draws the card over the message box, its rows in the editor\'s font, and keeps only theme colours', () => {
  assert.match(CSS, /^\.cx-status \{[^}]*border-radius: 8px;/m);
  assert.match(CSS, /\.cx-status-head \{[^}]*justify-content: space-between;/);
  assert.match(CSS, /\.cx-status-rows \{[^}]*grid-template-columns: max-content minmax\(0, 1fr\);[^}]*font-family: var\(--mono\);/);
  assert.match(CSS, /\.cx-status-label \{[^}]*color: var\(--muted\);/);
  assert.match(CSS, /\.cx-status-value \{[^}]*display: flex;/, "a value with Codex's bar lays it out beside its words");
  assert.doesNotMatch(CSS, /#[0-9a-f]{3,8}\b|rgba?\(/i);
});

/* ---- "/" and Enter ---- */

const how = { agentName: 'Codex', titleOf: CH.slashTitle };
const AGENT = [{ name: 'compact', description: 'Summarize the conversation to free context' }];
const PAGE = [{ name: 'status', description: 'Show chat ID, context usage, and rate limits', icon: 'pulse' },
  { name: 'ultrafast', description: 'The fastest available responses for latency-sensitive work.', icon: 'rocket' },
  { name: 'goal', description: 'Set a goal to keep pursuing', icon: 'target', args: true },
  { name: 'instructions', description: "Open this folder's AGENTS.md, made empty if there is none", icon: 'book' }];
const enter = (query, index = 0, agentName = 'Codex') => {
  const items = C.slashItems(AGENT, PAGE, query, agentName === 'Codex' ? how : { agentName });
  return { items, how: C.slashEnter({ items, index, query, fills: agentName !== 'Codex' }) };
};

test('on a Codex page Enter takes the row the menu lights for a command typed in part, as Codex\'s composer does', () => {
  const stat = enter('stat');
  assert.deepEqual([stat.items[0].label, stat.how], ['Status', { pick: 0 }], '/stat and Enter open Status');
  const ultra = enter('ultra');
  assert.deepEqual([ultra.items[0].name, ultra.how], ['ultrafast', { pick: 0 }], '/ultra and Enter turn Ultrafast on');
  const comp = enter('comp');
  assert.deepEqual([comp.items[0].name, comp.items[0].page, comp.how], ['compact', false, { pick: 0 }], "one of Codex's own commands too");
  assert.equal(C.slashLit(stat.items, 'stat', { agentName: 'Codex' }), true, 'the first row is the one lit');
  assert.deepEqual(enter('stat', -1).how, { send: true }, 'with no row lit the words go as typed');
  assert.deepEqual(enter('ultra', 5).how, { send: true }, 'nor with a highlight past the list');
});

test('a Claude Code or OpenCode page takes the row lit the same way, and sends an agent\'s command typed in full', () => {
  assert.deepEqual(enter('comp', 0, 'Claude Code').how, { pick: 0 });
  assert.deepEqual(enter('comp', 0, 'OpenCode').how, { pick: 0 });
  assert.deepEqual(enter('compact', 0, 'Claude Code').how, { send: true }, 'there taking it would only put it in the box');
  assert.deepEqual(enter('compact', 0).how, { pick: 0 }, 'a Codex page sends the command it takes');
});
