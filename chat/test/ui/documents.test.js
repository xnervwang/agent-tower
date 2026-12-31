// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * PDF and text files attached to a message, as Claude Code's panel takes them: how the page tells a file's kind
 * (media/composer.js attachKind, readsAsText), the notes it gives for the files it leaves out (attachRefusal), the
 * limits on them (documentFits), the page's drop, paste and Attach file, and what the panel sends (extraOf, Attach
 * file's open dialog).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../../media/composer.js');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const until = async (done) => { for (let i = 0; i < 100 && !done(); i++) await settle(30); };
const bytes = (...b) => new Uint8Array(b);
const utf16 = (s, be) => { const le = Buffer.from(s, 'utf16le'); if (be) le.swap16(); return new Uint8Array([...(be ? [0xfe, 0xff] : [0xff, 0xfe]), ...le]); };

test('a file is an image by the four image types Claude Code sends as images, and a PDF by its type', () => {
  for (const t of ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'IMAGE/PNG']) assert.equal(C.attachKind(t, 'x'), 'image', t);
  for (const t of ['image/bmp', 'image/tiff', 'image/heic']) assert.equal(C.attachKind(t, 'x'), 'unsupported', `${t} is not sent as an image`);
  assert.equal(C.attachKind('image/svg+xml', 'logo.svg'), 'text', 'an SVG is text, by its extension');
  assert.equal(C.attachKind('application/pdf', 'a.bin'), 'pdf');
  assert.equal(C.attachKind('', 'a.pdf'), 'unsupported', 'a PDF is told by its type, not its name');
});

test('a file is text by a text type, one of the code and configuration types, an extension in the list, or its name', () => {
  for (const t of ['text/plain', 'text/x-python', 'text/csv']) assert.equal(C.attachKind(t, 'x'), 'text', t);
  assert.equal(C.TEXT_TYPES.length, 14);
  for (const t of C.TEXT_TYPES) assert.equal(C.attachKind(t, 'x'), 'text', t);
  assert.equal(C.TEXT_EXTENSIONS.size, 125, 'the 125 of Claude Code 2.1.347');
  for (const ext of C.TEXT_EXTENSIONS) {
    assert.equal(C.attachKind('', `file.${ext}`), 'text', ext);
    assert.equal(C.attachKind('application/octet-stream', `FILE.${ext.toUpperCase()}`), 'text', `${ext} in capitals`);
  }
  for (const name of ['Makefile', 'Dockerfile', 'Gemfile', 'Procfile', '.gitignore', '.npmrc', 'go.sum', 'yarn.lock']) assert.equal(C.attachKind('', name), 'text', name);
  for (const name of ['LICENSE', 'readme', 'Changelog', 'AUTHORS', 'contributors', 'COPYING']) assert.equal(C.attachKind('', name), 'text', name);
  assert.equal(C.attachKind('', 'LICENSE.bin'), 'unsupported', 'a listed name with another extension');
  assert.equal(C.attachKind('', 'notes'), 'unsupported', 'a name with no extension is read to tell');
  assert.equal(C.attachKind('application/octet-stream', 'photo.raw'), 'unsupported');
  assert.equal(C.attachKind('application/zip', 'a.zip'), 'unsupported');
});

test('a file of another type is text when its first 64 KB decode by their byte order mark, or as UTF-8, with no NUL', () => {
  assert.equal(C.SNIFF_BYTES, 65536);
  assert.equal(C.readsAsText(new TextEncoder().encode('plain words\n')), true, 'UTF-8 with no extension');
  assert.equal(C.readsAsText(new TextEncoder().encode('naïve — 中文')), true, 'UTF-8 beyond ASCII');
  assert.equal(C.readsAsText(bytes(0xef, 0xbb, 0xbf, 0x41)), true, 'a UTF-8 byte order mark');
  assert.equal(C.readsAsText(utf16('Hello')), true, 'UTF-16LE with its byte order mark');
  assert.equal(C.readsAsText(utf16('Hello', true)), true, 'UTF-16BE with its byte order mark');
  assert.equal(C.readsAsText(new Uint8Array(Buffer.from('Hello', 'utf16le'))), false, 'UTF-16 without its mark has NULs');
  assert.equal(C.readsAsText(bytes(0x41, 0x00, 0x42)), false, 'a NUL: binary');
  assert.equal(C.readsAsText(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), false, 'a PNG');
  assert.equal(C.readsAsText(bytes(0x63, 0xe9, 0x20, 0x61)), false, 'a byte UTF-8 cannot decode (Latin-1 café)');
  assert.equal(C.readsAsText(bytes(0x63, 0x61, 0x66, 0xe9)), true, 'the start of a character at the end, as a 64 KB cut can leave it');
  assert.equal(C.readsAsText(new Uint8Array(0)), false, 'empty');
  const cut = new Uint8Array(C.SNIFF_BYTES + 10).fill(0x61);
  cut.set([0xe4, 0xb8, 0xad], C.SNIFF_BYTES - 1);
  assert.equal(C.readsAsText(cut), true, 'a character cut at 64 KB is not an error');
  const late = new Uint8Array(C.SNIFF_BYTES + 4).fill(0x61);
  late[C.SNIFF_BYTES + 1] = 0;
  assert.equal(C.readsAsText(late), true, 'what comes after 64 KB is not read');
});

