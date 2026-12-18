// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The larger view of an image on a Claude Code or OpenCode page, drawn as the Claude Code panel's preview is: a box
 * over the page headed by the image's name (media/chat.js pictureName, viewerName), with Open in editor where the image
 * is a data: URL the panel opens (opensAsPicture) and Close preview (Esc); a click outside the box closes it, one in it
 * does not, Tab goes between its buttons and the focus starts on Close. A picture sent with a message has a card that
 * is a button opening that view. Open in editor shows the picture in an editor tab beside the conversation, one tab for
 * the latest (src/host/diagram-tab.js openPicture). A Codex page keeps its own view.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const tab = require('../../src/host/diagram-tab');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
/* An 8x8 red PNG. */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC';

test("the box header shows the file's name, or Image and a number for a pasted or sent picture, counted among the pictures sent together", () => {
  assert.equal(P.pictureName('chart.png'), 'chart.png');
  assert.equal(P.pictureName('image.png'), 'Image', 'a pasted picture alone');
  assert.equal(P.pictureName('image.png', 1, 2), 'Image 2', 'the second of two');
  assert.equal(P.pictureName('', 0, 3), 'Image 1', 'a sent picture with no name');
  assert.equal(P.pictureName('image 2', 0, 1), 'Image');
  assert.equal(P.pictureName('  my image.png ', 0, 2), 'my image.png', "a file's own name, though others went with it");
  assert.equal(P.pictureName(undefined), 'Image');
});

test('Open in editor is offered for a PNG, JPEG, GIF or WebP given as base64, as in the panel', () => {
  assert.equal(P.opensAsPicture(PNG), true);
  assert.equal(P.opensAsPicture('data:image/jpeg;base64,/9j/4AAQ'), true);
  assert.equal(P.opensAsPicture('data:image/svg+xml;base64,PHN2Zz4='), false, 'not an SVG');
  assert.equal(P.opensAsPicture('data:image/png,abc'), false, 'not without base64');
  assert.equal(P.opensAsPicture('https://example.com/a.png'), false);
  assert.equal(P.opensAsPicture(`data:image/png;base64,${'A'.repeat(P.PICTURE_MAX)}`), false, 'not when the data is longer than PICTURE_MAX');
  assert.equal(P.opensAsPicture(undefined), false);
});

test("on a Claude Code or OpenCode page the view is a box like the panel's, with the name as its header and Open in editor and Close preview", () => {
  const build = PAGE.slice(PAGE.indexOf('function buildImageView() {'), PAGE.indexOf('function opensLarger(img) {'));
  assert.match(build, /if \(AGENT === 'Codex'\) box\.append\(stage, tools, prev, next, foot\);/, "a Codex page's view as it was");
  assert.match(build, /open = ivButton\('iv-open', 'screen-full', 'Open in editor', \(\) => openShownPicture\(\)\);/);
  assert.match(build, /close = ivButton\('iv-close', 'close', 'Close preview \(Esc\)', \(\) => closeImage\(\)\);/);
  assert.match(build, /head\.append\(title, open, close\);\n\s*card\.append\(head, stage\);/, 'the name, then the two buttons, the image under them');
  assert.match(build, /card\.addEventListener\('click', \(e\) => e\.stopPropagation\(\)\);/, 'a click in the box does not close it');
  assert.match(build, /box\.addEventListener\('click', \(e\) => \{ e\.stopPropagation\(\); closeImage\(\); \}\);/, 'a click outside the box closes it');
  assert.match(PAGE, /imageView\.name = imageView\.card \? viewerName\(img\) : '';/);
  assert.match(PAGE, /put\(imageView\.title, imageView\.name\);/);
  assert.match(PAGE, /imageView\.open\.hidden = !P\.opensAsPicture\(imageView\.shown\.getAttribute\('src'\) \|\| ''\);/, 'Open in editor only for a picture the panel opens');
  assert.match(PAGE, /\(imageView\.close \|\| imageView\.box\)\.focus\(\{ preventScroll: true \}\);/, 'the focus starts on Close preview');
  assert.match(PAGE, /const buttons = imageView\.card \? \[imageView\.open, imageView\.close\]\.filter\(\(b\) => !b\.hidden\) : \[\];/, 'Tab goes between the buttons shown');
  const name = PAGE.slice(PAGE.indexOf('function viewerName(img) {'), PAGE.indexOf('function openImage(img) {'));
  assert.match(name, /P\.pictureName\(chip \? img\.alt : card \? '' : img\.getAttribute\('alt'\), own \? set\.indexOf\(own\) : 0, own \? set\.length : 1\)/,
    "a picture in the message box is named by its file's name, a sent one by its number among its message's pictures, any other by its alt text");
  const opens = PAGE.slice(PAGE.indexOf('function openShownPicture() {'), PAGE.indexOf('function showImageAt(i) {'));
  assert.match(opens, /api\.postMessage\(\{ type: 'openPicture', dataUrl: src, name: imageView\.name \|\| 'Image', width: Math\.round\(img\.naturalWidth \* half\), height: Math\.round\(img\.naturalHeight \* half\) \}\);\n\s*closeImage\(\);/,
    'Open in editor sends the picture, its name and its size, and the box closes');
  assert.match(opens, /const half = \(window\.devicePixelRatio \|\| 1\) >= 2 && img\.naturalWidth >= 2000 \? 0\.5 : 1;/, 'on a high-density screen a picture 2000 pixels wide or more opens at half size, as in the panel');
});

