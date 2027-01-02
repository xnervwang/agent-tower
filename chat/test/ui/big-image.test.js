// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An image larger than a message carries goes in made smaller, not left out: how far each agent's page makes it smaller
 * (media/composer.js imageFit), how a picture is made smaller (fitImage, with stand-in tools for the browser's decoder
 * and canvas), a conversation's page adding one pasted, dropped or picked (media/chat.js addImageFile, run on its own
 * as sketch-reopen.test.js runs it), and the extension reading a picked image larger than a message carries for the
 * page to make smaller: Attach file (src/ui/chat-panel.js pickAttachments), Codex's Files and folders
 * (src/host/codex-chrome.js pick) and the home page's (src/host/chat-sidebar.js picturesOf), with the home page told
 * whose it is (homeCodex's `agent`).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../../media/composer.js');
const chatText = require('./page-text');

const PAGE = chatText.script();
const MB = 1024 * 1024;
/* The most of a picked image's file the extension reads (C.IMAGE_READ_MAX). */
const READ_MAX = 64 * MB;

/* Stand-ins for the browser's decoder and canvas: a picture of `width` by `height`, and an encoding of it whose size
   `sizeOf(width, height, type, quality)` gives; `calls` lists what was drawn and written, `closed` whether the
   picture was let go. `decode` false: the file does not read as an image. */
function tools({ width = 3000, height = 2000, sizeOf = () => MB, decode = true } = {}) {
  const t = { calls: [], closed: 0 };
  t.decode = async () => {
    t.calls.push(['decode']);
    if (!decode) throw new Error('not an image');
    return { width, height, close: () => { t.closed += 1; } };
  };
  t.encode = async (pic, w, h, type, quality) => {
    t.calls.push([w, h, type, quality]);
    const n = sizeOf(w, h, type, quality);
    return n > 0 ? new Blob([Buffer.alloc(n, 7)], { type }) : null;
  };
  t.File = File;
  return t;
}
const picture = (bytes, name = 'shot.png', type = 'image/png') => new File([Buffer.alloc(bytes, 1)], name, { type });
const encodings = (t) => t.calls.filter((c) => c[0] !== 'decode');

test('how far each agent\'s page makes an image smaller: as its own program does, within what a message carries', () => {
  assert.equal(C.MAX_IMAGE_BYTES, 5 * MB);
  assert.deepEqual(C.imageFit('Claude Code'), { bytes: 5 * MB, side: 2000 }, 'Claude Code to 2000 pixels on its longest side');
  assert.deepEqual(C.imageFit('OpenCode'), { bytes: 3932160, side: 2000 }, 'OpenCode within 2000 by 2000 and 5 MiB of base64');
  assert.deepEqual(C.imageFit('Codex'), { bytes: 5 * MB, side: 0 }, 'Codex at its own size, made smaller again by Codex');
  assert.deepEqual(C.imageFit('Antigravity'), { bytes: 5 * MB, side: 0 });
  assert.deepEqual(C.imageFit('toString'), { bytes: 5 * MB, side: 0 }, 'only its own names');
  assert.deepEqual(C.imageFit('OpenCode', 2 * MB), { bytes: 2 * MB, side: 2000 }, 'no more than the message has left');
  assert.deepEqual([C.IMAGE_READ_MAX, C.MAX_DOCUMENTS_BYTES], [READ_MAX, READ_MAX], 'the extension reads a picked image as large as the files a message carries');
});

test('a picture no larger than the message carries is the file itself, read as it is', async () => {
  const t = tools();
  const f = picture(5 * MB);
  assert.deepEqual(await C.fitImage(f, C.imageFit('Claude Code'), t), { file: f });
  assert.deepEqual(t.calls, [], 'not even decoded');
});

