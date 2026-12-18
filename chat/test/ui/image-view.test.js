// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the larger view of a reply's image. On a Codex page it also does what Codex's own page does, beyond what
 * the other pages do: any image opens, including one drawn at full size; Download image saves it where the user
 * picks; - and + step the zoom (media/chat.js zoomStep); its alt text shows under it; Previous and Next image (and the
 * arrow keys) go through the images of its reply. On a Claude Code or OpenCode page an image drawn smaller than it is
 * opens in a box on black, as the Claude Code panel's preview (image-view-box.test.js). Esc or a click outside
 * closes it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const P = require('../../media/chat.js');
const { imageBytes } = require('../../src/host/reply-images');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));
/* Waits for `ok()` for up to two seconds, so that a loaded machine does not fail the check. */
async function until(ok) {
  for (let i = 0; i < 100 && !ok(); i++) await settle(20);
}
/* An 8x8 red PNG. */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC';

test('the zoom steps in and out from where it is, within its range', () => {
  assert.equal(P.zoomStep(1, 1), 1.1);
  assert.equal(P.zoomStep(1, -1), 0.9);
  assert.equal(P.zoomStep(0.58, 1), 0.67, 'from a fitted size to the next step up');
  assert.equal(P.zoomStep(0.58, -1), 0.5);
  assert.equal(P.zoomStep(P.ZOOMS[P.ZOOMS.length - 1], 1), P.ZOOMS[P.ZOOMS.length - 1], 'no larger than the last');
  assert.equal(P.zoomStep(P.ZOOMS[0], -1), P.ZOOMS[0], 'no smaller than the first');
  assert.equal(P.zoomStep(0, 1), 1.1, 'no scale yet is its own size');
});

test('a downloaded image is named after its file, else after the type of its data: URL', () => {
  assert.equal(P.imageFileName('/w/app/chart.png', PNG), 'chart.png');
  assert.equal(P.imageFileName('file:///w/app/my%20chart.JPG', PNG), 'my chart.JPG');
  assert.equal(P.imageFileName('C:\\w\\shot.webp', PNG), 'shot.webp');
  assert.equal(P.imageFileName(PNG, PNG), 'image.png');
  assert.equal(P.imageFileName('', 'data:image/svg+xml;base64,PHN2Zz4='), 'image.svg');
  assert.equal(P.imageFileName('/w/app/notes.txt', 'data:image/jpeg;base64,x'), 'image.jpg', 'a name that is no image\'s');
});

test('the view has Download image, the zoom, the alt text and Previous and Next image, each taking its own click', () => {
  assert.match(PAGE, /ivButton\('iv-download', 'desktop-download', 'Download image', \(\) => saveShownImage\(\)\)/);
  assert.match(PAGE, /ivButton\('iv-prev', 'chevron-left', 'Previous image', \(\) => showImageAt\(imageView\.at - 1\)\)/);
  assert.match(PAGE, /ivButton\('iv-next', 'chevron-right', 'Next image', \(\) => showImageAt\(imageView\.at \+ 1\)\)/);
  assert.match(PAGE, /ivButton\('iv-out', 'zoom-out', 'Zoom out image', \(\) => zoomImage\(-1\)\)/);
  assert.match(PAGE, /ivButton\('iv-in', 'zoom-in', 'Zoom in image', \(\) => zoomImage\(1\)\)/);
  assert.match(PAGE, /b\.addEventListener\('click', \(e\) => \{ e\.stopPropagation\(\); run\(\); \}\);/, 'a button does not close the view');
  assert.match(PAGE, /zoom\.addEventListener\('click', \(e\) => e\.stopPropagation\(\)\);/, 'nor a click between its zoom buttons');
  assert.match(PAGE, /put\(imageView\.alt, img\.alt \|\| ''\);/);
  assert.match(PAGE, /put\(imageView\.count, list\.length > 1 \? `\$\{i \+ 1\} of \$\{list\.length\}` : ''\);/);
  assert.match(PAGE, /imageView\.prev\.hidden = list\.length < 2;/, 'a reply with one image has no paging');
  assert.match(PAGE, /const list = md && AGENT === 'Codex' \? \[\.\.\.md\.querySelectorAll\('img'\)\]\.filter\(\(x\) => x\.getAttribute\('src'\) && !x\.hidden\) : \[\];/, 'the images of its reply that are drawn');
  assert.match(PAGE, /else if \(e\.key === 'ArrowLeft' \|\| e\.key === 'ArrowRight'\) \{ e\.preventDefault\(\); showImageAt\(imageView\.at \+ \(e\.key === 'ArrowLeft' \? -1 : 1\)\); \}/);
  assert.match(PAGE, /else if \(e\.key === '\+' \|\| e\.key === '=' \|\| e\.key === '-' \|\| e\.key === '0'\) \{ e\.preventDefault\(\); if \(CM && CM\.viewerZoomKey\(\)\) zoomImage\(e\.key === '0' \? 0 : e\.key === '-' \? -1 : 1\); \}/,
    'a Codex page has no zoom keys, as Codex\'s own (codex-messages.js), and the other pages\' view has no zoom');
  assert.match(PAGE, /api\.postMessage\(\{ type: 'saveImage', dataUrl, name: P\.imageFileName\(img\.dataset\.src \|\| img\.getAttribute\('src'\), dataUrl\) \}\);/);
  assert.match(PAGE, /put\(imageView\.pct, now > 0 \? `\$\{Math\.round\(now \* 100\)\}%` : ''\);/, 'the zoom in percent of its own size');
  assert.doesNotMatch(PAGE, /image-view-close/, 'still no close button');
});

