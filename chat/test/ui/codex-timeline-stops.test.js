// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's log as Codex's own page draws it (media/codex-timeline.js), around a turn that did not end as
 * planned: a command that ended after the user stopped its turn; the line of a turn's reconnects, drawn again at each
 * reconnect, folded under the turn's Worked for line, and giving way to the error the turn failed with, which is a card
 * across the log; and a card of the agent map that opens the folds holding the call it names.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CT = require('../../media/codex-timeline.js');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-timeline.css'), 'utf8');

const cmd = (command, extra = {}) => ({ kind: 'tool', id: extra.id || 'c1', turn: 't1', name: 'shell', at: 1000, state: 'done',
  input: JSON.stringify({ command, commandActions: [{ type: 'unknown', command }] }), ...extra });
const read = (file, extra = {}) => ({ kind: 'tool', id: extra.id || 'r1', turn: 't1', name: 'shell', at: 1000, state: 'done',
  input: JSON.stringify({ command: `cat ${file}`, commandActions: [{ type: 'read', command: `cat ${file}`, name: file, path: file }] }),
  actions: [{ type: 'read', command: `cat ${file}`, name: file, path: file }], ...extra });
const words = (w) => (w ? [w.name, w.summary, w.after].filter(Boolean).join(' ') : null);

/* A small stand-in for the elements the page draws: children, classes, attributes and the text in them. */
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, title: '', _text: '', tabIndex: -1,
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    set innerHTML(h) { this._html = String(h); },
    get parentNode() { return this.parent; },
    get isConnected() { let n = this; while (n.parent) n = n.parent; return n.root === true; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want !== has) self.classList[want ? 'add' : 'remove'](c); return want; },
        contains: (c) => list().includes(c),
      };
    },
    get nextElementSibling() { if (!this.parent) return null; const i = this.parent.children.indexOf(this); return this.parent.children[i + 1] || null; },
    get previousElementSibling() { if (!this.parent) return null; const i = this.parent.children.indexOf(this); return i > 0 ? this.parent.children[i - 1] : null; },
    append(...kids) { for (const k of kids) { if (k.parent) k.remove(); k.parent = this; this.children.push(k); } },
    prepend(k) { if (k.parent) k.remove(); k.parent = this; this.children.unshift(k); },
    replaceChildren(...kids) { for (const k of this.children) k.parent = null; this.children = []; this.append(...kids); },
    before(k) { if (!this.parent) return; if (k.parent) k.remove(); k.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this), 0, k); },
    after(k) { if (!this.parent) return; if (k.parent) k.remove(); k.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this) + 1, 0, k); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
  };
  return e;
}
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (n) => el('span', `codicon codicon-${n}`);
const findIn = (node, re) => { if (re.test(node.className)) return node; for (const c of node.children) { const f = findIn(c, re); if (f) return f; } return null; };
const allIn = (node, re, out = []) => { if (re.test(node.className)) out.push(node); for (const c of node.children) allIn(c, re, out); return out; };
const fire = (node, type, extra = {}) => {
  const ev = { type, target: node, stopPropagation() {}, preventDefault() {}, ...extra };
  for (const fn of node.listeners[type] || []) fn(ev);
};
/* A call's row as chat.js builds one (its head, words, and a command's card). */
function toolRow(item) {
  const r = { el: el('div', 'tool tl'), head: el('div', 'tool-head'), name: el('span', 'tool-name'), summary: el('span', 'tool-summary'), state: el('span', 'tool-state'), item };
  r.head.append(r.name, r.summary, r.state);
  r.el.append(r.head, el('div', 'tool-body'));
  return r;
}
const user = (id = 'u1', turn = 't1') => ({ el: el('div', 'msg user'), item: { kind: 'user', id, turn, at: 1000, text: 'Do it.' } });
const reply = (id = 'x1', turn = 't1') => ({ el: el('div', 'msg reply'), item: { kind: 'text', id, turn, at: 4000, text: 'Done.' } });
/* A turn's figures in a row of their own, as chat.js draws those no reply carries. */
function figures(id, turn, reason, durationMs) {
  const e = { el: el('div', 'figures'), item: { kind: 'figures', id, turn, at: 5000, reason, durationMs } };
  e.row = el('div', 'figures-row');
  e.row.append(e.el);
  return e;
}
/* A page over the entries `list` holds, which a test can add to; each new one is put in the log as chat.js would. */
function page(list, head) {
  const log = el('div', 'log');
  log.root = true;
  for (const e of list) log.append(e.row || e.el);
  const p = CT.create({ el, icon, entries: () => list, head, now: () => 6000, api: { postMessage() {} } });
  return { p, log, add: (...es) => { for (const e of es) { list.push(e); log.append(e.row || e.el); } } };
}
const shown = (e) => !e.el.classList.contains('cx-work-out') && !e.el.classList.contains('cx-group-out') && !e.el.classList.contains('cx-unshown');