test('a larger one is drawn at its agent\'s side in its own type, then as JPEG at falling quality, then smaller', async () => {
  /* A PNG of 3000 by 2000 for Claude Code: 2000 by 1333, a PNG of it 6 MB, a JPEG at 0.9 4 MB. */
  let t = tools({ sizeOf: (w, h, type) => (type === 'image/png' ? 6 * MB : 4 * MB) });
  let r = await C.fitImage(picture(14 * MB), C.imageFit('Claude Code'), t);
  assert.deepEqual(encodings(t), [[2000, 1333, 'image/png', undefined], [2000, 1333, 'image/jpeg', 0.9]]);
  assert.deepEqual([r.width, r.height, r.file.type, r.file.size, r.file.name], [2000, 1333, 'image/jpeg', 4 * MB, 'shot.png']);
  assert.equal(t.closed, 1, 'the picture is let go');
  /* Codex: its own size first. */
  t = tools({ width: 9000, height: 1200, sizeOf: () => 3 * MB });
  r = await C.fitImage(picture(6 * MB), C.imageFit('Codex'), t);
  assert.deepEqual(encodings(t), [[9000, 1200, 'image/png', undefined]]);
  assert.equal(r.file.size, 3 * MB);
  /* A JPEG is written as a JPEG only; a WebP as a WebP first; a GIF as a PNG. */
  t = tools({ sizeOf: (w, h, type, q) => (q === 0.7 ? MB : 9 * MB) });
  await C.fitImage(picture(6 * MB, 'p.jpg', 'image/jpeg'), C.imageFit('Codex'), t);
  assert.deepEqual(encodings(t).map((c) => [c[2], c[3]]), [['image/jpeg', 0.9], ['image/jpeg', 0.8], ['image/jpeg', 0.7]]);
  t = tools({ sizeOf: () => MB });
  await C.fitImage(picture(6 * MB, 'p.webp', 'image/webp'), C.imageFit('Codex'), t);
  assert.deepEqual(encodings(t).map((c) => c[2]), ['image/webp']);
  t = tools({ sizeOf: () => MB });
  await C.fitImage(picture(6 * MB, 'p.gif', 'image/gif'), C.imageFit('Codex'), t);
  assert.deepEqual(encodings(t).map((c) => c[2]), ['image/png']);
  /* Too large at every encoding: the next size down by how far the smallest was over (the bytes go with the area),
     16 MB for 5: the sides times sqrt(5 / 16) * 0.95. */
  t = tools({ width: 2000, height: 1000, sizeOf: (w, h) => (w * h > 1000000 ? 16 * MB : MB) });
  r = await C.fitImage(picture(20 * MB), C.imageFit('Claude Code'), t);
  let sizes = [...new Set(encodings(t).map((c) => `${c[0]}x${c[1]}`))];
  assert.deepEqual(sizes, ['2000x1000', '1062x531']);
  assert.equal(r.file.size, MB);
  /* Far over: at most half the sides; a little over: still a quarter off them. */
  t = tools({ width: 2000, height: 1000, sizeOf: (w) => (w > 1000 ? 80 * MB : MB) });
  await C.fitImage(picture(20 * MB), C.imageFit('Claude Code'), t);
  sizes = [...new Set(encodings(t).map((c) => c[0]))];
  assert.deepEqual(sizes, [2000, 1000]);
  t = tools({ width: 2000, height: 1000, sizeOf: (w) => (w > 1500 ? 5.2 * MB : MB) });
  await C.fitImage(picture(20 * MB), C.imageFit('Claude Code'), t);
  sizes = [...new Set(encodings(t).map((c) => c[0]))];
  assert.deepEqual(sizes, [2000, 1500]);
});

