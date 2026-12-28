// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * "+" of the message box on a page other than Codex's, as on Claude Code's panel: a menu of Attach file (VS Code's open
 * dialog; an image goes as an image, a PDF or a text file as one where the agent takes them, and any other file is left
 * out, as a dropped one is) and Mention file (an @ in the box).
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
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
/* Waits until `done()` holds, at most 3 s: the picked files are read on a loaded machine too. */
const until = async (done) => { for (let i = 0; i < 100 && !done(); i++) await settle(30); };

test('the menu has Attach file where the agent takes images, PDF or text files, or files, and Mention file where it reads files', () => {
  assert.deepEqual(C.addMenu({ images: true, files: true }).map((i) => [i.id, i.name, i.hint]),
    [['upload', 'Attach file', 'From your computer'], ['files', 'Mention file', 'From this project']]);
  assert.deepEqual(C.addMenu({ images: true }).map((i) => i.id), ['upload']);
  assert.deepEqual(C.addMenu({ files: true }).map((i) => i.id), ['upload', 'files']);
  assert.deepEqual(C.addMenu({ pdf: true }).map((i) => i.id), ['upload'], 'an agent that takes PDF files only');
  assert.deepEqual(C.addMenu({ text: true }).map((i) => i.id), ['upload'], 'an agent that takes text files only');
  assert.deepEqual(C.addMenu({}), [], 'nothing to add: the button is hidden');
  assert.equal(C.addMenu({ images: true, files: true })[1].title, 'Add files or folders to your message');
});

test('on the page "+" opens that menu; Attach file asks the extension, Mention file puts an @ in the box', () => {
  assert.match(PAGE, /if \(!CX\) \{\n\s*if \(menu && menu\.kind === 'add'\) closeMenu\(\); else openAdd\(\);\n\s*return;\n\s*\}/);
  assert.match(PAGE, /attachBtn\.hidden = CX \? !caps\.images : !C\.addMenu\(takes\(\)\)\.length;/);
  assert.match(PAGE, /const takes = \(\) => \(\{ images: caps\.images, files: caps\.files, pdf: caps\.pdf, text: caps\.text, anyFile: caps\.anyFile, attachBytes: caps\.attachBytes, agent: AGENT \}\);/);
  assert.match(PAGE, /if \(menu\.kind === 'add'\) \{\n\s*closeMenu\(\);\n\s*if \(it\.id === 'upload'\) api\.postMessage\(\{ type: 'attachPick' \}\);\n\s*else startMention\(\);/);
  assert.match(PAGE, /input\.setRangeText\(`\$\{before && !\/\\s\$\/\.test\(before\) \? ' ' : ''\}@`, at, input\.selectionEnd, 'end'\);/);
  assert.match(PAGE, /\} else if \(m\.type === 'attachPicked'\) \{\n\s*addPicked\(m\);/);
  assert.match(PAGE, /for \(const img of Array\.isArray\(m\.images\) \? m\.images : \[\]\) addPickedImage\(img, refused\.more\);/);
  assert.match(PAGE, /else attachBtn\.title = 'Add';/);
});

test('Attach file sends a picked image as an image and leaves out any other file the agent does not take', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'add-menu-'));
  const png = path.join(dir, 'blue.png');
  const txt = path.join(dir, 'notes.txt');
  fs.writeFileSync(png, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  fs.writeFileSync(txt, 'hello');
  const vscode = createFakeVscode();
  const asked = [];
  vscode.window.showOpenDialog = async (o) => { asked.push(o); return [Uri.file(png), Uri.file(txt)]; };
  const run = async (images) => {
    const panel = createFakePanel();
    const added = [];
    const conversation = { engine: 'claude', on: () => () => {}, send() {}, abort() {}, setModel: async () => {}, dispose() {},
      attachments: () => ({ images, files: true, selection: false }) };
    const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {},
      findFiles: async () => [], addFiles: (paths) => { added.push(paths); return { refs: paths.map((p) => ({ token: `@${path.basename(p)}`, path: p, name: path.basename(p), rel: path.basename(p) })), note: '' }; } });
    try {
      panel.fromPage({ type: 'ready' });
      panel.fromPage({ type: 'attachPick' });
      await until(() => panel.posted.some((m) => m.type === 'attachPicked'));
      await settle(60);
      return { posted: panel.posted, added };
    } finally { chat.dispose(); }
  };
  const withImages = await run(true);
  assert.equal(asked[0].canSelectMany, true);
  assert.equal(asked[0].canSelectFolders, false);
  assert.deepEqual(withImages.posted.filter((m) => m.type === 'attachPicked').map((m) => m.images.map((i) => [i.name, i.dataUrl])),
    [[['blue.png', `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64')}`]]]);
  assert.deepEqual(withImages.posted.filter((m) => m.type === 'attachPicked').map((m) => m.refused), [{ empty: [], unsupported: ['notes.txt'] }],
    'a text file where the agent takes no text files');
  const noImages = await run(false);
  assert.deepEqual(noImages.posted.filter((m) => m.type === 'attachPicked').map((m) => [m.images, m.refused]), [[[], { empty: [], unsupported: ['blue.png', 'notes.txt'] }]],
    'an agent without images leaves the image out too');
  for (const r of [withImages, noImages]) {
    assert.deepEqual(r.added, [], 'no picked file becomes an @ reference');
    assert.equal(r.posted.filter((m) => m.type === 'compose').length, 0);
  }
});
