// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a code block's copy button puts on the clipboard. On a Codex page it is the code between the fences, as Codex's
 * panel copies it: the text its markdown lexer gives the block, which ends without the line break before the closing
 * fence that markdown-it keeps in the block. On a Claude Code or OpenCode page it is the block's text as the page holds
 * it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const P = require('../../media/chat.js');
const md = require('markdown-it')({ html: false, linkify: true, breaks: true });

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
/* The text of each code block of `src` as the page holds it: markdown-it's HTML with its lines in spans (codeLines),
   read as a <pre>'s textContent reads it. */
function blockTexts(src) {
  return [...P.markdownHtml(md, src, false).matchAll(/<pre><code[^>]*>([\s\S]*?)<\/code><\/pre>/g)]
    .map((m) => P.codeLines(m[1]).replace(/<[^>]*>/g, '').replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]));
}

const REPLY = 'Two blocks:\n\n```python\nx = 1\nprint(x)\n```\n\n```\nprint("hi")\n```\n';

test('a Codex page copies a block of several lines and one of one line without a line break at their end', () => {
  const texts = blockTexts(REPLY);
  assert.deepEqual(texts, ['x = 1\nprint(x)\n', 'print("hi")\n'], 'the page holds each block with the line break markdown-it leaves');
  assert.deepEqual(texts.map((t) => P.codeCopyText(t, 'Codex')), ['x = 1\nprint(x)', 'print("hi")']);
});

test('a Codex page keeps an empty last line that is part of the code, as Codex\'s panel does', () => {
  const [text] = blockTexts('```\nfoo\n\n```\n');
  assert.equal(text, 'foo\n\n');
  assert.equal(P.codeCopyText(text, 'Codex'), 'foo\n');
  assert.equal(P.codeCopyText('', 'Codex'), '');
});

test('a Claude Code or OpenCode page copies the block\'s text as it holds it', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    assert.deepEqual(blockTexts(REPLY).map((t) => P.codeCopyText(t, agent)), ['x = 1\nprint(x)\n', 'print("hi")\n'], agent);
  }
});

test("the copy button of a code block posts that text for the page's agent", () => {
  assert.match(PAGE, /const copy = target\.closest\('button\.copy'\);\n\s*if \(copy\) \{\n\s*const pre = copy\.parentElement\.querySelector\('pre'\);\n\s*api\.postMessage\(\{ type: 'copy', text: P\.codeCopyText\(pre \? pre\.textContent : '', AGENT\) \}\);/);
});
