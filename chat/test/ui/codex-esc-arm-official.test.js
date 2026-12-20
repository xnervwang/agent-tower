// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Esc on a running turn in a Codex page, handled as Codex's composer handles it (media/codex-chrome.js escapeStep, its
 * listeners):
 *
 *   a press left alone    a press with a modifier held (Shift too), a held-down press, and a press within
 *                         ESC_QUIET_MS of an Esc that something open over the page or a waiting card handled: such a
 *                         press is taken and neither arms the stop nor stops the turn
 *   a card's own Esc      from within the card of the model's questions, a question card or a request card, Implement
 *                         this plan? and Find in session, Esc goes on to the card and nothing is armed
 *   a card over the box   while a request's card takes the message box's place, an Esc its card does not take is
 *                         taken and does nothing; a question waiting elsewhere does not change what Esc does
 *   the box's focus       with no turn running and nothing open, Esc gives the message box the focus once the rest of
 *                         the page has seen the key
 *   the arming            belongs to the running turn: it ends once no turn runs (paint) and once a submit goes through
 *                         (disarmStop, from chat.js submit); with agentTower.chat.escapeStops off nothing changes
 *   chat.js               on a Codex page, once Esc stops the turn the message box gets the focus
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

/* ---- just enough of a page's elements for create(), as in codex-empty-tips.test.js ---- */

