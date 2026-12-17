// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Python's `self` and `super` take the colour of the language's own words wherever they stand but as a member, as the
 * Claude Code panel's new look colours them (media/claude-code-kinds.js nameKind and refine): a parameter's `self`,
 * which highlight.js leaves without a scope, the `self` of `self.size`, and `super` before its bracket, which
 * highlight.js calls a built-in; after a dot they are properties. Other languages' names of themselves keep their kinds.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CK = require('../../media/claude-code-kinds.js');
const CD = require('../../media/claude-card-diff.js');

const ROOT = path.join(__dirname, '..', '..');
const HLJS = path.join(ROOT, '..', 'node_modules', '@highlightjs', 'cdn-assets', 'highlight.min.js');
const hl = fs.existsSync(HLJS) ? require(HLJS) : null;
const NO_HL = !hl && 'no highlight.js here';

/* The [text, kind] of every piece of each line of `code` in language `lang` but spaces, as blockHtml colours them. */
function kindsOf(code, lang) {
  return CD.blockHtml(hl, code, lang).split('\n').map((line) => {
    const out = [];
    const re = /<span class="cc-code-([^"]+)">([^<]*)<\/span>|([^<]+)/g;
    let m;
    while ((m = re.exec(line))) {
      const text = m[2] !== undefined ? m[2] : m[3];
      for (const w of text.split(/(\s+)/)) if (w.trim()) out.push([w, m[1] || '']);
    }
    return out;
  });
}

test("a Python parameter's self is coloured as every other self", { skip: NO_HL }, () => {
  const k = kindsOf('class Box:\n    def grow(self, size):\n        self.width = size', 'python');
  assert.deepEqual(k[1], [['def', 'declaration'], ['grow', 'function'], ['(', ''], ['self', 'self'], [',', ''], ['size', 'variable'], ['):', '']]);
  assert.deepEqual(k[2].filter(([, x]) => x).slice(0, 2), [['self', 'self'], ['width', 'property']]);
});

test("Python's super is its own before its bracket, and self and super after a dot are properties", { skip: NO_HL }, () => {
  const k = kindsOf('def f(self):\n    super().grow(self)\n    return other.self, x.super', 'python');
  assert.equal(k[1][0][0], 'super');
  assert.equal(k[1][0][1], 'self', 'super, which highlight.js calls a built-in');
  assert.deepEqual(k[1].filter(([t]) => t === 'self').map(([, x]) => x), ['self']);
  const last = k[2].filter(([, x]) => x);
  assert.deepEqual(last, [['return', 'control'], ['other', 'variable'], ['self', 'property'], ['x', 'variable'], ['super', 'property']]);
});

test("a name's kind: Python's self and super are its own but as a member, other languages' are not changed", () => {
  const kind = (line, word, id, from = 0) => { const s = line.indexOf(word, from); return CK.nameKind(word, line, s, s + word.length, id); };
  assert.equal(kind('def grow(self, size):', 'self', 'python'), 'self');
  assert.equal(kind('super().grow()', 'super', 'python'), 'self', 'before its bracket too');
  assert.equal(kind('a.self', 'self', 'python'), 'property');
  assert.equal(kind('this = 1', 'this', 'python'), 'variable', 'this is no word of Python');
  assert.equal(kind('const self = this', 'self', 'javascript'), 'variable', "a script's self is a name like any other");
});
