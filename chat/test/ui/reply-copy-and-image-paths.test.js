// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for two things a reply's words do on every agent's page (chat.js codeCopyText, imageLink). A code block's copy
 * button puts its text on the clipboard without the line breaks and spaces at its end, as the Claude Code panel copies a
 * block, so a line pasted into a terminal is not run there and then; a diff or a patch, by its language or its first
 * lines, is copied whole. An image a reply names by a relative path, which the page does not read, is a link that opens
 * the file in the editor, as the Claude Code panel opens it: on a Claude Code page named "[Image: <alt or file name>]"
 * with no hover, as the panel's new look draws it, and on the other pages by its words with its path as the hover, as
 * OpenCode Agent Plus has it; only an image at a web address says web images are not loaded here.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

test("a code block's copy leaves out the line break at its end, as the Claude Code panel copies it", () => {
  assert.equal(P.codeCopyText('x = 1\nprint(x)\n', 'language-python'), 'x = 1\nprint(x)');
  assert.equal(P.codeCopyText('print("hi")\n', ''), 'print("hi")');
  assert.equal(P.codeCopyText('total 0\n\n  \t', undefined), 'total 0', 'and the spaces and blank lines after it');
  assert.equal(P.codeCopyText('  indented\n', 'language-js'), '  indented', 'the spaces it starts with stay');
  assert.equal(P.codeCopyText('', ''), '');
  assert.equal(P.codeCopyText(null, ''), '');
});

test('a diff or a patch is copied whole, by its language or its first lines', () => {
  assert.equal(P.codeCopyText('-a\n+b\n', 'language-diff'), '-a\n+b\n');
  assert.equal(P.codeCopyText('-a\n+b\n', 'hljs language-patch'), '-a\n+b\n');
  const git = 'diff --git a/x b/x\nindex 1..2 100644\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n';
  assert.equal(P.codeCopyText(git, ''), git);
  const unified = '--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n';
  assert.equal(P.codeCopyText(unified, 'language-text'), unified);
  const svn = 'Index: x\n===================================================================\n--- x\n+++ x\n@@ -1 +1 @@\n-a\n+b\n';
  assert.equal(P.codeCopyText(svn, ''), svn);
  assert.equal(P.codeCopyText('a --- b\n', ''), 'a --- b', 'three dashes inside a line are no patch');
});

test("the copy button posts the block's text through codeCopyText, with its <code>'s class", () => {
  assert.match(PAGE, /const pre = copy\.parentElement\.querySelector\('pre'\);\n\s*const code = pre && pre\.querySelector\('code'\);\n\s*api\.postMessage\(\{ type: 'copy', text: pre \? P\.codeCopyText\(pre\.textContent, code \? code\.className : ''\) : '' \}\);/);
});

test("an image at a web address is a link whose hover says it is not loaded here, on every page", () => {
  for (const agent of ['Claude Code', 'OpenCode', 'Codex']) {
    assert.deepEqual(P.imageLink('https://example.com/a.png', 'chart', agent), { text: 'chart', title: P.WEB_IMAGE_TIP, file: false }, agent);
    assert.deepEqual(P.imageLink('http://example.com/a.png', '', agent), { text: 'http://example.com/a.png', title: P.WEB_IMAGE_TIP, file: false }, agent);
  }
});

test('an image at a relative path on a Claude Code page is "[Image: <alt>]", no hover, opening the file', () => {
  assert.deepEqual(P.imageLink('artifacts/october-2026-spending.png', 'rel', 'Claude Code'), { text: '[Image: rel]', title: '', file: true });
  assert.deepEqual(P.imageLink('artifacts/october-2026-spending.png', '', 'Claude Code'), { text: '[Image: october-2026-spending.png]', title: '', file: true }, 'its file name without words');
  assert.deepEqual(P.imageLink('my%20pics/a%20b.png', '', 'Claude Code'), { text: '[Image: a b.png]', title: '', file: true }, 'the name as decoded');
  assert.deepEqual(P.imageLink('pics\\c.png', '', 'Claude Code'), { text: '[Image: c.png]', title: '', file: true });
});

test('an image at a relative path on an OpenCode or Codex page is its words with its path as the hover, opening the file', () => {
  for (const agent of ['OpenCode', 'Codex']) {
    assert.deepEqual(P.imageLink('artifacts/october-2026-spending.png', 'rel', agent), { text: 'rel', title: 'artifacts/october-2026-spending.png', file: true }, agent);
    assert.deepEqual(P.imageLink('chart.png', '', agent), { text: 'chart.png', title: 'chart.png', file: true }, agent);
  }
});

test('an image at another scheme is its words with its address as the hover, and opens nothing as a file', () => {
  assert.deepEqual(P.imageLink('ftp://example.com/a.png', 'a', 'OpenCode'), { text: 'a', title: 'ftp://example.com/a.png', file: false });
  assert.deepEqual(P.imageLink('ftp://example.com/a.png', 'a', 'Claude Code'), { text: 'a', title: 'ftp://example.com/a.png', file: false });
});

test('the page draws such an image by imageLink, and a click on one at a path opens the file', () => {
  assert.match(PAGE, /const shown = P\.imageLink\(raw, img\.alt, AGENT\);\n\s*const a = el\('a', shown\.file \? 'image-link image-file' : 'image-link', shown\.text\);\n\s*a\.setAttribute\('href', raw\);\n\s*if \(shown\.title\) a\.title = shown\.title;/);
  assert.doesNotMatch(PAGE, /a\.title = P\.WEB_IMAGE_TIP;/, 'no image link has the web hover whatever its address');
  assert.match(PAGE, /const to = link\.classList\.contains\('image-link'\) && !link\.classList\.contains\('image-file'\) \? null : P\.linkFile\(link\.getAttribute\('href'\)\);/, 'a click');
  assert.match(PAGE, /const to = a && \(!a\.classList\.contains\('image-link'\) \|\| a\.classList\.contains\('image-file'\)\) \? P\.linkFile\(href\) : null;/, 'and the right-click menu');
});
