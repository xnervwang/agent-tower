// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of the pictures of the chat sidebar's home page (src/host/chat-sidebar.js, src/host/codex-cmds.js
 * startInSidebar): the pictures a message from the page carries go to the conversation it starts, as many and as large
 * as a conversation's page sends, on every agent's home page; Attach file reads the images and the PDF and text files
 * picked, as a drop takes them, and Codex's Files and folders the images it picks; and the page loads the Sketch
 * editor's files from the chat pages' folder, its policy letting them in.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sidebarMod = require('../../src/host/chat-sidebar');
const cmds = require('../../src/host/codex-cmds');
const pageFiles = require('../../src/ui/page-files');
const chatText = require('../ui/page-text');

const settle = () => new Promise((r) => setTimeout(r, 30));
/* Waits until f() gives something, at most `ms`: what the host answers comes after it reads files and runs other work
   in turn, which a loaded machine stretches well past settle(). */
const until = async (f, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = f();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
};
class Emitter {
  constructor() { this.fns = new Set(); this.event = (fn) => { this.fns.add(fn); return { dispose: () => this.fns.delete(fn) }; }; }
  fire(v) { for (const fn of [...this.fns]) fn(v); }
  dispose() { this.fns.clear(); }
}
const Uri = { joinPath: (u, ...p) => ({ fsPath: path.join(u.fsPath, ...p), scheme: 'file' }), parse: (s) => s, file: (p) => ({ fsPath: p, scheme: 'file' }) };
const CHAT = path.join(__dirname, '..', '..');

/* A sidebar whose view is built at once, on the home page; `info` what home() answers (null for another agent's). */
function make({ info = null, picked = [], chatUri = null } = {}) {
  const started = [], posts = [], dialogs = [], infos = [];
  const vscode = {
    version: '1.110.0', EventEmitter: Emitter, Uri,
    commands: { executeCommand: async () => {} },
    env: { openExternal: async () => {} },
    window: { showOpenDialog: async (o) => { dialogs.push(o); return picked.map((p) => ({ fsPath: p })); }, showInformationMessage: async (m) => { infos.push(m); } },
    workspace: { workspaceFolders: [{ uri: { fsPath: '/w' } }], onDidChangeConfiguration: () => ({ dispose() {} }) },
  };
  const heard = new Set();
  const webview = { options: {}, html: '', cspSource: 'https://res.test', asWebviewUri: (u) => `https://res.test${u.fsPath}`,
    postMessage: async (m) => { posts.push(m); return true; }, onDidReceiveMessage: (fn) => { heard.add(fn); return { dispose: () => heard.delete(fn) }; } };
  const view = { visible: true, description: '', webview, onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }), show() {} };
  const s = sidebarMod.createChatSidebar({ vscode, editor: { resolveCustomEditor: async () => {} }, uriOf: (id) => ({ id }), tabOf: () => null, chatUri,
    start: (o) => { started.push(o); }, home: async () => info, standby: { engine: () => (info ? 'codex' : 'opencode') } });
  s.provider.resolveWebviewView(view);
  const say = (m) => { for (const fn of heard) fn(m); };
  return { s, view, webview, say, posts, started, dialogs, infos };
}
const PIC = { mediaType: 'image/png', data: 'iVBORw0KGgo=', name: 'Sketch.png' };
const MODES = [{ value: 'ask', name: 'Ask for approval', description: '' }];

test('a message from the home page takes its pictures to the conversation it starts, on every agent\'s home page, as a chat page sends them', async () => {
  for (const info of [null, { modes: MODES, mode: 'ask', title: 'q', learn: '' }]) {
    const h = make({ info });
    await settle();
    h.say({ type: 'start', text: 'Look', images: [PIC, { mediaType: 'text/html', data: 'AAAA', name: 'x.html' }, ...Array.from({ length: 9 }, () => PIC)] });
    h.say({ type: 'start', text: 'Plain' });
    await until(() => h.started.length === 2);
    assert.equal(h.started[0].text, 'Look');
    assert.equal(h.started[0].images.length, 8, 'no more than a conversation\'s page sends');
    assert.deepEqual(h.started[0].images[0], PIC);
    assert.ok(h.started[0].images.every((i) => i.mediaType === 'image/png'), 'and only images of the types it attaches');
    assert.deepEqual(h.started[1], { text: 'Plain' }, 'a message with none carries none');
    h.s.dispose();
  }
});