test('the notes for files left out say what Claude Code\'s panel says, its list of the files that work as the agent takes them', () => {
  const all = { images: true, pdf: true, text: true, files: true };
  assert.equal(C.attachRefusal({ empty: ['a.txt'] }, all), 'Couldn’t attach a.txt because it’s empty. Add content and try again.');
  assert.equal(C.attachRefusal({ empty: ['a.txt', 'b.md'] }, all), 'Couldn’t attach a.txt, b.md because they’re empty. Add content and try again.');
  assert.equal(C.attachRefusal({ unsupported: ['a.zip'] }, all),
    'Couldn’t attach a.zip. Only PNG, JPG, GIF, WebP, PDF, and common text files work. You can use @ for a file in this project, or type its full path.');
  assert.equal(C.attachRefusal({ unsupported: ['a', 'b', 'c', 'd'] }, all).split('.')[0], 'Couldn’t attach a, b, c and 1 more');
  assert.equal(C.attachRefusal({ empty: ['e.txt'], unsupported: ['a.zip'] }, all),
    'Couldn’t attach e.txt because it’s empty. Add content and try again. Couldn’t attach a.zip. Only PNG, JPG, GIF, WebP, PDF, and common text files work. You can use @ for a file in this project, or type its full path.',
    'both, the empty ones first');
  const works = (takes) => /Only (.*) work\./.exec(C.attachRefusal({ unsupported: ['x'] }, takes))[1];
  assert.equal(works({ images: true, text: true }), 'PNG, JPG, GIF, WebP, and common text files', 'no PDF where the agent takes none');
  assert.equal(works({ images: true, pdf: true }), 'PNG, JPG, GIF, WebP, and PDF files', 'no text files where it takes none');
  assert.equal(works({ images: true }), 'PNG, JPG, GIF, and WebP files');
  assert.equal(works({ pdf: true, text: true }), 'PDF and common text files');
  assert.equal(works({ text: true }), 'common text files');
  assert.match(C.attachRefusal({ unsupported: ['x'] }, { images: true }), /\. You can type its full path\.$/, 'no @ where the agent reads no files');
  assert.equal(C.attachRefusal({ tooMany: ['i.pdf'] }, all), 'Couldn’t attach i.pdf because a message can have at most 8 PDF and text files.');
  assert.equal(C.attachRefusal({ tooLarge: ['big.pdf'] }, all), 'Couldn’t attach big.pdf because it’s larger than 32 MB.');
  assert.equal(C.attachRefusal({ overTotal: ['c.pdf'] }, { pdf: true }), 'Couldn’t attach c.pdf because the PDF files of a message can be at most 64 MB together.');
  assert.equal(C.attachRefusal({}, all), '');
});

test('a message takes at most 8 PDF and text files, each at most 32 MB and 64 MB together', () => {
  const MB = 1024 * 1024;
  assert.deepEqual([C.MAX_DOCUMENTS, C.MAX_DOCUMENT_BYTES, C.MAX_DOCUMENTS_BYTES], [8, 32 * MB, 64 * MB]);
  assert.equal(C.documentFits(32 * MB, []), '');
  assert.equal(C.documentFits(32 * MB + 1, []), 'tooLarge');
  assert.equal(C.documentFits(10, new Array(8).fill(1)), 'tooMany');
  assert.equal(C.documentFits(10, new Array(7).fill(1)), '');
  assert.equal(C.documentFits(32 * MB, [20 * MB, 12 * MB]), '', 'exactly 64 MB together');
  assert.equal(C.documentFits(32 * MB, [20 * MB, 12 * MB + 1]), 'overTotal');
});