test("the box's look: centred, at least 220 by 150, framed on the raised background; the name in its header bold and truncated, its buttons muted", () => {
  const rule = (sel) => { const i = CSS.indexOf(`\n${sel} {`); assert.ok(i >= 0, sel); return CSS.slice(i, CSS.indexOf('}', i)); };
  const card = rule('.iv-card');
  for (const d of ['min-width: min(220px, 100%);', 'min-height: min(150px, 100%);', 'border-radius: 10px;', 'background: var(--at-raised, var(--vscode-editorWidget-background));', 'overflow: hidden;']) assert.ok(card.includes(d), d);
  assert.match(rule('body:not([data-agent="Codex"]) #imageView.iv-boxed'), /align-items: center;\n\s*justify-content: center;\n\s*cursor: default;/);
  const title = rule('.iv-title');
  for (const d of ['text-overflow: ellipsis;', 'white-space: nowrap;', 'font-weight: 600;']) assert.ok(title.includes(d), d);
  assert.match(rule('.iv-head'), /border-bottom: 1px solid var\(--at-hairline, var\(--rule\)\);/);
  assert.match(rule('.iv-head button.iv-ctl'), /background: transparent;/);
  assert.match(rule('body:not([data-agent="Codex"]) .iv-card .image-view-img'), /repeating-conic-gradient/, 'a transparent picture on a checkerboard');
});

test("a picture sent with a message is a button that opens the view, by a click or Enter or Space", () => {
  const el = PAGE.slice(PAGE.indexOf('function attachmentEl(a) {'), PAGE.indexOf('function drawAttImage(img) {'));
  assert.match(el, /if \(c\.dataUrl \|\| c\.thumb\) \{\n\s*card\.setAttribute\('role', 'button'\);\n\s*card\.tabIndex = 0;/);
  assert.match(el, /const pic = \(e\.key === 'Enter' \|\| e\.key === ' '\) && e\.target === card \? card\.querySelector\('img\.att-img'\) : null;/);
  assert.match(el, /openImage\(pic\);/);
  assert.match(PAGE, /const att = target\.closest\('\.att-card'\);\n\s*if \(att\) \{\n\s*const pic = att\.querySelector\('img\.att-img'\);\n\s*if \(pic && pic\.getAttribute\('src'\)\) \{ e\.preventDefault\(\); openImage\(pic\); return; \}/, 'a click on it opens the view');
});

/* A chat panel whose editor records the tabs it opens; each tab can be closed. */
function setup() {
  const vscode = createFakeVscode();
  vscode.ViewColumn = { Active: -1, Beside: -2 };
  const opened = [];
  vscode.window.createWebviewPanel = (viewType, title, show, options) => {
    const shut = [];
    const p = { viewType, title, show, options, webview: { html: '' }, revealed: [],
      reveal: (c, keep) => p.revealed.push([c, keep]), onDidDispose: (fn) => shut.push(fn), close: () => shut.forEach((f) => f()) };
    opened.push(p);
    return p;
  };
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }), listModels: async () => [], respond: () => {} });
  return { vscode, panel, chat, opened };
}

