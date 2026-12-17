// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long paste into a Codex page's message box, as Codex's own panel takes it: at 5000 characters or more it leaves the
 * box empty and becomes a card over the box with its first words and Show in text field (media/codex-messages.js,
 * media/chat.js), and the pasted file goes with the message; Claude Code and OpenCode pages keep their own paste.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CM_CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-messages.css'), 'utf8');
const M = require('../../media/codex-messages.js');

/* Just enough of the DOM for the cards: elements with children, classes, attributes and click listeners. */
class FakeEl {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.nodeType = 1; this.kids = []; this.className = ''; this.attrs = {}; this.dataset = {}; this.listeners = {}; this.title = ''; this.type = ''; this.text = ''; }
  get children() { return this.kids; }
  get classList() {
    const self = this;
    const list = () => self.className.split(/\s+/).filter(Boolean);
    return { contains: (c) => list().includes(c), add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); } };
  }
  get textContent() { return this.text + this.kids.map((k) => k.textContent).join(''); }
  set textContent(t) { this.text = String(t); this.kids = []; }
  append(...k) { this.kids.push(...k); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  click() { const ev = { prevented: false, preventDefault() { this.prevented = true; }, stopPropagation() {} }; for (const fn of this.listeners.click || []) fn(ev); return ev; }
  all() { return [this, ...this.kids.flatMap((k) => k.all())]; }
  find(cls) { return this.all().find((e) => e.classList.contains(cls)) || null; }
}
const el = (tag, cls, text) => { const e = new FakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (n) => el('i', `codicon codicon-${n}`);

/* The paste of the check that found this: 220 lines of "row N: lorem ipsum …", 11221 characters. */
const ROWS = Array.from({ length: 220 }, (_, i) => `row ${i + 1}: lorem ipsum dolor sit amet, consectetur adipiscing`).join('\n');
const paste = (text) => ({ clipboardData: { getData: (t) => (t === 'text/plain' ? text : '') }, prevented: false, preventDefault() { this.prevented = true; } });

function page() {
  const posted = [];
  const notes = [];
  let drawn = 0;
  const input = { value: '', selectionStart: 0, selectionEnd: 0, events: 0, dispatchEvent() { this.events++; }, focus() {} };
  const cm = M.create({ el, icon, api: { postMessage: (m) => posted.push(m) }, input, render: () => { drawn++; }, note: (t) => notes.push(t) });
  return { cm, posted, notes, input, drawn: () => drawn };
}

test('a paste of 5000 characters or more becomes a card over the box, and the box keeps nothing of it', () => {
  assert.equal(M.PASTE_ATTACH_CHARS, 5000, 'where Codex\'s panel starts attaching a paste');
  assert.equal(M.PASTE_RESTORE_MAX, 25000, 'and up to where it can put one back');
  assert.ok(ROWS.length >= 5000 && ROWS.split('\n').length === 220);
  const { cm, posted, input } = page();
  const short = paste('row 1: a few words');
  assert.equal(cm.onPaste(short), false, 'a short paste is left to the box');
  assert.equal(short.prevented, false);
  const ev = paste(ROWS);
  assert.equal(cm.onPaste(ev), true);
  assert.equal(ev.prevented, true, 'the words do not go into the box');
  assert.equal(input.value, '');
  assert.deepEqual(posted.map((m) => m.type), ['pasteFile'], 'the extension is asked to write it as a file');
  assert.equal(posted[0].text, ROWS);
  assert.equal(cm.hasCards(), true, 'the message can go with the card alone');
  let card = cm.pasteChips()[0];
  assert.match(card.find('att-name').textContent, /^row 1: lorem ipsum dolor sit amet, consectetur adipiscing row 2: lorem ipsum do…$/);
  assert.equal(card.find('att-name').textContent.length, 80, 'its first words on one line, cut at 80 characters');
  assert.equal(card.find('cx-paste-sub').textContent, 'Adding pasted text…', 'while the file is written');
  assert.deepEqual(cm.pasteFiles(), [], 'nothing goes before it is written');
  cm.pasteAnswered({ id: posted[0].id, path: '/c/attachments/t/Pasted text.txt', name: 'Pasted text.txt' });
  card = cm.pasteChips()[0];
  assert.ok(card.classList.contains('opens'));
  const show = card.find('cx-paste-show');
  assert.ok(show, 'Show in text field');
  assert.equal(show.textContent, 'Show in text field');
  assert.equal(card.find('att-remove').getAttribute('aria-label'), 'Remove pasted text attachment');
  assert.deepEqual(cm.pasteFiles(), [{ path: '/c/attachments/t/Pasted text.txt', name: 'Pasted text.txt' }], 'the file goes with the message');
});

test('Show in text field puts the paste back in the box; the remove button only takes it away; the message takes it', () => {
  const { cm, posted, input } = page();
  cm.onPaste(paste(ROWS));
  cm.pasteAnswered({ id: posted[0].id, path: '/c/a/Pasted text.txt', name: 'Pasted text.txt' });
  cm.pasteChips()[0].find('cx-paste-show').click();
  assert.equal(input.value, ROWS, 'its words in the box');
  assert.ok(input.events >= 1, 'the box hears of its new words');
  assert.equal(cm.hasPastes(), false);
  assert.deepEqual(posted[1], { type: 'pasteDrop', path: '/c/a/Pasted text.txt' }, 'its file removed');
  input.value = '';
  cm.onPaste(paste(ROWS));
  cm.pasteAnswered({ id: posted[2].id, path: '/c/b/Pasted text.txt', name: 'Pasted text.txt' });
  cm.pasteChips()[0].find('att-remove').click();
  assert.equal(input.value, '', 'removing it puts nothing in the box');
  assert.equal(cm.hasPastes(), false);
  assert.deepEqual(posted[3], { type: 'pasteDrop', path: '/c/b/Pasted text.txt' });
  cm.onPaste(paste(ROWS));
  cm.pasteAnswered({ id: posted[4].id, path: '/c/d/Pasted text.txt', name: 'Pasted text.txt' });
  cm.sent();
  assert.equal(cm.hasPastes(), false, 'gone with the message');
  assert.deepEqual(cm.pasteChips(), []);
});

test('a paste the extension could not write goes back in the box with a note; one over 25000 characters says Pasted text', () => {
  const { cm, posted, input, notes } = page();
  cm.onPaste(paste(ROWS));
  cm.pasteAnswered({ id: posted[0].id, error: 'disk full' });
  assert.equal(input.value, ROWS);
  assert.deepEqual(notes, ['disk full']);
  assert.equal(cm.hasPastes(), false);
  const big = 'z'.repeat(30000);
  cm.onPaste(paste(big));
  cm.pasteAnswered({ id: posted[1].id, path: '/c/e/Pasted text.txt', name: 'Pasted text.txt' });
  const card = cm.pasteChips()[0];
  assert.equal(card.find('cx-paste-show'), null, 'no Show in text field');
  assert.equal(card.find('cx-paste-sub').textContent, 'Pasted text');
  card.click();
  assert.deepEqual(posted[posted.length - 1], { type: 'openFile', path: '/c/e/Pasted text.txt', line: 0, col: 0 }, 'a click opens the pasted file');
});

test('the page hands a Codex paste to the Codex part first and draws its card; other pages keep their own paste', () => {
  const handler = /input\.addEventListener\('paste', \(e\) => \{([\s\S]*?)\n {2}\}\);/.exec(PAGE);
  assert.ok(handler, 'the page\'s paste handler');
  assert.match(handler[1], /^\s*if \(CM && CM\.onPaste\(e\)\) return;/);
  assert.match(PAGE, /const CM = AGENT === 'Codex' && window\.CodexMessages \? window\.CodexMessages\.create\(\{[^}]*\binput,[\s\S]{0,120}note: \(t\) => showNote\(t\)/);
  assert.match(PAGE, /attachEl\.replaceChildren\(\.\.\.\(CM \? CM\.rangeChips\(\) : \[\]\), \.\.\.chips, \.\.\.\(CM \? CM\.pasteChips\(\) : \[\]\)\);/);
  assert.match(PAGE, /\} else if \(m\.type === 'pastedFile'\) \{\n\s*if \(CM\) CM\.pasteAnswered\(m\);/);
  assert.match(PAGE, /\.\.\.\(CM \? CM\.pasteFiles\(\) : \[\]\)\];/, 'the pasted file goes with the message');
  assert.match(PAGE, /function pasteText\(e\) \{\n\s*if \(AGENT === 'Codex' \|\| !caps\.text\) return false;/, 'the other pages\' paste is not a Codex page\'s');
  assert.match(CM_CSS, /\.att-paste \.cx-paste-show,\n[^{]*\.att-paste \.cx-paste-sub \{[^}]*text-decoration: underline;/);
});
