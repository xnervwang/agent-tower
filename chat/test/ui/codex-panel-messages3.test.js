// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for parts of a Codex conversation's page as Codex's own page draws them (media/chat.js,
 * media/codex-messages.js): the Code review menu with no heading over no branches and no icons on its rows, Review
 * mode as a line under the message, the hover card of a review comment's row, a plugin named in a message you sent,
 * and a long paste sent with a message as a file's chip on the message, named by its first words.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const CM_CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-messages.css'), 'utf8');
const T = require('../../media/codex-turn.js');
const M = require('../../media/codex-messages.js');

/* Just enough of the DOM: elements and text nodes, their children, classes, attributes, listeners and boxes. */
function detach(n) {
  if (!n.parent) return;
  const i = n.parent.childNodes.indexOf(n);
  if (i >= 0) n.parent.childNodes.splice(i, 1);
  n.parent = null;
}
function put(parent, at, nodes) {
  for (const k of nodes) detach(k);
  parent.childNodes.splice(at, 0, ...nodes);
  for (const k of nodes) k.parent = parent;
}
class FakeText {
  constructor(t) { this.nodeType = 3; this._text = String(t); this.parent = null; }
  get textContent() { return this._text; }
  set textContent(t) { this._text = String(t); }
  get parentNode() { return this.parent; }
  replaceWith(...nodes) { const p = this.parent; const i = p.childNodes.indexOf(this); detach(this); put(p, i, nodes.map(node)); }
  remove() { detach(this); }
  all() { return []; }
}
const node = (k) => (typeof k === 'string' ? new FakeText(k) : k);
function matches(e, sel) {
  return String(sel).split(',').map((s) => s.trim()).some((s) => {
    const m = /^([a-z]*)((?:\.[\w-]+)*)(?:\[([\w-]+)\])?$/i.exec(s);
    if (!m) throw new Error(`no selector ${s}`);
    if (m[1] && e.tagName !== m[1].toUpperCase()) return false;
    if (m[3] && !e.hasAttribute(m[3])) return false;
    return m[2].split('.').filter(Boolean).every((c) => e.classList.contains(c));
  });
}
class FakeEl {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase(); this.nodeType = 1; this.childNodes = []; this.parent = null; this.className = '';
    this.attrs = {}; this.dataset = {}; this.listeners = {}; this.style = {}; this.hidden = false; this.title = ''; this.tabIndex = -1; this.type = '';
    this.rect = null;
  }
  get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
  get parentNode() { return this.parent; }
  get parentElement() { return this.parent; }
  get classList() {
    const self = this;
    const list = () => self.className.split(/\s+/).filter(Boolean);
    const add = (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); };
    const remove = (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); };
    return { contains: (c) => list().includes(c), add, remove, toggle: (c, on) => { const want = on === undefined ? !list().includes(c) : !!on; if (want) add(c); else remove(c); return want; } };
  }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(t) { for (const c of this.childNodes) c.parent = null; this.childNodes = []; if (String(t)) put(this, 0, [new FakeText(t)]); }
  get nextElementSibling() { if (!this.parent) return null; const sib = this.parent.children; return sib[sib.indexOf(this) + 1] || null; }
  append(...kids) { put(this, this.childNodes.length, kids.map(node)); }
  appendChild(k) { this.append(k); return k; }
  prepend(...kids) { put(this, 0, kids.map(node)); }
  replaceChildren(...kids) { for (const c of this.childNodes) c.parent = null; this.childNodes = []; this.append(...kids); }
  /* As in a browser, before() and after() of an element with no parent do nothing. */
  before(...kids) { const p = this.parent; if (!p) return; const nodes = kids.map(node); for (const k of nodes) detach(k); put(p, p.childNodes.indexOf(this), nodes); }
  after(...kids) { const p = this.parent; if (!p) return; const nodes = kids.map(node); for (const k of nodes) detach(k); put(p, p.childNodes.indexOf(this) + 1, nodes); }
  replaceWith(...kids) { const p = this.parent; const i = p.childNodes.indexOf(this); detach(this); put(p, i, kids.map(node)); }
  remove() { detach(this); }
  contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; }
  get isConnected() { let x = this; while (x.parent) x = x.parent; return x === document.body; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  removeEventListener(t, fn) { this.listeners[t] = (this.listeners[t] || []).filter((f) => f !== fn); }
  dispatch(type, extra = {}) {
    const ev = { type, target: this, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...extra };
    for (const fn of (this.listeners[type] || []).slice()) fn(ev);
    return ev;
  }
  click() { return this.dispatch('click'); }
  focus() {}
  all() { return [this, ...this.children.flatMap((c) => c.all())]; }
  querySelectorAll(sel) { return this.all().slice(1).filter((e) => matches(e, sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) { for (let x = this; x && x.nodeType === 1; x = x.parent) if (matches(x, sel)) return x; return null; }
  getBoundingClientRect() { return this.rect || { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  get offsetWidth() { return this.rect ? this.rect.width : 600; }
  get offsetHeight() { return this.rect ? this.rect.height : 90; }
}
const el = (tag, cls, text) => { const e = new FakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (n) => el('i', `codicon codicon-${n}`);
const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });

global.document = { body: el('body'), createTextNode: (t) => new FakeText(t), addEventListener() {}, removeEventListener() {} };
global.window = { innerWidth: 1200, innerHeight: 800 };

/* A function of the page (media/chat.js), cut out from `start` to `end` and run with the names it uses given. */
function pageFunction(start, end, names, values) {
  const a = PAGE.indexOf(start);
  const b = PAGE.indexOf(end, a + 1);
  assert.ok(a >= 0 && b > a, `the page has ${start.trim()}`);
  const name = /function (\w+)/.exec(start)[1];
  return new Function(...names, `${PAGE.slice(a, b)}\nreturn ${name};`)(...values);
}
/* The rows of the Code review menu as the page draws it for the branches it got (`state`, as 'reviewBranches' sets it). */
function reviewMenu(state) {
  const reviewItems = pageFunction('  function reviewItems(query) {', '  function askBranches() {', ['T', 'window', 'reviewState'], [T, {}, state]);
  const menu = { kind: 'review', items: reviewItems(''), index: 0, query: '' };
  const menuEl = el('div', 'menu');
  let closed = false;
  const renderMenu = pageFunction('  function renderMenu() {', '\n  function updateMenu() {',
    ['menu', 'CX', 'CH', 'C', 'AGENT', 'NEW_LOOK', 'el', 'icon', 'reviewState', 'menuEl', 'closeMenu', 'panelRow', 'matchName', 'matchDesc'],
    [menu, null, {}, {}, 'Codex', false, el, icon, state, menuEl, () => { closed = true; }, () => [], () => el('span'), () => el('span')]);
  renderMenu();
  return { closed, menuEl, words: menuEl.children.map((r) => r.textContent), icons: menuEl.querySelectorAll('.codicon').length };
}

test('Code review: no Review against a base branch heading when there is no branch to compare with, and no icons on its rows', () => {
  const none = reviewMenu({ branches: [], loading: false, error: false });
  assert.equal(none.closed, false);
  assert.deepEqual(none.words, ['Review uncommitted changes'], 'only the one row, as Codex\'s page draws it on main with no other branch');
  assert.equal(none.icons, 0, 'no icon');
  const main = reviewMenu({ branches: ['main'], loading: false, error: false });
  assert.deepEqual(main.words, ['Review uncommitted changes', 'Review against a base branch', 'main']);
  assert.ok(main.menuEl.children[1].classList.contains('model-group-label'), 'the heading');
  assert.equal(main.icons, 0, 'no icon on a branch\'s row');
  const loading = reviewMenu({ branches: [], loading: true, error: false });
  assert.deepEqual(loading.words, ['Review uncommitted changes', 'Review against a base branch', 'Loading branches…']);
  const failed = reviewMenu({ branches: [], loading: false, error: true });
  assert.deepEqual(failed.words, ['Review uncommitted changes', 'Review against a base branch', 'Unable to load branches', 'Retry']);
  assert.equal(failed.icons, 0, 'no icon on Retry');
});

test('Review mode is a line under the message, at its right, as Sent as goal is', () => {
  const paintReview = pageFunction('  function paintReview(entry, item) {', '  function paintWakeup(entry, item) {', ['el', 'icon', 'AGENT'], [el, icon, 'Codex']);
  const msg = el('div', 'msg user');
  const userBox = el('div', 'user-box');
  const meta = el('span', 'meta');
  userBox.append(meta, el('div', 'bubble', 'Please review my uncommitted changes'));
  msg.append(userBox);
  const entry = { el: msg, box: userBox, meta };
  paintReview(entry, { kind: 'user', review: true });
  assert.ok(!meta.textContent.includes('Review mode'), 'not after the time');
  assert.ok(!userBox.textContent.includes('Review mode'), 'not in the box');
  const mark = userBox.nextElementSibling;
  assert.ok(mark && mark.textContent === 'Review mode', 'right under the box');
  assert.ok(mark.classList.contains('review-mark'));
  paintReview(entry, { kind: 'user', review: true });
  assert.equal(msg.children.filter((c) => c.textContent === 'Review mode').length, 1, 'once');
  paintReview(entry, { kind: 'user' });
  assert.ok(!msg.textContent.includes('Review mode'), 'gone with the review');
  const at = CSS.indexOf('.review-mark {');
  assert.ok(at >= 0, 'its rule');
  const rule = CSS.slice(at, CSS.indexOf('}', at));
  assert.match(rule, /text-align: right;/);
  assert.match(rule, /font-size: var\(--small\);/);
  assert.match(rule, /color: var\(--vscode-descriptionForeground, var\(--muted\)\);/);
  assert.doesNotMatch(CSS, /\.wake-badge\.review-badge/, 'no longer a badge after the time');
});

test('a review comment\'s row shows Codex\'s card on hover: its priority and where it is, a line, then its title and words', () => {
  const posted = [];
  const cm = M.create({ el, icon, api: { postMessage: (m) => posted.push(m) }, inFolder: (p) => p.replace('/w/', '') });
  const said = cm.takeComments('Found one:\n::code-comment{title="Restore the budget record filter" body="It skips every budget record." '
    + 'file="/w/expenses/budgets.py" start=19 priority=1}\n::code-comment{title="Guard" body="No check." file="/w/a.py" start=3}\nDone.');
  const md = el('div', 'md');
  for (const part of said.split(/\n\n+/)) md.append(el('p', '', part));
  document.body.append(md);
  cm.fileLinks(md);
  const card = md.querySelector('.cx-comments');
  card.rect = box(100, 300, 800, 120);
  const [row, other] = card.querySelectorAll('button.cx-comment');
  row.rect = box(100, 350, 800, 36);
  other.rect = box(100, 386, 800, 36);
  assert.equal(row.dataset.tip, undefined, 'not the page\'s plain tip');
  row.dispatch('mouseenter');
  const hover = document.body.querySelector('.cx-comment-hover');
  assert.ok(hover && !hover.hidden, 'the card shows');
  assert.equal(hover.getAttribute('role'), 'tooltip');
  assert.deepEqual(hover.children.map((c) => c.className), ['cx-comment-hover-head', 'cx-comment-hover-title', 'cx-comment-hover-body']);
  const head = hover.children[0];
  assert.equal(head.querySelector('.cx-comment-badge').textContent, 'P1');
  assert.equal(head.querySelector('.cx-comment-hover-where').textContent, 'expenses/budgets.py:19');
  assert.equal(hover.children[1].textContent, 'Restore the budget record filter');
  assert.equal(hover.children[2].textContent, 'It skips every budget record.');
  assert.ok(parseFloat(hover.style.top) + hover.offsetHeight <= 350, 'above the row');
  assert.ok(parseFloat(hover.style.left) > 100 && parseFloat(hover.style.width) < 800, 'within the card\'s width');
  row.dispatch('mouseleave');
  assert.equal(hover.hidden, true, 'gone when the pointer leaves');
  other.dispatch('focus');
  assert.equal(hover.hidden, false, 'with the focus too');
  assert.equal(hover.children[0].querySelector('.cx-comment-badge'), null, 'no priority, no badge');
  assert.equal(hover.children[0].querySelector('.cx-comment-hover-where').textContent, 'a.py:3');
  other.dispatch('blur');
  assert.equal(hover.hidden, true);
  assert.equal(document.body.querySelectorAll('.cx-comment-hover').length, 1, 'one card for every row');
  const at = CM_CSS.indexOf('.cx-comment-hover-head {');
  assert.ok(at >= 0, 'the head\'s rule');
  assert.match(CM_CSS.slice(at, CM_CSS.indexOf('}', at)), /border-bottom: 1px solid/, 'a line under the head');
  md.remove();
});

test('a review comment\'s card is described by its row while it shows, and goes when the row is drawn away or hidden', () => {
  const observers = new Set();
  global.MutationObserver = class {
    constructor(fn) { this.fn = fn; }
    observe() { observers.add(this); }
    disconnect() { observers.delete(this); }
  };
  const changed = () => { for (const o of [...observers]) o.fn([]); };
  const cm = M.create({ el, icon, api: { postMessage: () => {} }, inFolder: (p) => p.replace('/w/', '') });
  const said = cm.takeComments('Found one:\n::code-comment{title="Restore the budget record filter" body="It skips every budget record." '
    + 'file="/w/expenses/budgets.py" start=19 priority=1}\n::code-comment{title="Guard" body="No check." file="/w/a.py" start=3}\nDone.');
  const md = el('div', 'md');
  for (const part of said.split(/\n\n+/)) md.append(el('p', '', part));
  document.body.append(md);
  let hover = null;
  try {
    cm.fileLinks(md);
    const card = md.querySelector('.cx-comments');
    const [row, other] = card.querySelectorAll('button.cx-comment');
    row.dispatch('mouseenter');
    hover = document.body.querySelectorAll('.cx-comment-hover').find((h) => !h.hidden);
    assert.ok(hover, 'the card shows');
    assert.ok(hover.id, 'the card has an id');
    assert.equal(row.getAttribute('aria-describedby'), hover.id, 'its row refers to it');
    other.dispatch('focus');
    assert.equal(row.getAttribute('aria-describedby'), null, 'the row it left refers to it no more');
    assert.equal(other.getAttribute('aria-describedby'), hover.id, 'the row with the focus does');
    other.dispatch('blur');
    assert.equal(other.getAttribute('aria-describedby'), null, 'nor once the focus leaves');
    row.dispatch('mouseenter');
    document.body.append(el('div'));
    changed();
    assert.equal(hover.hidden, false, 'a change elsewhere in the page leaves it');
    card.setAttribute('hidden', '');
    changed();
    assert.equal(hover.hidden, true, 'hiding the comments takes it away');
    assert.equal(row.getAttribute('aria-describedby'), null);
    card.removeAttribute('hidden');
    row.dispatch('mouseenter');
    assert.equal(hover.hidden, false);
    md.replaceChildren();
    changed();
    assert.equal(hover.hidden, true, 'the reply drawn again without its comments takes it away');
  } finally {
    delete global.MutationObserver;
    md.remove();
    if (hover) hover.remove();
  }
});

test('a plugin you named in a message is its icon and its name in the link colour, with no @ and no card, and opens the Plugins settings', () => {
  assert.deepEqual(M.mentionParts('@Work plan Reply with exactly: X', ['Work plan']), [{ mention: 'Work plan' }, { text: ' Reply with exactly: X' }]);
  assert.deepEqual(M.mentionParts('see @Work planner and @Work plan.', ['Work plan']), [{ text: 'see @Work planner and ' }, { mention: 'Work plan' }, { text: '.' }]);
  assert.deepEqual(M.mentionParts('no@Work plan here', ['Work plan']), [{ text: 'no@Work plan here' }], 'only after a space or at the start');
  assert.deepEqual(M.mentionParts('@Work plan and @Work plan', ['Work plan']), [{ mention: 'Work plan' }, { text: ' and @Work plan' }], 'as many as were named');
  const posted = [];
  const cm = M.create({ el, icon, api: { postMessage: (m) => posted.push(m) } });
  for (const plugin of [{ kind: 'file', name: 'Work plan', path: 'plugin://agent-work-plan@agent-tower' }, { kind: 'plugin', name: 'Work plan', path: 'plugin://agent-work-plan@agent-tower' }]) {
    const msg = el('div', 'msg user');
    const userBox = el('div', 'user-box');
    const att = el('div', 'att');
    const clip = el('div', 'bubble');
    const meta = el('span', 'meta');
    const body = el('span', 'body');
    clip.append(meta, body);
    userBox.append(att, clip);
    msg.append(userBox);
    const file = { kind: 'file', name: 'budgets.py', path: '/w/budgets.py' };
    const entry = { el: msg, box: userBox, att, clip, meta, body, item: { kind: 'user', text: '@Work plan Reply with exactly: X', attachments: [plugin] } };
    cm.userAttachments(entry, [plugin], (a) => el('span', 'att-card', a.name));
    assert.equal(att.children.length, 0, `no card for the plugin (${plugin.kind})`);
    body.replaceChildren(document.createTextNode('@Work plan Reply with exactly: X'));
    att.hidden = false;
    cm.userEntry(entry);
    assert.equal(att.hidden, true, 'no empty row of cards');
    const chip = body.querySelector('.cx-plugin-mention');
    assert.ok(chip, 'the plugin');
    assert.equal(chip.textContent, 'Work plan', 'its name, no @');
    assert.ok(chip.querySelector('.codicon'), 'its icon');
    assert.equal(body.textContent, 'Work plan Reply with exactly: X');
    assert.equal(chip.getAttribute('role'), 'link');
    assert.equal(chip.tabIndex, 0);
    chip.click();
    assert.deepEqual(posted.pop(), { type: 'pageCommand', name: 'settings', text: 'plugins' });
    chip.dispatch('keydown', { key: 'Enter' });
    assert.deepEqual(posted.pop(), { type: 'pageCommand', name: 'settings', text: 'plugins' });
    cm.userEntry(entry);
    assert.equal(body.querySelectorAll('.cx-plugin-mention').length, 1, 'once');
    entry.item = { ...entry.item, attachments: [plugin, file] };
    cm.userAttachments(entry, [plugin, file], (a) => el('span', 'att-card', a.name));
    assert.deepEqual(att.children.map((c) => c.textContent), ['budgets.py'], 'a file stays a card');
    cm.userEntry(entry);
    assert.equal(att.hidden, false);
  }
  const words = el('span', 'body');
  words.append(document.createTextNode('@Work plan hi'));
  const plain = { el: el('div'), box: el('div'), att: el('div'), body: words, item: { kind: 'user', text: '@Work plan hi' } };
  plain.el.append(plain.box);
  cm.userEntry(plain);
  assert.equal(words.querySelector('.cx-plugin-mention'), null, 'words the message did not name a plugin by stay words');
  const at = CM_CSS.indexOf('body[data-look="codex"] .msg.user .cx-plugin-mention {');
  assert.ok(at >= 0, 'its rule');
  assert.match(CM_CSS.slice(at, CM_CSS.indexOf('}', at)), /color: var\(--vscode-textLink-foreground\);/);
});

test('a paste sent with a message shows as a file\'s chip on the message; the editor\'s whole files go with the message', () => {
  const cm = M.create({ el, icon, api: { postMessage() {} } });
  assert.equal(M.PASTE_NAME, 'Pasted text.txt');
  const att = el('div', 'att');
  const chip = (a) => { const c = el('span', `att-card att-${a.kind}`, a.name); c.dataset.path = a.path; return c; };
  cm.userAttachments({ att }, [{ kind: 'paste', name: 'a long paste', path: '/h/Pasted text.txt' }], chip);
  const card = att.children[0];
  assert.ok(card.classList.contains('att-file') && card.classList.contains('cx-sent-paste'), 'a file\'s chip on the message');
  assert.equal(card.dataset.path, '/h/Pasted text.txt');
  assert.equal(card.textContent, 'a long paste', 'named by its first words, with no "Pasted text" under them');
  assert.deepEqual(cm.takeRanges([{ path: '/w/a.py', name: 'a.py' }, { path: '/w/b.py', name: 'b.py', startLine: 2, endLine: 3 }]), []);
  assert.deepEqual(cm.pasteFiles(), [{ path: '/w/a.py', name: 'a.py' }], 'the whole files the editor added');
  assert.equal(cm.hasCards(), true);
  cm.sent();
  assert.equal(cm.hasCards(), false);
});
