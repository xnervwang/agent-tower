// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The banners over a Codex page's message box for what Codex reports about safety, from the app-server's own
 * notifications to the page: each case sends the notification to the engine's part that tells it
 * (src/engines/codex/approvals.js), folds what that part gives the conversation into the page's items as the view model
 * does (chat/src/ui/view-model.js), and draws them with the page's part (chat/media/codex-composer.js), as chat.js
 * would. The cases: a turn stopped for a cybersecurity request whose message carries Codex's link to Daybreak's page,
 * and one whose message does not; and Codex's report that the account's conversations were flagged for
 * cybersecurity risk again and again (model/verification naming trustedAccessForCyber), at most once a day.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const CX = require('../../media/codex-composer.js');
const vm = require('../../src/ui/view-model.js');
const approvals = require(path.join(__dirname, '..', '..', '..', 'src', 'engines', 'codex', 'approvals.js'));

/* A small stand-in for the elements the part makes: children, classes, attributes, listeners and the text in them. */
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, disabled: false,
    title: '', type: '', _text: '', style: {}, focused: 0,
    get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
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
    get isConnected() { let p = this; while (p.parent) p = p.parent; return p === BODY || !!p.root; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    click() { if (!this.disabled) for (const fn of this.listeners.click || []) fn({ target: this, preventDefault() {}, stopPropagation() {} }); },
    focus() { this.focused++; },
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
    all(pred, out = []) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) out.push(c); c.all(pred, out); } return out; },
  };
  return e;
}
const BODY = fakeEl('body');
global.document = { body: BODY, createElement: (tag) => fakeEl(tag), addEventListener() {} };
global.self = global;
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (name) => el('span', `codicon codicon-${name}`);
const byText = (root, t) => root.find((c) => c._text === t);
const byClass = (root, c) => root.find((x) => x.classList.contains(c));
const byLabel = (root, t) => root.find((c) => c.getAttribute && c.getAttribute('aria-label') === t);
const buttons = (root) => root.all((c) => c.tagName === 'BUTTON').map((b) => b.getAttribute('aria-label') || b.textContent);

/* The engine's part with one open conversation 'th', and the events it gives that conversation. */
function engine() {
  const events = [];
  const part = approvals.create({ open: new Map([['th', { _emit: (ev) => events.push(ev) }]]) });
  return { part, events };
}

/* The page as chat.js makes it for a Codex conversation: the log's entries built from the view model's items (the
   part's own rows made by the part), the message box in the dock, and what the page posts. */
function page(items, more = {}) {
  const posted = [];
  const dock = el('div', 'dock');
  dock.root = true;
  const form = el('form', 'form');
  dock.append(form);
  const api = { postMessage: (m) => posted.push(m), getState: () => ({}), setState() {} };
  const entries = [];
  self.CodexMcpReauth = { create: () => ({ onMessage: () => false }) };
  const part = CX.create({ api, input: el('textarea'), dock, form, el, icon, matchName: (lead, n) => el('span', 'menu-name', `${lead}${n}`), showNote() {},
    stamp: () => '12:00:00', images: () => false, attachImages() {}, refresh() {}, openMenu() {}, hasCommand: () => true, entries: () => entries, ...more });
  delete self.CodexMcpReauth;
  for (const item of items) {
    const entry = { item };
    if (part.ownsOther(item)) part.createOther(entry, item);
    else entry.el = el('div', 'row');
    entries.push(entry);
  }
  part.paintTimeline();
  return { part, posted, dock, form, entries };
}

/* The page's items after `events`, each of the conversation's own, at times from `at` on. */
function itemsOf(events, at = 1000) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  events.forEach((ev, i) => { s = vm.reduce(s, { ...ev, at: at + i }, at + i); });
  return vm.toView(s).items;
}

const error = (codexErrorInfo, message, more = {}) => ({ threadId: 'th', turnId: 't2', willRetry: false, error: { message, codexErrorInfo, additionalDetails: null, misalignment: null }, ...more });
const flagged = (turnId = 't3') => ({ threadId: 'th', turnId, verifications: ['trustedAccessForCyber'] });

/* A cybersecurity refusal as the server words one that links Daybreak's page in Markdown. */
const LINKED = 'This request has been flagged for possible cybersecurity risk. If you’re doing authorized security work, [apply for Trusted Access for Cyber](https://chatgpt.com/cyber) to get broader access.';

test('a turn stopped for a cybersecurity request whose message links Daybreak\'s page tells that message, its link kept', () => {
  const { part: eng, events } = engine();
  eng.onNotification('error', error('cyberPolicy', LINKED));
  const { dock, posted } = page(itemsOf(events));
  const box = byClass(dock, 'cx-stop');
  assert.ok(box, 'a banner over the message box');
  assert.equal(byClass(box, 'cx-stop-title').textContent, 'This content can’t be shown');
  assert.equal(byClass(box, 'cx-stop-desc').textContent,
    'This request has been flagged for possible cybersecurity risk. If you’re doing authorized security work, apply for Trusted Access for Cyber to get broader access.',
    'the message itself, its Markdown link drawn as a link');
  const a = byText(box, 'apply for Trusted Access for Cyber');
  assert.equal(a.getAttribute('href'), 'https://chatgpt.com/cyber');
  a.listeners.click[0]({ preventDefault() {} });
  assert.deepEqual(posted.filter((m) => m.type === 'openLink'), [{ type: 'openLink', href: 'https://chatgpt.com/cyber' }]);
  assert.deepEqual(buttons(box), ['Give feedback', 'Learn more', 'Dismiss safety banner']);
});

