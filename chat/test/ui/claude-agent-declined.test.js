// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A subagent's call row on a Claude Code page (media/claude-running-rows.js) once the call itself ended in a word of
 * its own row: one the user declined says Declined and nothing else at its right, not Declined and Failed (or
 * Stopped) side by side, and shows neither a box of a subagent that never ran when it is opened nor the icon of its
 * transcript; one stopped says only the row's own word and keeps its icon. One that failed of itself keeps its Failed. chat.js gives the row's word (P.outcomeOf) to the row.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CR = require('../../media/claude-running-rows.js');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CSS = fs.readFileSync(path.join(MEDIA, 'claude-running-rows.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const SHEET = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');

/* Just enough of a document for paintAgent(): elements with classes, attributes, children in order and siblings. */
function fakeDoc() {
  const doc = {};
  const make = (tag) => ({
    tagName: tag.toUpperCase(), ownerDocument: doc, attrs: new Map(), childNodes: [], parentNode: null, hidden: false, title: '', _text: '', classes: new Set(),
    get className() { return [...this.classes].join(' '); },
    set className(v) { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); },
    get classList() {
      const n = this;
      return { add: (...c) => c.forEach((x) => n.classes.add(x)), remove: (...c) => c.forEach((x) => n.classes.delete(x)), contains: (c) => n.classes.has(c),
        toggle: (c, on) => { const v = on === undefined ? !n.classes.has(c) : !!on; if (v) n.classes.add(c); else n.classes.delete(c); return v; } };
    },
    get textContent() { return this.childNodes.length ? this.childNodes.map((c) => c.textContent).join('') : this._text; },
    set textContent(v) { this.childNodes = []; this._text = String(v); },
    get previousSibling() { const p = this.parentNode; if (!p) return null; const i = p.childNodes.indexOf(this); return i > 0 ? p.childNodes[i - 1] : null; },
    setAttribute(k, v) { this.attrs.set(k, String(v)); },
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
    removeAttribute(k) { this.attrs.delete(k); },
    addEventListener() {},
    append(...kids) { for (const k of kids) { if (k.parentNode) k.parentNode.childNodes.splice(k.parentNode.childNodes.indexOf(k), 1); k.parentNode = this; this.childNodes.push(k); } },
    after(k) { const p = this.parentNode; if (k.parentNode) k.parentNode.childNodes.splice(k.parentNode.childNodes.indexOf(k), 1); k.parentNode = p; p.childNodes.splice(p.childNodes.indexOf(this) + 1, 0, k); },
  });
  doc.createElement = make;
  doc.createElementNS = (ns, tag) => make(tag);
  return doc;
}

/* A subagent call's row as chat.js makes it: its head with its name, title and the word of how the call ended. */
function row(word) {
  const doc = fakeDoc();
  const el = doc.createElement('div');
  const head = doc.createElement('div');
  const name = doc.createElement('span');
  const summary = doc.createElement('span');
  const state = doc.createElement('span');
  state.textContent = word;
  head.append(name, summary, state);
  el.append(head);
  return { el, head, name, summary, state };
}
/* The words at the right of the row's head: its own, then those paintAgent() adds where they show. */
const words = (r) => r.head.childNodes.slice(2).filter((n) => !n.hidden && n.textContent).map((n) => n.textContent);
const child = (status) => ({ childId: 'toolu_1', title: 'Check the other readers', status, since: 1000, ended: 5000 });

test('the row of a call the user declined says Declined alone, and opens no subagent box', () => {
  const r = row('Declined');
  CR.paintAgent(r, { name: 'Agent', state: 'error', summary: 'Check the other readers', child: child('stopped') }, { said: 'Declined', show: () => {} });
  assert.deepEqual(words(r), ['Declined']);
  assert.ok(r.el.classList.contains('agent-declined'));
  assert.ok(r.head.childNodes.find((n) => n.className === 'agent-report').hidden, 'nor the icon of a transcript it does not have');
  assert.equal(CR.agentEnd(child('failed'), false, false, 'Declined'), null, 'nor Failed, from an engine that still says the subagent failed');
});

test('the row of a call stopped says its own word alone, and keeps its subagent box', () => {
  for (const said of ['Interrupted', 'Stopped']) {
    const r = row(said);
    CR.paintAgent(r, { name: 'Agent', state: 'error', summary: 'Count them', child: child('stopped') }, { said, show: () => {} });
    assert.deepEqual(words(r), [said]);
    assert.ok(!r.el.classList.contains('agent-declined'));
    assert.ok(!r.head.childNodes.find((n) => n.className === 'agent-report').hidden, 'its icon still opens its details');
    assert.ok(r.el.classList.contains('agent-said'), 'its icon after the row\'s word');
  }
});

test('the row of a call that failed of itself keeps its Failed, and a row that ends well its time', () => {
  const r = row('');
  CR.paintAgent(r, { name: 'Agent', state: 'error', summary: 'Check the other readers', child: child('failed') }, {});
  assert.deepEqual(words(r), ['Failed']);
  CR.paintAgent(r, { name: 'Agent', state: 'done', summary: 'Check the other readers', child: child('done') }, { said: '' });
  assert.deepEqual(words(r), ['4s']);
  assert.ok(!r.el.classList.contains('agent-declined') && !r.el.classList.contains('agent-said'), 'a row painted again loses the marks');
});

test('the declined row hides its subagent box, and chat.js gives the row its own word', () => {
  assert.match(CSS, /body\[data-agent="Claude Code"\] \.tool\.agent-row\.agent-declined > \.child \{\n\s*display: none;\n\}/);
  assert.match(CSS, /body\[data-agent="Claude Code"\] \.tool\.agent-row\.agent-said > \.tool-head > \.agent-report \{\n\s*order: 5;\n\}/,
    'where the row says how its call ended, its icon comes after that word, which chat.css orders at the head\'s right');
  assert.match(PAGE, /said: blocked \? '' : \(P\.outcomeOf\(AGENT, item\) \|\| \{\}\)\.label \|\| '',/);
  assert.match(SHEET, /body \.tool-head \.tool-state \{\n\s*order: 5;\n\s*margin-left: auto;\n\}/, 'a row\'s word is at the head\'s right, ordered 5');
});
