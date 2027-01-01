// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a file's call row on a Claude Code page whose path is not tidy, or whose folder has a character that turns
 * the direction of the text around it, as the Claude Code panel's new look writes them (media/tool-file-row.js
 * keepsWhole, escaped and paintFolder, their wiring in media/chat.js): a path with a "./" or "../" segment or two
 * separators in a row, with either slash, is written as it is from its start; such a character is its escape, boxed.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const FR = require('../../media/tool-file-row.js');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const PAGE = chatText.script();
const LRI = String.fromCharCode(0x2066);

test('a path with a dot segment or two separators in a row is written whole, with either slash', () => {
  const whole = ['/w/proj/created//a/notes.txt', '/w/proj/created/./a/notes.txt', '/w/proj/created/../a/notes.txt', './notes.txt', '../up/notes.txt',
    'C:\\ws\\created\\\\a\\notes.txt', 'C:\\ws\\created\\.\\a\\notes.txt', 'C:\\ws\\created\\..\\a\\notes.txt', 'C:/ws/created//a/notes.txt', 'C:\\ws/.\\a.txt'];
  for (const p of whole) for (const name of ['Read', 'Edit', 'Write', 'NotebookEdit']) assert.equal(FR.keepsWhole(name, p), true, `${name} ${p}`);
  const tidy = ['/w/proj/created/a/notes.txt', '/w/proj/a/.git/x', '/w/proj/a.b/c..d/x', 'C:\\ws\\created\\a\\notes.txt', '\\\\server\\share\\ws\\x.md', '//server/share/x.md'];
  for (const p of tidy) assert.equal(FR.keepsWhole('Read', p), false, p);
  for (const name of ['Grep', 'Glob', 'Bash', 'read', 'MultiEdit']) assert.equal(FR.keepsWhole(name, '/w/proj/created//a/x'), false, name);
});

/* Just enough of the folder's box and its words for paintFolder(). */
function fakeDoc() {
  const doc = {
    createElement(tag) {
      const e = {
        tagName: tag.toUpperCase(), ownerDocument: doc, attrs: new Map(), children: [], text: '',
        setAttribute(k, v) { this.attrs.set(k, String(v)); },
        getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
        hasAttribute(k) { return this.attrs.has(k); },
        removeAttribute(k) { this.attrs.delete(k); },
        toggleAttribute(k, on) { if (on) this.attrs.set(k, ''); else this.attrs.delete(k); return on; },
        get title() { return this.getAttribute('title') || ''; },
        set title(v) { this.setAttribute('title', v); },
        set textContent(v) { this.text = String(v); this.children = []; },
        get textContent() { return this.children.length ? this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('') : this.text; },
        replaceChildren(...n) { this.children = n; this.text = ''; },
        querySelector(sel) { return sel === '[data-odd]' ? this.children.find((c) => typeof c !== 'string' && c.hasAttribute('data-odd')) || null : null; },
      };
      return e;
    },
  };
  return doc;
}
const shape = (words) => words.children.map((c) => (typeof c === 'string' ? c : c.tagName === 'WBR' ? '|' : `[${c.textContent}]`)).join('');

test('a folder written whole breaks after each separator that ends a name with a name after it, not inside two of them', () => {
  const doc = fakeDoc();
  const dir = doc.createElement('span');
  const words = doc.createElement('bdi');
  FR.paintFolder(dir, words, '/w/proj/created//a', true);
  assert.equal(shape(words), '/w/|proj/|created//a');
  assert.equal(dir.title, '/w/proj/created//a');
  assert.equal(dir.hasAttribute('data-whole'), true);
  FR.paintFolder(dir, words, '/w/proj/created/./a', true);
  assert.equal(shape(words), '/w/|proj/|created/|./|a');
  FR.paintFolder(dir, words, 'created/a', false);
  assert.equal(words.textContent, 'created/a');
  assert.equal(dir.hasAttribute('data-whole'), false);
});

test('on a Claude Code page a character that turns the direction of the text is its escape, boxed, in the words and the hover', () => {
  const doc = fakeDoc();
  const dir = doc.createElement('span');
  const words = doc.createElement('bdi');
  FR.paintFolder(dir, words, `bidi/x${LRI}y`, false, true);
  assert.equal(shape(words), 'bidi/x[\\u2066]y');
  assert.equal(dir.title, 'bidi/x\\u2066y');
  FR.paintFolder(dir, words, `/out/x${LRI}y`, true, true);
  assert.equal(shape(words), '/out/|x|[\\u2066]|y', 'written whole, with a break on either side of the box');
  FR.paintFolder(dir, words, `bidi/x${LRI}y`, false);
  assert.equal(words.textContent, `bidi/x${LRI}y`, 'elsewhere as it is');
  assert.equal(FR.escaped(`a${String.fromCharCode(0x202e)}b`), 'a\\u202Eb');
});

test('chat.js writes a file\'s untidy path whole, and escapes, on a Claude Code page only', () => {
  const at = PAGE.indexOf("const tip = (ccShell ? commandShown : String)(item.summary || '');\n        if (entry.summary.title !== tip) entry.summary.title = tip;");
  const mine = PAGE.indexOf("const fileWords = hook('fileRowWords');", at);
  assert.ok(at > 0 && mine > at && mine - at < 600, 'right after the row writes its words and folder as they are');
  assert.equal(pageHook({ AGENT: 'OpenCode' })('fileRowWords'), null, 'a Claude Code page alone');
  const from = PAGE.indexOf('  function fileRowWords(entry, item, { named, said, where, parts, search, FL }) {');
  assert.ok(from >= 0, "claude-chat.js's hook");
  const block = PAGE.slice(from, PAGE.indexOf('\n  }\n', from));
  assert.match(block, /const whole = !!item\.file && FR\.keepsWhole\(item\.name, item\.file\.path\);/);
  assert.match(block, /const at = whole \? item\.file\.path : where;/);
  assert.match(block, /put\(entry\.summary, FR\.escaped\(kept \? kept\.name \+ kept\.rest : shown\)\);/);
  assert.match(block, /FR\.paintFolder\(entry\.dir, entry\.dirWords, kept \? kept\.dir : '', !!kept && \(whole \|\| FR\.isWhole\(item\.file\.path, at\)\), true\);/);
  assert.match(block, /const tip = FL && FL\.TIPLESS && FL\.TIPLESS\.has\(item\.name\) \? '' : FR\.escaped\(item\.summary \|\| ''\);/);
});