test('on every agent\'s page an image drawn smaller than its size opens larger, as in the Claude Code panel; on a Claude Code or OpenCode page it opens in a box on black', () => {
  assert.match(PAGE, /if \(AGENT === 'Codex'\) box\.append\(stage, tools, prev, next, foot\);\n\s*else \{\n\s*card = el\('div', 'iv-card'\);/, 'Download, the alt text and the zoom only on a Codex page, which has its own view; on the other pages the view is the box');
  assert.match(PAGE, /function opensLarger\(img\) \{\n\s*return !!img\.getAttribute\('src'\) && P\.imageShrunk\(img\);\n\s*\}/, 'one at its own size stays on a Codex page too');
  assert.match(PAGE, /const shown = target\.closest\('\.md img'\);\n\s*if \(shown && !shown\.hidden && opensLarger\(shown\)\) \{/, 'a click opens only such an image');
  assert.match(PAGE, /if \(img\) img\.classList\.toggle\('zoomable', opensLarger\(img\)\);/, 'and only such an image has the zoom-in pointer');
  assert.equal(P.imageShrunk({ naturalWidth: 1382, naturalHeight: 832, clientWidth: 640, clientHeight: 385 }), true);
  assert.equal(P.imageShrunk({ naturalWidth: 300, naturalHeight: 200, clientWidth: 300, clientHeight: 200 }), false, 'one at its own size stays');
  const rule = (sel) => { const i = CSS.indexOf(`\n${sel} {`); assert.ok(i >= 0, sel); return CSS.slice(i, CSS.indexOf('}', i)); };
  assert.match(rule('body:not([data-agent="Codex"]) #imageView'), /padding: 16px;\n\s*background: color-mix\(in srgb, black 78%, transparent\);/);
  assert.match(rule('body:not([data-agent="Codex"]) .image-view-img'), /border: none;\n\s*border-radius: 4px;/);
});

test('the view\'s controls use theme colours, the small radius and the page\'s spacing', () => {
  const rule = (sel) => { const i = CSS.indexOf(`\n${sel} {`); assert.ok(i >= 0, sel); return CSS.slice(i, CSS.indexOf('}', i)); };
  assert.match(rule('button.iv-ctl'), /border-radius: 6px;/);
  assert.match(rule('button.iv-ctl'), /background: var\(--vscode-editorWidget-background, var\(--vscode-editor-background\)\);/);
  assert.match(rule('.image-view-img.zoomed'), /max-width: none;\n\s*max-height: none;/);
  assert.match(rule('.iv-stage'), /overflow: auto;/, 'a zoomed image scrolls');
  assert.match(rule('.iv-tools'), /top: 8px;\n\s*right: 8px;/);
  const ours = CSS.slice(CSS.indexOf('/* An image drawn smaller than it is opens larger'), CSS.indexOf('.image-missing {'));
  assert.doesNotMatch(ours, /#[0-9a-fA-F]{3,8}\b|rgba?\(/, 'no colour of its own');
});

test('the extension saves the image the view shows where the user picks, checked to be the image its URL names', async () => {
  assert.equal(imageBytes(PNG).ext, 'png');
  assert.equal(imageBytes(PNG).bytes.readUInt32BE(0), 0x89504e47);
  assert.equal(imageBytes('data:image/jpeg;base64,' + PNG.split(',')[1]), null, 'a PNG that says it is a JPEG');
  assert.equal(imageBytes('data:text/html;base64,PGI+'), null);
  assert.equal(imageBytes('/w/a.png'), null);
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.cwd = '/w/app';
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-image-save-'));
  try {
    const target = path.join(dir, 'chart.png');
    const asked = [];
    vscode.window.showSaveDialog = async (o) => { asked.push(o); return Uri.file(target); };
    panel.fromPage({ type: 'saveImage', dataUrl: PNG, name: 'chart.png' });
    await until(() => fs.existsSync(target) && fs.statSync(target).size > 0);
    assert.deepEqual(fs.readFileSync(target), imageBytes(PNG).bytes);
    assert.deepEqual([asked[0].defaultUri.fsPath, asked[0].filters, asked[0].saveLabel], [path.join('/w/app', 'chart.png'), { Images: ['png'] }, 'Save Image']);
    panel.fromPage({ type: 'saveImage', dataUrl: PNG, name: '../../etc/passwd' });
    await until(() => asked.length >= 2);
    assert.equal(asked[1].defaultUri.fsPath, path.join('/w/app', 'image.png'), 'a name that is no image\'s is not used');
    panel.fromPage({ type: 'saveImage', dataUrl: 'data:text/plain;base64,aGk=', name: 'x.png' });
    await settle();
    assert.equal(asked.length, 2, 'nothing that is not an image is offered for saving');
  } finally {
    chat.dispose();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an image a page cannot show says why on every agent\'s page, a Codex page\'s too; a reply\'s image is read up to 8 MB on a Codex page too', async () => {
  assert.match(PAGE, /else img\.replaceWith\(imageNote\(src, got\.reason\)\);/);
  assert.ok(!CSS.includes('.image-blank'), 'no grey block');
  const { MAX_BYTES, CODEX_MAX_BYTES, loadImage } = require('../../src/host/reply-images');
  assert.equal(MAX_BYTES, 8 * 1024 * 1024, "the limit for the other pages");
  assert.equal(CODEX_MAX_BYTES, 32 * 1024 * 1024);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-image-size-'));
  try {
    const big = path.join(dir, 'chart.png');
    const png = Buffer.from(PNG.split(',')[1], 'base64');
    fs.writeFileSync(big, Buffer.concat([png, Buffer.alloc(MAX_BYTES + 1024)]));
    assert.match((await loadImage(big)).reason, /over the 8 MB limit for images/);
    assert.equal((await loadImage(big, { maxBytes: CODEX_MAX_BYTES })).ok, true, 'a 9 MB picture you sent on a Codex page');
    assert.match((await loadImage(big, { maxBytes: 1e12 })).reason || 'shown', /shown/, 'no more than the Codex limit');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'codex';
  const asked = [];
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, loadImage: async (src, o) => { asked.push([src, o]); return { ok: false, reason: 'x' }; } });
  try {
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'image', id: 'img1', src: '/w/a.png' });
    await until(() => asked.length > 0);
    /* A reply's image is read up to MAX_BYTES, and the reasons it is not shown are worded for the conversation's page. */
    assert.deepEqual(asked, [['/w/a.png', { engine: 'codex' }]]);
  } finally { chat.dispose(); }
});