test('Attach file reads the images and the PDF and text files picked in VS Code\'s dialog, as a drop takes them, and names the rest; Codex\'s Files and folders gives its images as pictures', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-images-'));
  const png = path.join(dir, 'shot.png'), empty = path.join(dir, 'empty.png'), md = path.join(dir, 'notes.md');
  const pdf = path.join(dir, 'spec.pdf'), bin = path.join(dir, 'blob.bin'), none = path.join(dir, 'empty.txt');
  fs.writeFileSync(png, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  fs.writeFileSync(empty, '');
  fs.writeFileSync(md, '# notes\n');
  fs.writeFileSync(pdf, '%PDF-1.4\n');
  fs.writeFileSync(bin, Buffer.from([0, 1, 2, 0xff, 0xfe, 0]));
  fs.writeFileSync(none, '');
  const h = make({ picked: [png, empty, md, pdf, bin, none] });
  await settle();
  h.say({ type: 'homeAttachPick' });
  await until(() => h.posts.find((m) => m.type === 'homeAttachPicked'));
  assert.deepEqual(h.dialogs[0], { canSelectFiles: true, canSelectFolders: false, canSelectMany: true, openLabel: 'Attach', title: 'Attach files from your computer' }, 'the dialog of a Claude Code or OpenCode page\'s Attach file');
  assert.deepEqual(h.posts.find((m) => m.type === 'homeAttachPicked'), { type: 'homeAttachPicked', images: [{ name: 'shot.png', dataUrl: 'data:image/png;base64,iVBORw==' }],
    documents: [{ kind: 'text', name: 'notes.md', size: 8, data: Buffer.from('# notes\n').toString('base64') }, { kind: 'pdf', name: 'spec.pdf', size: 9, data: Buffer.from('%PDF-1.4\n').toString('base64') }],
    refused: { empty: ['empty.png', 'empty.txt'], unsupported: ['blob.bin'] } }, 'a text file, sniffed as a drop is, and a PDF go as files; an empty one and one of no type the home page takes are named');
  h.s.dispose();
  const cx = make({ info: { modes: MODES, mode: 'ask', title: 'q', learn: '' }, picked: [png, empty, md] });
  await settle();
  cx.say({ type: 'homePick' });
  await until(() => cx.posts.find((m) => m.type === 'homePicked'));
  assert.deepEqual(cx.posts.find((m) => m.type === 'homePicked'), { type: 'homePicked', items: [{ path: empty, name: 'empty.png' }, { path: md, name: 'notes.md' }],
    images: [{ name: 'shot.png', dataUrl: 'data:image/png;base64,iVBORw==' }] }, 'as a Codex page\'s Files and folders: the image a picture, the rest as files in their order');
  cx.s.dispose();
});

