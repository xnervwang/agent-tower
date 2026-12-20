// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for two things a reply's text does on every agent's page (chat.js codeCopyText, imageLink). A code block's copy
 * button puts its text on the clipboard so that a line pasted into a terminal does not run at once. On a Claude Code or
 * OpenCode page the copy drops the line breaks and spaces at the end, as the Claude Code panel does, except that a diff
 * or a patch, known by its language or its first lines, is copied whole; on Codex's page only the one line break that
 * ends the block is dropped, as on Codex's own page. An image a reply names by a relative path, which the page does not
 * read: on a Claude Code page, as the panel's new look draws one, an image file is a link that opens it, "[Image: <alt
 * or file name>]" with no hover, and any other path is no link, "[Image: <alt>]" or "[Image]" with the hover "Image
 * blocked: <path>"; on the other pages it is a link that opens the file, with the path as its hover.
 * Only an image at a web address gets the note that web images are not loaded here.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const chatText = require('./page-text');

const PAGE = chatText.script();

test("a code block's copy leaves out the line break at its end, as the Claude Code panel copies it", () => {
  assert.equal(P.codeCopyText('x = 1\nprint(x)\n', 'language-python'), 'x = 1\nprint(x)');
  assert.equal(P.codeCopyText('print("hi")\n', ''), 'print("hi")');
  assert.equal(P.codeCopyText('total 0\n\n  \t', undefined), 'total 0', 'and the spaces and blank lines after it');
  assert.equal(P.codeCopyText('  indented\n', 'language-js'), '  indented', 'the spaces it starts with stay');
  assert.equal(P.codeCopyText('', ''), '');
  assert.equal(P.codeCopyText(null, ''), '');
});

test("on Codex's page a code block's copy leaves out only the line break that ends it, as Codex takes a block's code", () => {
  assert.equal(P.codeCopyText('x = 1\nprint(x)\n', 'language-python', 'codex'), 'x = 1\nprint(x)');
  assert.equal(P.codeCopyText('total 0\n\n', '', 'codex'), 'total 0\n');
  assert.equal(P.codeCopyText('a  \n', '', 'codex'), 'a  ');
  assert.equal(P.codeCopyText('-a\n+b\n', 'language-diff', 'codex'), '-a\n+b');
  for (const agent of ['Claude Code', 'OpenCode']) assert.equal(P.codeCopyText('total 0\n\n', '', agent), 'total 0', agent);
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
  assert.match(PAGE, /const pre = copy\.parentElement\.querySelector\('pre'\);\n\s*const code = pre && pre\.querySelector\('code'\);\n\s*api\.postMessage\(\{ type: 'copy', text: pre \? P\.codeCopyText\(pre\.textContent, code \? code\.className : '', LOOK\) : '' \}\);/);
});

test("an image at a web address is a link whose hover says it is not loaded here, on every page", () => {
  for (const agent of ['Claude Code', 'OpenCode', 'Codex']) {
    assert.deepEqual(P.imageLink('https://example.com/a.png', 'chart', agent), { text: 'chart', title: P.WEB_IMAGE_TIP, file: false, link: true }, agent);
    assert.deepEqual(P.imageLink('http://example.com/a.png', '', agent), { text: 'http://example.com/a.png', title: P.WEB_IMAGE_TIP, file: false, link: true }, agent);
  }
});

test('an image file at a relative path on a Claude Code page is "[Image: <alt>]", no hover, opening the file', () => {
  assert.deepEqual(P.imageLink('artifacts/october-2026-spending.png', 'rel', 'Claude Code'), { text: '[Image: rel]', title: '', file: true, link: true });
  assert.deepEqual(P.imageLink('artifacts/october-2026-spending.png', '', 'Claude Code'), { text: '[Image: october-2026-spending.png]', title: '', file: true, link: true }, 'its file name without words');
  assert.deepEqual(P.imageLink('a.SVG', '', 'Claude Code'), { text: '[Image: a.SVG]', title: '', file: true, link: true });
  for (const ext of ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'avif', 'svg']) assert.equal(require('../../media/claude-chat.js').claudeImageFile(`x.${ext}`), `x.${ext}`, ext);
});

test('any other image at a path on a Claude Code page is no link, its hover what was blocked, as the panel draws it', () => {
  const blocked = (raw, alt, text) => assert.deepEqual(P.imageLink(raw, alt, 'Claude Code'), { text, title: `Image blocked: ${raw}`, file: false, link: false }, raw);
  blocked('notes.txt', 'notes', '[Image: notes]');
  blocked('notes.txt', '', '[Image]');
  blocked('my%20pics/a%20b.png', '', '[Image]');
  blocked('pics\\c.png', 'c', '[Image: c]');
  blocked('chart.png?v=2', '', '[Image]');
  blocked('chart.png#top', '', '[Image]');
  blocked('report.png:12', '', '[Image]');
  blocked('//host/share/a.png', '', '[Image]');
  blocked('ftp://example.com/a.png', 'a', '[Image: a]');
  assert.deepEqual(P.imageLink('', '', 'Claude Code'), { text: '[Image]', title: 'Image blocked: unknown', file: false, link: false });
});

test('an image at a relative path on an OpenCode or Codex page is its words with its path as the hover, opening the file', () => {
  for (const agent of ['OpenCode', 'Codex']) {
    assert.deepEqual(P.imageLink('artifacts/october-2026-spending.png', 'rel', agent), { text: 'rel', title: 'artifacts/october-2026-spending.png', file: true, link: true }, agent);
    assert.deepEqual(P.imageLink('chart.png', '', agent), { text: 'chart.png', title: 'chart.png', file: true, link: true }, agent);
    assert.deepEqual(P.imageLink('notes.txt', 'notes', agent), { text: 'notes', title: 'notes.txt', file: true, link: true }, agent);
  }
});

test('an image at another scheme on an OpenCode or Codex page is its words with its address as the hover, and opens nothing as a file', () => {
  for (const agent of ['OpenCode', 'Codex']) assert.deepEqual(P.imageLink('ftp://example.com/a.png', 'a', agent), { text: 'a', title: 'ftp://example.com/a.png', file: false, link: true }, agent);
});

test('the page draws such an image by imageLink, and a click on one at a path opens the file', () => {
  assert.match(PAGE, /const shown = P\.imageLink\(raw, img\.alt, AGENT\);\n\s*if \(!shown\.link\) \{\n\s*const box = el\('span', 'image-blocked', shown\.text\);\n\s*box\.setAttribute\('role', 'img'\);\n\s*box\.title = shown\.title;\n\s*img\.replaceWith\(box\);\n\s*continue;\n\s*\}\n\s*const a = el\('a', shown\.file \? 'image-link image-file' : 'image-link', shown\.text\);\n\s*a\.setAttribute\('href', raw\);\n\s*if \(shown\.title\) a\.title = shown\.title;/);
  assert.doesNotMatch(PAGE, /a\.title = P\.WEB_IMAGE_TIP;/, 'no image link has the web hover whatever its address');
  assert.match(PAGE, /const to = link\.classList\.contains\('image-link'\) && !link\.classList\.contains\('image-file'\) \? null : P\.linkFile\(link\.getAttribute\('href'\)\);/, 'a click');
  assert.match(PAGE, /closest\('a, pre, code, \.image-missing, \.image-blocked'\) \? NodeFilter\.FILTER_REJECT/, 'no path in the blocked words is made a link');
  assert.match(PAGE, /const to = a && \(!a\.classList\.contains\('image-link'\) \|\| a\.classList\.contains\('image-file'\)\) \? P\.linkFile\(href\) : null;/, 'and the right-click menu');
});
