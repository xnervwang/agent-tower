// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things a Codex conversation's page does as the panels it follows do:
 *   /status      the Status dialog of a Claude Code page (its frame drawn by claude-extras.css): in the middle of the
 *                page over a veil, the title Status with × in its corner, then sections of label and value rows,
 *                holding what Codex's /status shows (media/codex-composer.js); ×, Esc and a click beside it close it
 *   "/" + Enter  a command typed in part and Enter take the row the menu lights, as Codex's composer takes it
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
const CLAUDE_CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-extras.css'), 'utf8');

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
const dialogOf = () => BODY.find((c) => c.getAttribute('role') === 'dialog' && c.getAttribute('aria-label') === 'Status');
const coverOf = () => byClass(BODY, 'cl-cover');
/* Each check starts on an empty page, its own part's Esc the one that answers. */
test.beforeEach(() => { BODY.replaceChildren(); docKeys.length = 0; });

/* ---- /status ---- */

test("/status opens Claude Code's Status dialog in the middle of the page, not a box over the message box", () => {
  const { part, dock } = makePart();
  part.onMessage({ type: 'codexStatus', now: Date.now(), status: STATUS });
  assert.equal(dock.find((c) => c.id === 'codexStatus' || c.classList.contains('cx-status')), null, 'nothing over the message box');
  const cover = coverOf();
  assert.ok(cover && cover.parent === BODY, 'a veil over the whole page');
  const box = dialogOf();
  assert.ok(box && box.parent === cover && box.classList.contains('cl-dialog-box'), "the box a Claude Code page's dialogs have");
  assert.equal(box.getAttribute('aria-modal'), 'true');
  assert.ok(box.focused > 0, 'the focus in it');
  const head = byClass(box, 'cl-dialog-head');
  assert.equal(byClass(head, 'cl-dialog-title').tagName, 'H2');
  assert.equal(byClass(head, 'cl-dialog-title').textContent, 'Status');
  const x = byClass(head, 'cl-icon-btn');
  assert.deepEqual([x.getAttribute('aria-label'), x.title, !!byClass(x, 'codicon-close')], ['Close', 'Close', true], '× in its corner');
  assert.ok(/\.cl-cover \{[^}]*position: fixed;/.test(CLAUDE_CSS) && /\.cl-dialog-box \{/.test(CLAUDE_CSS), 'drawn by the rules of the Claude Code page\'s dialogs');
});

test("the dialog's sections hold what Codex's /status shows: Session with the chat and the context, then each limit", () => {
  const { part } = makePart();
  part.onMessage({ type: 'codexStatus', now: Date.now(), status: STATUS });
  const box = dialogOf();
  const secs = allClass(box, 'cl-section');
  assert.deepEqual(secs.map((s) => byClass(s, 'cl-section-title').textContent), ['Session', 'Rate limits', 'gpt-spark limit']);
  const rows = (s) => byClass(s, 'cl-rows').children.filter((c) => c.tagName === 'DT').map((dt) => dt.textContent);
  assert.deepEqual(secs.map(rows), [['Session/Chat', 'Context'], ['5 hour limit'], ['Weekly limit']], 'labels as the panel writes them, without the colon');
  const dds = allClass(box, 'cl-value').map((d) => d.textContent);
  assert.deepEqual(dds, ['thread-1', '99% left(9,668 used / 828K)', '58% leftreset time unavailable', '8% leftreset time unavailable']);
  assert.deepEqual(allClass(box, 'cx-status-fill').map((f) => [f.style.width, f.classList.contains('low')]), [['58%', false], ['8%', true]], "Codex's bars kept, low at 10% or less");
});

test('before a conversation has its first message, /status has no Session/Chat row and no Session section, as Codex\'s has none', () => {
  const empty = { sessionId: '', threadIds: [], context: null, limits: [], why: 'Rate limits show once you are signed in with ChatGPT.' };
  assert.deepEqual(CX.statusRows(empty).map((r) => r.label), ['Rate limit:'], 'only the limits');
  const { part } = makePart();
  part.onMessage({ type: 'codexStatus', now: Date.now(), status: empty });
  const secs = allClass(dialogOf(), 'cl-section');
  assert.deepEqual(secs.map((s) => byClass(s, 'cl-section-title').textContent), ['Rate limits'], 'no empty Session section over them');
  assert.deepEqual(CX.statusRows({ ...empty, sessionId: 'thread-1' }).map((r) => r.label), ['Session/Chat:', 'Rate limit:'], 'the row back once there is a conversation');
});

test('without limits the Rate limits section says Unavailable, its reason on hover, and an Alert after a gap', () => {
  const { part } = makePart();
  part.onMessage({ type: 'codexStatus', now: Date.now(), status: { sessionId: 's', threadIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], context: null, limits: [],
    why: 'Codex reads rate limits only for a ChatGPT sign-in', alert: { remainingPercent: 7, window: 'Weekly limit' } } });
  const box = dialogOf();
  const secs = allClass(box, 'cl-section');
  assert.deepEqual(secs.map((s) => byClass(s, 'cl-section-title').textContent), ['Session', 'Rate limits']);
  const labels = (s) => byClass(s, 'cl-rows').children.filter((c) => c.tagName === 'DT').map((dt) => dt.textContent);
  assert.deepEqual(secs.map(labels), [['Session', 'Chats'], ['Rate limit', 'Alert']]);
  const unavailable = allClass(secs[1], 'cl-value')[0];
  assert.deepEqual([unavailable.textContent, unavailable.title], ['Unavailable', 'Codex reads rate limits only for a ChatGPT sign-in']);
  assert.ok(byClass(secs[1], 'cx-status-gap'), 'the gap before the Alert');
  const ids = () => allClass(box, 'cx-status-id').map((c) => c.textContent);
  assert.deepEqual(ids(), ['a', 'b', 'c', 'd', 'e'], 'five subagents, then +N');
  byClass(box, 'cx-status-more').click();
  assert.deepEqual(ids(), ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
});

test('×, Esc and a click on the veil close the dialog and give the message box the focus; a click in the box does not', () => {
  const { part, input } = makePart();
  const open = () => { part.onMessage({ type: 'codexStatus', now: Date.now(), status: STATUS }); return coverOf(); };
  let cover = open();
  byClass(dialogOf(), 'cl-icon-btn').click();
  assert.equal(coverOf(), null, '× closes it');
  assert.equal(input.focused, 1);
  cover = open();
  assert.equal(pressEsc(), true, 'Esc is taken before the page would stop a turn with it');
  assert.equal(coverOf(), null, 'Esc closes it');
  assert.equal(input.focused, 2);
  assert.equal(pressEsc(), false, 'with the dialog gone Esc is the page\'s again');
  cover = open();
  cover.fire('mousedown', { target: dialogOf() });
  assert.ok(coverOf(), 'a click in the box keeps it');
  let kept = false;
  const before = input.focused;
  cover.fire('mousedown', { target: cover, preventDefault() { kept = true; } });
  assert.equal(coverOf(), null, 'a click beside it closes it');
  assert.equal(kept && input.focused === before + 1, true, 'and the message box keeps the focus, which the click would have taken to the veil gone by then');
  open();
  open();
  assert.equal(allClass(BODY, 'cl-cover').length, 1, 'one dialog at a time');
  byClass(dialogOf(), 'cl-icon-btn').click();
});

test('an error says Codex could not be asked, as an alert in the dialog', () => {
  const { part } = makePart();
  part.onMessage({ type: 'codexStatus', error: 'Codex has not started yet.' });
  const box = dialogOf();
  const msg = byClass(box, 'cl-dialog-message');
  assert.deepEqual([msg.textContent, msg.classList.contains('warn'), msg.getAttribute('role')], ['Codex could not be asked: Codex has not started yet.', true, 'alert']);
  byClass(box, 'cl-icon-btn').click();
});

test('the stylesheet no longer draws the box over the message box, and keeps only theme colours', () => {
  assert.doesNotMatch(CSS, /^\.cx-status \{/m);
  assert.doesNotMatch(CSS, /\.cx-status-(head|title|rows|label) \{/);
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