test('files dragged from VS Code\'s Explorer are @ references on another agent\'s home page, as on a conversation\'s page, and files picked on Codex\'s', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-drop-'));
  const png = path.join(dir, 'drop.png'), md = path.join(dir, 'notes.md'), sub = path.join(dir, 'src'), gone = path.join(dir, 'gone.txt');
  fs.writeFileSync(png, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  fs.writeFileSync(md, '# notes\n');
  fs.mkdirSync(sub);
  const h = make();
  await settle();
  h.say({ type: 'homeDropFiles', paths: [png, md, 'relative.png', 7, png] });
  const refsSaid = () => h.posts.filter((m) => m.type === 'homeRefs').length;
  await until(() => refsSaid() === 1);
  const ref = (p, token) => ({ path: p, name: path.basename(p), rel: token.slice(1).replace(/\/$/, ''), token });
  assert.deepEqual(h.posts.find((m) => m.type === 'homeRefs'), { type: 'homeRefs', refs: [ref(png, `@${png}`), ref(md, `@${md}`)], note: '' },
    'each file an @ reference, a path that is not absolute dropped, one given twice taken once');
  assert.equal(h.posts.some((m) => m.type === 'homeAttachPicked'), false, 'none named as left out for its type');
  h.say({ type: 'homeDropFiles', paths: [sub, gone] });
  await until(() => refsSaid() === 2);
  assert.deepEqual(h.posts.filter((m) => m.type === 'homeRefs').pop(), { type: 'homeRefs', refs: [{ path: sub, name: 'src', rel: sub, token: `@${sub}/` }],
    note: `This path is not on this machine, so it was not added: ${gone}.` }, 'a folder as @<folder>/, a path not on this machine named in the note');
  h.say({ type: 'homeDropFiles', paths: Array.from({ length: 52 }, (_, i) => path.join(dir, `missing-${i}.txt`)) });
  await until(() => refsSaid() === 3);
  assert.match(h.posts.filter((m) => m.type === 'homeRefs').pop().note, /^50 paths are not on this machine, so they were not added: .* and 47 more\. Only the first 50 were looked at; 2 more were not added\.$/);
  assert.equal(h.dialogs.length, 0, 'no dialog opens');
  h.s.dispose();
  const cx = make({ info: { modes: MODES, mode: 'ask', title: 'q', learn: '' } });
  await settle();
  cx.say({ type: 'homeDropFiles', paths: [png, md] });
  await until(() => cx.posts.find((m) => m.type === 'homePicked'));
  assert.deepEqual(cx.posts.find((m) => m.type === 'homePicked'), { type: 'homePicked', items: [{ path: md, name: 'notes.md' }], images: [{ name: 'drop.png', dataUrl: 'data:image/png;base64,iVBORw==' }] });
  cx.s.dispose();
});

