// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the cards of what went with a message (media/chat.js attachmentCard and attachmentEl): a picture the agent
 * names by its file shows small and opens large, a file or a selection names its lines and opens in the editor, and
 * the view model keeps the path that needs. On a Claude Code or OpenCode page they are the Claude Code panel's chips
 * above your words, with the files your words name with an @ drawn as chips in them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const P = require('../../media/chat.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();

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
  assert.match(PAGE, /entry\.att\.replaceChildren\(\.\.\.atts\.map\(attachmentEl\)\);/);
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

test("a sent card names the file and the selection's lines, without the file's type, as Claude Code's panel does, on every agent's page", () => {
  const typeless = { type: false };
  assert.equal(P.attachmentCard({ kind: 'file', name: 'notes.txt', path: '/w/notes.txt' }, typeless).label, '', 'notes.txt, no TXT');
  const lines = P.attachmentCard({ kind: 'selection', name: 'notes.txt', path: '/w/notes.txt', startLine: 3, endLine: 5 }, typeless);
  assert.deepEqual([lines.name, lines.label], ['notes.txt#3-5', ''], 'notes.txt#3-5, no TXT');
  assert.equal(P.attachmentCard({ kind: 'selection', name: 'notes.txt:10-12', path: '/w/notes.txt' }, typeless).label, '10-12', 'lines only in the label stay');
  assert.equal(P.attachmentCard({ kind: 'selection', name: 'notes.txt:10-12', path: '/w/notes.txt' }).label, 'TXT · 10-12', 'the other pages keep the type');
  assert.match(PAGE, /const c = P\.attachmentCard\(a, \{ type: false \}\);/);
});

test('images pasted or dropped together count against the limit of eight while they are still being read', () => {
  const add = /function addImageFile\(file, more, opts = \{\}\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(add, /if \(!swap && images\.length \+ imagesReading >= MAX_IMAGES\) \{ say\(`A message can have at most \$\{MAX_IMAGES\} images\.`\); return; \}/,
    'the ninth of nine pasted at once is refused, though none has been read yet');
  assert.ok(add.indexOf('if (!swap) imagesReading++;') < add.indexOf('reader.readAsDataURL(picture);')
    && add.indexOf('if (!swap) imagesReading++;') < add.indexOf('C.fitImage(file, fit, imageTools())'), 'a read counts from when it is asked for, made smaller first or not');
  assert.match(add, /const left = \(sentence\) => \{ if \(!swap\) imagesReading--;/);
  assert.match(add, /reader\.onerror = \(\) => left\(/);
  assert.match(add, /reader\.onload = \(\) => \{\n\s*const img = C\.imageOfDataUrl\(reader\.result\);\n\s*if \(!img\) \{ left\(C\.IMAGE_WORDS\.unread\(file\.name\)\); return; \}\n\s*if \(!swap\) imagesReading--;/,
    'and stops counting once it ends, read or not');
  assert.match(add, /const swap = opts && opts\.replace != null && images\.some\(\(i\) => i\.id === opts\.replace\);/, 'a sketch put back in its own place is not counted');
});

test('the view model keeps a picture Claude gives as its media type and base64 data as a data: URL, and nothing malformed', () => {
  const data = PNG.slice(PNG.indexOf(',') + 1);
  const s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'userMessage', text: 'look', at: 1, attachments: [{ kind: 'image', name: 'image 1', mediaType: 'image/png', data },
      { kind: 'image', name: 'image 2', mediaType: 'text/html', data }, { kind: 'image', name: 'image 3', mediaType: 'image/png', data: 'not base64!' },
      { kind: 'image', name: 'image 4' }, { kind: 'file', name: 'a.md', path: '/w/a.md', mediaType: 'image/png', data }] }]);
  assert.deepEqual(s.items.find((it) => it.kind === 'user').attachments,
    [{ kind: 'image', name: 'image 1', url: PNG }, { kind: 'image', name: 'image 2' }, { kind: 'image', name: 'image 3' }, { kind: 'image', name: 'image 4' },
      { kind: 'file', name: 'a.md', path: '/w/a.md' }]);
  assert.equal(P.attachmentCard(s.items.find((it) => it.kind === 'user').attachments[0]).dataUrl, PNG, 'and its card draws it');
});

test('the files your words name with an @ are found as the Claude Code panel finds them', () => {
  const text = '@expenses/report.py In five words @"my notes/a b.md" and @src/app.js#L3-9, not @types/node, user@example.com, @here or (@x.md).\n\n@/w/demo/expenses/report.py';
  const found = P.userMentions(text);
  assert.deepEqual(found.map((m) => [text.slice(m.start, m.end), m.path, m.line]), [
    ['@expenses/report.py', 'expenses/report.py', 0],
    ['@"my notes/a b.md"', 'my notes/a b.md', 0],
    ['@src/app.js#L3-9', 'src/app.js', 3],
    ['@/w/demo/expenses/report.py', '/w/demo/expenses/report.py', 0],
  ]);
  assert.deepEqual(P.userMentions('look at @readme.md.'), [{ start: 8, end: 18, path: 'readme.md', line: 0 }], 'a full stop after it is not the path\'s');
  assert.deepEqual(P.userMentions(''), []);
});

test('a file your words name with an @ has no card of its own; the editor\'s file, the lines it names otherwise and the pictures keep theirs', () => {
  const list = [{ kind: 'image', name: 'image 1' }, { kind: 'file', name: 'report.py', path: '/w/demo/expenses/report.py' },
    { kind: 'file', name: 'app.js', path: '/w/demo/src/app.js', opened: true }, { kind: 'selection', name: 'app.js', path: '/w/demo/src/app.js', startLine: 3, endLine: 9 },
    { kind: 'selection', name: 'app.js:20-22', path: '/w/demo/src/app.js' }, { kind: 'file', name: 'other.py', path: '/w/demo/other.py' }];
  assert.deepEqual(P.cardsBesideWords(list, '@expenses/report.py and @src/app.js#L3-9 please').map((a) => a.name), ['image 1', 'app.js', 'app.js:20-22', 'other.py']);
  assert.deepEqual(P.cardsBesideWords(list, '@src/app.js#L20-22').map((a) => a.name), ['image 1', 'report.py', 'app.js', 'app.js', 'other.py'], "OpenCode's name:from-to");
  assert.deepEqual(P.cardsBesideWords(list, 'no mentions'), list);
  const claudes = [{ kind: 'selection', name: 'app.js', path: '/w/demo/src/app.js' }, { kind: 'file', name: 'app.js', path: '/w/demo/src/app.js' }];
  assert.deepEqual(P.cardsBesideWords(claudes, 'see @src/app.js#L3-9'), [claudes[1]], "Claude's selection, which comes without its lines, is the mention with lines; the file is not");
  assert.deepEqual(P.cardsBesideWords(claudes, 'see @src/app.js'), [claudes[0]], 'and the mention without lines is the file');
  assert.deepEqual(P.cardsBesideWords([{ kind: 'file', name: 'a.py', path: 'C:\\w\\a.py' }], '@a.py'), [], 'a Windows path');
});

test('on a Claude Code or OpenCode page your words draw a file named with an @ as a chip that opens it; on every page what went with them sits above them', () => {
  assert.match(PAGE, /box\.append\(entry\.att, fold, entry\.less\);/);
  assert.doesNotMatch(PAGE, /box\.append\(fold, entry\.less, entry\.att\)/, 'a Codex page too');
  assert.match(PAGE, /entry\.body\.replaceChildren\(\.\.\.userWords\(item\.text, true, item\.command === true\)\);/);
  const words = /function userWords\(text, shaped = true, recorded = false\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(words, /if \(LOOK === 'panel'\) \{\n\s*for \(const m of P\.userMentions\(s\)\) if \(!marks\.some\(\(c\) => c\.code && m\.start < c\.end && c\.start < m\.end\)\) marks\.push\(m\);/,
    'only beside Codex\'s page, and not in `code`');
  assert.match(PAGE, /const chip = target\.closest\('\.msg\.user \.mention-chip'\);\n\s*if \(chip && chip\.dataset\.path\) \{ api\.postMessage\(\{ type: 'openFile', path: chip\.dataset\.path, line: Number\(chip\.dataset\.line\) \|\| 0, col: 0 \}\); return; \}/);
  assert.match(PAGE, /if \(e\.target\.matches && e\.target\.matches\('\.msg\.user \.mention-chip'\) && \(e\.key === 'Enter' \|\| e\.key === ' '\)\) \{ e\.preventDefault\(\); e\.target\.click\(\); return; \}/);
  assert.match(PAGE, /const atts = CM \? item\.attachments \|\| \[\] : P\.cardsBesideWords\(withSentPictures\(entry, item\), item\.supervisor \? '' : item\.text\);/);
});

test("a message's pictures are Image 1, Image 2 … on their cards, as the Claude Code panel numbers them and as their larger view is headed; one alone is Image", () => {
  const src = /\n  function numberPictures\(box\) \{[\s\S]*?\n  \}\n/.exec(PAGE);
  assert.ok(src, 'the page numbers the pictures of a message');
  const number = new Function('P', `${src[0]}\nreturn numberPictures;`)(P);
  const { Doc } = require('./home-dom');
  const doc = new Doc();
  const card = (kind, name) => {
    const c = doc.createElement('span');
    c.className = `att-card att-${kind}`;
    const img = doc.createElement('img');
    img.className = 'att-img';
    img.alt = name;
    const n = doc.createElement('span');
    n.className = 'att-name';
    n.textContent = name;
    c.append(img, n);
    return c;
  };
  const box = doc.createElement('div');
  box.append(card('image', 'Image'), card('file', 'README.md'), card('image', 'Image'), card('image', 'Image'));
  number(box);
  assert.deepEqual(box.children.map((c) => c.querySelector('.att-name').textContent), ['Image 1', 'README.md', 'Image 2', 'Image 3']);
  assert.deepEqual(box.children.filter((c) => c.classList.contains('att-image')).map((c) => c.querySelector('img').alt), ['Image 1', 'Image 2', 'Image 3'], 'their pictures too');
  assert.deepEqual([0, 1, 2].map((i) => P.pictureName('', i, 3)), ['Image 1', 'Image 2', 'Image 3'], 'the names their larger view is headed with (viewerName)');
  const one = doc.createElement('div');
  one.append(card('image', 'Image'));
  number(one);
  assert.equal(one.children[0].querySelector('.att-name').textContent, 'Image');
  assert.match(PAGE, /else entry\.att\.replaceChildren\(\.\.\.atts\.map\(attachmentEl\)\);\n\s*numberPictures\(entry\.att\);/, 'a message in the log');
  assert.match(PAGE, /att\.append\(\.\.\.cards\.map\(queuedCardEl\)\);\n\s*numberPictures\(att\);/, 'and one waiting');
});

test("a picture's chip is its thumbnail and Image, or an image's icon as wide when there is nothing to draw, on every agent's page", () => {
  const draw = /function attachmentEl\(a\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(draw, /if \(c\.kind === 'image'\) \{[\s\S]*?c\.name = 'Image';\n\s*if \(!c\.dataUrl && !c\.thumb\) \{\n\s*const slot = el\('span', 'att-slot'\);\n\s*slot\.append\(icon\('file-media'\)\);/);
  const rule = (sel) => { const i = CSS.indexOf(`${sel} {`); assert.ok(i >= 0, sel); return CSS.slice(i, CSS.indexOf('}', i)); };
  const chip = rule('.msg.user .att-card');
  assert.match(chip, /height: calc\(var\(--vscode-chat-font-size, 13px\) \+ 11px\);/);
  assert.match(chip, /padding: 0 7px 0 5px;/);
  assert.match(chip, /border-radius: 6px;/);
  const thumb = rule('.msg.user .att-card .att-img,\n.msg.user .att-card .att-slot');
  assert.match(thumb, /width: calc\(2 \* var\(--vscode-chat-font-size, 13px\) - 2px\);/, 'the icon takes the thumbnail\'s width, so both chips are as large');
  assert.match(thumb, /height: calc\(100% - 4px\);/);
  assert.match(rule('.msg.user .mention-chip,\n#pinned .pinned-text .mention-chip'), /background: color-mix\(in srgb, var\(--vscode-textLink-foreground, var\(--vscode-focusBorder\)\) 13%, transparent\);/);
});

test('a picture you sent from the page is drawn from its own copy in the message that comes back with its name alone', () => {
  const src = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`).exec(PAGE)[0];
  assert.match(PAGE, /if \(images\.length && !CM\) keepSentPictures\(msg\.text, images\.map\(\(i\) => i\.url\)\);/);
  const make = new Function('SENT_PICTURES_KEPT', 'SENT_PICTURES_FOR',
    `const sentPictures = []; const sentPicturesOf = new Map(); let entriesDrawn = 0;
     ${src('withSentPictures')}${src('keepSentPictures')}
     return { withSentPictures, keepSentPictures, sentPictures, sentPicturesOf, draw: () => ++entriesDrawn };`);
  const page = make(4, 40);
  const old = { drawnSeq: page.draw() };
  const before = { id: 'i1', text: 'what colours?', attachments: [{ kind: 'image', name: 'image 1' }] };
  page.keepSentPictures(' what colours? ', ['data:image/png;base64,AAA']);
  assert.deepEqual(page.withSentPictures(old, before), before.attachments, 'a message drawn before the send does not take it');
  const entry = { drawnSeq: page.draw() };
  const item = { id: 'i7', text: 'what colours?\n\n@/w/a.py', attachments: [{ kind: 'image', name: 'image.png' }, { kind: 'file', name: 'a.py', path: '/w/a.py' }] };
  assert.deepEqual(page.withSentPictures(entry, item), [{ kind: 'image', name: 'image.png', url: 'data:image/png;base64,AAA' }, item.attachments[1]]);
  assert.equal(page.sentPictures.length, 0, 'taken once');
  assert.deepEqual(page.withSentPictures({ drawnSeq: page.draw() }, item)[0].url, 'data:image/png;base64,AAA', 'and kept for that message when it is drawn again');
  page.keepSentPictures('two', ['data:image/png;base64,B1', 'data:image/png;base64,B2']);
  const given = { id: 'i9', text: 'two', attachments: [{ kind: 'image', name: 'image 1', url: 'data:image/png;base64,C1' }, { kind: 'image', name: 'image 2', url: 'data:image/png;base64,C2' }] };
  assert.deepEqual(page.withSentPictures({ drawnSeq: page.draw() }, given), given.attachments, 'pictures the agent gives are drawn from those');
  assert.equal(page.sentPictures.length, 0, 'and the copy is let go');
  for (let i = 0; i < 6; i++) page.keepSentPictures(`m${i}`, ['data:image/png;base64,D']);
  assert.equal(page.sentPictures.length, 4, 'at most four wait');
  const saves = PAGE.match(/(?:api\.setState|keep)\(\{[^)]*\}\)/g) || [];
  for (const call of saves) assert.doesNotMatch(call, /sentPictures/, call);
});

test('a Claude Code message sends a file its words name with an @ as the words name it, not again as a file', () => {
  const sub = /function submit\(how\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(sub, /const files = \[\.\.\.named\.filter\(\(f\) => !f\.startLine && AGENT !== 'Claude Code'\)\.map\(\(f\) => \(\{ path: f\.path, name: f\.name \}\)\), \.\.\.\(CM \? CM\.pasteFiles\(\) : \[\]\)\];/,
    'OpenCode and Codex still send it, which their programs attach');
});

test('a sent Pasted text keeps the words the engine gives with it, and its card opens them', () => {
  const s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'userMessage', text: 'look', at: 1, attachments: [{ kind: 'document', name: 'Pasted text', text: 'a long paste' }, { kind: 'document', name: 'notes.txt' }, { kind: 'file', name: 'x', path: '/w/x', text: 'not kept' }] }]);
  assert.deepEqual(s.items.find((it) => it.kind === 'user').attachments,
    [{ kind: 'document', name: 'Pasted text', text: 'a long paste' }, { kind: 'document', name: 'notes.txt' }, { kind: 'file', name: 'x', path: '/w/x' }],
    'a document keeps its text only when the engine gave one; a file keeps none');
  assert.match(PAGE, /if \(a\.kind === 'document' && typeof a\.text === 'string' && a\.text\) \{\n\s*sentPastes\.set\(card, a\.text\);/, 'the sent card holds its words');
  assert.match(PAGE, /if \(sentPastes\.has\(att\)\) \{ api\.postMessage\(\{ type: 'openPasted', text: sentPastes\.get\(att\) \}\); return; \}/, 'a click on it opens them, as the box\'s card does');
  assert.match(PAGE, /card\.addEventListener\('keydown', \(e\) => \{ if \(e\.key === 'Enter' \|\| e\.key === ' '\) \{ e\.preventDefault\(\); api\.postMessage\(\{ type: 'openPasted', text: a\.text \}\); \} \}\);/, 'and Enter or Space on it');
});

test("a sent selection keeps the text sent with it, and its card gets the panel's eye button (Show the text that was sent) that opens the text", () => {
  const s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'userMessage', text: 'look', at: 1, attachments: [{ kind: 'selection', name: 'a.js', path: '/w/a.js', startLine: 3, endLine: 4, text: 'The user selected the lines 3 to 4 from /w/a.js:\nx = 1' },
      { kind: 'selection', name: 'b.js:2', path: '/w/b.js' }, { kind: 'selection', name: 'c.js', path: '/w/c.js', text: '' }] }]);
  assert.deepEqual(s.items.find((it) => it.kind === 'user').attachments, [
    { kind: 'selection', name: 'a.js', path: '/w/a.js', startLine: 3, endLine: 4, text: 'The user selected the lines 3 to 4 from /w/a.js:\nx = 1' },
    { kind: 'selection', name: 'b.js:2', path: '/w/b.js' }, { kind: 'selection', name: 'c.js', path: '/w/c.js' }], 'a selection keeps the text the engine gave with it; with no text or an empty one it keeps none');
  const draw = /function attachmentEl\(a\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(draw, /if \(a\.kind === 'selection' && typeof a\.text === 'string' && a\.text\) \{\n\s*const eye = el\('button', 'att-sent'\);/, 'only a selection with that text has the eye');
  assert.match(draw, /eye\.title = 'Show the text that was sent';\n\s*eye\.setAttribute\('aria-label', 'Show the text that was sent'\);\n\s*eye\.append\(icon\('eye'\)\);/, "the panel's words, for the pointer and a screen reader");
  assert.match(draw, /eye\.addEventListener\('click', \(e\) => \{ e\.preventDefault\(\); e\.stopPropagation\(\); api\.postMessage\(\{ type: 'openPasted', text: a\.text \}\); \}\);/,
    'a click opens the text in an editor named Attachment, as for a sent Pasted text; the card itself opens the file');
  assert.match(draw, /if \(c\.path && !\(a\.kind === 'document' && typeof a\.text === 'string' && a\.text\)\) \{\n\s*card\.setAttribute\('role', 'button'\);\n\s*card\.tabIndex = 0;/, 'a card that opens a file is a button');
  assert.match(draw, /api\.postMessage\(\{ type: 'openFile', path: c\.path, line: c\.line \|\| 0, col: 0 \}\);/, 'Enter or Space on it opens the file at its first line, as a click does');
  assert.match(CSS, /\n\.att-card \.att-sent \{[^}]*display: inline-flex;/, "the eye is a small button at the card's end");
});
