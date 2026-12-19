// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a subagent's call on a Claude Code page (media/claude-running-rows.js) when the call itself ended with a
 * word that chat.js takes from P.outcomeOf. A declined call's row says Declined and nothing else at its right, not
 * Declined beside Failed or Stopped; opened, it shows no box for the subagent, which never ran, and no transcript icon.
 * A call whose subagent failed on its own says Failed.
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

/* A subagent call's row as chat.js makes it: its head with the name, the title and the state word. */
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
/* The words shown at the right of the row's head. */
const words = (r) => r.head.childNodes.slice(2).filter((n) => !n.hidden && n.textContent).map((n) => n.textContent);
const child = (status) => ({ childId: 'toolu_1', title: 'Check the other readers', status, since: 1000, ended: 5000 });

test('the row of a call the user declined says Declined alone, and opens no subagent box', () => {
  const r = row('Declined');
  CR.paintAgent(r, { name: 'Agent', state: 'error', summary: 'Check the other readers', child: child('stopped') }, { said: 'Declined', show: () => {} });
  assert.deepEqual(words(r), ['Declined']);
  assert.ok(r.el.classList.contains('agent-declined'));
  assert.ok(r.head.childNodes.find((n) => n.className === 'agent-report').hidden, 'and no transcript icon');
  assert.equal(CR.agentEnd(child('failed'), false, false, 'Declined'), null, 'and no Failed, though the engine says the subagent failed');
});

test('an interrupted or stopped call\'s row says only Interrupted or Stopped, and keeps its subagent box', () => {
  for (const said of ['Interrupted', 'Stopped']) {
    const r = row(said);
    CR.paintAgent(r, { name: 'Agent', state: 'error', summary: 'Count them', child: child('stopped') }, { said, show: () => {} });
    assert.deepEqual(words(r), [said]);
    assert.ok(!r.el.classList.contains('agent-declined'));
    assert.ok(!r.head.childNodes.find((n) => n.className === 'agent-report').hidden, 'the transcript icon stays visible');
    assert.ok(r.el.classList.contains('agent-said'), 'its icon after the row\'s word');
  }
});

test('a call whose subagent failed says Failed, and one that went through shows how long it ran', () => {
  const r = row('');
  CR.paintAgent(r, { name: 'Agent', state: 'error', summary: 'Check the other readers', child: child('failed') }, {});
  assert.deepEqual(words(r), ['Failed']);
  CR.paintAgent(r, { name: 'Agent', state: 'done', summary: 'Check the other readers', child: child('done') }, { said: '' });
  assert.deepEqual(words(r), ['4s']);
  assert.ok(!r.el.classList.contains('agent-declined') && !r.el.classList.contains('agent-said'), 'painting the row again takes both marks off');
});

test('the sheet hides a declined row\'s subagent box, and chat.js passes the row its state word', () => {
  assert.match(CSS, /body\[data-agent="Claude Code"\] \.tool\.agent-row\.agent-declined > \.child \{\n\s*display: none;\n\}/);
  assert.match(CSS, /body\[data-agent="Claude Code"\] \.tool\.agent-row\.agent-said > \.tool-head > \.agent-report \{\n\s*order: 5;\n\}/,
    'the icon comes after the state word, which chat.css puts at the head\'s right');
  assert.ok(PAGE.includes("const ended = blocked ? null : P.outcomeOf(AGENT, item);"));
  assert.ok(PAGE.includes("said: ended ? (CEW ? CEW.declinedWord(item, ended.label) : ended.label) || '' : '',"), 'the state word the row shows for how the call ended');
  assert.ok(PAGE.includes('ended: !!ended,'), 'and whether the call ended that way, with or without a word');
  assert.match(SHEET, /body \.tool-head \.tool-state \{\n\s*order: 5;\n\s*margin-left: auto;\n\}/, 'a row\'s state word sits at the head\'s right, with order 5');
});