test('a picture the page cannot read, or cannot make small enough down to 200 pixels, is said to be so', async () => {
  assert.deepEqual(await C.fitImage(picture(6 * MB), C.imageFit('Claude Code'), tools({ decode: false })), { why: 'unread' });
  assert.deepEqual(await C.fitImage(picture(6 * MB), C.imageFit('Claude Code'), tools({ sizeOf: () => 0 })), { why: 'unread' }, 'nothing drawn at all');
  const t = tools({ sizeOf: () => 6 * MB });
  assert.deepEqual(await C.fitImage(picture(6 * MB), C.imageFit('Claude Code'), t), { why: 'size' });
  const longest = encodings(t).map((c) => Math.max(c[0], c[1]));
  assert.equal(Math.min(...longest), C.FIT_LEAST_SIDE, 'down to the least side, no further');
  assert.ok(new Set(longest).size <= 9, `a few sizes, not a long walk (${new Set(longest).size})`);
  assert.equal(t.closed, 1);
  assert.equal(C.IMAGE_WORDS.unfit('shot.png', 5 * MB), 'shot.png could not be made smaller than 5 MB and was not added.');
  assert.equal(C.IMAGE_WORDS.unfit('', 3932160), 'The image could not be made smaller than 3.75 MB and was not added.');
  assert.equal(C.IMAGE_WORDS.unread('x.png'), 'x.png could not be read as an image.');
  assert.equal(C.IMAGE_WORDS.unpicked('big.png'), 'big.png is larger than 64 MB and was not added.');
});

/* The page's addImageFile on its own, for `agent`'s page, with the documents `held` (their sizes) and the limit of a
   message's files and images `attachBytes` (an OpenCode page's), the picture made smaller with `t`. */
function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a);
  assert.ok(a > 0 && b > a, `the page has ${from.trim()}`);
  return PAGE.slice(a, b);
}
class Reader {
  readAsDataURL(file) {
    file.arrayBuffer().then((b) => { this.result = `data:${file.type};base64,${Buffer.from(b).toString('base64')}`; this.onload(); }, () => this.onerror());
  }
}
function page({ agent = 'Claude Code', attachBytes = 0, held = [], t = tools() } = {}) {
  const images = [];
  const later = [];
  const deps = {
    AGENT: agent, caps: { images: true, attachBytes }, images, MAX_IMAGES: 8, MAX_IMAGE_BYTES: 5 * MB, FileReader: Reader, window: {},
    C: { ...C, imageTools: () => t }, heldDocuments: () => held, takes: () => ({ attachBytes, agent }),
    renderAttachments: () => {}, leftOutLater: (w) => later.push(w),
  };
  const names = Object.keys(deps);
  const body = slice('  let imagesReading = 0;', '\n  /* What the agent takes from the computer');
  const made = new Function(...names, `let attSeq = 0;\n${body}\nreturn { addImageFile, imageBytes };`)(...names.map((n) => deps[n]));
  return { images, later, t, ...made };
}
const until = async (done) => { for (let i = 0; i < 200 && !done(); i++) await new Promise((r) => setTimeout(r, 5)); };
const bytesOf = (img) => Buffer.from(img.data, 'base64').length;

test('on each agent\'s page an image pasted, dropped or picked that is larger than a message carries goes in made smaller', async () => {
  for (const [agent, side] of [['Claude Code', 2000], ['OpenCode', 2000], ['Codex', 3000], ['Antigravity', 3000]]) {
    const p = page({ agent, t: tools({ sizeOf: (w) => (w <= 2000 ? 3 * MB : 4.5 * MB) }) });
    const more = [];
    let ok = null;
    p.addImageFile(picture(14 * MB), more, { settled: (v) => { ok = v; } });
    await until(() => ok !== null);
    assert.deepEqual([ok, more, p.later], [true, [], []], `${agent}: in, nothing said`);
    assert.equal(p.images.length, 1);
    assert.equal(encodings(p.t)[0][0], side, `${agent}: drawn at ${side} pixels on its longest side first`);
    assert.ok(bytesOf(p.images[0]) <= C.imageFit(agent).bytes, `${agent}: no larger than the message carries`);
    assert.equal(p.images[0].name, 'shot.png');
    assert.match(p.images[0].url, /^data:image\/png;base64,/);
  }
});

test('an image no larger than a message carries goes in as it is, without being drawn again', async () => {
  const p = page();
  p.addImageFile(picture(5 * MB), []);
  await until(() => p.images.length);
  assert.equal(bytesOf(p.images[0]), 5 * MB);
  assert.deepEqual(p.t.calls, []);
});