test('a turn stopped for a cybersecurity request whose message has no such link keeps Codex\'s own words and their link', () => {
  const { part: eng, events } = engine();
  eng.onNotification('error', error('cyberPolicy', 'This request has been flagged for possible cybersecurity risk.'));
  const { dock } = page(itemsOf(events));
  const box = byClass(dock, 'cx-stop');
  assert.equal(byClass(box, 'cx-stop-desc').textContent,
    'We take extra care with some cybersecurity requests. If you’re doing authorized security work, apply for Daybreak to get broader access.');
  assert.equal(byText(box, 'apply for Daybreak').getAttribute('href'), 'https://chatgpt.com/cyber');
});

test('Codex\'s report of repeated cybersecurity flags is a banner over the message box, with no row in the log', () => {
  const { part: eng, events } = engine();
  eng.onNotification('model/verification', flagged());
  const items = itemsOf(events);
  assert.equal(items.length, 1, 'the part gives the conversation one row for it');
  const { dock, posted, entries } = page(items, { models: () => ['codex/gpt-6.1-sol', 'codex/gpt-5.6-terra'] });
  assert.equal(entries[0].el.hidden, true, 'its row in the log is not drawn');
  const box = byClass(dock, 'cx-stop');
  assert.ok(box, 'a banner over the message box');
  assert.equal(byClass(box, 'cx-stop-title').textContent, 'Your conversations have multiple flags for possible cybersecurity risk');
  assert.equal(byClass(box, 'cx-stop-desc').textContent,
    'Responses may take longer than usual because extra safety checks are on. Change to GPT-5.6 Terra to get faster responses now, or join the Trusted Access for Cyber program.');
  const a = byText(box, 'Trusted Access for Cyber');
  assert.equal(a.getAttribute('href'), 'https://chatgpt.com/cyber');
  a.listeners.click[0]({ preventDefault() {} });
  assert.deepEqual(posted.filter((m) => m.type === 'openLink'), [{ type: 'openLink', href: 'https://chatgpt.com/cyber' }]);
  assert.deepEqual(buttons(box), ['Continue with GPT-5.6 Terra', 'Dismiss cybersecurity banner'], 'no Give feedback or Learn more on this one');
  assert.equal(dockFormShown(dock), true, 'the message box stays');
});
const dockFormShown = (dock) => !byClass(dock, 'form').hidden;

test('Continue with GPT-5.6 Terra is offered while the model list has that model, switches to it and puts the banner away', () => {
  const { part: eng, events } = engine();
  eng.onNotification('model/verification', flagged());
  const items = itemsOf(events);
  const none = page(items, { models: () => ['codex/gpt-6.1-sol'] });
  assert.equal(byText(byClass(none.dock, 'cx-stop'), 'Continue with GPT-5.6 Terra').disabled, true, 'not while the list lacks it');
  const { dock, posted } = page(items, { models: () => ['codex/gpt-6.1-sol', 'codex/gpt-5.6-terra'] });
  const go = byText(byClass(dock, 'cx-stop'), 'Continue with GPT-5.6 Terra');
  assert.equal(go.disabled, false);
  go.click();
  assert.deepEqual(posted.filter((m) => m.type === 'setModel'), [{ type: 'setModel', id: 'codex/gpt-5.6-terra' }]);
  assert.equal(byClass(dock, 'cx-stop'), null, 'the banner is put away');
});

test('the flags banner is told at most once a day, for every conversation', () => {
  const realNow = Date.now;
  let now = 1_000_000;
  Date.now = () => now;
  try {
    const { part: eng, events } = engine();
    eng.onNotification('model/verification', flagged('t3'));
    now += 23 * 3600 * 1000;
    eng.onNotification('model/verification', flagged('t4'));
    assert.equal(events.length, 1, 'not again within a day');
    now += 3600 * 1000;
    eng.onNotification('model/verification', flagged('t5'));
    assert.equal(events.length, 2, 'again a day after it was told');
    eng.onNotification('model/verification', { threadId: 'th', turnId: 't6', verifications: [] });
    assert.equal(events.length, 2, 'nothing for a report that names no verification');
  } finally {
    Date.now = realNow;
  }
});

test('the flags banner stays past the next message, a turn stopped after it takes its place, and × puts it away', () => {
  const { part: eng, events } = engine();
  eng.onNotification('model/verification', flagged('t3'));
  const flag = itemsOf(events)[0];
  const user = { id: 'u9', kind: 'user', text: 'next' };
  const after = page([flag, user], { models: () => [] });
  assert.equal(byClass(after.dock, 'cx-stop-title').textContent, 'Your conversations have multiple flags for possible cybersecurity risk', 'still there after the next message');
  const stop = itemsOf((() => { const e = engine(); e.part.onNotification('error', error('cyberPolicy', 'x')); return e.events; })())[0];
  const later = page([flag, user, stop], { models: () => [] });
  assert.equal(byClass(later.dock, 'cx-stop-title').textContent, 'This content can’t be shown', 'the later stop is told');
  const gone = page([flag], { models: () => [] });
  byLabel(gone.dock, 'Dismiss cybersecurity banner').click();
  assert.equal(byClass(gone.dock, 'cx-stop'), null, '× puts it away');
  gone.part.paintTimeline();
  assert.equal(byClass(gone.dock, 'cx-stop'), null, 'and it stays away');
});

test('an error Codex retries, or one for anything else, is no banner', () => {
  const { part: eng, events } = engine();
  eng.onNotification('error', error('cyberPolicy', LINKED, { willRetry: true }));
  eng.onNotification('error', error('serverOverloaded', 'busy'));
  assert.equal(events.length, 0);
});
