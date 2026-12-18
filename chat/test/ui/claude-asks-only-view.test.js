// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A request that comes before the conversation's first message, as the Claude Code panel's new look lays it out: its
 * requests are not among its messages, so a conversation whose log holds only requests waiting for their answer is still
 * empty to it (media/claude-command-cap.js asksOnly). Its auto mode line stays over the message box
 * (media/claude-permission-mode.js, wired in media/chat.js), and its button to the latest message is not laid out, so a
 * card's view (viewFor) takes off the message box's stack alone: on the panel's page 1082 by 799, 799 less 112 (the line
 * 36.81 and the message box 75.5) is 687, 723 without the line, and on one 392 by 899, where the line takes two rows,
 * 899 less 132 is 767. Once the log has a row of the conversation the button is taken off too.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/claude-command-cap.js');
const B = require('../../media/claude-box-cap.js');
const PM = require('../../media/claude-permission-mode.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/* The page's button to the latest message as its style gives it while it is hidden: 28px, border-box, a 1px edge. */
const JUMP = Object.freeze({ height: '28px', boxSizing: 'border-box', borderTopWidth: '1px', borderBottomWidth: '1px', paddingTop: '3px', paddingBottom: '3px', display: 'none' });

function node(tag, cls = '', id = '') {
  const e = {
    tagName: tag.toUpperCase(), id, className: cls, children: [], parent: null, attrs: {}, dataset: {}, hidden: false, listeners: {}, _text: '',
    style: { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; }, getPropertyValue(k) { return this.props[k] || ''; } },
    rect: { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }, scrollTop: 0, scrollHeight: 0, clientHeight: 0, clientTop: 1, offsetWidth: 334,
    get isConnected() { return true; },
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    get firstElementChild() { return this.children[0] || null; },
    get classList() {
      const list = () => this.className.split(/\s+/).filter(Boolean);
      return { contains: (c) => list().includes(c), add: (c) => { if (!list().includes(c)) this.className = [...list(), c].join(' '); } };
    },
    get nextElementSibling() { const p = this.parent; return p ? p.children[p.children.indexOf(this) + 1] || null : null; },
    append(...kids) { for (const k of kids) { if (typeof k === 'string') { this._text += k; continue; } if (k.parent) k.remove(); k.parent = this; this.children.push(k); } },
    prepend(k) { if (k.parent) k.remove(); k.parent = this; this.children.unshift(k); },
    replaceChildren(...kids) { for (const k of this.children) k.parent = null; this.children = []; this._text = ''; this.append(...kids); },
    after(k) { const p = this.parent; k.parent = p; p.children.splice(p.children.indexOf(this) + 1, 0, k); },
    before(...kids) { const p = this.parent; for (const k of kids) { k.parent = p; p.children.splice(p.children.indexOf(this), 0, k); } },
    remove() { const p = this.parent; if (p) p.children.splice(p.children.indexOf(this), 1); this.parent = null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    hasAttribute(k) { return k in this.attrs; },
    toggleAttribute(k, on) { if (on) this.attrs[k] = ''; else delete this.attrs[k]; return !!on; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    removeEventListener(t, fn) { this.listeners[t] = (this.listeners[t] || []).filter((f) => f !== fn); },
    fire(t) { for (const fn of this.listeners[t] || []) fn({ preventDefault() {}, target: this }); },
    contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; },
    querySelector(sel) {
      const has = (c, ...names) => names.every((n) => c.classList.contains(n));
      if (sel === ':scope > .perm-what.mono:not([hidden])') return this.children.find((c) => has(c, 'perm-what', 'mono') && !c.hidden) || null;
      if (sel === ':scope > .perm-diff') return this.children.find((c) => has(c, 'perm-diff')) || null;
      return null;
    },
    querySelectorAll(sel) { return sel === C.LINES ? (this.lines || []) : []; },
    getClientRects() { return this.hidden ? [] : [this.rect]; },
    getBoundingClientRect() { return this.rect; },
  };
  return e;
}

/*
 * A page `innerHeight` high whose log is `log` high, its bar under the log holding the dock `dock` high (the message box
 * and what is over it), the hidden button to the latest message in the dock; the log holds the working line and the
 * queue. Its window has a MutationObserver whose watches fire on fire(target), and the frames the scripts ask for run
 * on flush().
 */
function page({ innerHeight = 799, log = 764, dock = 76 } = {}) {
  const frames = [];
  const watches = [];
  const logEl = node('main', '', 'log');
  logEl.clientHeight = log;
  const statusEl = node('div', '', 'status');
  const queuedEl = node('div', '', 'queued');
  logEl.append(statusEl, queuedEl);
  const bar = node('footer', '', 'bottom');
  const dockEl = node('div', '', 'dock');
  dockEl.clientHeight = dock;
  dockEl.own = { display: 'block', position: 'relative' };
  bar.append(dockEl);
  const jump = node('button', '', 'toBottom');
  jump.hidden = true;
  jump.own = JUMP;
  const ids = { log: logEl, status: statusEl, queued: queuedEl, bottom: bar, dock: dockEl, toBottom: jump };
  const doc = {
    activeElement: null,
    body: { offsetHeight: innerHeight, own: { fontSize: '13px', getPropertyValue: (k) => (k === '--vscode-chat-font-size' ? '13px' : '') } },
    createElement: (tag) => node(tag),
    createTreeWalker: () => ({ nextNode: () => null }),
    getElementById: (id) => ids[id] || null,
  };
  doc.defaultView = {
    innerHeight,
    getComputedStyle: (e) => e.own || ({ lineHeight: '18px', fontSize: '13px', paddingTop: '5px', paddingBottom: '5px', display: 'block', position: 'static', getPropertyValue: () => '' }),
    requestAnimationFrame: (fn) => { frames.push(fn); return frames.length; },
    MutationObserver: class {
      constructor(cb) { this.cb = cb; this.targets = []; this.off = false; watches.push(this); }
      observe(target, options) { this.targets.push([target, options]); }
      disconnect() { this.off = true; this.targets = []; }
    },
  };
  /* What a MutationObserver would be told once `target` gained or lost a child. */
  const fire = (target) => { for (const w of watches) if (!w.off && w.targets.some(([t, o]) => t === target && o.childList)) w.cb([]); };
  const flush = () => { while (frames.length) frames.shift()(); };
  /* A request card waiting for its answer, with a short command in its box or with none. */
  const card = (command, cls = 'permission') => {
    const c = node('div', cls);
    c.append(node('div', 'perm-title'));
    let box = null;
    if (command) {
      box = node('div', 'perm-what mono');
      box.textContent = command;
      c.append(box);
    }
    c.append(node('div', 'perm-detail'));
    return { card: c, box };
  };
  /* A row of the conversation, put before the working line as the page puts its rows. */
  const row = (cls = 'msg assistant') => { const r = node('div', cls); r.textContent = 'Hello.'; logEl.children.splice(logEl.children.indexOf(statusEl), 0, r); r.parent = logEl; return r; };
  const ask = (command, cls) => { const a = card(command, cls); logEl.children.splice(logEl.children.indexOf(statusEl), 0, a.card); a.card.parent = logEl; return a; };
  return { doc, ids, watches, fire, flush, card, row, ask };
}
const viewOn = (c) => c.style.props['--view'];

test('a log holding only requests waiting for their answer is a conversation with nothing in it yet', () => {
  const p = page();
  assert.equal(C.asksOnly(p.ids.log), false, 'an empty log has no request either');
  const a = p.ask('echo a');
  assert.equal(C.asksOnly(p.ids.log), true, 'a request, the working line and the empty queue');
  const q = p.ask(null, 'question');
  assert.equal(C.asksOnly(p.ids.log), true, 'a question waiting too');
  /* An answer that leaves no row of its own (an allowed call's card, hidden) adds nothing; one that stays is a row. */
  q.card.className = 'question settled tl decision-answered';
  q.card.hidden = true;
  assert.equal(C.asksOnly(p.ids.log), true);
  q.card.hidden = false;
  assert.equal(C.asksOnly(p.ids.log), false, 'an answered card that stays, saying how it was answered');
  q.card.remove();
  /* A message the user queued is the conversation's, as the panel's held prompts are. */
  const held = node('div', 'msg user queued');
  held.textContent = 'Then run the tests.';
  p.ids.queued.append(held);
  assert.equal(C.asksOnly(p.ids.log), false, 'a queued message');
  held.remove();
  assert.equal(C.asksOnly(p.ids.log), true);
  p.row();
  assert.equal(C.asksOnly(p.ids.log), false, 'a reply');
  /* Only answered requests, their cards hidden as the panel removes answered cards, and none waiting: the
     conversation still counts as empty, as in the panel, but there is no request to lay out. */
  const p2 = page();
  const done = p2.ask('echo a');
  done.card.className = 'permission settled tl decision-allowOnce';
  done.card.hidden = true;
  assert.equal(C.asksOnly(p2.ids.log), true, 'a hidden answered card alone');
  assert.equal(C.asksTop(p2.ids.log), null, 'and no waiting card for the empty page to end at');
  done.card.hidden = false;
  assert.equal(C.asksOnly(p2.ids.log), false, 'an answered card shown as a row counts as part of the conversation');
  assert.equal(a.card.classList.contains('permission'), true);
  assert.equal(C.asksOnly(null), false);
  assert.equal(C.asksOnly({}), false, 'a log the page does not have');
});

test('the view of a request before the first message leaves out the button to the latest message, as the panel\'s', () => {
  /* The panel's page 1082 by 799 with its auto mode line over the message box: 799 less 36.81 and 75.5. */
  let p = page({ dock: 112 });
  p.ask('echo a');
  assert.equal(C.viewFor(p.doc), 687);
  /* Without the line (manual mode): 799 less the message box. */
  p = page();
  p.ask('echo a');
  assert.equal(C.viewFor(p.doc), 723);
  /* A page 392 by 899, the line on two rows: 899 less 56.59 and 75.5. */
  p = page({ innerHeight: 899, log: 864, dock: 132 });
  p.ask(null);
  assert.equal(C.viewFor(p.doc), 767);
  /* A question alone is a request too. */
  p = page();
  p.ask(null, 'question');
  assert.equal(C.viewFor(p.doc), 723);
  /* With a row of the conversation the button comes off as well, as in a conversation with messages: 799 - 76 - 26. */
  p = page();
  p.row();
  p.ask('echo a');
  assert.equal(C.viewFor(p.doc), 697);
  /* A log with no request card at all keeps the button, as every card it gives a view to is in the log. */
  assert.equal(C.viewFor(page().doc), 697);
});

test('a card with a command and one without follow the log as it gains and loses a row of the conversation', () => {
  const p = page();
  const withCommand = p.ask('echo short');
  const without = p.ask(null);
  C.paint(withCommand.card, withCommand.box, p.doc);
  B.paint(withCommand.card, p.doc);
  B.paint(without.card, p.doc);
  p.flush();
  assert.equal(viewOn(withCommand.card), '723px', 'the command card, before the first message');
  assert.equal(viewOn(without.card), '723px', 'the card without a command');
  /* The log and its queue are watched for rows, by each script (its request cards too, for being answered, which these
     stand-in nodes are not taken for: claude-ask-first-welcome.test.js). */
  const live = p.watches.filter((w) => !w.off);
  assert.ok(live.length >= 2);
  for (const w of live) assert.deepEqual(w.targets, [[p.ids.log, { childList: true }], [p.ids.queued, { childList: true }]]);

  /* A reply comes: nothing is resized, and the view is worked out again from the rows. */
  const r = p.row();
  p.fire(p.ids.log);
  p.flush();
  assert.equal(viewOn(withCommand.card), '697px');
  assert.equal(viewOn(without.card), '697px');
  r.remove();
  p.fire(p.ids.log);
  p.flush();
  assert.equal(viewOn(withCommand.card), '723px', 'the row gone again');

  /* A message queued is a row of the conversation too. */
  const held = node('div', 'msg user queued');
  held.textContent = 'Then run the tests.';
  p.ids.queued.append(held);
  p.fire(p.ids.queued);
  p.flush();
  assert.equal(viewOn(without.card), '697px');

  /* An answered card stops watching. */
  const before = p.watches.filter((w) => !w.off).length;
  without.card.className = 'permission settled';
  B.paint(without.card, p.doc);
  assert.equal(p.watches.filter((w) => !w.off).length, before - 1);
  withCommand.card.className = 'permission settled';
  C.paint(withCommand.card, withCommand.box, p.doc);
  B.paint(withCommand.card, p.doc);
  assert.equal(p.watches.filter((w) => !w.off).length, 0, 'no watch is left once every card is answered');
});

test('a window without MutationObserver watches no rows', () => {
  const p = page();
  delete p.doc.defaultView.MutationObserver;
  assert.equal(C.watchRows(p.doc, () => {}), null);
  assert.equal(C.watchRows(null, () => {}), null);
});

/* The auto mode line of a page whose log is `p`'s, wired as media/chat.js wires it. */
function modeLine(p) {
  const form = node('form', '', 'composer');
  const el = (tag, cls = '', text) => { const e = node(tag, cls); if (text !== undefined) e.textContent = text; return e; };
  const line = PM.create({ el, icon: (name) => el('span', `codicon codicon-${name}`), form, mode: () => 'auto', focus: () => {},
    empty: () => p.ids.log.children.every((e) => e.id === 'status' || e.id === 'queued') || C.asksOnly(p.ids.log),
    store: null, media: null, observe: (fn) => C.watchRows(p.doc, fn) });
  line.onAuto({ auto: { fromDefaultFallback: false, noticeSeen: false }, mode: 'auto' });
  return { form, shown: () => form.children.some((c) => c.classList.contains('cl-mode-line')) };
}

test('the auto mode line stays over a request that comes before the first message and goes with the first row', () => {
  const p = page();
  const m = modeLine(p);
  assert.equal(m.shown(), true, 'an empty conversation in auto mode');
  p.ask('echo a');
  p.fire(p.ids.log);
  assert.equal(m.shown(), true, 'a request alone: the panel\'s conversation has no message yet');
  p.row();
  p.fire(p.ids.log);
  assert.equal(m.shown(), false, 'the first row of the conversation');
});

test('the page counts a log of requests as empty for the line, and has it watch the log\'s rows', () => {
  const at = PAGE.indexOf('const PM = AGENT === \'Claude Code\' && window.ClaudePermissionMode');
  assert.ok(at > 0);
  const wiring = PAGE.slice(PAGE.lastIndexOf('const CCAP = ', at), PAGE.indexOf(': null;', at));
  assert.match(wiring, /^const CCAP = window\.ClaudeCommandCap \|\| null;/);
  assert.match(wiring, /empty: \(\) => drawnOnce && !!welcomeEl && \(!welcomeEl\.classList\.contains\('log-has-rows'\) \|\| \(!!CCAP && CCAP\.asksOnly\(log\)\)\)/);
  assert.match(wiring, /if \(CCAP\) CCAP\.watchRows\(document, fn\);/);
  assert.match(wiring, /new MutationObserver\(fn\)\.observe\(welcomeEl, \{ attributes: true, attributeFilter: \['class'\] \}\)/, 'and still the empty page\'s mark');
});
