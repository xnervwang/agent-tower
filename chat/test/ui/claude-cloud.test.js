// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The card of a SendToProject request on a Claude Code page (media/claude-cloud.js): the question, the message and the
 * origin line it shows for the inputs Claude Code's panel reads, the card left as for any call for every other input,
 * when the message counts as read to its end and that the answer says so, the call's row name, and how chat.js joins
 * the part. The projects, messages and addresses are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const K = require('../../media/claude-cloud.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-cloud.css'), 'utf8');

const NEW_PROJECT = { message_from: 'drafted', proposal: { summary: 'Line one\nLine two' }, project_name: 'Garden notes', attach_git_remote: true, detected_origin: 'example-org/garden' };
const OLD_PROJECT = { message_from: 'typed', proposal: { summary: 'Please pick this up' }, project_name: 'Kettle', project_id: 'proj_0a1b2c3d' };
const reqOf = (input, tool = 'SendToProject') => ({ kind: 'other', tool, summary: tool, detail: JSON.stringify(input) });

/* ---------- a document just large enough for the part ---------- */

function makeWindow() {
  const listeners = {};
  const on = (o) => {
    o.addEventListener = (type, fn) => { (o._l[type] = o._l[type] || []).push(fn); };
    o.removeEventListener = (type, fn) => { o._l[type] = (o._l[type] || []).filter((f) => f !== fn); };
    o.fire = (type) => { for (const fn of (o._l[type] || []).slice()) fn({ type }); };
    return o;
  };
  const observers = [];
  class IO { constructor(fn) { this.fn = fn; this.on = true; observers.push(this); } observe() {} disconnect() { this.on = false; } }
  const win = on({ _l: listeners, innerHeight: 800, IntersectionObserver: IO });
  const doc = on({ _l: {}, visibilityState: 'visible' });
  class Node {
    constructor(tag) {
      Object.assign(this, { tagName: tag.toUpperCase(), childNodes: [], parentNode: null, attrs: {}, className: '', hidden: false, _text: '', _l: {},
        tabIndex: -1, clientHeight: 0, scrollHeight: 0, scrollTop: 0, rect: { top: 100, bottom: 200 } });
      on(this);
    }
    get textContent() { return this._text + this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this._text = String(v); }
    append(...nodes) { for (const n of nodes) { n.parentNode = this; this.childNodes.push(n); } }
    after(n) { const p = this.parentNode; n.parentNode = p; p.childNodes.splice(p.childNodes.indexOf(this) + 1, 0, n); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getBoundingClientRect() { return this.rect; }
  }
  const el = (tag, cls, text) => { const e = new Node(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  return { win, doc, el, observers };
}

/* A permission card's elements as chat.js makes them: its heading inside the card. */
function cardOf(el, input, decision = null) {
  const card = el('div', 'permission');
  const heading = el('div', 'perm-title');
  const what = el('div', 'perm-what');
  card.append(heading, what);
  return { el: card, heading, item: { kind: 'permission', requestId: 'perm_1', decision, request: reqOf(input) } };
}
const linesOf = () => ({ label: 'Allow', tool: 'SendToProject?', summary: '', what: '', mono: false, desc: '', detail: '{}' });

/* ---------- reading the request ---------- */

test('a SendToProject request asks as Claude Code\'s panel asks, with the message and the folder\'s origin for a project made here', () => {
  const made = K.projectAsk(reqOf(NEW_PROJECT));
  assert.equal(made.question, 'Create the Claude Project “Garden notes” and send this message?');
  assert.equal(made.words, 'Line one\nLine two');
  assert.equal(made.creates, true);
  assert.equal(made.originLine, 'This folder’s GitHub origin, example-org/garden, is added as the project’s repository, so its threads start from what’s on GitHub.');
  const there = K.projectAsk(reqOf(OLD_PROJECT));
  assert.equal(there.question, 'Send this message to the Claude Project “Kettle”?');
  assert.equal(there.creates, false);
  assert.equal(there.originLine, '');
  assert.equal(there.from, 'typed');
});

test('the folder\'s origin is named only for a project made here that takes it', () => {
  assert.equal(K.projectAsk(reqOf({ ...NEW_PROJECT, attach_git_remote: false })).originLine, '');
  assert.equal(K.projectAsk(reqOf({ ...NEW_PROJECT, detected_origin: '' })).originLine, '');
  assert.equal(K.projectAsk(reqOf({ ...NEW_PROJECT, project_id: 'proj_1' })).originLine, '');
});

test('any other input, call or detail leaves the card as it is drawn for any call', () => {
  const bad = [
    { ...NEW_PROJECT, message_from: 'pasted' },
    { ...NEW_PROJECT, proposal: { summary: 'x', instructions: 'y' } },
    { ...NEW_PROJECT, proposal: { summary: '   ' } },
    { ...NEW_PROJECT, proposal: 'text' },
    { ...NEW_PROJECT, project_name: 7 },
  ];
  for (const input of bad) assert.equal(K.projectAsk(reqOf(input)), null, JSON.stringify(input));
  assert.equal(K.projectAsk(reqOf(NEW_PROJECT, 'SendUserFile')), null);
  assert.equal(K.projectAsk({ tool: 'SendToProject', detail: '{not json' }), null);
  assert.equal(K.projectAsk({ tool: 'SendToProject' }), null);
  assert.equal(K.projectAsk(null), null);
});

test('the message counts as read once the box is in view, the page is visible and the box is scrolled to its end', () => {
  const end = { visible: true, ratio: 1, top: 10, bottom: 300, viewHeight: 800, clientHeight: 120, scrollHeight: 400, scrollTop: 280 };
  assert.equal(K.seenToEnd(end), true);
  assert.equal(K.seenToEnd({ ...end, scrollTop: 270 }), false);
  assert.equal(K.seenToEnd({ ...end, visible: false }), false);
  assert.equal(K.seenToEnd({ ...end, ratio: 0.5 }), false);
  assert.equal(K.seenToEnd({ ...end, bottom: 900 }), false);
  assert.equal(K.seenToEnd({ ...end, top: -40 }), false);
  assert.equal(K.seenToEnd({ ...end, clientHeight: 0, scrollHeight: 0, scrollTop: 0 }), false);
  assert.equal(K.seenToEnd({ ...end, clientHeight: 60, scrollHeight: 60, scrollTop: 0 }), true);
});

test('the call\'s row is named Send to project, and no other call\'s', () => {
  assert.deepEqual(K.ownRow({ name: 'SendToProject' }), { name: 'Send to project', summary: '' });
  assert.equal(K.ownRow({ name: 'Bash' }), null);
});

/* ---------- the card ---------- */

test('an open card shows the question, the message under its heading and the note until the message is read to its end', () => {
  const w = makeWindow();
  const cloud = K.create({ el: w.el, doc: w.doc, win: w.win });
  const entry = cardOf(w.el, NEW_PROJECT);
  const lines = linesOf();
  assert.equal(cloud.paint(entry, entry.item.request, false, lines), true);
  assert.equal(lines.label, 'Create the Claude Project “Garden notes” and send this message?');
  assert.equal(lines.tool, '');
  assert.equal(lines.detail, '');
  assert.equal(entry.el.childNodes[1], entry.project, 'the message comes right under the heading');
  assert.equal(entry.projectMessage.tagName, 'BLOCKQUOTE');
  assert.equal(entry.projectMessage.attrs['aria-label'], 'Message');
  assert.equal(entry.projectMessage.textContent, 'Line one\nLine two');
  assert.equal(entry.projectOrigin.hidden, false);

  /* Taller than its box and not scrolled: not read yet. */
  Object.assign(entry.projectMessage, { clientHeight: 100, scrollHeight: 300, scrollTop: 0, rect: { top: 100, bottom: 200 } });
  entry.projectMessage.fire('scroll');
  assert.equal(entry.projectNote.textContent, K.READ_NOTE);
  assert.equal(entry.projectNote.hidden, false);
  assert.equal(entry.projectMessage.tabIndex, 0, 'a message that scrolls takes the focus, so the keyboard can scroll it');
  assert.equal(cloud.readToEnd(entry), false);

  /* Scrolled to its end. */
  entry.projectMessage.scrollTop = 200;
  entry.projectMessage.fire('scroll');
  assert.equal(entry.projectNote.hidden, true);
  assert.equal(cloud.readToEnd(entry), true);
  assert.equal(entry.projectWatch, null, 'nothing is watched once it is read');

  /* Painted again with the same message: it stays read. */
  cloud.paint(entry, entry.item.request, false, linesOf());
  assert.equal(cloud.readToEnd(entry), true);
});

test('a hidden page, or a box only partly in view, does not count as read', () => {
  const w = makeWindow();
  const cloud = K.create({ el: w.el, doc: w.doc, win: w.win });
  const entry = cardOf(w.el, OLD_PROJECT);
  w.doc.visibilityState = 'hidden';
  cloud.paint(entry, entry.item.request, false, linesOf());
  Object.assign(entry.projectMessage, { clientHeight: 80, scrollHeight: 80, scrollTop: 0 });
  w.doc.fire('visibilitychange');
  assert.equal(cloud.readToEnd(entry), false);
  w.doc.visibilityState = 'visible';
  const io = w.observers[w.observers.length - 1];
  io.fn([{ intersectionRatio: 0.5 }]);
  assert.equal(cloud.readToEnd(entry), false);
  io.fn([{ intersectionRatio: 1 }]);
  assert.equal(cloud.readToEnd(entry), true);
  assert.equal(io.on, false, 'the observer is let go once it is read');
});

test('an answered card keeps the row\'s name and hides the message; another call\'s card is left as it is', () => {
  const w = makeWindow();
  const cloud = K.create({ el: w.el, doc: w.doc, win: w.win });
  const entry = cardOf(w.el, NEW_PROJECT);
  cloud.paint(entry, entry.item.request, false, linesOf());
  entry.item.decision = 'deny';
  const lines = { label: 'Permission', tool: 'SendToProject', summary: 'SendToProject' };
  assert.equal(cloud.paint(entry, entry.item.request, true, lines), true);
  assert.equal(lines.tool, 'Send to project');
  assert.equal(lines.label, 'Permission');
  assert.equal(entry.project.hidden, true);
  assert.equal(cloud.readToEnd(entry), false, 'an answered card is not answered again');

  const other = cardOf(w.el, NEW_PROJECT);
  other.item.request = reqOf({ command: 'ls' }, 'Bash');
  const plain = linesOf();
  assert.equal(cloud.paint(other, other.item.request, false, plain), false);
  assert.deepEqual(plain, linesOf());
  assert.equal(other.project, undefined);
});

test('a changed message is read again from its start', () => {
  const w = makeWindow();
  const cloud = K.create({ el: w.el, doc: w.doc, win: w.win });
  const entry = cardOf(w.el, OLD_PROJECT);
  cloud.paint(entry, entry.item.request, false, linesOf());
  Object.assign(entry.projectMessage, { clientHeight: 50, scrollHeight: 50, scrollTop: 0 });
  entry.projectMessage.fire('scroll');
  assert.equal(cloud.readToEnd(entry), true);
  entry.item.request = reqOf({ ...OLD_PROJECT, proposal: { summary: 'Another message' } });
  Object.assign(entry.projectMessage, { clientHeight: 50, scrollHeight: 200, scrollTop: 0 });
  cloud.paint(entry, entry.item.request, false, linesOf());
  assert.equal(entry.projectMessage.textContent, 'Another message');
  assert.equal(cloud.readToEnd(entry), false);
  assert.equal(entry.projectNote.hidden, false);
});

/* ---------- how chat.js joins it ---------- */

test('chat.js makes the part for a Claude Code page and uses it as it paints a request, names a row and answers', () => {
  assert.match(PAGE, /const CLOUD = AGENT === 'Claude Code' && window\.ClaudeCloud \? window\.ClaudeCloud\.create\(\{ el, doc: document, win: window \}\) : null;/);
  assert.match(PAGE, /if \(CLOUD\) CLOUD\.paint\(entry, req, decided, lines\);\n\s+entry\.heading\.replaceChildren\(/);
  assert.match(PAGE, /const cloud = CLOUD \? CLOUD\.ownRow\(item\) : null;\n\s*if \(cloud\) return cloud;/);
  assert.match(PAGE, /const read = decision !== 'deny' && !!CLOUD && CLOUD\.readToEnd\(entry\);/);
  assert.match(PAGE, /\.\.\.\(read \? \{ readToEnd: true \} : \{\}\),\n\s+\.\.\.\(esc \? \{ byEscape: true \} : \{\}\) \}\);/);
  assert.match(CSS, /\.cc-project-message \{[^}]*max-height: 40vh;/);
});

test("the part chat.js makes names a call's row as the module does, for every call a Claude Code page draws", () => {
  /* chat.js names each call's row through the part it created (CLOUD.ownRow), so the part must carry ownRow: without
     it every call of a Claude Code page fails to draw. */
  const part = K.create({ el: () => ({}) });
  assert.equal(typeof part.ownRow, 'function');
  assert.deepEqual(part.ownRow({ name: 'SendToProject' }), { name: K.ROW_NAME, summary: '' });
  for (const name of ['Bash', 'Read', 'Agent', 'Edit']) assert.equal(part.ownRow({ name }), null, name);
  assert.match(PAGE, /CLOUD \? CLOUD\.ownRow\(item\) : null/);
});
