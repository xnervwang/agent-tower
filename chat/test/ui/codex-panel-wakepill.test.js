// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the badge of a message a scheduled wake-up sent, on a Codex conversation's page (media/codex-messages.js
 * userEntry): it heads the message on a line of its own and the time starts the line under it, as the Claude Code
 * panel heads a scheduled prompt, and it stays so when the page draws the message again or only the badge's language
 * changes. The page's time floats at the start of the words (chat.css .msg.user .meta), and a block that comes after a
 * float is laid out as if the float were not there, so a badge that came after the time would be drawn over it: what
 * is drawn top to bottom is the order of the box's parts.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const M = require('../../media/codex-messages.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const SHARED = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-messages.css'), 'utf8');
/* The declarations of the rule with exactly `selector` in `css`, '' for none. */
const rule = (css, selector) => {
  const at = css.indexOf(`\n${selector} {`);
  return at < 0 ? '' : css.slice(at, css.indexOf('}', at));
};

/* Just enough of the DOM: elements and text nodes, in order, with the moves the page makes. */
class Node {
  constructor(tag, text = '') {
    this.tagName = String(tag).toUpperCase();
    this.nodeType = tag === '#text' ? 3 : 1;
    this.childNodes = [];
    this.parentNode = null;
    this.className = '';
    this.attrs = {};
    this.own = String(text);
  }
  get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
  get firstChild() { return this.childNodes[0] || null; }
  get parentElement() { return this.parentNode; }
  get nextSibling() { const p = this.parentNode; return p ? p.childNodes[p.childNodes.indexOf(this) + 1] || null : null; }
  get nextElementSibling() {
    for (let n = this.nextSibling; n; n = n.nextSibling) if (n.nodeType === 1) return n;
    return null;
  }
  get textContent() { return this.own + this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(t) { this.replaceChildren(); this.own = String(t); }
  get classList() {
    const self = this;
    const list = () => self.className.split(/\s+/).filter(Boolean);
    return {
      contains: (c) => list().includes(c),
      toggle: (c, on) => { const want = on === undefined ? !list().includes(c) : !!on; self.className = (want ? [...new Set([...list(), c])] : list().filter((x) => x !== c)).join(' '); return want; },
    };
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
  remove() { if (this.parentNode) { const s = this.parentNode.childNodes; s.splice(s.indexOf(this), 1); this.parentNode = null; } }
  insert(at, nodes) {
    for (const n of nodes) n.remove();
    for (const n of nodes) n.parentNode = this;
    this.childNodes.splice(at, 0, ...nodes);
  }
  append(...nodes) { for (const n of nodes) { n.remove(); this.insert(this.childNodes.length, [n]); } }
  prepend(...nodes) { this.insert(0, nodes); }
  before(...nodes) { const p = this.parentNode; for (const n of nodes) n.remove(); p.insert(p.childNodes.indexOf(this), nodes); }
  after(...nodes) { const p = this.parentNode; for (const n of nodes) n.remove(); p.insert(p.childNodes.indexOf(this) + 1, nodes); }
  replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this.own = ''; this.append(...nodes); }
}
const el = (tag, cls, text) => { const n = new Node(tag, text == null ? '' : text); if (cls) n.className = cls; return n; };
const icon = (name) => el('i', `codicon codicon-${name}`);
const words = (t) => new Node('#text', t);

/* A message of yours as media/chat.js create() builds it: the box, what went with it, then the fold, whose clip holds
   the time row and the words. */
function userEntry() {
  const entry = { item: null };
  entry.el = el('div', 'msg user');
  entry.meta = el('div', 'meta');
  entry.time = el('span', 'time');
  entry.meta.append(entry.time);
  entry.box = el('div', 'user-box');
  entry.body = el('div', 'bubble');
  entry.att = el('div', 'user-att');
  entry.clip = el('div', 'fold-clip');
  entry.clip.append(entry.meta, entry.body);
  const fold = el('div', 'fold');
  fold.append(entry.clip, el('button', 'fold-more', 'Show more'));
  entry.box.append(entry.att, fold, el('button', 'fold-less', 'Show less'));
  entry.el.append(entry.box, el('div', 'user-actions'));
  return entry;
}
/* What media/chat.js paintWakeup does on a Codex page: the badge first in the words, in the display language. */
function paintWakeup(entry, item, label = 'Scheduled wake-up') {
  if (!item.wakeup) {
    if (entry.wake) { entry.wake.remove(); entry.wake = null; }
    return;
  }
  if (!entry.wake) entry.wake = el('span', 'wake-badge');
  if (entry.wake.textContent !== label) entry.wake.textContent = label;
  if (entry.body.firstChild !== entry.wake) entry.body.prepend(entry.wake);
}
/* media/chat.js filling a user row: the time, the words drawn anew, the badge, then the Codex page's own part. */
function fill(cm, entry, item, at = '02:07:14') {
  entry.item = item;
  entry.time.textContent = at;
  entry.body.replaceChildren(words(item.text));
  paintWakeup(entry, item);
  cm.userEntry(entry);
}
/* The parts of the box top to bottom: the badge, the time and the words, in the order the page draws them. */
function drawn(entry) {
  const out = [];
  const walk = (n) => {
    if (n === entry.wake) { out.push('badge'); return; }
    if (n === entry.time) { out.push('time'); return; }
    if (n.nodeType === 3) { if (n.textContent) out.push('words'); return; }
    for (const c of n.childNodes) walk(c);
  };
  walk(entry.clip);
  return out;
}

test("on a Codex page a wake-up's badge heads the message on a line of its own, with its time at the start of the line under it", () => {
  const cm = M.create({ el, icon });
  const entry = userEntry();
  fill(cm, entry, { kind: 'user', wakeup: true, text: 'Reply with exactly: WOKE-X2.' });
  assert.deepEqual(drawn(entry), ['badge', 'time', 'words'], 'the badge above the time, not drawn over it');
  assert.equal(entry.wake.nextSibling, entry.meta, 'nothing else on the badge\'s line: the time starts the next one');
  assert.equal(entry.meta.nextSibling.textContent, 'Reply with exactly: WOKE-X2.', 'and the words follow the time on that line');
});

test("the badge and the time keep their lines when the message is drawn again or only the badge's language changes", () => {
  const cm = M.create({ el, icon });
  const entry = userEntry();
  const item = { kind: 'user', wakeup: true, text: 'Reply with exactly: WOKE-X2.' };
  fill(cm, entry, item);
  fill(cm, entry, item);
  assert.deepEqual(drawn(entry), ['badge', 'time', 'words'], 'drawn again');
  paintWakeup(entry, item, '定时唤醒');
  assert.deepEqual(drawn(entry), ['badge', 'time', 'words'], 'the page repaints the badge alone when its language changes');
  assert.equal(entry.wake.textContent, '定时唤醒');
});

test('a message with no wake-up keeps its time at the start of its words, also one that was drawn as a wake-up before', () => {
  const cm = M.create({ el, icon });
  const plain = userEntry();
  fill(cm, plain, { kind: 'user', text: 'Hello' });
  assert.equal(plain.clip.firstChild, plain.meta);
  assert.deepEqual(drawn(plain), ['time', 'words']);
  const was = userEntry();
  fill(cm, was, { kind: 'user', wakeup: true, text: 'Reply' });
  fill(cm, was, { kind: 'user', text: 'Reply' });
  assert.equal(was.clip.firstChild, was.meta, 'the time back where every message has it');
  assert.deepEqual(drawn(was), ['time', 'words']);
});

test("a supervisor's message and another conversation's keep their time where the page puts it", () => {
  const cm = M.create({ el, icon });
  const sup = userEntry();
  fill(cm, sup, { kind: 'user', text: 'Do it', supervisor: { title: 'S' } });
  assert.equal(sup.clip.firstChild, sup.meta);
  const peer = userEntry();
  peer.box.before(peer.meta);
  fill(cm, peer, { kind: 'user', text: 'Hi', sender: { title: 'P' } });
  assert.equal(peer.meta.parentNode, peer.el, "the sender's line stays over the box, where media/chat.js paintSender put it");
});

test("the page fills the Codex page's part after the badge, the time floats, and the badge is a block of its own", () => {
  assert.match(PAGE, /paintWakeup\(entry, item\);\n\s*paintLineMsg\(entry, item\);\n\s*paintReview\(entry, item\);\n\s*paintSentGoal\(entry, item\);\n\s*if \(CM\) CM\.userEntry\(entry\);/,
    'userEntry runs after paintWakeup on each fill');
  assert.match(PAGE, /if \(AGENT === 'Codex'\) \{\n\s*if \(entry\.body\.firstChild !== entry\.wake\) entry\.body\.prepend\(entry\.wake\);/,
    'the badge is the first thing in the words on a Codex page');
  assert.match(rule(SHARED, '.msg.user .meta'), /float: left;/, 'the time floats at the start of the words');
  const badge = rule(CSS, 'body[data-agent="Codex"] .msg.user .bubble > .wake-badge');
  for (const d of ['display: block;', 'width: fit-content;', 'margin: 1px 0 8px;']) assert.ok(badge.includes(d), d);
});
