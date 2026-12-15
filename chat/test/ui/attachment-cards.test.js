// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the cards of what went with a message, as Codex's own page draws a sent message's attachments: a picture
 * the agent names by its file shows small and opens large, a file or a selection names its type and lines and opens in
 * the editor (media/chat.js attachmentCard and attachmentEl), and the view model keeps the path that needs.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

test('a card names the file, its type and a selection\'s lines; a picture by its file shows small', () => {
  assert.deepEqual(P.attachmentCard({ kind: 'file', name: 'README.md', path: '/w/app/README.md' }),
    { kind: 'file', name: 'README.md', label: 'MD', icon: 'file', path: '/w/app/README.md', thumb: '', dataUrl: '', webUrl: '', line: 0 });
  assert.deepEqual(P.attachmentCard({ kind: 'selection', name: 'README.md:3-6', path: '/w/app/README.md' }),
    { kind: 'selection', name: 'README.md', label: 'MD · 3-6', icon: 'list-selection', path: '/w/app/README.md', thumb: '', dataUrl: '', webUrl: '', line: 3 });
  assert.deepEqual(P.attachmentCard({ kind: 'image', name: 'shot.png', path: '/w/app/shot.png' }),
    { kind: 'image', name: 'shot.png', label: 'PNG', icon: 'file-media', path: '', thumb: '/w/app/shot.png', dataUrl: '', webUrl: '', line: 0 });
  assert.deepEqual(P.attachmentCard({ kind: 'image', name: 'image' }),
    { kind: 'image', name: 'Image', label: '', icon: 'file-media', path: '', thumb: '', dataUrl: '', webUrl: '', line: 0 }, 'a pasted picture with nothing to draw it from');
  assert.equal(P.attachmentCard({ kind: 'image', name: 'x.png', path: 'x.png' }).thumb, '', 'a relative path is not read');
  assert.equal(P.attachmentCard({ kind: 'file', name: 'Makefile', path: '/w/Makefile' }).label, '', 'no extension, no type');
});

test('the view model keeps the path that a card opens', () => {
  const s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'userMessage', text: 'look', at: 1, attachments: [{ kind: 'selection', name: 'a.js:2', path: '/w/a.js' }, { kind: 'image', name: 'shot.png', path: '/w/shot.png' }, { kind: 'file', name: 'x', path: 'bad\npath' }] }]);
  assert.deepEqual(s.items.find((it) => it.kind === 'user').attachments,
    [{ kind: 'selection', name: 'a.js:2', path: '/w/a.js' }, { kind: 'image', name: 'shot.png', path: '/w/shot.png' }, { kind: 'file', name: 'x' }]);
});

test('a selection with its lines (Claude\'s) is named name#from-to, as Claude Code\'s own panel names it', () => {
  assert.deepEqual(P.attachmentCard({ kind: 'selection', name: 'cli.py', path: '/w/cli.py', startLine: 4, endLine: 9, opened: true }),
    { kind: 'selection', name: 'cli.py#4-9', label: 'PY', icon: 'list-selection', path: '/w/cli.py', thumb: '', dataUrl: '', webUrl: '', line: 4 });
  assert.equal(P.attachmentCard({ kind: 'selection', name: 'cli.py', path: '/w/cli.py', startLine: 7, endLine: 7 }).name, 'cli.py#7', 'one line');
  const s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'userMessage', text: 'look', at: 1, attachments: [{ kind: 'selection', name: 'cli.py', path: '/w/cli.py', startLine: 4, endLine: 9, opened: true },
      { kind: 'file', name: 'b.js', path: '/w/b.js', opened: true }, { kind: 'file', name: 'c.js', path: '/w/c.js', startLine: 2, opened: 'yes' }] }]);
  assert.deepEqual(s.items.find((it) => it.kind === 'user').attachments,
    [{ kind: 'selection', name: 'cli.py', path: '/w/cli.py', startLine: 4, endLine: 9, opened: true }, { kind: 'file', name: 'b.js', path: '/w/b.js', opened: true },
      { kind: 'file', name: 'c.js', path: '/w/c.js' }], 'the lines of a selection and the editor\'s mark are kept, nothing else');
});

test('the page draws a card each, asks for a picture once, and a click opens the file or shows the picture large', () => {
  assert.match(PAGE, /entry\.att\.replaceChildren\(\.\.\.\(item\.attachments \|\| \[\]\)\.map\(attachmentEl\)\);/);
  assert.match(PAGE, /\} else if \(c\.thumb\) \{[\s\S]{0,200}askImage\(c\.thumb, true\);\n\s*drawAttImage\(img\);/, 'read from its file, whatever agentTower.chat.replyImages says');
  assert.match(PAGE, /for \(const img of \[\.\.\.log\.querySelectorAll\('img\.att-img'\)\]\) if \(img\.dataset\.src === src\) drawAttImage\(img\);/, 'redrawn once the extension answers');
  assert.match(PAGE, /const att = target\.closest\('\.att-card'\);\n\s*if \(att\) \{\n\s*const pic = att\.querySelector\('img\.att-img'\);\n\s*if \(pic && pic\.getAttribute\('src'\)\) \{ e\.preventDefault\(\); openImage\(pic\); return; \}\n\s*if \(att\.dataset\.path\) \{ api\.postMessage\(\{ type: 'openFile', path: att\.dataset\.path, line: Number\(att\.dataset\.line\) \|\| 0, col: 0 \}\); return; \}/);
  const card = CSS.slice(CSS.indexOf('\n.att-card {'), CSS.indexOf('}', CSS.indexOf('\n.att-card {')));
  assert.match(card, /border-radius: 6px;/);
  assert.match(card, /padding: 4px 8px;/);
  assert.match(CSS, /\.att-img \{[^}]*width: 32px;[^}]*height: 32px;[^}]*object-fit: cover;/);
});

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC';