/* ---------- a command that ended after its turn was stopped ---------- */

test("a command that ended after the user stopped its turn is named by how it ended, as Codex's page names it once Codex says it ended", () => {
  const u = user();
  const late = toolRow(cmd('sleep 40; echo late', { id: 'c1', doneAt: 45000, display: { exitCode: 0, processId: 'p1' } }));
  const end = figures('f1', 't1', 'aborted', 8000);
  end.item.at = 8000;
  const { p } = page([u, late, end], () => ({ status: 'idle' }));
  p.paintTimeline();
  p.paintTool(late, late.item);
  assert.equal(`${late.name.textContent} ${late.summary.textContent}`.trim(), 'Ran sleep 40; echo late', 'drawn on the page, its turn stopped before it ended');
  const stopped = { stopped: true, turnOver: true };
  assert.equal(words(CT.callWords(cmd('sleep 40; echo late', { doneAt: 45000, display: { exitCode: 0, processId: 'p1' } }), stopped)), 'Ran sleep 40; echo late');
  assert.equal(words(CT.callWords(cmd('sleep 40', { state: 'error', doneAt: 45000, display: { exitCode: 143, processId: 'p1' } }), stopped)), 'Command failed (sleep 40)');
  assert.equal(CT.callWords(cmd('sleep 40', { state: 'running' }), stopped).name, CT.UNKNOWN_END, 'still running, its end not known');
  assert.equal(words(CT.callWords(cmd('sleep 40', { state: 'aborted' }), { background: true, turnOver: true })), 'Background terminal stopped with sleep 40', 'one stopped where it ran');
});

/* ---------- a turn's reconnects ---------- */

test('the line of reconnects is drawn as each reconnect comes, with the signal before it, though no row of the log changed', () => {
  const u = user();
  let head = { status: 'working', retry: { attempt: 1, maxAttempts: 5, message: 'Reconnecting... 1/5', at: 2000 } };
  const { p, log } = page([u], () => head);
  p.tick();
  const lines = () => allIn(log, /\bcx-reconnect\b(?!-)/);
  assert.equal(lines().length, 1, 'the first reconnect has its line without a drawing of the log');
  assert.equal(findIn(lines()[0], /\bcx-reconnect-words\b/).textContent, 'Reconnecting 1/5');
  assert.ok(findIn(lines()[0], /\bcx-signal\b/), 'the signal before its words');
  assert.equal(u.el.nextElementSibling, lines()[0], 'after your message');
  assert.equal(allIn(log, /\bcx-think-line\b/).filter((x) => !x.hidden).length, 0, 'no Thinking line under it');
  head = { status: 'working', retry: { attempt: 2, maxAttempts: 5, message: 'Reconnecting... 2/5', at: 3000 } };
  p.tick();
  assert.equal(lines().length, 1);
  assert.equal(findIn(lines()[0], /\bcx-reconnect-words\b/).textContent, 'Reconnecting 2/5', 'the next reconnect takes it over');
  p.tick();
  assert.equal(findIn(lines()[0], /\bcx-reconnect-words\b/).textContent, 'Reconnecting 2/5');
});

test('a turn that failed after reconnecting has its Worked for line, open, then the error as a card in place of the line, and no figures of its own', () => {
  const u = user();
  let head = { status: 'working', retry: { attempt: 5, maxAttempts: 5, message: 'Reconnecting... 5/5', at: 2000 } };
  const list = [u];
  const { p, log, add } = page(list, () => head);
  p.tick();
  const error = { el: el('div', 'notice level-error', 'stream disconnected before completion: error sending request'),
    item: { kind: 'notice', id: 'n1', turn: 't1', at: 4900, level: 'error', turnError: true, text: 'stream disconnected before completion: error sending request' } };
  const end = figures('f1', 't1', 'error', 24000);
  add(error, end);
  head = { status: 'idle', retry: null };
  p.paintItem(error, error.item);
  p.paintTimeline();
  assert.equal(allIn(log, /\bcx-reconnect\b(?!-)/).length, 0, "the error takes the reconnects' place");
  const work = allIn(log, /\bcx-work-line\b/);
  assert.equal(work.length, 1, 'a Worked for line for the turn');
  assert.equal(findIn(work[0], /\bcx-line-label\b/).textContent, 'Worked for 24s');
  assert.equal(work[0].getAttribute('aria-expanded'), 'true', "open, as Codex's page leaves a failed turn's work");
  assert.equal(u.el.nextElementSibling, work[0], 'after your message');
  assert.ok(error.el.classList.contains('cx-error-card'), 'the error is a card');
  assert.ok(findIn(error.el, /\bcx-error-icon\b/), 'with an icon before its words');
  assert.equal(error.el.children[0], findIn(error.el, /\bcx-error-icon\b/));
  assert.ok(end.row.classList.contains('cx-unshown'), 'no figures under it');
  p.paintItem(error, error.item);
  assert.equal(allIn(error.el, /\bcx-error-icon\b/).length, 1, 'drawn again, one icon');
  const other = { el: el('div', 'notice level-error', 'x'), item: { kind: 'notice', id: 'n2', turn: 't2', level: 'error', text: 'x' } };
  p.paintItem(other, other.item);
  assert.ok(!other.el.classList.contains('cx-error-card'), 'not an error a turn failed with');
  assert.match(CSS, /\.notice\.level-error\.cx-error-card \{[^}]*border: 1px solid[^}]*border-radius: 20px;/);
  assert.match(CSS, /\.notice\.level-error\.cx-error-card \{[^}]*color: var\(--vscode-foreground\);/);
});

