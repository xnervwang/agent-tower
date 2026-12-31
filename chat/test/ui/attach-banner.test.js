// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The banner at the top of the message box that says which files a drop, a paste or Attach file left out, as Claude
 * Code's panel keeps it on a Claude Code or OpenCode page: what it shows after each add, a send and its ×
 * (media/composer.js leftOutBanner), its first sentence (noticeHead), the page's wiring and look, and Attach file
 * leaving out what the page leaves out of a drop.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const until = async (done) => { for (let i = 0; i < 100 && !done(); i++) await settle(30); };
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
  const made = /const leftOutEl = LOOK === 'codex' \? null : \(\(\) => \{([\s\S]*?)\n  \}\)\(\);/.exec(PAGE);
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
  const add = /async function addFiles\(list, \{ dropped = false \} = \{\}\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(add, /\n    showLeftOut\(C\.attachRefusal\(refused, takes\(\)\)\);\n/, 'every add, a note or none');
  assert.match(add, /else addImageFile\(file, leftOutEl \? refused\.more : undefined, \{ settled: read\(name \|\| 'image'\) \}\);/, 'an image past the limits joins the note');
  const picked = /function addPicked\(m\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(picked, /refused\.empty\.push\(\.\.\.names\(r\.empty\)\);\n\s*refused\.unsupported\.push\(\.\.\.names\(r\.unsupported\)\);/, 'the files the extension left out');
  assert.match(picked, /showLeftOut\(C\.attachRefusal\(refused, takes\(\)\)\);/);
  assert.match(PAGE, /\} else if \(m\.type === 'attachPicked'\) \{\n\s*addPicked\(m\);/);
  const taken = /function sendTaken\(id\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(taken, /renderAttachments\(\);\n\s*\/\*[^*]*\*\/\n\s*showLeftOut\(''\);/, 'sending takes it away, once the panel took the message');
  const image = /function addImageFile\(file, more, opts = \{\}\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.doesNotMatch(image, /showNote\(/, 'no image note over the box');
  const doc = /function addDocument\(file, kind, refused, settled = \(\) => \{\}\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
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
  assert.match(rule('.att-banner-text'), /margin-inline-end: -30px;/, 'its words run under the × after the first line');
  assert.match(rule('.att-banner-text::before'), /float: inline-end;\n\s*width: 24px;\n\s*height: 1lh;/, 'which keeps room for the × on the first line');
});

/* A ChatPanel whose conversation takes what `takes` says, with VS Code's open dialog giving `files`. */
async function pick(files, takes, t) {
  const vscode = createFakeVscode();
  vscode.window.showOpenDialog = async () => files.map((p) => Uri.file(p));
  const panel = createFakePanel();
  const added = [];
  const conversation = { engine: 'claude', on: () => () => {}, send() {}, abort() {}, setModel: async () => {}, dispose() {},
    attachments: () => ({ images: true, files: true, selection: false, ...takes }) };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {},
    findFiles: async () => [], addFiles: (paths) => { added.push(...paths); return { refs: [], note: '' }; } });
  t.after(() => chat.dispose());
  panel.fromPage({ type: 'ready' });
  panel.fromPage({ type: 'attachPick' });
  await until(() => panel.posted.some((m) => m.type === 'attachPicked'));
  await settle(60);
  return { picked: panel.posted.filter((m) => m.type === 'attachPicked'), added, composed: panel.posted.filter((m) => m.type === 'compose' || m.type === 'note') };
}

test('Attach file leaves out a file of a type the agent does not take and an empty one by name, as Claude Code\'s panel does', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'attach-banner-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = (name, data) => { const p = path.join(dir, name); fs.writeFileSync(p, data); return p; };
  const png = file('blue.png', Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const zip = file('bundle.zip', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff]));
  const empty = file('empty.txt', '');
  const blank = file('blank.png', '');
  const txt = file('notes.txt', 'hello');
  /* Larger than the extension reads of an image (sparse: its size without its bytes). */
  const big = file('huge.png', '');
  fs.truncateSync(big, 64 * 1024 * 1024 + 1);
  const all = await pick([png, zip, empty, blank, txt, big], { pdf: true, text: true }, t);
  assert.equal(all.picked.length, 1, 'one message for the page');
  const m = all.picked[0];
  assert.deepEqual(m.images.map((i) => [i.name, !!i.dataUrl, i.size || 0]), [['blue.png', true, 0], ['huge.png', false, 64 * 1024 * 1024 + 1]], 'an image too large by its size alone');
  assert.deepEqual(m.documents.map((d) => d.name), ['notes.txt']);
  assert.deepEqual(m.refused, { empty: ['empty.txt', 'blank.png'], unsupported: ['bundle.zip'] });
  assert.deepEqual(all.added, [], 'no file becomes an @ reference');
  assert.deepEqual(all.composed, [], 'nothing goes into the box and no note over it');
  const imagesOnly = await pick([png, txt], {}, t);
  assert.deepEqual(imagesOnly.picked[0].refused, { empty: [], unsupported: ['notes.txt'] }, 'a text file where the agent takes images alone');
  assert.deepEqual(imagesOnly.added, []);
  const fine = await pick([png], {}, t);
  assert.equal(fine.picked[0].refused, undefined, 'all of them taken: nothing left out, which takes the banner away');
});