test('with the chat pages\' folder the home page loads the Sketch editor\'s files from it, as a conversation\'s page does, and its policy lets them in', async () => {
  const chatUri = { fsPath: CHAT, scheme: 'file' };
  const h = make({ chatUri });
  await settle();
  const parts = sidebarMod.sketchParts({ Uri }, h.webview, chatUri);
  const bundled = pageFiles.bundled(CHAT);
  const want = pageFiles.sketchFiles({ uri: (k, f) => `https://res.test${path.join(CHAT, ...pageFiles.FOLDERS[k], f)}`, has: (k, f) => fs.existsSync(path.join(CHAT, ...pageFiles.FOLDERS[k], f)), withBundle: bundled });
  assert.equal(parts.files.replace(/[?&]b=[^ ]*/g, ''), want);
  assert.ok(h.webview.html.includes(`data-sketch="${parts.files.replace(/&/g, '&amp;')}"`), 'sketch.js reads them from its own tag');
  assert.match(h.webview.html, /script-src https:\/\/res\.test 'nonce-/);
  assert.match(h.webview.html, /style-src https:\/\/res\.test 'unsafe-inline'; .*img-src https:\/\/res\.test data:;/);
  assert.deepEqual(h.webview.options.localResourceRoots.map((u) => u.fsPath), [path.join(CHAT, bundled ? 'bundle' : 'media'), path.join(CHAT, ...pageFiles.FOLDERS['polygon-clipping'])]);
  h.s.dispose();
  const none = make();
  await settle();
  assert.doesNotMatch(none.webview.html, /data-sketch=/, 'without the folder, no Sketch to load');
  assert.match(none.webview.html, /img-src data:;/, 'the cards\' thumbnails still show');
  /* The "+" of a home page other than Codex's as a Claude Code or OpenCode page draws its own (chat.css .tool-btn). */
  assert.match(none.webview.html, /#homeAttach \{ position: absolute; left: 8px; bottom: 9px; width: 26px; height: 26px; min-width: 26px; padding: 0; border: none; border-radius: 6px; color: var\(--vscode-foreground\); \}/);
  assert.match(none.webview.html, /<button id="homeAttach" class="home-tool" type="button" title="Add" aria-label="Add" aria-haspopup="menu" hidden>/);
  none.s.dispose();
});

/* codex-cmds' startInSidebar() with what the home page sends; `conv` the conversation it opens. */
function cmdsWith(conv = null) {
  const made = [], delivered = [], told = [];
  const open = new Set();
  const opened = new Emitter();
  const vscode = {
    EventEmitter: Emitter, Uri: { file: (p) => ({ fsPath: p }) },
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => {} },
    window: { tabGroups: { activeTabGroup: { activeTab: undefined }, onDidChangeTabs: () => ({ dispose() {} }) } },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: { fsPath: '/w' } }], getConfiguration: () => ({ get: (k, d) => d }), onDidChangeConfiguration: () => ({ dispose() {} }) },
  };
  const c = cmds.createCodexCmds({
    vscode, log: () => {}, sidebar: { current: () => '', onDidChangeLook: () => ({ dispose() {} }) },
    newConversationId: async (o) => { made.push(o); return 'c-1'; },
    manager: { has: (id) => open.has(id), onDidChange: opened.event },
    deliver: (...a) => delivered.push(a), toFrontChat: async () => true, refsOfFiles: () => ({ refs: [], note: '' }),
    isChatTab: () => false, sessionOfUri: () => '', engineOf: () => 'opencode', codexFound: () => true,
    newEngine: () => 'opencode', codexEngine: () => null, conversationOf: () => conv, tellPage: async (id, msg) => { told.push([id, msg]); return true; },
  });
  return { c, made, delivered, told, openNow: (id) => { open.add(id); opened.fire(); } };
}

test('a message from another agent\'s home page takes its files and the @ references its words name to the conversation it starts', async () => {
  const h = make();
  await settle();
  const TXT = { kind: 'text', name: 'report.txt', mediaType: 'text/plain', data: 'aGk=' };
  h.say({ type: 'start', text: 'Read @notes.md', refs: [{ path: '/w/notes.md', name: 'notes.md' }, { path: 'relative.md' }, 7], documents: [TXT, { kind: 'zip', name: 'x.zip', data: 'aGk=' }, { kind: 'pdf', name: 'bad.pdf', data: '***' }] });
  await until(() => h.started.length === 1);
  assert.deepEqual(h.started[0], { text: 'Read @notes.md', files: ['/w/notes.md'], documents: [{ ...TXT, size: 2 }] }, 'an absolute path once, and only files of a kind a message carries');
  h.s.dispose();
});

test('a drag VS Code took from the home page because Shift was not held has VS Code say to hold Shift, naming the agent New Conversation starts', async () => {
  const h = make();
  await settle();
  h.say({ type: 'homeDropHint' });
  assert.deepEqual(h.infos, ['Start dragging, then hold Shift to drop files into OpenCode']);
  h.s.dispose();
});

