// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A file dropped on a Codex page or pasted into its message box, of any type, goes as a file picked with Codex's "+"
 * goes: the same square in the box (media/codex-messages.js fileTile), a copy the engine writes for Codex to read by
 * its path (src/engines/codex/documents.js, its own test in test/parts/96zzq-codex-documents.js), and once only, as
 * Codex's panel keeps a file picked twice once: a second copy of it, or a copy of a file a card already names, does
 * not go in, and a card that comes for a file a copy of which is in the box takes the copy's place (the extension
 * compares the bytes, chat/src/host/codex-files.js sameFile).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const CM_CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-messages.css'), 'utf8');
const M = require('../../media/codex-messages.js');
const C = require('../../media/composer.js');
const files = require('../../src/host/codex-files');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

/* Just enough of the DOM for the cards: elements with children, classes, attributes and click listeners. */
class FakeEl {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.nodeType = 1; this.kids = []; this.className = ''; this.attrs = {}; this.dataset = {}; this.listeners = {}; this.title = ''; this.type = ''; this.text = ''; }
  get children() { return this.kids; }
  get classList() {
    const self = this;
    const list = () => self.className.split(/\s+/).filter(Boolean);
    return { contains: (c) => list().includes(c), add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); } };
  }
  get textContent() { return this.text + this.kids.map((k) => k.textContent).join(''); }
  set textContent(t) { this.text = String(t); this.kids = []; }
  append(...k) { this.kids.push(...k); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  all() { return [this, ...this.kids.flatMap((k) => k.all())]; }
  find(cls) { return this.all().find((e) => e.classList.contains(cls)) || null; }
}
const el = (tag, cls, text) => { const e = new FakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (n) => el('i', `codicon codicon-${n}`);
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const px = (css, re) => { const m = re.exec(css); return m ? Number(m[1]) : NaN; };

test('a file dropped or pasted on a Codex page is the square a file picked with "+" is, in a row of one look', () => {
  const cm = M.create({ el, icon });
  const tile = cm.fileTile({ name: 'spec.pdf' }, 'doc:7');
  const picked = cm.fileTile({ path: '/w/spec.pdf', name: 'spec.pdf' }, () => {});
  assert.equal(tile.className, picked.className, 'the same square');
  assert.deepEqual([tile.find('cx-tile-name').textContent, tile.find('cx-res-remove').dataset.remove, tile.title], ['spec.pdf', 'doc:7', 'spec.pdf'],
    'its name in the bar, and a × the page\'s own listener reads');
  assert.equal(tile.listeners.click, undefined, 'a copy has no file of its own for a click to open');
  assert.match(PAGE, /if \(CM && !doc\.editor && !doc\.pasted\) \{\n\s*const tile = CM\.fileTile\(\{ name: doc\.name \}, `doc:\$\{doc\.id\}`\);\n\s*tile\.classList\.add\('cx-tile-still'\);/,
    'the page draws a Codex page\'s file so, and a text an editor command attached keeps its card');
  assert.match(CM_CSS, /#attachments \.att-card\.cx-file-tile\.cx-tile-still \{\s*cursor: default;/, 'the pointer stays an arrow over it');
  /* The page's own 24px chips (a picture) in a row with a square: their words on the line of the square's name, the
     middle of the square's bar. */
  const bar = px(CM_CSS, /\.cx-tile-bar \{[^}]*?flex: 0 0 (\d+)px;/);
  const chip = px(CHAT_CSS, /\n\.att-chip\.att-image \{[^}]*?height: (\d+)px;/);
  const raised = px(CM_CSS, /#attachments:has\(> \.cx-file-tile\) > \.att-chip \{\s*margin-bottom: (\d+)px;/);
  assert.equal(raised, (bar - chip) / 2, 'a chip beside a square is raised so that its middle is the bar\'s');
});

test('a Codex page takes a dropped file of any type, as its "+" does, and says the limits of files', () => {
  const add = /async function addFiles\(list\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(add, /addDocument\(file, kind, refused\);\n\s*else if \(caps\.anyFile\) addDocument\(file, 'file', refused\);\n\s*else refused\.unsupported\.push/);
  assert.match(PAGE, /anyFile: m\.anyFile === true/, 'the switch comes with the caps');
  assert.match(PAGE, /const mediaType = kind === 'pdf' \? 'application\/pdf' : kind === 'file' \? 'application\/octet-stream' : 'text\/plain';/);
  const takes = { images: true, files: true, text: true, anyFile: true };
  assert.equal(C.attachRefusal({ tooMany: ['a.zip'] }, takes), 'Couldn’t attach a.zip because a message can have at most 8 files.');
  assert.equal(C.attachRefusal({ overTotal: ['b.bin'] }, takes), 'Couldn’t attach b.bin because the files of a message can be at most 64 MB together.');
  assert.match(PAGE, /if \(caps\.anyFile\) more\.push\('paste or drop files'\);/, 'the box\'s hover says files');
});

test('the same file goes in once: a second copy, or a copy of a file a card names, does not, and a card takes a copy\'s place', async (t) => {
  const posted = [];
  const cm = M.create({ el, icon, api: { postMessage: (m) => posted.push(m) }, render: () => {} });
  assert.equal(await cm.sameAsCard('notes.txt', 'QQ=='), false, 'no card of that name: kept, and nothing asked');
  assert.equal(posted.length, 0);
  cm.takeRanges([{ path: '/w/notes.txt', name: 'notes.txt' }, { path: '/w/a.js', name: 'a.js', startLine: 2, endLine: 3 }]);
  const asked = cm.sameAsCard('notes.txt', 'QQ==');
  assert.deepEqual(posted.map((m) => ({ ...m, id: typeof m.id })), [{ type: 'sameFile', id: 'string', paths: ['/w/notes.txt'], data: 'QQ==' }],
    'the extension is asked about the whole files of that name');
  cm.sameAnswered({ id: 'someone else', same: true });
  cm.sameAnswered({ id: posted[0].id, same: true });
  assert.equal(await asked, true);
  assert.equal(await cm.sameAsCard('a.js', 'QQ=='), false, 'a selection\'s card is not a whole file');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const unanswered = cm.sameAsCard('notes.txt', 'Qg==');
  t.mock.timers.tick(5000);
  assert.equal(await unanswered, false, 'no answer in time: the copy is kept rather than lost');
  t.mock.timers.reset();

  const held = /const heldAlready = \(name, data\) => \(([^\n]*)\);/.exec(PAGE);
  assert.ok(held, 'the page asks before it adds a copy');
  assert.match(held[1], /documents\.some\(\(d\) => d\.name === name && d\.data === data\) \? Promise\.resolve\(true\) : CM\.sameAsCard\(name, data\)/);
  assert.match(PAGE, /heldAlready\(name, data\)\.then\(\(held\) => \{\n\s*done\(\);\n\s*if \(!held && !documents\.some\(\(d\) => d\.name === name && d\.data === data\)\) keep\(\);/,
    'and again once answered, for the same file dropped twice at once');
  assert.match(PAGE, /if \(CM && !m\.draft\) dropCopiesOf\(refs\);/, 'a card that comes for a file in the box as a copy');
  assert.match(PAGE, /CM\.sameAsCard\(d\.name, d\.data\)\.then\(\(same\) => \{\n\s*const i = documents\.indexOf\(d\);\n\s*if \(!same \|\| i < 0\) return;\n\s*documents\.splice\(i, 1\);/);
  assert.match(PAGE, /\} else if \(m\.type === 'sameFile'\) \{\n\s*if \(CM\) CM\.sameAnswered\(m\);/);
});

test('the extension says whether a copy is a file a card names by its bytes', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-same-file-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const notes = path.join(dir, 'notes.txt');
  const other = path.join(dir, 'other.txt');
  fs.writeFileSync(notes, 'Export notes\n');
  fs.writeFileSync(other, 'Export nodes\n');
  const bytes = Buffer.from('Export notes\n');
  assert.equal(await files.sameFile([notes], bytes), true);
  assert.equal(await files.sameFile([other], bytes), false, 'the same size, other bytes');
  assert.equal(await files.sameFile([notes], Buffer.from('Export notes\n\n')), false, 'another size');
  assert.equal(await files.sameFile([dir, path.join(dir, 'gone.txt'), 'notes.txt', notes], bytes), true, 'a folder, a file not there and a relative name are passed over');
  assert.equal(await files.sameFile([notes], Buffer.alloc(0)), false, 'nothing is no file');
  const said = [];
  const chat = { post: (m) => said.push(m) };
  assert.equal(files.onMessage(chat, { type: 'sameFile', id: 'same-1', paths: [notes], data: bytes.toString('base64') }), true);
  assert.equal(files.onMessage(chat, { type: 'sameFile', id: 'same-2', paths: [other], data: bytes.toString('base64') }), true);
  for (let i = 0; i < 50 && said.length < 2; i++) await settle(20);
  assert.deepEqual(said.sort((a, b) => a.id.localeCompare(b.id)), [{ type: 'sameFile', id: 'same-1', same: true }, { type: 'sameFile', id: 'same-2', same: false }]);
});

test('the panel sends a file of any type to an engine that takes any, and to no other', async (t) => {
  const panelWith = (takes) => {
    const panel = createFakePanel();
    const conversation = { engine: 'codex', on: () => () => {}, send: async () => null, abort() {}, setModel: async () => {}, dispose() {},
      attachments: () => ({ images: true, files: true, selection: false, ...takes }) };
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {}, findFiles: async () => [] });
    panel.fromPage({ type: 'ready' });
    t.after(() => chat.dispose());
    return { chat, panel };
  };
  const data = Buffer.from([37, 80, 68, 70, 0, 255]).toString('base64');
  const doc = { kind: 'file', name: 'spec.pdf', mediaType: 'ignored', data };
  const any = panelWith({ text: true, anyFile: true });
  assert.deepEqual(any.chat.extraOf({ documents: [doc] }).documents, [{ kind: 'file', name: 'spec.pdf', mediaType: 'application/octet-stream', data }]);
  assert.equal(panelWith({ text: true }).chat.extraOf({ documents: [doc] }).documents, undefined, 'not to an engine that does not say anyFile');
  await settle();
  assert.equal(any.panel.posted.filter((m) => m.type === 'caps').pop().anyFile, true, 'the switch reaches the page');
});
