// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the chat page draws an image a reply gives (media/chat.js, media/chat.css): the image itself once the extension
 * has read it; while it loads, and when it cannot be shown, a box in its place that says which, above the image's path;
 * a box saying the image did not load when the extension does not answer; and a web image shown as a link.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const rule = (sel) => {
  const at = CSS.indexOf(`\n${sel} {`);
  assert.ok(at >= 0, `${sel} has a rule`);
  return CSS.slice(at, CSS.indexOf('}', at));
};

test('a loading image and one that cannot be shown get a box with a note and, under it, the path', () => {
  assert.match(PAGE, /const IMAGE_LOADING = 'Loading the image…';/);
  assert.match(PAGE, /const IMAGE_LATE = 'The image did not load\. Reopen the conversation to show it\.';/);
  assert.match(PAGE, /box\.append\(el\('span', 'image-note-text', text\)\);\n\s*if \(src\) box\.append\(el\('span', 'image-note-path', src\)\);/);
  const draw = PAGE.slice(PAGE.indexOf('function drawImage('), PAGE.indexOf('function imageLate('));
  assert.match(draw, /img\.hidden = true;\n\s*if \(!loadingNote\(img\)\) img\.before\(imageNote\(src, IMAGE_LOADING, 'image-loading'\)\);/, 'the box stands in while it loads');
  assert.match(draw, /if \(got\.state === 'ok'\) \{ img\.hidden = false; img\.src = got\.url; img\.title = img\.alt \|\| src; whenLaidOut\(img\); \}/);
  assert.match(draw, /else img\.replaceWith\(imageNote\(src, got\.reason\)\);/, 'the reason the extension gave, then the path, on every agent\'s page');
  assert.match(PAGE, /setTimeout\(\(\) => imageLate\(id\), IMAGE_WAIT_MS\);/, 'an unanswered image is given up on');
  assert.match(rule('.md img.reply-image[hidden]'), /display: none;/);
  assert.match(rule('.image-note-path'), /font-family: var\(--vscode-editor-font-family, monospace\);/);
  assert.match(rule('.image-note-path'), /color: var\(--muted\);/);
  assert.match(PAGE, /closest\('a, pre, code, \.image-missing, \.image-blocked'\) \? NodeFilter\.FILTER_REJECT/, 'a path in the box is not made a link, which would colour it');
  assert.match(rule('.image-missing'), /border: 1px dashed var\(--vscode-input-border, var\(--rule\)\);/);
});

test('a reply image is drawn at most 640 by 480, and a web image stays a link named by its words that says on hover it is not loaded', () => {
  const img = rule('.md img.reply-image');
  assert.match(img, /max-width: min\(100%, 640px\);\n\s*max-height: min\(480px, 70vh\);/);
  assert.match(PAGE, /const shown = P\.imageLink\(raw, img\.alt, AGENT\);\n[\s\S]{0,300}?\n\s*const a = el\('a', shown\.file \? 'image-link image-file' : 'image-link', shown\.text\);\n\s*a\.setAttribute\('href', raw\);\n\s*if \(shown\.title\) a\.title = shown\.title;/);
  assert.deepEqual(require('../../media/chat.js').imageLink('https://example.com/a.png', 'a', 'OpenCode'), { text: 'a', title: 'Web images are not loaded here. Click to open in the browser.', file: false, link: true });
});

test('a web image is a link from the start and a local one waits without a src, so the page asks for nothing its policy refuses', () => {
  assert.match(PAGE, /if \(\/\^https\?:\\\/\\\/\/i\.test\(src\)\) return `<a class="image-link" href="\$\{esc\(src\)\}" title="\$\{webTip\}">\$\{esc\(alt \|\| src\)\}<\/a>`;/);
  assert.match(PAGE, /return `<img data-src="\$\{esc\(src\)\}" alt="\$\{esc\(alt\)\}">`;/);
  assert.match(PAGE, /const raw = img\.getAttribute\('src'\) \|\| img\.getAttribute\('data-src'\) \|\| '';/);
});

test('with agentTower.chat.replyImages off an image is its words and its path, and turning it on or off draws the replies again', () => {
  assert.match(PAGE, /const imageOff = \(src, alt\) => imageNote\(IMG_DATA\.test\(src\) \? '' : src, alt \|\| 'Image', 'image-off'\);/,
    'a Codex page too');
  assert.match(PAGE, /if \(!caps\.replyImages && C\.imageKind\(src, true\) !== 'link'\) \{ img\.replaceWith\(imageOff\(src, img\.alt\)\); continue; \}/);
  assert.match(PAGE, /if \(imagesWere !== caps\.replyImages\) for \(const e of nodes\.values\(\)\) if \(e\.body && typeof e\.rendered === 'string'\) scheduleRender\(e\);/,
    'only the rows whose text was drawn');
});

test('the host sends caps.replyImages from the setting, and reads no image while it is off', async () => {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
  let on = false;
  const read = [];
  const conv = { id: 'thr-9', engine: 'claude', on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {} };
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {},
    loadImage: async (src) => { read.push(src); return { ok: true, dataUrl: 'data:image/png;base64,AA==' }; }, replyImages: () => on });
  panel.fromPage({ type: 'ready' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(panel.posted.filter((m) => m.type === 'caps').pop().replyImages, false);
  panel.fromPage({ type: 'image', id: 'img1', src: '/w/a.png' });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(read, []);
  on = true;
  chat.postCaps();
  assert.equal(panel.posted.filter((m) => m.type === 'caps').pop().replyImages, true);
  panel.fromPage({ type: 'image', id: 'img2', src: '/w/a.png' });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(read, ['/w/a.png']);
  chat.dispose();
});

/* chat.js's handler of an image in the log that has loaded, run with stand-ins for the log's state: `stick` (the log
   follows its end), scrollEnd and schedulePin recording their calls. */
function imageLoaded(stick) {
  const at = PAGE.indexOf('  function logImageLoaded(e) {');
  assert.ok(at > 0, 'chat.js has a handler for an image in the log that has loaded');
  const end = PAGE.indexOf('\n  }\n', at);
  const calls = [];
  // eslint-disable-next-line no-new-func
  const fn = new Function('stick', 'scrollEnd', 'schedulePin', `${PAGE.slice(at, end + 4)}\nreturn logImageLoaded;`)(
    stick, () => calls.push('end'), () => calls.push('pin'));
  return { fn, calls };
}

test('an image in the log that loads after its row was drawn takes a log following its end back to it at once', () => {
  assert.match(PAGE, /\n {2}log\.addEventListener\('load', logImageLoaded, true\);\n/, 'every image in the log, on every agent\'s page');
  const followed = imageLoaded(true);
  followed.fn({ target: { tagName: 'IMG' } });
  assert.deepEqual(followed.calls, ['end', 'pin'], 'scrolled back in the same task, not a frame later, and the pin placed again');
  const away = imageLoaded(false);
  away.fn({ target: { tagName: 'IMG' } });
  assert.deepEqual(away.calls, ['pin'], 'a log read away from its end stays where it is');
  const other = imageLoaded(true);
  other.fn({ target: { tagName: 'LINK' } });
  assert.deepEqual(other.calls, ['pin'], 'what else loads in the log does not move it');
});
