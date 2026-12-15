// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The banner at the top of the message box that says which files a drop, a paste or Attach file left out, as Claude
 * Code's panel keeps it on a Claude Code or OpenCode page: what it shows after each add, a send and its ×
 * (media/composer.js leftOutBanner), its first sentence (noticeHead), and the page's wiring and look.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const ZIP = 'Couldn’t attach a.zip. Only PNG, JPG, GIF, WebP, PDF, and common text files work. You can use @ for a file in this project, or type its full path.';
const EMPTY = 'Couldn’t attach e.txt because it’s empty. Add content and try again.';

test('each add replaces the banner, one that leaves nothing out takes it away, and so does sending', () => {
  let s = C.leftOutBanner(undefined, ZIP);
  assert.equal(s.text, ZIP, 'a refusal shows');
  s = C.leftOutBanner(s, EMPTY);
  assert.equal(s.text, EMPTY, 'the next refusal replaces it, one banner');
  s = C.leftOutBanner(s, '');
  assert.equal(s.text, '', 'files that all went in take it away');
  s = C.leftOutBanner(s, ZIP);
  s = C.leftOutBanner(s, '');
  assert.deepEqual(s, { text: '', fromFiles: '' }, 'sending is an add of nothing');
  assert.equal(C.leftOutBanner({ text: 'Something else', fromFiles: ZIP }, '').text, 'Something else', 'a banner it did not put up stays');
  const dismissed = { ...C.leftOutBanner(undefined, ZIP), text: '' };
  assert.equal(C.leftOutBanner(dismissed, '').text, '', 'dismissed stays away');
  assert.equal(C.leftOutBanner(dismissed, ZIP).text, ZIP, 'and the next refusal shows it again');
});

test('the first sentence of the note is its head, ending at the first period or colon followed by a space', () => {
  assert.deepEqual(C.noticeHead(ZIP), ['Couldn’t attach a.zip. ', 'Only PNG, JPG, GIF, WebP, PDF, and common text files work. You can use @ for a file in this project, or type its full path.']);
  assert.deepEqual(C.noticeHead(`${EMPTY} ${ZIP}`)[0], 'Couldn’t attach e.txt because it’s empty. ', 'the empty files come first');
  assert.deepEqual(C.noticeHead('Couldn’t attach my.notes.zip. Only'), ['Couldn’t attach my.notes.zip. ', 'Only'], 'a period inside a name does not end it');
  assert.deepEqual(C.noticeHead('A message can have at most 8 images.'), ['A message can have at most 8 images.', ''], 'one sentence is all head');
  assert.deepEqual(C.noticeHead('Use a list, e.g. this one. Then more.'), ['Use a list, e.g.', ' this one. Then more.'], 'e.g. ends no sentence: the space stays out');
  assert.deepEqual(C.noticeHead(''), ['', '']);
});

test('the page\'s own sentences for images past its limits join the note once each', () => {
  const all = { images: true, pdf: true, text: true, files: true };
  const big = 'big.png is larger than 5 MB and was not added.';
  const many = 'A message can have at most 8 images.';
  assert.equal(C.attachRefusal({ unsupported: ['a.zip'], more: [many, big, many] }, all), `${ZIP} ${many} ${big}`);
  assert.equal(C.attachRefusal({ more: [many] }, all), many);
  assert.equal(C.attachRefusal({ more: ['', null] }, all), '');
});

test('on a Claude Code or OpenCode page the banner sits at the top of the message box with its error sign and ×', () => {
  const made = /const leftOutEl = AGENT === 'Codex' \? null : \(\(\) => \{([\s\S]*?)\n  \}\)\(\);/.exec(PAGE);
  assert.ok(made, 'no banner on Codex\'s page');
  assert.match(made[1], /x\.title = 'Dismiss error';\n\s*x\.setAttribute\('aria-label', 'Dismiss error'\);/, 'its × as Claude Code\'s panel names it');
  assert.match(made[1], /bar\.append\(icon\('error'\), el\('span', 'att-banner-text'\), x\);\n\s*form\.prepend\(bar\);/, 'in the box, above the chips and the text');
  assert.match(made[1], /x\.addEventListener\('click', \(\) => \{ leftOut = \{ \.\.\.leftOut, text: '' \}; paintLeftOut\(\);/);
  const paint = /function paintLeftOut\(\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(paint, /const \[head, rest\] = C\.noticeHead\(leftOut\.text\);/);
  assert.doesNotMatch(paint, /setTimeout/, 'it stays until it is dismissed');
  const show = /function showLeftOut\(note\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(show, /if \(!leftOutEl\) \{ if \(note\) showNote\(note\); return; \}/, 'Codex\'s page keeps its notifications');
  assert.match(show, /leftOut = C\.leftOutBanner\(leftOut, note\);/);
});

test('a drop, a paste, Attach file and sending all go through the banner, not the note over the box', () => {
  const add = /async function addFiles\(list\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(add, /\n    showLeftOut\(C\.attachRefusal\(refused, takes\(\)\)\);$/, 'every add, a note or none');
  assert.match(add, /else addImageFile\(file, leftOutEl \? refused\.more : undefined\);/, 'an image past the limits joins the note');
  const picked = /function addPicked\(m\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(picked, /refused\.empty\.push\(\.\.\.names\(r\.empty\)\);\n\s*refused\.unsupported\.push\(\.\.\.names\(r\.unsupported\)\);/, 'the files the extension left out');
  assert.match(picked, /showLeftOut\(C\.attachRefusal\(refused, takes\(\)\)\);/);
  assert.match(PAGE, /\} else if \(m\.type === 'attachPicked'\) \{\n\s*addPicked\(m\);/);
  assert.match(PAGE, /documents\.length = 0;[\s\S]{0,200}?renderAttachments\(\);\n\s*\/\*[^*]*\*\/\n\s*showLeftOut\(''\);/, 'sending takes it away');
  const image = /function addImageFile\(file, more\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.doesNotMatch(image, /showNote\(/, 'no image note over the box');
  const doc = /function addDocument\(file, kind, refused\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.doesNotMatch(doc, /showNote\(/, 'no document note over the box');
  assert.match(doc, /leftOutLater\(`Couldn’t attach \$\{name\}\. It could not be read\.`\)/);
});

test('the banner is drawn as Claude Code\'s panel draws it: across the box over a hairline, on a red tint', () => {
  const rule = (sel) => { const m = new RegExp(`\\n${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(CSS); assert.ok(m, sel); return m[1]; };
  const bar = rule('.att-banner');
  for (const d of ['display: flex;', 'gap: 7px;', 'padding: 8px 6px 8px 11px;', 'border-bottom: 1px solid var(--at-hairline-strong);',
    'border-radius: calc(var(--at-radius) - 1px) calc(var(--at-radius) - 1px) 0 0;', 'background: oklch(from var(--at-bg) calc(l + 0.055) 0.03 18);',
    'font-size: 12px;', 'line-height: 1.65;', 'overflow-y: auto;']) assert.ok(bar.includes(d), d);
  assert.match(rule('.att-banner[hidden]'), /display: none;/);
  assert.match(rule('.att-banner > .codicon-error'), /color: var\(--vscode-errorForeground\);/);
  assert.match(rule('.att-banner-head'), /color: var\(--at-ink-strong\);\n\s*font-weight: 500;/);
  assert.match(rule('.att-banner-close'), /margin-left: auto;/);
});