test('the conversation the home page starts is sent its files with the first message where it takes their kind; the page of one that does not names them', async () => {
  const TXT = { kind: 'text', name: 'report.txt', mediaType: 'text/plain', data: 'aGk=' };
  const BIN = { kind: 'file', name: 'blob.bin', mediaType: 'application/octet-stream', data: 'AAE=' };
  const h = cmdsWith({ attachments: () => ({ images: true, text: true }) });
  const run = h.c.startInSidebar({ text: 'Read it', documents: [TXT, BIN] });
  await settle();
  h.openNow('c-1');
  await run;
  await until(() => h.told.length === 1);
  assert.deepEqual(h.delivered, [['c-1', 'Read it', { documents: [{ kind: 'text', name: 'report.txt', mediaType: 'text/plain', data: 'aGk=' }] }]]);
  assert.deepEqual(h.told, [['c-1', { type: 'attachPicked', refused: { unsupported: ['blob.bin'] } }]], 'the file of a kind it does not take is named to its page');
  h.c.dispose();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-start-'));
  const folder = cmdsWith({ attachments: () => ({ images: true }) });
  const run2 = folder.c.startInSidebar({ text: 'Look in @src/', files: [dir] });
  await settle();
  folder.openNow('c-1');
  await run2;
  assert.deepEqual(folder.delivered, [['c-1', 'Look in @src/', { files: [{ path: dir, name: path.basename(dir), mimeType: 'application/x-directory' }] }]], 'a folder named as one, as a conversation\'s page names it');
  folder.c.dispose();
});

test('the conversation the home page starts is sent its pictures with the first message, a message of pictures alone too; none to one that takes none', async () => {
  const h = cmdsWith({ attachments: () => ({ images: true }) });
  const run = h.c.startInSidebar({ text: 'What is this?', images: [PIC] });
  await settle();
  h.openNow('c-1');
  await run;
  assert.deepEqual(h.delivered, [['c-1', 'What is this?', { images: [PIC] }]]);
  h.c.dispose();
  const alone = cmdsWith(null);
  const run2 = alone.c.startInSidebar({ text: '', images: [PIC, PIC] });
  await settle();
  alone.openNow('c-1');
  await run2;
  assert.deepEqual(alone.delivered, [['c-1', '', { images: [PIC, PIC] }]], 'the pictures alone send it');
  alone.c.dispose();
  const blind = cmdsWith({ attachments: () => ({ images: false }) });
  const run3 = blind.c.startInSidebar({ text: 'Hi', images: [PIC] });
  await settle();
  blind.openNow('c-1');
  await run3;
  await until(() => blind.told.length === 1);
  assert.deepEqual(blind.delivered, [['c-1', 'Hi']], 'the message goes without them where the conversation takes no images');
  assert.deepEqual(blind.told, [['c-1', { type: 'attachPicked', images: [{ name: 'Sketch.png', dataUrl: `data:image/png;base64,${PIC.data}` }] }]],
    'and they go to its page as images picked, which says why in its own words');
  blind.c.dispose();
});

test('the page of a conversation that takes no images says so of the pictures handed back, as of any it cannot take', () => {
  const read = (...p) => fs.readFileSync(path.join(CHAT, ...p), 'utf8');
  const page = chatText.script();
  assert.match(page, /\} else if \(m\.type === 'attachPicked'\) \{\n {6}addPicked\(m\);/);
  assert.match(page, /for \(const img of Array\.isArray\(m\.images\) \? m\.images : \[\]\) addPickedImage\(img, refused\.more\);/);
  assert.match(page, /if \(!caps\.images\) \{ say\('This agent does not accept images\.'\); return; \}/);
  assert.match(page, /showLeftOut\(C\.attachRefusal\(refused, takes\(\)\)\);/, 'in the banner over the box, or a Codex page\'s notice');
  /* The window hands them to the page once it is ready, a page made for the conversation after it opened too. */
  const index = read('index.js');
  assert.match(index, /tellPage: \(id, msg\) => readyPageOf\(id, 15000\)\.then\(\(c\) => \{ if \(c\) c\.post\(msg\); return !!c; \}\),/);
  /* Once the page is among the window's pages (chats.add) and has its draft: a line or two may come between. */
  assert.match(index, /chats\.add\(chat\);\n(?: {4}[^\n]*\n)*? {4}const keptDraft = followDrafts\(\{ chat, panel, record: draftRecord, chats \}\);\n {4}for \(const wake of \[\.\.\.pageWaiters\]\) wake\(chat\);/);
});
