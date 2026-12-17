// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex sub-agent the log knows no spawning call for (one Codex reports only by its activity, such as one that
 * answers without running anything) is drawn as the shared Agent row, as one under its call is: the time line over
 * it, Agent and the sub-agent's name, its state at the row's end and the button that opens its conversation on the
 * row; clicking the row opens the box, which for one that ended says its start and end times and how it ended. A
 * message sent to or from a sub-agent keeps its box of its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const CT = require('../../media/codex-timeline.js');

function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, title: '', _text: '', tabIndex: -1,
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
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
  let stopped = false;
  const ev = { type, target: node, stopPropagation() { stopped = true; }, preventDefault() {}, ...extra };
  for (const fn of node.listeners[type] || []) fn(ev);
  return stopped;
};
const page = (entries) => {
  const posted = [];
  const log = el('div', 'log');
  log.root = true;
  for (const e of entries()) log.append(e.el);
  const p = CT.create({ el, icon, entries, head: () => null, now: () => 5000, api: { postMessage: (m) => posted.push(m) } });
  return { p, posted, log };
};
/* A sub-agent's box as chat.js childBox() builds one, filled as fillChild() fills a box of its own. */
function ownRow(child) {
  const c = { box: el('div', 'child'), ended: false };
  c.head = el('div', 'child-head');
  c.title = el('span', 'child-title');
  c.state = el('span', 'child-state');
  c.head.append(el('span', 'child-label', 'Subagent'), c.title, c.state);
  c.last = el('div', 'child-last');
  c.time = el('div', 'child-time');
  c.end = el('div', 'child-end');
  c.endState = el('span', 'child-end-state');
  c.end.append(c.endState);
  c.details = el('details', 'child-steps');
  c.sum = el('summary');
  c.details.append(c.sum);
  c.list = el('div', 'child-list');
  c.box.append(c.head, c.last, c.details, c.list);
  const words = { running: 'Running…', done: 'Finished', failed: 'Failed', stopped: 'Stopped' };
  c.title.textContent = child.title || 'Subagent';
  c.state.textContent = words[child.status] || '';
  c.endState.textContent = words[child.status] || '';
  c.time.textContent = child.since ? `04:52:54${child.ended ? '→04:52:55' : ''}` : '';
  c.sum.textContent = 'Its steps (0)';
  c.details.hidden = true;
  const row = { el: el('div', `tool subagent tl state-${child.status === 'running' ? 'running' : 'done'}`), childC: c, item: { kind: 'subagent', id: 's1', ...child } };
  row.el.append(c.box);
  return row;
}

test("a sub-agent with no spawning call and no steps is the shared Agent row, not a box of its own", () => {
  const child = { kind: 'subagent', id: 's1', childId: 'th-9', title: 'Subx f9bx', status: 'done', said: 'done', since: 1000, ended: 2000, entries: [] };
  const row = ownRow(child);
  const { p, posted } = page(() => [row]);
  p.paintItem(row, child);
  const head = row.el.children.find((n) => /\btool-head\b/.test(n.className));
  assert.ok(head, 'the row has the shared head');
  assert.equal(findIn(head, /\btool-name\b/).textContent, 'Agent');
  assert.equal(findIn(head, /\btool-summary\b/).textContent, 'Subx f9bx');
  assert.equal(findIn(head, /\btool-state\b/).textContent, 'Finished');
  const meta = row.el.children.find((n) => /\bmeta\b/.test(n.className));
  assert.ok(meta && row.el.children.indexOf(meta) < row.el.children.indexOf(head), 'a time line over the row');
  assert.equal(meta.textContent, '04:52:54→04:52:55');
  assert.ok(!row.el.textContent.includes('Subagent'), 'no Subagent: label on the row');
  const b = findIn(head, /\bcx-child-open\b/);
  assert.ok(b, 'the button that opens its conversation is on the row');
  assert.equal(b.title, 'Open Subx f9bx in a tab');
  fire(b, 'click');
  assert.deepEqual(posted.at(-1), { type: 'openConversation', sourceId: 'codex', sessionId: 'th-9' });
  assert.equal(row.childC.box.hidden, true, 'the box is closed until the row is clicked');
  assert.equal(head.getAttribute('aria-expanded'), 'false');
  fire(head, 'click');
  assert.equal(row.childC.box.hidden, false, 'clicking the row opens it');
  assert.equal(head.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(row.childC.box.children.slice(0, 2), [row.childC.time, row.childC.end], 'its start and end times, then how it ended');
  assert.ok(!row.childC.box.children.includes(row.childC.head), 'no title line in the box');
  assert.ok(row.childC.box.classList.contains('ended'));
  p.paintItem(row, child);
  assert.equal(row.childC.box.hidden, false, 'it stays open when drawn again');
  assert.equal(row.el.children.filter((n) => /\btool-head\b/.test(n.className)).length, 1, 'one head');
  fire(head, 'click');
  assert.equal(row.childC.box.hidden, true, 'clicking again closes it');
});

test("a message sent to a sub-agent keeps its box of its own", () => {
  const msg = { kind: 'subagent', id: 's2', childId: 'th-9', title: 'Subx f9bx', said: 'message', status: 'running' };
  const row = ownRow(msg);
  const { p } = page(() => [row]);
  p.paintItem(row, msg);
  assert.ok(!row.el.children.some((n) => /\btool-head\b/.test(n.className)), 'no Agent row');
  assert.equal(row.childC.state.textContent, 'Sent message to Subx f9bx');
});