test('where the agent takes at most so many bytes of files and images in a message together, a file that would go past them is left out, and the note says why', () => {
  const MB = 1024 * 1024;
  const room = { images: 2 * MB, max: 7 * MB };
  assert.equal(C.documentFits(3 * MB, [2 * MB], room), '', 'exactly 7 MB with the images');
  assert.equal(C.documentFits(3 * MB + 1, [2 * MB], room), 'overMessage');
  assert.equal(C.documentFits(3 * MB + 1, [2 * MB], { images: 2 * MB, max: 0 }), '', 'no such limit where the agent sets none');
  assert.equal(C.documentFits(33 * MB, [], room), 'tooLarge', 'the limits of each file come first');
  const takes = { pdf: true, text: true, attachBytes: 7 * MB, agent: 'OpenCode' };
  assert.equal(C.attachRefusal({ overMessage: ['big.pdf'] }, takes),
    'Couldn’t attach big.pdf because a message’s files and images can be at most 7 MB together for OpenCode, which loses the connection to its server on a larger one.');
  assert.equal(C.overMessageNote(['a.png'], takes), C.attachRefusal({ overMessage: ['a.png'] }, takes), 'an image left out is told of in the same words');
  assert.equal(C.tooLargeNote(8 * MB, takes),
    'This message comes to 8 MB with its files and images, more than the 7 MB OpenCode takes: on a larger one it loses the connection to its server. Send fewer or smaller files.');
});