test('a picture you sent is drawn from the data: URL Codex gives, read from its file, or linked by its web address', () => {
  const data = P.attachmentCard({ kind: 'image', name: 'image', url: PNG });
  assert.deepEqual([data.dataUrl, data.thumb, data.webUrl, data.name], [PNG, '', '', 'Image']);
  const web = P.attachmentCard({ kind: 'image', name: 'image', url: 'https://example.com/chart.png' });
  assert.deepEqual([web.dataUrl, web.webUrl], ['', 'https://example.com/chart.png']);
  const file = P.attachmentCard({ kind: 'image', name: 'shot.png', path: '/w/shot.png', url: 'https://example.com/x.png' });
  assert.deepEqual([file.thumb, file.webUrl], ['/w/shot.png', 'https://example.com/x.png']);
  assert.equal(P.attachmentCard({ kind: 'image', name: 'x', url: 'data:text/html,<b>' }).dataUrl, '', 'only an image');
  assert.equal(P.attachmentCard({ kind: 'file', name: 'a.md', url: PNG }).dataUrl, '', 'only an image attachment');
  assert.match(PAGE, /if \(c\.dataUrl\) \{\n\s*const img = el\('img', 'att-img'\);\n\s*img\.alt = c\.name;\n\s*img\.src = c\.dataUrl;/);
  assert.match(PAGE, /const card = c\.webUrl \? el\('a', `att-card att-\$\{c\.kind\} image-link`\) : el\('span', `att-card att-\$\{c\.kind\}`\);/);
});

test('the view model keeps an image\'s data: URL or web address and nothing else in its place', () => {
  const s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'userMessage', text: 'look', at: 1, attachments: [{ kind: 'image', name: 'image', url: PNG }, { kind: 'image', name: 'image', url: 'https://example.com/a.png' },
      { kind: 'image', name: 'image', url: 'javascript:alert(1)' }, { kind: 'file', name: 'a.md', path: '/w/a.md', url: PNG }] }]);
  assert.deepEqual(s.items.find((it) => it.kind === 'user').attachments,
    [{ kind: 'image', name: 'image', url: PNG }, { kind: 'image', name: 'image', url: 'https://example.com/a.png' }, { kind: 'image', name: 'image' }, { kind: 'file', name: 'a.md', path: '/w/a.md' }]);
});

test('a picture you sent is read for the page whatever agentTower.chat.replyImages says; the page keeps no image in its saved state', async () => {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
  const { createFakeConversation } = require('./fake-conversation');
  const panel = createFakePanel();
  const conv = createFakeConversation({ turns: [] });
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond: () => {},
    loadImage: async () => ({ ok: true, dataUrl: PNG }), replyImages: () => false });
  try {
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'image', id: 'img1', src: '/w/reply.png' });
    panel.fromPage({ type: 'image', id: 'img2', src: '/w/shot.png', own: true });
    for (let i = 0; i < 50 && !panel.posted.some((m) => m.type === 'image'); i++) await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(panel.posted.filter((m) => m.type === 'image').map((m) => m.id), ['img2'], 'a reply\'s image waits for the setting, yours does not');
  } finally { chat.dispose(); }
  const saves = PAGE.match(/(?:api\.setState|keep)\(\{[^)]*\}\)/g) || [];
  assert.ok(saves.length > 3);
  for (const call of saves) assert.doesNotMatch(call, /attachments|dataUrl|url|items/, call);
});

test("on a Claude Code page a sent card names the file and the selection's lines, without the file's type, as Claude Code's panel does", () => {
  const typeless = { type: false };
  assert.equal(P.attachmentCard({ kind: 'file', name: 'notes.txt', path: '/w/notes.txt' }, typeless).label, '', 'notes.txt, no TXT');
  const lines = P.attachmentCard({ kind: 'selection', name: 'notes.txt', path: '/w/notes.txt', startLine: 3, endLine: 5 }, typeless);
  assert.deepEqual([lines.name, lines.label], ['notes.txt#3-5', ''], 'notes.txt#3-5, no TXT');
  assert.equal(P.attachmentCard({ kind: 'selection', name: 'notes.txt:10-12', path: '/w/notes.txt' }, typeless).label, '10-12', 'lines only in the label stay');
  assert.equal(P.attachmentCard({ kind: 'selection', name: 'notes.txt:10-12', path: '/w/notes.txt' }).label, 'TXT · 10-12', 'the other pages keep the type');
  assert.match(PAGE, /const c = P\.attachmentCard\(a, \{ type: AGENT !== 'Claude Code' \}\);/);
});

test('images pasted or dropped together count against the limit of eight while they are still being read', () => {
  const add = /function addImageFile\(file\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(add, /if \(images\.length \+ imagesReading >= MAX_IMAGES\) \{ showNote\(`A message can have at most \$\{MAX_IMAGES\} images\.`\); return; \}/,
    'the ninth of nine pasted at once is refused, though none has been read yet');
  assert.ok(add.indexOf('imagesReading++;') < add.indexOf('reader.readAsDataURL(file);'), 'a read counts from when it is asked for');
  assert.match(add, /reader\.onerror = \(\) => \{ imagesReading--;/);
  assert.match(add, /reader\.onload = \(\) => \{\n\s*imagesReading--;/, 'and stops counting once it ends, read or not');
});