test('reconnects before the rest of a turn that went on are folded under its Worked for line, which comes before them', () => {
  const u = user();
  let head = { status: 'working', retry: { attempt: 1, maxAttempts: 5, message: 'Reconnecting... 1/5', at: 2000 } };
  const list = [u];
  const { p, log, add } = page(list, () => head);
  p.tick();
  const run = toolRow(cmd('make', { id: 'c1' }));
  const r = reply();
  const end = figures('f1', 't1', 'endTurn', 9000);
  add(run, r, end);
  head = { status: 'idle', retry: null };
  p.paintTimeline();
  const line = allIn(log, /\bcx-reconnect\b(?!-)/)[0];
  const work = allIn(log, /\bcx-work-line\b/)[0];
  assert.ok(line && work);
  assert.equal(u.el.nextElementSibling, work, 'the Worked for line after your message');
  assert.equal(work.nextElementSibling, line, 'the reconnects under it');
  assert.ok(line.classList.contains('cx-work-out'), 'folded while the line is closed');
  assert.ok(!shown(run));
  fire(work, 'click');
  assert.ok(!line.classList.contains('cx-work-out'), 'shown once it is open');
  assert.ok(shown(run));
  assert.equal(work.nextElementSibling, line, 'in their place');
});

/* ---------- the agent map's cards ---------- */

test("a card of the agent map opens what holds the call it names folded, before the map's own click takes the log to it", () => {
  const listeners = [];
  global.document = { addEventListener: (type, fn, capture) => listeners.push({ type, fn, capture }), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
  try {
    const u = user();
    const look = toolRow(read('a.txt', { id: 'r1' }));
    const run = toolRow(cmd('sleep 120', { id: 'c1' }));
    const r = reply();
    const end = figures('f1', 't1', 'endTurn', 6000);
    const { p } = page([u, look, run, r, end], () => ({ status: 'idle' }));
    p.paintTimeline();
    assert.ok(!shown(run), 'folded under the turn');
    const click = listeners.find((l) => l.type === 'click' && l.capture === true);
    assert.ok(click, 'a click is caught before it reaches the map');
    const card = { dataset: { item: 'c1' } };
    click.fn({ target: { closest: (sel) => (/#background \.map-card\[data-item\]/.test(sel) ? card : null) } });
    assert.ok(shown(run), 'the call is in sight');
    assert.ok(shown(look), 'with its group');
    click.fn({ target: { closest: () => null } });
    assert.equal(p.reveal('c1'), false, 'nothing more to open');
    assert.equal(p.reveal('nope'), false);
  } finally {
    delete global.document;
  }
});

test('a call whose row is split into parts is shown by its parts', () => {
  const u = user();
  const two = { kind: 'tool', id: 'c2', turn: 't1', name: 'shell', at: 1000, state: 'done',
    input: JSON.stringify({ command: 'cat a.txt && cat b.txt', commandActions: [{ type: 'read', command: 'cat a.txt', name: 'a.txt', path: 'a.txt' }, { type: 'read', command: 'cat b.txt', name: 'b.txt', path: 'b.txt' }] }) };
  const run = toolRow(two);
  const r = reply();
  const end = figures('f1', 't1', 'endTurn', 6000);
  const { p, log } = page([u, run, r, end], () => ({ status: 'idle' }));
  p.paintTimeline();
  const hidden = () => allIn(log, /\btool\b/).filter((x) => x.classList.contains('cx-work-out')).length;
  assert.ok(hidden() > 0, 'folded');
  assert.equal(p.reveal('c2'), true);
  assert.equal(hidden(), 0, 'every part in sight');
});