test('the page counts the images, the files being read and the words of a message against that limit', () => {
  assert.match(PAGE, /caps\.attachBytes = Number\(m\.attachBytes\) > 0 \? Number\(m\.attachBytes\) : 0;/, 'the limit comes with the caps');
  assert.match(PAGE, /const takes = \(\) => \(\{[^\n]*attachBytes: caps\.attachBytes, agent: AGENT \}\);/);
  assert.equal((PAGE.match(/C\.documentFits\([\w.]+, heldDocuments\(\), messageRoom\(\)\)/g) || []).length, 4, 'each file added: dropped or pasted, picked, from an editor command, a long paste');
  assert.equal((PAGE.match(/C\.documentFits\(/g) || []).length, 4);
  const add = /function addImageFile\(file, more, opts = \{\}\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(add, /const room = caps\.attachBytes \? caps\.attachBytes - heldDocuments\(\)\.reduce\(\(n, b\) => n \+ b, 0\) - imageBytes\(swap \? opts\.replace : null\) : Infinity;\n\s*if \(!\(room > 0\)\) \{ say\(C\.overMessageNote\(\[file\.name \|\| 'the image'\], takes\(\)\)\); return; \}\n\s*const fit = C\.imageFit\(AGENT, room\);/,
    'an image, but for the one a sketch takes the place of, has what is left of the message, and is made smaller to fit it (big-image.test.js)');
  assert.ok(add.indexOf('imagesReadingBytes.push(held);') < add.indexOf('reader.readAsDataURL(picture);'), 'an image being read counts from when it is asked for');
  const submit = /function submit\(how\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(submit, /const bytes = new TextEncoder\(\)\.encode\(text\)\.length \+ heldDocuments\(\)\.reduce\(\(n, b\) => n \+ b, 0\) \+ imageBytes\(\);\n\s*if \(bytes > caps\.attachBytes\) \{ window\.SendBlocked\.show\(\{ title: window\.SendBlocked\.TITLE, message: C\.tooLargeNote\(bytes, takes\(\)\) \}\); return; \}/,
    'a message over it is kept in the box with its files, the dialog saying why');
  assert.ok(submit.indexOf('C.tooLargeNote(') < submit.indexOf("const msg = { type: 'send', text };"), 'before it is sent');
  assert.equal((PAGE.match(/overTotal: \[\], overMessage: \[\]/g) || []).length, 3, 'each list of files left out has room for them');
});

test('the agent\'s limit of files and images in a message together reaches the page with its caps', async (t) => {
  const on = panelWith({ maxBytes: 7 * 1024 * 1024 });
  t.after(() => on.chat.dispose());
  const off = panelWith({});
  t.after(() => off.chat.dispose());
  await settle();
  const caps = (p) => p.posted.filter((m) => m.type === 'caps').pop();
  assert.equal(caps(on.panel).attachBytes, 7 * 1024 * 1024);
  assert.equal(caps(off.panel).attachBytes, 0, 'none where the agent sets none');
});

test('the page tells dropped, pasted and picked files apart the same way, and sends the PDF and text files with the message', () => {
  const add = /async function addFiles\(list, \{ dropped = false \} = \{\}\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(add, /let kind = C\.attachKind\(file\.type, file\.name\);/);
  assert.match(add, /if \(kind === 'unsupported' && caps\.text\) \{[\s\S]*?file\.slice\(0, C\.SNIFF_BYTES\)\.arrayBuffer\(\)[\s\S]*?if \(start && C\.readsAsText\(start\)\) kind = 'text';/,
    'a file of another type is read, only where the agent takes text');
  assert.match(add, /if \(kind === 'image' && caps\.images\) \{\n\s*if \(!file\.size\) refused\.empty\.push/, 'an empty image is refused as empty');
  assert.match(add, /else if \(\(kind === 'pdf' && caps\.pdf\) \|\| \(kind === 'text' && caps\.text\)\) addDocument\(file, kind, refused, read\(name \|\| 'Document'\)\);\n\s*else if \(caps\.anyFile\) addDocument\(file, 'file', refused, read\(name \|\| 'Document'\)\);\n\s*else refused\.unsupported\.push/,
    'a file type the agent does not accept is not attached, unless it accepts any file (codex-dropped-files.test.js)');
  assert.match(add, /showLeftOut\(C\.attachRefusal\(refused, takes\(\)\)\);/, 'one note for all of them');
  assert.match(PAGE, /e\.preventDefault\(\);\n\s*addFiles\(files, \{ dropped: true \}\);\n\s*input\.focus\(\);/, 'a drop');
  assert.match(PAGE, /addFiles\(withWords \? files\.filter\(\(f\) => C\.attachKind\(f\.type, f\.name\) === 'image'\) : files\);/, 'a paste');
  assert.match(PAGE, /attachFile\.addEventListener\('change', \(\) => \{\n\s*addFiles\(\[\.\.\.\(attachFile\.files \|\| \[\]\)\]\);/, 'Codex\'s own picker');
  assert.match(PAGE, /attachFile\.accept = caps\.pdf \|\| caps\.text \? '' : 'image\/\*';/);
  assert.match(PAGE, /for \(const d of Array\.isArray\(m\.documents\) \? m\.documents : \[\]\) \{/, 'Attach file\'s, read by the extension');
  const doc = /function addDocument\(file, kind, refused, settled = \(\) => \{\}\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(doc, /if \(!file\.size\) \{ refused\.empty\.push\(name\); settled\(false\); return; \}\n\s*const over = C\.documentFits\(file\.size, heldDocuments\(\), messageRoom\(\)\);/);
  assert.ok(doc.indexOf('documentsReading.push(file.size);') < doc.indexOf('reader.readAsDataURL(file);'), 'a read counts toward the limits from when it is asked for');
  assert.match(doc, /const mediaType = kind === 'pdf' \? 'application\/pdf' : kind === 'file' \? 'application\/octet-stream' : 'text\/plain';\n\s*documents\.push\(\{ id: \+\+attSeq, kind, name, mediaType, data, size: file\.size \}\);/,
    'the file\'s bytes in base64, as the data: URL gives them');
  assert.match(PAGE, /if \(documents\.length\) msg\.documents = documents\.map\(\(d\) => \(\{ kind: d\.kind, name: d\.name, mediaType: d\.mediaType, data: d\.data, \.\.\.\(d\.editor \? \{ context: 'editor' \} : \{\}\), \.\.\.\(d\.pasted \? \{ pasted: true \} : \{\}\) \}\)\);/);
  assert.match(PAGE, /images\.length = 0;\n\s*documents\.length = 0;/, 'gone from the box once sent');
  assert.match(PAGE, /const attached = \(\) => images\.length > 0 \|\| documents\.length > 0 \|\|/, 'a message of files alone can be sent');
  assert.match(PAGE, /pdf: m\.pdf === true, text: m\.text === true/, 'the agent\'s switches come with its caps');
  assert.doesNotMatch(PAGE, /Only images can be attached/);
});

test('a PDF or a text file in the box is a chip of its name beside the images, and a sent one a card of its name', () => {
  assert.match(PAGE, /const chip = el\('span', 'att-chip att-document'\);[\s\S]{0,200}?x\.dataset\.remove = `doc:\$\{doc\.id\}`;\n\s*chip\.title = doc\.name;\n\s*chip\.append\(icon\('file'\), el\('span', 'att-name', doc\.name\), x\);/);
  assert.match(PAGE, /const list = kind === 'img' \? images : kind === 'doc' \? documents : selections;/, 'its × takes it off');
  assert.match(CSS, /\n\.att-chip\.att-document \{\n\s*box-sizing: border-box;\n\s*height: 24px;[\s\S]*?background: var\(--at-fill-control\);/, 'the image chip\'s height and fill');
  assert.deepEqual(P.attachmentCard({ kind: 'document', name: 'report.pdf' }, { type: false }), { kind: 'document', name: 'report.pdf', label: '', icon: 'file', path: '', thumb: '', dataUrl: '', webUrl: '', line: 0 });
  assert.equal(P.attachmentCard({ kind: 'document', name: '' }, { type: false }).name, 'Document');
  let s = vm.initialState('opencode');
  s = vm.reduce(s, { type: 'turnStart', turnId: 't', at: 1 });
  s = vm.reduce(s, { type: 'userMessage', text: 'Read these', at: 2, attachments: [{ kind: 'document', name: 'a.pdf', mediaType: 'application/pdf', size: 9 }, { kind: 'document', name: '' }, { kind: 'image', name: 'x.png' }] });
  const user = s.items.find((i) => i.kind === 'user');
  assert.deepEqual(user.attachments, [{ kind: 'document', name: 'a.pdf' }, { kind: 'document', name: 'Document' }, { kind: 'image', name: 'x.png' }], 'beside the image, named');
  s = vm.reduce(s, { type: 'ui.queued', text: '', documents: 2 });
  assert.equal(s.queued.length, 1, 'a message of files alone waits in the queue');
  assert.equal(C.queuedText(s.queued[0]), '2 files');
});

/* A ChatPanel whose conversation takes what `takes` says, and records what it was sent. */
function panelWith(takes, more = {}) {
  const vscode = more.vscode || createFakeVscode();
  const panel = createFakePanel();
  const sent = [];
  const conversation = { engine: 'opencode', on: () => () => {}, send: async (text, extra) => { sent.push({ text, extra }); return null; }, abort() {}, setModel: async () => {}, dispose() {},
    attachments: () => ({ images: true, files: true, selection: false, ...takes }) };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {}, findFiles: async () => [], ...more.opts });
  panel.fromPage({ type: 'ready' });
  return { chat, panel, sent };
}
const b64 = (n, fill = 0x61) => Buffer.alloc(n, fill).toString('base64');

test('the agent\'s pdf and text switches reach the page with its caps', async (t) => {
  const on = panelWith({ pdf: true, text: true });
  t.after(() => on.chat.dispose());
  const off = panelWith({});
  t.after(() => off.chat.dispose());
  await settle();
  const caps = (p) => p.posted.filter((m) => m.type === 'caps').pop();
  assert.deepEqual([caps(on.panel).pdf, caps(on.panel).text], [true, true]);
  assert.deepEqual([caps(off.panel).pdf, caps(off.panel).text], [false, false], 'not said is not taken');
});

test('the panel sends the PDF and text files as extra.documents, checking their kinds, names, data and limits again', async (t) => {
  const MB = 1024 * 1024;
  const { chat, panel, sent } = panelWith({ pdf: true, text: true });
  t.after(() => chat.dispose());
  const doc = (kind, name, data) => ({ kind, name, mediaType: 'ignored', data });
  const x = chat.extraOf({ documents: [doc('pdf', 'a.pdf', b64(10)), doc('text', '/w/sub/notes.txt', b64(5)), doc('word', 'w.doc', b64(5)),
    doc('text', 'bad.txt', 'not base64!'), doc('text', 'odd.txt', 'YWJ'), doc('text', 'empty.txt', ''), doc('text', '', b64(3)), null] });
  assert.deepEqual(x.documents, [
    { kind: 'pdf', name: 'a.pdf', mediaType: 'application/pdf', data: b64(10) },
    { kind: 'text', name: 'notes.txt', mediaType: 'text/plain', data: b64(5) },
    { kind: 'text', name: 'Document', mediaType: 'text/plain', data: b64(3) },
  ], 'the two kinds, by the file\'s name without its folder, with base64 data; the media type is the kind\'s');
  assert.equal(chat.extraOf({ documents: Array.from({ length: 10 }, (_, i) => doc('text', `${i}.txt`, b64(4))) }).documents.length, 8, 'at most 8');
  assert.deepEqual(chat.extraOf({ documents: [doc('pdf', 'big.pdf', b64(32 * MB + 1)), doc('pdf', 'ok.pdf', b64(32 * MB))] }).documents.map((d) => d.name), ['ok.pdf'], 'each at most 32 MB');
  assert.deepEqual(chat.extraOf({ documents: [doc('pdf', '1.pdf', b64(30 * MB)), doc('pdf', '2.pdf', b64(30 * MB)), doc('pdf', '3.pdf', b64(5 * MB)), doc('text', '4.txt', b64(4 * MB))] }).documents.map((d) => d.name),
    ['1.pdf', '2.pdf', '4.txt'], 'at most 64 MB together');
  const textOnly = panelWith({ text: true });
  t.after(() => textOnly.chat.dispose());
  assert.deepEqual(textOnly.chat.extraOf({ documents: [doc('pdf', 'a.pdf', b64(4)), doc('text', 'b.txt', b64(4))] }).documents.map((d) => d.kind), ['text'], 'only the kinds the agent takes');
  assert.equal(panelWith({}).chat.extraOf({ documents: [doc('text', 'b.txt', b64(4))] }).documents, undefined, 'none where it takes neither');
  panel.fromPage({ type: 'send', text: '', documents: [doc('pdf', 'only.pdf', b64(6))] });
  await until(() => sent.length);
  assert.deepEqual(sent.map((m) => [m.text, m.extra.documents.map((d) => d.name)]), [['', ['only.pdf']]], 'a message of files alone goes');
});

test('Attach file reads a picked PDF or text file for the page where the agent takes it, and leaves out any other file by name', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'documents-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = (name, data) => { const p = path.join(dir, name); fs.writeFileSync(p, data); return p; };
  const pdf = file('report.pdf', '%PDF-1.4 hello');
  const txt = file('notes.txt', 'some notes');
  const plain = file('NOTES', Buffer.from(utf16('words in UTF-16')));
  const bin = file('blob.dat', Buffer.from([0x00, 0x01, 0xff, 0x10]));
  const empty = file('empty.md', '');
  const big = file('big.pdf', Buffer.alloc(32 * 1024 * 1024 + 1, 0x20));
  const pick = async (takes) => {
    const vscode = createFakeVscode();
    vscode.window.showOpenDialog = async () => [pdf, txt, plain, bin, empty, big].map((p) => Uri.file(p));
    const added = [];
    const p = panelWith(takes, { vscode, opts: { addFiles: (paths) => { added.push(...paths); return { refs: [], note: '' }; } } });
    t.after(() => p.chat.dispose());
    p.panel.fromPage({ type: 'attachPick' });
    await until(() => added.length || p.panel.posted.some((m) => m.type === 'attachPicked'));
    await settle(60);
    const picked = p.panel.posted.filter((m) => m.type === 'attachPicked');
    return { added, documents: picked.flatMap((m) => m.documents || []), refused: picked.map((m) => m.refused || null) };
  };
  const both = await pick({ pdf: true, text: true });
  assert.deepEqual(both.documents.map((d) => [d.kind, d.name, d.size, d.data === undefined ? null : Buffer.from(d.data, 'base64').length]), [
    ['pdf', 'report.pdf', 14, 14],
    ['text', 'notes.txt', 10, 10],
    ['text', 'NOTES', 32, 32],
    ['pdf', 'big.pdf', 32 * 1024 * 1024 + 1, null],
  ], 'read whole, a file of no listed type when its start is text, and a too large one named without its data');
  assert.deepEqual(both.refused, [{ empty: ['empty.md'], unsupported: ['blob.dat'] }], 'an empty file and a binary one of no listed type left out by name');
  const pdfOnly = await pick({ pdf: true });
  assert.deepEqual(pdfOnly.documents.map((d) => d.name), ['report.pdf', 'big.pdf']);
  assert.deepEqual(pdfOnly.refused, [{ empty: [], unsupported: ['notes.txt', 'NOTES', 'blob.dat', 'empty.md'] }], 'text files where the agent takes none, an empty one too');
  const neither = await pick({});
  assert.deepEqual(neither.documents, []);
  assert.deepEqual(neither.refused, [{ empty: [], unsupported: ['report.pdf', 'notes.txt', 'NOTES', 'blob.dat', 'empty.md', 'big.pdf'] }]);
  for (const r of [both, pdfOnly, neither]) assert.deepEqual(r.added, [], 'no picked file becomes an @ reference');
});
