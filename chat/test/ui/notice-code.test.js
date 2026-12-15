// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the words of a notice with inline code in them, as the one that says the program is too old: the code
 * is drawn as a reply's inline code, not with its backticks showing.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

function makeDoc() {
  const doc = {};
  const node = (tag, text) => {
    const n = { tagName: tag, ownerDocument: doc, kids: [], _text: text || '' };
    Object.defineProperty(n, 'textContent', {
      get() { return n.tagName === '#text' ? n._text : n._text + n.kids.map((k) => k.textContent).join(''); },
      set(v) { n.kids = []; n._text = String(v); },
    });
    n.append = (...cs) => { for (const c of cs) n.kids.push(c); };
    return n;
  };
  doc.createElement = (tag) => node(tag.toUpperCase());
  doc.createTextNode = (t) => node('#text', t);
  return doc;
}
const parts = (el) => el.kids.map((k) => (k.tagName === 'CODE' ? `<code>${k.textContent}</code>` : k.textContent));

test("a notice's inline code is drawn as code, and one without any stays plain words", () => {
  const doc = makeDoc();
  const el = doc.createElement('div');
  const text = 'Claude Code 2.1.200 (claude) stopped before it answered. Update it with `claude update` or the way you installed it.';
  assert.equal(P.noticeInto(el, { kind: 'notice', level: 'error', text }, () => 'x'), null);
  assert.deepEqual(parts(el), ['Claude Code 2.1.200 (claude) stopped before it answered. Update it with ', '<code>claude update</code>', ' or the way you installed it.']);
  assert.equal(el.textContent, text.replace(/`/g, ''), 'no backtick shows');
  P.noticeInto(el, { kind: 'notice', level: 'error', text }, () => 'x');
  assert.equal(el.kids.length, 3, 'drawn again, it is drawn once');
  P.noticeInto(el, { kind: 'notice', text: 'A lone ` stays' }, () => 'x');
  assert.deepEqual([el.kids.length, el.textContent], [0, 'A lone ` stays']);
  assert.match(CSS, /\.notice:not\(\.level-local\) > code \{\n\s*font-family: var\(--mono\);/);
});