function matchOne(e, sel) {
  /* An [attr="value"] selector, which the page uses to look up an element's role. */
  const attr = /^\[([\w-]+)="([^"]*)"\]$/.exec(sel.trim());
  if (attr) return e.nodeType === 1 && e.getAttribute(attr[1]) === attr[2];
  const m = /^([a-z]+)?(#[\w-]+)?((?:\.[\w-]+)*)(:not\(:disabled\))?$/i.exec(sel.trim());
  if (!m || e.nodeType !== 1) return false;
  if (m[1] && e.tagName !== m[1].toUpperCase()) return false;
  if (m[2] && e.id !== m[2].slice(1)) return false;
  for (const c of (m[3] || '').split('.').filter(Boolean)) if (!e.classList.contains(c)) return false;
  if (m[4] && e.disabled) return false;
  return true;
}
const matches = (e, sel) => sel.split(',').some((s) => matchOne(e, s));
class Text {
  constructor(t) { this.nodeType = 3; this.textContent = String(t); this.parentNode = null; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
}
class El {
  constructor(tag, doc) {
    Object.assign(this, { tagName: tag.toUpperCase(), ownerDocument: doc, nodeType: 1, children: [], parentNode: null, attrs: {}, dataset: {}, listeners: {},
      className: '', hidden: false, disabled: false, type: '', id: '', value: '', title: '', _html: '' });
    this.style = { setProperty() {} };
  }
  get classList() {
    const set = () => new Set(this.className.split(/\s+/).filter(Boolean));
    const put = (s) => { this.className = [...s].join(' '); };
    return { add: (...c) => { const s = set(); c.forEach((x) => s.add(x)); put(s); }, remove: (...c) => { const s = set(); c.forEach((x) => s.delete(x)); put(s); },
      toggle: (c, on) => { const s = set(); const want = on === undefined ? !s.has(c) : !!on; if (want) s.add(c); else s.delete(c); put(s); return want; },
      contains: (c) => set().has(c) };
  }
  adopt(x) { const n = typeof x === 'string' ? new Text(x) : x; if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; return n; }
  append(...xs) { for (const x of xs) if (x != null) this.children.push(this.adopt(x)); }
  appendChild(x) { this.append(x); return x; }
  prepend(...xs) { this.children.unshift(...xs.filter((x) => x != null).map((x) => this.adopt(x))); }
  insertBefore(n, ref) { const k = this.adopt(n); const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); return n; }
  removeChild(n) { const i = this.children.indexOf(n); if (i >= 0) this.children.splice(i, 1); n.parentNode = null; return n; }
  replaceChildren(...xs) { for (const c of [...this.children]) c.parentNode = null; this.children = []; this.append(...xs); }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  after(...xs) { const p = this.parentNode; if (!p) return; let i = p.children.indexOf(this); for (const x of xs) p.children.splice(++i, 0, p.adopt(x)); }
  get firstChild() { return this.children[0] || null; }
  get lastChild() { return this.children[this.children.length - 1] || null; }
  get firstElementChild() { return this.children.find((c) => c.nodeType === 1) || null; }
  get childElementCount() { return this.children.filter((c) => c.nodeType === 1).length; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.body; }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  get textContent() { return this.children.map((c) => c.textContent).join(''); }
  set textContent(t) { this.replaceChildren(); if (t !== '' && t != null) this.append(String(t)); }
  set innerHTML(h) { this.replaceChildren(); this._html = String(h); }
  get innerHTML() { return this._html; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; if (k === 'title') this.title = ''; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  fire(type, more = {}) {
    const ev = { type, target: this, currentTarget: this, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, stopImmediatePropagation() {}, ...more };
    for (const fn of this.listeners[type] || []) fn(ev);
    return ev;
  }
  click() { this.fire('click', { detail: 1 }); }
  all() { const out = []; const walk = (n) => { for (const c of n.children) if (c.nodeType === 1) { out.push(c); walk(c); } }; walk(this); return out; }
  querySelectorAll(sel) { return this.all().filter((e) => matches(e, sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  matches(sel) { return /focus-visible/.test(sel) ? !!this.ownerDocument.keys : matches(this, sel); }
  closest(sel) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matches(n, sel)) return n; return null; }
  getBoundingClientRect() { return { left: 100, top: 400, right: 220, bottom: 422, width: 120, height: 22 }; }
  get offsetWidth() { return 160; }
  get offsetHeight() { return 40; }
  focus() { this.ownerDocument.activeElement = this; }
  get options() { return this.children.filter((c) => c.tagName === 'OPTION'); }
}


/* A Codex conversation's page with the stop button and the message box; key(k, more) a key pressed where the focus is,
   heard by the window's capture listeners, then the page's, then the window's other listeners, as in a browser, until
   one stops it; `more.t` its time stamp. */
function page() {
  const doc = { listeners: {}, activeElement: null, keys: false, focused: true, hasFocus() { return this.focused; } };
  doc.createElement = (t) => new El(t, doc);
  doc.createTextNode = (t) => new Text(t);
  doc.body = new El('body', doc);
  doc.getElementById = (id) => doc.body.all().find((e) => e.id === id) || null;
  doc.querySelector = (sel) => doc.body.querySelector(sel);
  doc.addEventListener = (type, fn) => { (doc.listeners[type] = doc.listeners[type] || []).push(fn); };
  /* The window's listeners: capture ones and other types in `listeners`; other keydown ones in `late`, which hear a
     key last, as it leaves the page. */
  const win = { listeners: {}, late: {}, innerWidth: 1000, innerHeight: 800 };
  win.addEventListener = (type, fn, opts) => { const capture = opts === true || !!(opts && opts.capture); const to = capture || type !== 'keydown' ? win.listeners : win.late; (to[type] = to[type] || []).push(fn); };
  const mk = (tag, id, cls = '') => { const e = new El(tag, doc); if (id) e.id = id; e.className = cls; return e; };
  const menu = mk('div', 'menu');
  menu.hidden = true;
  const form = mk('form', 'form');
  const input = mk('textarea', 'input');
  const stop = mk('button', 'stop', 'send-btn');
  form.append(mk('button', 'attach'), mk('select', 'mode'), mk('button', 'model'), input, stop);
  const log = mk('div', 'log');
  const dock = mk('div', 'dock');
  const bottom = mk('footer', 'bottom');
  bottom.append(dock, form);
  doc.body.append(mk('div', 'middle'), log, menu, bottom);
  const el = (tag, cls, text) => { const e = new El(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const later = [];
  const state = { head: { status: 'idle' }, items: [], answered: [], busy: false };
  const saved = { document: global.document, window: global.window, setTimeout: global.setTimeout, clearTimeout: global.clearTimeout };
  global.document = doc;
  global.window = win;
  global.setTimeout = (fn, ms) => { later.push([fn, ms]); return later.length; };
  global.clearTimeout = (id) => { if (later[id - 1]) later[id - 1][0] = () => {}; };
  const chrome = CH.create({ api: { postMessage: () => {} }, el, icon, form, showNote: () => {}, head: () => state.head, caps: () => ({}),
    items: () => state.items, answered: (it) => state.answered.includes(it), busy: () => state.busy, effort: () => 'medium', hostCommands: () => [], closeCtxBox: () => {},
    markdown: () => '', addImageFile: () => {}, repaintModel: () => {} });
  const restore = () => Object.assign(global, saved);
  const hear = (data) => { for (const fn of win.listeners.message || []) fn({ data }); if (chrome.handles(data.type)) chrome.onMessage(data); };
  const key = (k, more = {}) => {
    const { t = 0, ...rest } = more;
    const ev = { type: 'keydown', key: k, timeStamp: t, target: doc.activeElement || doc.body, repeat: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false,
      shiftKey: false, defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; },
      stopImmediatePropagation() { this.stopped = true; }, ...rest };
    for (const fn of [...(win.listeners.keydown || []), ...(doc.listeners.keydown || []), ...(page.after || []), ...(win.late.keydown || [])]) { fn(ev); if (ev.stopped) break; }
    return ev;
  };
  /* The page's own listeners, such as chat.js's. */
  const page = { after: [] };
  const armed = () => stop.classList.contains('cx-stop-armed');
  /* Sets whether a turn is running, as chat.js reports it (head, busy), and repaints the chrome as chat.js does. */
  const run = (on) => { state.busy = on; state.head = { status: on ? 'running' : 'idle' }; chrome.paint(); };
  /* Ends the two seconds the stop stays armed. */
  const lapse = () => { const due = later.filter(([, ms]) => ms === CH.STOP_ARM_MS).pop(); if (due) due[0](); };
  return { doc, win, chrome, state, menu, input, stop, log, dock, bottom, el, hear, key, armed, run, lapse, restore, page };
}
const withPage = (fn) => { const p = page(); try { return fn(p); } finally { p.restore(); } };
/* Taken and nothing more: the page's own Esc (chat.js) does not get it, and the stop is not armed. */
const leftAlone = (p, ev) => ev.stopped && ev.defaultPrevented && !p.armed();

test('escapeStep: a press in the quiet moment, a held-down press and a press with a modifier are each taken and do nothing; with escapeStops off the page gets all of them', () => {
  assert.equal(CH.ESC_QUIET_MS, 500);
  const run = { key: 'Escape', running: true };
  for (const more of [{ soon: true }, { repeat: true }, { mods: true }, { soon: true, armed: true }, { repeat: true, armed: true }, { mods: true, armed: true }]) {
    assert.equal(CH.escapeStep({ ...run, ...more }), 'hold', JSON.stringify(more));
    assert.equal(CH.escapeStep({ ...run, ...more, stops: false }), '', `${JSON.stringify(more)} with escapeStops off`);
    assert.equal(CH.escapeStep({ ...run, ...more, open: true }), '', `${JSON.stringify(more)} with something open over the page`);
  }
  assert.equal(CH.escapeStep({ ...run, mods: true, running: false }), '', 'nothing to do with no turn running');
});

test('Shift+Esc, Alt+Esc, Ctrl+Esc and Cmd+Esc on a running turn are taken and do nothing, as Codex\'s composer leaves them alone', () => withPage((p) => {
  p.run(true);
  p.input.focus();
  for (const mod of ['shiftKey', 'altKey', 'ctrlKey', 'metaKey']) assert.ok(leftAlone(p, p.key('Escape', { [mod]: true })), mod);
  assert.equal(p.key('Escape').stopped, true, 'a plain Esc then arms the stop');
  assert.ok(p.armed());
  const shifted = p.key('Escape', { shiftKey: true });
  assert.ok(shifted.stopped && shifted.defaultPrevented, 'Shift+Esc on the armed turn is taken: chat.js does not stop the turn');
  assert.ok(p.armed(), 'and it leaves the stop armed');
  p.hear({ type: 'composer', escapeStops: false });
  p.lapse();
  assert.equal(p.key('Escape', { altKey: true }).stopped, false, 'with escapeStops off the key goes on to the page');
}));

test('a held Esc arms nothing, and an Esc within 500ms of one held down is left alone too', () => withPage((p) => {
  p.run(true);
  p.input.focus();
  assert.ok(leftAlone(p, p.key('Escape', { repeat: true, t: 1000 })), 'a repeat with nothing armed');
  assert.ok(leftAlone(p, p.key('Escape', { t: 1400 })), 'a press 400ms after it');
  assert.ok(leftAlone(p, p.key('Escape', { t: 1800 })), 'and 400ms after that one, because that press restarted the quiet moment');
  const after = p.key('Escape', { t: 2400 });
  assert.equal(after.stopped, true);
  assert.ok(p.armed(), 'past the quiet moment Esc arms the stop');
  assert.equal(p.key('Escape', { t: 2700 }).stopped, false, 'and the press after it goes on to chat.js, which stops the turn');
}));

test('an Esc within 500ms of one that closed the slash list neither arms nor stops the turn, as on Codex\'s page', () => withPage((p) => {
  p.run(true);
  p.input.focus();
  p.menu.hidden = false;
  const closing = p.key('Escape', { t: 5000 });
  assert.equal(closing.stopped, false, 'the list\'s Esc goes on to chat.js, which closes it');
  assert.equal(p.armed(), false);
  p.menu.hidden = true;
  assert.ok(leftAlone(p, p.key('Escape', { t: 5300 })), 'the next one 300ms later is left alone');
  const later = p.key('Escape', { t: 5900 });
  assert.equal(later.stopped, true);
  assert.ok(p.armed(), '600ms after that one it arms the stop');
}));

test('Esc inside a card that handles Esc itself goes on to the card, arms nothing, and starts the quiet moment', () => withPage((p) => {
  p.run(true);
  const cards = [['div', 'cx-ask-card'], ['div', 'question cc-ask docked'], ['div', 'permission cx-asking']];
  let t = 10000;
  for (const [tag, cls] of cards) {
    const card = p.el(tag, cls);
    const field = p.el('input', 'own');
    card.append(field);
    p.dock.append(card);
    for (const at of [card, field]) {
      at.focus();
      const ev = p.key('Escape', { t: (t += 1000) });
      assert.equal(ev.stopped || ev.defaultPrevented, false, `${cls}: the card gets it`);
      assert.equal(p.armed(), false, `${cls}: nothing armed`);
    }
    p.input.focus();
    assert.ok(leftAlone(p, p.key('Escape', { t: t + 200 })), `${cls}: an Esc from the message box 200ms after it is left alone`);
    card.remove();
  }
  const impl = p.el('div', 'cx-impl');
  impl.id = 'implementAsk';
  p.dock.append(impl);
  p.input.focus();
  assert.equal(p.key('Escape', { t: (t += 5000) }).stopped, false, 'Implement this plan? showing leaves Esc to the page');
  assert.equal(p.armed(), false);
}));

test('while a request\'s card takes the message box\'s place, an Esc the card does not handle is taken without arming or stopping the turn; a question folded away from the box does not change what Esc does', () => withPage((p) => {
  p.run(true);
  p.state.items = [{ kind: 'question', turn: 1 }];
  p.bottom.setAttribute(CH.APPROVAL_COVERS, '');
  const other = p.el('input', 'rename');
  p.doc.body.append(other);
  other.focus();
  assert.ok(leftAlone(p, p.key('Escape', { t: 100 })), 'from another field, the box out of the page: taken, nothing armed, and chat.js does not get it');
  assert.ok(leftAlone(p, p.key('Escape', { t: 900 })), 'and again');
  p.hear({ type: 'composer', escapeStops: false });
  assert.equal(p.key('Escape', { t: 2000 }).stopped, false, 'with escapeStops off the key goes on to the page');
  p.hear({ type: 'composer', escapeStops: true });
  /* With the request's card folded away the box is back: the first Esc from it arms the stop, and the second goes on
     to chat.js. */
  p.bottom.removeAttribute(CH.APPROVAL_COVERS);
  p.input.focus();
  assert.equal(p.key('Escape', { t: 3000 }).stopped, true, 'the first press is taken, the turn not stopped');
  assert.ok(p.armed());
  assert.equal(p.key('Escape', { t: 3600 }).stopped, false, 'the second goes on to chat.js, which stops the turn');
  p.state.items = [{ kind: 'permission', turn: 1 }];
  assert.equal(p.key('Escape', { t: 6000 }).stopped, false, 'a waiting permission request still handles Esc itself');
  assert.equal(p.armed(), false);
}));

test('Esc with no turn running and nothing open gives the message box the focus, as Codex\'s composer does, once the rest of the page has seen the key and not handled it', () => withPage((p) => {
  for (const from of ['log', 'body']) {
    const at = from === 'log' ? p.log : p.doc.body;
    p.doc.activeElement = at;
    const ev = p.key('Escape', { target: at });
    assert.equal(p.doc.activeElement, p.input, `from the ${from}: the box has the keyboard`);
    assert.equal(ev.defaultPrevented || ev.stopped, false, 'the key goes on, as Codex\'s does not keep it');
  }
  p.log.focus();
  p.key('Escape', { repeat: true });
  assert.equal(p.doc.activeElement, p.input, 'a held key too');
  const stays = (why, set, undo) => {
    p.log.focus();
    set();
    p.key('Escape', set.more || {});
    assert.equal(p.doc.activeElement, p.log, why);
    if (undo) undo();
  };
  const mod = () => {}; mod.more = { shiftKey: true };
  stays('not with a modifier', mod);
  const comp = () => {}; comp.more = { isComposing: true };
  stays('not while composing', comp);
  stays('not with the slash list open', () => { p.menu.hidden = false; }, () => { p.menu.hidden = true; });
  stays('not with a question waiting', () => { p.state.items = [{ kind: 'question', turn: 1 }]; }, () => { p.state.items = []; });
  stays('not with the box out of the page', () => { p.input.getClientRects = () => []; }, () => { delete p.input.getClientRects; });
  stays('not while the page has not the focus', () => { p.doc.focused = false; }, () => { p.doc.focused = true; });
  stays('not when a part of the page takes the key after this one', () => { p.page.after.push((e) => e.preventDefault()); }, () => { p.page.after.length = 0; });
  const card = p.el('div', 'cx-ask-card');
  const inCard = p.el('button', 'opt');
  card.append(inCard);
  p.dock.append(card);
  inCard.focus();
  p.key('Escape');
  assert.equal(p.doc.activeElement, inCard, 'not from inside a card that handles Esc itself');
  card.remove();
  p.run(true);
  p.log.focus();
  assert.equal(p.key('Escape', { t: 50000 }).stopped, true, 'with a turn running Esc arms the stop instead');
  assert.equal(p.doc.activeElement, p.log);
}));

test('the arming belongs to the running turn: it ends when the turn ends and when a message is sent, so the next turn\'s first Esc arms again', () => withPage((p) => {
  p.run(true);
  p.input.focus();
  p.key('Escape', { t: 100 });
  assert.ok(p.armed());
  p.run(false);
  assert.equal(p.armed(), false, 'the turn over, the stop is no longer armed');
  p.run(true);
  assert.equal(p.key('Escape', { t: 300 }).stopped, true, 'the next turn\'s first Esc arms, not stops');
  assert.ok(p.armed());
  p.chrome.disarmStop();
  assert.equal(p.armed(), false, 'sending a message ends the arming');
  assert.equal(p.key('Escape', { t: 600 }).stopped, true, 'and the Esc after it arms again');
  const page = chatText.script();
  const i = page.indexOf('  function submit(how) {');
  const body = page.slice(i, page.indexOf('\n  }\n', i));
  const at = body.indexOf("if (CH && typeof CH.disarmStop === 'function') CH.disarmStop();");
  assert.ok(at > body.indexOf("showNote('Compact is disabled while a chat is in progress');") && at > body.indexOf('CX.refuse()') && at > body.indexOf('if (!text.trim() && !attached()) {'),
    'chat.js ends the arming once a submit goes through: not for an empty box nor a send refused, as Codex\'s composer clears it');
  assert.ok(at > 0 && at < body.indexOf("api.postMessage({ type: 'setGoal', objective });") && at < body.indexOf('api.postMessage(msg);'), 'before a command or the message goes');
}));

test('chat.js: on a Codex page, once Esc stops the turn the message box gets the focus, and words selected in the log stay selected', () => {
  const page = chatText.script();
  assert.match(page, /else if \(act === 'abort'\) \{ e\.preventDefault\(\); stopTurn\(\); if \(LOOK === 'codex' && canFocus\(input\) && !selectedInLog\(\)\) input\.focus\(\); \}/);
});