test('on an OpenCode page an image is made to fit what the message has left beside its files', async () => {
  const t = tools({ sizeOf: (w, h, type, q) => (type === 'image/png' ? 3 * MB : q === 0.9 ? 1.5 * MB : MB) });
  const p = page({ agent: 'OpenCode', attachBytes: 7 * MB, held: [5 * MB], t });
  p.addImageFile(picture(3 * MB), []);
  await until(() => p.images.length);
  assert.equal(p.images.length, 1);
  assert.equal(p.images[0].mediaType, 'image/jpeg', 'smaller than the 2 MB left, as a JPEG');
  assert.equal(bytesOf(p.images[0]), 1.5 * MB);
  const full = page({ agent: 'OpenCode', attachBytes: 7 * MB, held: [7 * MB], t: tools() });
  const more = [];
  full.addImageFile(picture(MB), more);
  assert.deepEqual(more, [C.overMessageNote(['shot.png'], { attachBytes: 7 * MB, agent: 'OpenCode' })], 'no room at all: left out as before');
  assert.deepEqual(full.t.calls, []);
  const tight = page({ agent: 'OpenCode', attachBytes: 7 * MB, held: [6.9 * MB], t: tools({ sizeOf: () => MB }) });
  tight.addImageFile(picture(2 * MB), []);
  await until(() => tight.later.length);
  assert.deepEqual(tight.later, [C.overMessageNote(['shot.png'], { attachBytes: 7 * MB, agent: 'OpenCode' })], 'too little room to make it fit: the message has no room for it');
});

test('an image the page cannot read or make small enough is left out with why, its place given back', async () => {
  const unread = page({ t: tools({ decode: false }) });
  unread.addImageFile(picture(6 * MB, 'odd.png'), []);
  await until(() => unread.later.length);
  assert.deepEqual(unread.later, ['odd.png could not be read as an image.']);
  const big = page({ t: tools({ sizeOf: () => 6 * MB }) });
  big.addImageFile(picture(6 * MB, 'noise.png'), []);
  await until(() => big.later.length);
  assert.deepEqual(big.later, ['noise.png could not be made smaller than 5 MB and was not added.']);
  assert.equal(big.imageBytes(), 0, 'what it was counted for while it was made smaller is let go');
  for (let i = 0; i < 8; i++) big.addImageFile(picture(10 + i, `p${i}.png`), []);
  await until(() => big.images.length === 8);
  assert.equal(big.images.length, 8, 'and so is its place among the 8');
});

test('an image Attach file did not read for its size is named as larger than the extension reads', () => {
  const add = slice('  function addPickedImage(img, more) {', '\n  /* What Attach file picked, as the extension read it');
  const more = [];
  new Function('C', 'addImageFile', 'MAX_IMAGE_BYTES', `${add}\nreturn addPickedImage;`)(C, () => { throw new Error('not read'); }, 5 * MB)({ name: 'huge.png', size: READ_MAX + 1 }, more);
  assert.deepEqual(more, ['huge.png is larger than 64 MB and was not added.']);
});

/* A sparse file of `size` bytes: its size is there for stat() without its bytes written. */
function sparse(file, size) {
  fs.writeFileSync(file, '');
  fs.truncateSync(file, size);
  return file;
}