test('Open in editor shows the picture at its own size in a tab beside the conversation, named after the picture and running no script; the next picture reuses that tab', () => {
  const { panel, opened } = setup();
  panel.viewColumn = 2;
  try {
    panel.fromPage({ type: 'openPicture', dataUrl: PNG, name: 'Image 1', width: 8, height: 8 });
    assert.equal(opened.length, 1);
    const t = opened[0];
    assert.deepEqual([t.viewType, t.title, t.show, t.options], ['agentTower.chat.picture', 'Image 1', { viewColumn: 3, preserveFocus: false }, { enableScripts: false, localResourceRoots: [] }]);
    assert.match(t.webview.html, /Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline';"/);
    assert.ok(t.webview.html.includes(`<img src="${PNG}" alt="Image 1" width="8" height="8">`));
    assert.doesNotMatch(t.webview.html, /<script/);
    assert.match(t.webview.html, /<label><input type="checkbox"[^>]*><img /, 'a click switches between fitting the tab and its own size');
    panel.fromPage({ type: 'openPicture', dataUrl: PNG, name: 'chart.png', width: 4, height: 4 });
    assert.equal(opened.length, 1, 'the same tab');
    assert.equal(t.title, 'chart.png');
    assert.ok(t.webview.html.includes('alt="chart.png" width="4" height="4"'));
    assert.deepEqual(t.revealed, [[3, false]], 'brought to the front');
    panel.fromPage({ type: 'openPicture', dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=', name: 'x', width: 4, height: 4 });
    assert.equal(t.title, 'chart.png', 'an SVG opens nothing');
    t.close();
    panel.fromPage({ type: 'openPicture', dataUrl: PNG, name: '', width: 8, height: 8 });
    assert.equal(opened.length, 2, 'a new tab once that one is closed');
    assert.equal(opened[1].title, 'Image', 'a picture without a name is Image');
    opened[1].close();
  } finally { panel.dispose(); }
});

test("the picture's tab takes a PNG, JPEG, GIF or WebP with a size; its title keeps the end of a long name", () => {
  assert.equal(tab.pictureOf({ dataUrl: 'data:image/png,abc', width: 1, height: 1 }), null);
  assert.equal(tab.pictureOf({ dataUrl: PNG, width: 0, height: 1 }), null);
  assert.equal(tab.pictureOf({ dataUrl: `data:image/png;base64,${'A'.repeat(tab.MAX_PICTURE)}`, width: 1, height: 1 }), null);
  const long = `${'a'.repeat(50)}.png`;
  const p = tab.pictureOf({ dataUrl: PNG, name: long, width: 1.2, height: 3 });
  assert.equal(p.width, 2);
  assert.equal(p.name, long);
  assert.equal(p.title, `\u2026${long.slice(long.length - tab.PICTURE_TITLE_MAX + 1)}`);
  assert.equal([...p.title].length, tab.PICTURE_TITLE_MAX);
  assert.match(tab.picturePage(tab.pictureOf({ dataUrl: PNG, name: '<b>"x"', width: 1, height: 1 })), /<title>&lt;b&gt;&quot;x&quot;<\/title>/);
  assert.equal(tab.openPicture({ window: {} }, { dataUrl: PNG, width: 1, height: 1 }), null, 'an editor that opens no tabs');
});