test('Attach file reads an image larger than a message carries for the page to make smaller, up to as much as the files of a message', async (t) => {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'big-image-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const big = path.join(dir, 'screen.png');
  fs.writeFileSync(big, Buffer.alloc(6 * MB, 3));
  const huge = sparse(path.join(dir, 'huge.png'), READ_MAX + 1);
  const vscode = createFakeVscode();
  vscode.window.showOpenDialog = async () => [Uri.file(big), Uri.file(huge)];
  const panel = createFakePanel();
  const conversation = { engine: 'claude', on: () => () => {}, send() {}, abort() {}, setModel: async () => {}, dispose() {},
    attachments: () => ({ images: true, files: true, selection: false }) };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(path.join(__dirname, '..', '..')), conversation, listModels: async () => [], respond() {},
    findFiles: async () => [], addFiles: () => ({ refs: [], note: '' }) });
  t.after(() => chat.dispose());
  panel.fromPage({ type: 'ready' });
  panel.fromPage({ type: 'attachPick' });
  for (let i = 0; i < 200 && !panel.posted.some((m) => m.type === 'attachPicked'); i++) await new Promise((r) => setTimeout(r, 10));
  const m = panel.posted.find((x) => x.type === 'attachPicked');
  assert.deepEqual(m.images.map((i) => [i.name, typeof i.dataUrl === 'string' ? Buffer.from(i.dataUrl.split(',')[1], 'base64').length : 0, i.size || 0]),
    [['screen.png', 6 * MB, 0], ['huge.png', 0, READ_MAX + 1]]);
});

test('Codex\'s Files and folders and the home page\'s pick read an image larger than a message carries as an image', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'big-image-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const big = path.join(dir, 'screen.png');
  fs.writeFileSync(big, Buffer.alloc(6 * MB, 3));
  const huge = sparse(path.join(dir, 'huge.png'), READ_MAX + 1);
  const posts = [];
  const vscode = { env: {}, commands: {}, Uri: { file: (p) => ({ fsPath: p }) }, window: { showOpenDialog: async () => [{ fsPath: big }, { fsPath: huge }] } };
  const c = require('../../src/host/codex-chrome').createCodexChrome({ conversation: { id: 'a', cwd: dir }, engine: () => null, post: (x) => posts.push(x), vscode });
  c.onMessage({ type: 'cxChromePick' });
  for (let i = 0; i < 200 && !posts.length; i++) await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(posts[0].images.map((i) => i.name), ['screen.png']);
  assert.deepEqual(posts[0].paths, [huge], 'one larger than the extension reads goes as a file, which Codex reads itself');
  const { picturesOf } = require('../../src/host/chat-sidebar');
  const home = await picturesOf([big, huge]);
  assert.deepEqual(home.images.map((i) => [i.name, !!i.dataUrl, i.size || 0]), [['screen.png', true, 0], ['huge.png', false, READ_MAX + 1]]);
  const codexHome = await picturesOf([big, huge], { others: true });
  assert.deepEqual([codexHome.images.map((i) => i.name), codexHome.others], [['screen.png'], [huge]]);
});

test('another agent\'s home page is told which agent it is, for how far it makes a picture smaller', async () => {
  const sidebarMod = require('../../src/host/chat-sidebar');
  const posts = [];
  const view = { visible: true, description: '', webview: { options: {}, html: '', postMessage: async (m) => { posts.push(m); return true; }, onDidReceiveMessage: () => ({ dispose() {} }) },
    onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }), show() {} };
  const vscode = { version: '1.110.0', EventEmitter: class { constructor() { this.event = () => ({ dispose() {} }); } fire() {} dispose() {} },
    commands: { executeCommand: async () => {} }, env: {}, Uri: { parse: (s) => s }, window: {}, workspace: { workspaceFolders: [], onDidChangeConfiguration: () => ({ dispose() {} }) } };
  const s = sidebarMod.createChatSidebar({ vscode, editor: { resolveCustomEditor: async () => {} }, uriOf: (id) => ({ id }), tabOf: () => null, start: () => {}, home: async () => null,
    standby: { key: () => '', start: async () => null, engine: () => 'opencode' },
    history: { parts: () => ({ roots: [], csp: 'x', head: '', tail: '' }), attach: () => ({ dispose() {} }) } });
  s.provider.resolveWebviewView(view);
  for (let i = 0; i < 100 && !posts.some((m) => m.type === 'homeCodex'); i++) await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(posts.filter((m) => m.type === 'homeCodex'), [{ type: 'homeCodex', on: false, agent: 'OpenCode', ask: 'Ask OpenCode' }]);
  s.dispose();
});
