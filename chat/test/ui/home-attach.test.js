// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pictures of the chat sidebar's home page (media/home-attach.js) on the page chat-sidebar.js draws, in the stand-in
 * DOM of home-dom.js: a paste, a drop and "+" put them in as cards, as on a conversation's page, with the page's words
 * for what is left out; Sketch is offered in the "+" of a home page other than Codex's and in Codex's "+", "@" and "/",
 * its drawing going in as a card that opens the editor again; and the pictures go with the message.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { parse, Doc } = require('./home-dom.js');
const HA = require('../../media/home-attach.js');
const C = require('../../media/composer.js');
const S = require('../../media/sketch.js');

const flush = () => new Promise((r) => setImmediate(r));
const PNG = 'iVBORw0KGgo=';
const urlOf = (f) => `data:${f.type};base64,${f.data || PNG}`;
/* A file as a page gets it: a name, a type and a size; `data` the base64 the stand-in reader gives for it. */
const file = (name, type = 'image/png', size = 8, data = PNG) => ({ name, type, size, data });

/* A fake Sketch module: what create() was given, and how often the editor was opened, and with what again. */
function fakeSketch() {
  const f = { made: null, opened: 0, reopened: [] };
  f.mod = { offered: S.offered, addRow: S.addRow, plusRow: S.plusRow, mark: (doc) => { const i = doc.createElement('img'); i.className = 'sketch-mark'; return i; },
    create: (deps) => { f.made = deps; return { open: () => { f.opened += 1; return true; }, reopen: (item) => { f.reopened.push(item); return true; }, isOpen: () => false }; } };
  return f;
}

/* Stand-ins for what a picture is made smaller with (composer.js imageTools): a picture of 3000 by 2000 whose encodings
   come to `sizeOf(width, height, type)` bytes, and a File that keeps the stand-in reader's data; `drawn` lists the
   encodings made. */
function fitTools(sizeOf = () => 1024) {
  const drawn = [];
  return { drawn, decode: async () => ({ width: 3000, height: 2000, close() {} }),
    encode: async (pic, w, h, type) => { drawn.push([w, h, type]); return { size: sizeOf(w, h, type), type }; },
    File: class { constructor(parts, name, o) { this.name = name; this.type = o.type; this.size = parts[0].size; this.data = PNG; } } };
}

/* The home page's markup with its pictures and, with `codex`, Codex's part made on it as the page's own script makes them;
   `tools` what a picture is made smaller with. */
function page({ codex = false, tools = fitTools() } = {}) {
  const sidebar = require(path.join(__dirname, '..', '..', 'src', 'host', 'chat-sidebar.js'));
  const html = sidebar.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  const icons = JSON.parse(/icons: (\{.*?\}), kit:/.exec(html)[1]);
  const doc = new Doc();
  const listeners = [];
  const win = { document: doc, innerWidth: 400, innerHeight: 800, atob: (s) => Buffer.from(s, 'base64').toString('binary'), File: class { constructor(parts, name, o) { this.name = name; this.type = o.type; this.size = parts[0].length; this.data = Buffer.from(parts[0]).toString('base64'); } },
    addEventListener: (type, fn) => listeners.push({ type, fn }), removeEventListener() {}, setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (t) => clearTimeout(t),
    requestAnimationFrame: (fn) => setTimeout(fn, 0), matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };
  doc.defaultView = win;
  global.document = doc;
  global.window = win;
  global.innerWidth = 400;
  global.innerHeight = 800;
  doc.body.append(...parse(doc, html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'))));
  const $ = (id) => doc.getElementById(id);
  const sent = [];
  const api = { postMessage: (m) => sent.push(m) };
  const box = $('homeInput');
  const sk = fakeSketch();
  let ha = null;
  const HOME = require('../../media/codex-home.js');
  const cx = codex ? HOME.create({ api, box, icons, kit: () => null,
    sketch: { row: () => (ha ? ha.sketchRow() : false), offered: () => !!ha && ha.sketchOffered(), open: () => ha && ha.openSketch() } }) : null;
  ha = HA.create({ doc, win, api, box, C, Sketch: sk.mod, icons: { upload: '<svg></svg>', plus: '<svg></svg>' }, read: (f) => Promise.resolve(urlOf(f)), tools,
    codex: cx ? { toast: (t) => cx.toast(t), goal: () => cx.goalOn(), holdDialog: null } : {} });
  const say = (m) => { if (cx) cx.onMessage(m); ha.onMessage(m); };
  if (codex) say({ type: 'homeCodex', on: true, modes: [{ value: 'ask', name: 'Ask for approval', description: '' }], mode: 'ask', title: 'q', learn: true });
  const cards = () => doc.querySelectorAll('#homeImages .att-chip.att-image').map((c) => ({ name: c.querySelector('.att-name').textContent, src: c.querySelector('img').getAttribute('src'),
    remove: c.querySelector('.att-remove').getAttribute('aria-label'), sketch: c.hasAttribute('data-sketch') }));
  const paste = (files, words = '') => {
    const ev = doc.event('paste', { clipboardData: { items: files.map((f) => ({ kind: 'file', getAsFile: () => f })), getData: () => words } });
    box.dispatchEvent(ev);
    return ev;
  };
  const drop = (files) => { const ev = doc.event('drop', { dataTransfer: { types: ['Files'], files } }); doc.body.dispatchEvent(ev); return ev; };
  const note = () => ($('homeNote').hidden ? '' : $('homeNote').querySelector('.home-note-text').textContent);
  return { doc, win, $, box, sent, ha, cx, sk, say, cards, paste, drop, note };
}

test('a picture pasted into the box is a card of its thumbnail, its name and ×, as on a conversation\'s page; × takes it out', async () => {
  const p = page();
  const ev = p.paste([file('image.png')]);
  assert.equal(ev.defaultPrevented, true, 'the file goes in place of the words');
  await flush();
  assert.deepEqual(p.cards(), [{ name: 'Image', src: `data:image/png;base64,${PNG}`, remove: 'Remove attachment Image', sketch: false }]);
  assert.equal(p.$('homeImages').hidden, false);
  p.paste([file('image.png')]);
  await flush();
  assert.deepEqual(p.cards().map((c) => c.name), ['Image 1', 'Image 2'], 'two pasted ones are Image 1 and Image 2');
  p.doc.querySelector('#homeImages .att-remove').click();
  assert.deepEqual(p.cards().map((c) => c.name), ['Image']);
  p.doc.querySelector('#homeImages .att-remove').click();
  assert.deepEqual(p.cards(), []);
  assert.equal(p.$('homeImages').hidden, true, 'the row hides once it is empty');
  assert.equal(p.doc.activeElement, p.box, 'the box has the focus again');
  const words = p.paste([file('image.png')], 'copied words');
  assert.equal(words.defaultPrevented, false, 'a picture pasted with words leaves the words to the box');
});

test('image files dropped from the system go in; another file is named as left out in a conversation\'s page\'s words', async () => {
  const p = page();
  const ev = p.drop([file('shot.png'), file('notes.zip', 'application/zip')]);
  assert.equal(ev.defaultPrevented, true);
  await flush();
  assert.deepEqual(p.cards().map((c) => c.name), ['shot.png']);
  assert.equal(p.note(), C.attachRefusal({ unsupported: ['notes.zip'] }, { images: true, pdf: true, text: true }));
  assert.match(p.note(), /^Couldn’t attach notes\.zip\. Only PNG, JPG, GIF, WebP, PDF, and common text files work\./);
  p.$('homeNote').querySelector('.home-note-x').click();
  assert.equal(p.note(), '', '× dismisses it');
  const over = p.doc.event('dragover', { dataTransfer: { types: ['Files'] } });
  p.doc.body.dispatchEvent(over);
  assert.equal(over.defaultPrevented, true, 'a drag of files is let in');
});

test('a PDF or a text file dropped from the system is a card of its name, as on a conversation\'s page, and goes with the message; a screen reader is told what went in', async () => {
  const p = page();
  p.drop([file('report.txt', 'text/plain', 6, 'aGVsbG8K'), file('shot.png'), file('spec.pdf', 'application/pdf', 4, 'JVBERg==')]);
  await flush();
  await flush();
  const docs = () => p.doc.querySelectorAll('#homeImages .att-chip.att-document').map((c) => ({ name: c.querySelector('.att-name').textContent, remove: c.querySelector('.att-remove').getAttribute('aria-label') }));
  assert.deepEqual(docs(), [{ name: 'report.txt', remove: 'Remove attachment report.txt' }, { name: 'spec.pdf', remove: 'Remove attachment spec.pdf' }]);
  assert.deepEqual(p.cards().map((c) => c.name), ['shot.png']);
  assert.equal(p.note(), '', 'none left out');
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(p.doc.querySelector('.live-say').textContent, 'Attached report.txt, shot.png, spec.pdf', 'in the order dropped, as Claude Code\'s panel says it');
  assert.equal(p.ha.count(), 3);
  p.doc.querySelectorAll('#homeImages .att-chip.att-document')[1].querySelector('.att-remove').click();
  assert.deepEqual(docs().map((d) => d.name), ['report.txt'], '× takes a file out');
  const m = p.ha.message('Read these');
  assert.deepEqual(m.documents, [{ kind: 'text', name: 'report.txt', mediaType: 'text/plain', data: 'aGVsbG8K' }]);
  assert.equal(m.images.length, 1);
  assert.deepEqual(docs(), [], 'and they leave the box with the message');
});

test('a card\'s name is written as a conversation\'s page writes it, in two parts that keep its extension, and whole on Codex\'s home page', async () => {
  const parts = (p) => p.doc.querySelectorAll('#homeImages .att-name').map((n) => [n.textContent, n.children.map((c) => [c.className, c.textContent, c.getAttribute('aria-hidden')])]);
  const p = page();
  p.drop([file('quarterly-report.txt', 'text/plain', 6, 'aGVsbG8K'), file('screenshot-2.png'), file('image.png')]);
  await flush();
  await flush();
  assert.deepEqual(parts(p), [
    ['screenshot-2.png', [['att-name-said', '', null], ['att-name-start', 'screenshot-', 'true'], ['att-name-end', '2.png', 'true']]],
    ['Image 2', []],
    ['quarterly-report.txt', [['att-name-said', '', null], ['att-name-start', 'quarterly-report.', 'true'], ['att-name-end', 'txt', 'true']]],
  ]);
  assert.equal(p.doc.querySelector('#homeImages .att-name-said').getAttribute('data-whole-name'), 'screenshot-2.png', 'a screen reader is told the whole name');
  const cx = page({ codex: true });
  cx.say({ type: 'homePicked', items: [], images: [{ name: 'screenshot-2.png', dataUrl: `data:image/png;base64,${PNG}` }] });
  await flush();
  assert.deepEqual(parts(cx), [['screenshot-2.png', []]]);
});

test('files dragged from the Explorer come back from the host as @ references whose words go into the box, and go with the message while it names them', async () => {
  const p = page();
  p.box.focus();
  p.box.value = 'Read ';
  p.box.setSelectionRange(5, 5);
  p.say({ type: 'homeRefs', refs: [{ path: '/w/notes.txt', name: 'notes.txt', rel: 'notes.txt', token: '@notes.txt' }, { path: '/w/src', name: 'src', rel: 'src', token: '@src/' }, { path: 7 }], note: '' });
  assert.equal(p.box.value, 'Read @notes.txt @src/ ');
  assert.equal(p.note(), '');
  p.say({ type: 'homeRefs', refs: [], note: 'This path is not on this machine, so it was not added: /Users/someone/report.txt.' });
  assert.equal(p.note(), 'This path is not on this machine, so it was not added: /Users/someone/report.txt.', 'the host\'s note names what it left out');
  p.box.value = 'Read @src/ only';
  assert.deepEqual(p.ha.message(p.box.value).files, [{ path: '/w/src', name: 'src' }], 'only the references the words still name');
  assert.deepEqual(p.ha.message('Read @notes.txt').files, [], 'and none once they went with a message');
});

test('a drag of files VS Code takes from the home page because Shift is not held has the host say to hold Shift', async () => {
  const p = page();
  const drag = (type, more = {}) => p.doc.body.dispatchEvent(p.doc.event(type, { dataTransfer: { types: ['Files'], files: [] }, ...more }));
  drag('dragenter');
  drag('dragover');
  drag('dragleave');
  assert.deepEqual(p.sent.filter((m) => m.type === 'homeDropHint'), [{ type: 'homeDropHint' }]);
  drag('dragenter', { shiftKey: true });
  drag('dragleave');
  assert.equal(p.sent.filter((m) => m.type === 'homeDropHint').length, 1, 'not with Shift held');
});

test('at most 8 pictures go with a message, each said in the page\'s words, and one larger than 5 MB goes in made smaller for the home page\'s agent', async () => {
  const p = page();
  p.paste(Array.from({ length: 9 }, (_, i) => file(`p${i}.png`)));
  await flush();
  assert.equal(p.cards().length, 8);
  assert.equal(p.note(), 'A message can have at most 8 images.');
  p.ha.take();
  /* OpenCode's home page: within 2000 by 2000 and 5 MiB of base64, as OpenCode makes it (composer.js imageFit). */
  const tools = fitTools((w, h, type) => (type === 'image/png' ? 4 * 1024 * 1024 : 1024));
  const oc = page({ tools });
  oc.say({ type: 'homeCodex', on: false, agent: 'OpenCode' });
  oc.paste([file('big.png', 'image/png', HA.MAX_IMAGE_BYTES + 1)]);
  for (let i = 0; i < 20 && !oc.cards().length; i++) await flush();
  assert.deepEqual(oc.cards().map((c) => c.name), ['big.png']);
  assert.equal(oc.note(), '');
  assert.deepEqual(tools.drawn, [[2000, 1333, 'image/png'], [2000, 1333, 'image/jpeg']], 'drawn at OpenCode\'s side, a JPEG of it no larger than OpenCode takes');
  assert.deepEqual(oc.ha.message('').images.map((i) => i.mediaType), ['image/jpeg']);
  /* Codex's home page: at its own size. */
  const cxTools = fitTools();
  const cx = page({ codex: true, tools: cxTools });
  cx.paste([file('big.png', 'image/png', HA.MAX_IMAGE_BYTES + 1)]);
  for (let i = 0; i < 20 && !cx.cards().length; i++) await flush();
  assert.deepEqual([cx.cards().length, cxTools.drawn[0]], [1, [3000, 2000, 'image/png']]);
  /* One that cannot be made small enough is named as such. */
  const stuck = page({ tools: fitTools(() => 6 * 1024 * 1024) });
  stuck.paste([file('noise.png', 'image/png', HA.MAX_IMAGE_BYTES + 1)]);
  for (let i = 0; i < 200 && !stuck.note(); i++) await flush();
  assert.deepEqual([stuck.cards().length, stuck.note()], [0, 'noise.png could not be made smaller than 5 MB and was not added.']);
});

test('the "+" of a home page other than Codex\'s has Attach file and Sketch; Attach file asks the host and what it read goes in', async () => {
  const p = page();
  const plus = p.$('homeAttach');
  assert.equal(plus.hidden, false);
  assert.ok(p.$('home').classList.contains('home-attaching'), 'the box keeps room for it under the words');
  assert.equal(plus.getAttribute('aria-label'), 'Add');
  plus.click();
  const pop = p.$('homeAttachPop');
  assert.equal(pop.hidden, false);
  const rows = pop.querySelectorAll('.home-item');
  assert.deepEqual(rows.map((r) => r.querySelector('.home-name').textContent), ['Attach file', 'Sketch']);
  assert.deepEqual(rows.map((r) => r.querySelector('.home-desc').textContent), ['From your computer', 'Draw a sketch'], 'the words of a conversation\'s page\'s rows');
  assert.ok(rows[1].querySelector('img.sketch-mark'), 'Sketch with its mark');
  rows[0].click();
  assert.deepEqual(p.sent.pop(), { type: 'homeAttachPick' });
  assert.equal(pop.hidden, true);
  p.say({ type: 'homeAttachPicked', images: [{ name: 'a.png', dataUrl: `data:image/png;base64,${PNG}` }, { name: 'huge.png', size: 64 * 1024 * 1024 + 1 }],
    documents: [{ kind: 'text', name: 'notes.md', size: 6, data: 'aGVsbG8K' }, { kind: 'pdf', name: 'big.pdf', size: C.MAX_DOCUMENT_BYTES + 1 }], refused: { unsupported: ['x.zip'] } });
  await flush();
  await flush();
  assert.deepEqual(p.cards().map((c) => c.name), ['a.png']);
  assert.deepEqual(p.doc.querySelectorAll('#homeImages .att-chip.att-document').map((c) => c.querySelector('.att-name').textContent), ['notes.md'],
    'a text file picked is a card of its name, as one dropped is');
  assert.equal(p.note(), C.attachRefusal({ unsupported: ['x.zip'], tooLarge: ['big.pdf'], more: ['huge.png is larger than 64 MB and was not added.'] }, HA.TAKES.other),
    'and what was left out is named in the words of a drop');
  assert.match(p.note(), /^Couldn’t attach x\.zip\. Only PNG, JPG, GIF, WebP, PDF, and common text files work\./);
  assert.deepEqual(p.ha.message('Read it').documents, [{ kind: 'text', name: 'notes.md', mediaType: 'text/plain', data: 'aGVsbG8K' }], 'it goes with the message');
  /* The keys: Down to Sketch, Enter opens the editor. */
  plus.click();
  p.box.focus();
  p.box.dispatchEvent(p.doc.event('keydown', { key: 'ArrowDown' }));
  assert.ok(p.$('homeAttachPop').querySelectorAll('.home-item')[1].classList.contains('active'));
  const enter = p.doc.event('keydown', { key: 'Enter' });
  p.box.dispatchEvent(enter);
  assert.equal(enter.stopped, true, 'the box does not send');
  assert.equal(p.sk.opened, 1);
  assert.equal(p.$('homeAttachPop').hidden, true);
  /* Its keys are heard only while it is open: a closed menu leaves the document with no listener of its own. */
  const keyed = () => p.doc.listeners.filter((l) => l.type === 'keydown' && l.capture).length;
  const closed = keyed();
  plus.click();
  assert.equal(keyed(), closed + 1, 'one listener while it is open');
  p.box.dispatchEvent(p.doc.event('keydown', { key: 'Escape' }));
  assert.equal(keyed(), closed, 'and none once Esc closed it');
  assert.equal(p.doc.activeElement, p.box);
});

test('a sketch attached is a card that opens the editor again; drawn again it takes the same card, and the message has room for 8', async () => {
  const p = page();
  const made = p.sk.made;
  assert.equal(made.attachments(), p.$('homeImages'), 'the drawing flies into the row of cards');
  assert.equal(made.offered(), true, 'offered on a home page other than Codex\'s');
  let added = 0;
  assert.equal(made.addImage(file('Sketch.png'), { sketch: { doc: 1 }, added: () => { added += 1; } }), true);
  await flush();
  assert.equal(added, 1);
  assert.deepEqual(p.cards().map((c) => [c.name, c.sketch]), [['Sketch.png', true]]);
  const chip = p.doc.querySelector('#homeImages .att-chip');
  assert.equal(chip.getAttribute('role'), 'button');
  chip.click();
  assert.deepEqual(p.sk.reopened.map((i) => i.sketch), [{ doc: 1 }]);
  const id = p.sk.reopened[0].id;
  made.addImage(file('Sketch.png', 'image/png', 8, 'AAAA'), { replace: id, sketch: { doc: 2 } });
  await flush();
  assert.equal(p.cards().length, 1, 'in place of the first');
  assert.equal(p.cards()[0].src, 'data:image/png;base64,AAAA');
  p.paste(Array.from({ length: 7 }, (_, i) => file(`p${i}.png`)));
  await flush();
  const full = made.addImage(file('Sketch.png'), {});
  assert.deepEqual(full, { refused: 'A message can have at most 8 images.' }, 'the editor stays open with the drawing');
});

test('take() gives the message its pictures as a conversation\'s page sends them, and empties the row', async () => {
  const p = page();
  p.paste([file('image.png', 'image/png', 8, 'AAAA')]);
  await flush();
  assert.deepEqual(p.ha.take(), [{ mediaType: 'image/png', data: 'AAAA', name: 'image.png' }]);
  assert.deepEqual(p.cards(), []);
  assert.deepEqual(p.ha.take(), []);
});

test('on Codex\'s home page its own "+", "@" and "/" offer Sketch, the other "+" is gone and a picture left out is Codex\'s note; a goal leaves Sketch out', async () => {
  const p = page({ codex: true });
  assert.equal(p.$('homeAttach').hidden, true);
  assert.ok(!p.$('home').classList.contains('home-attaching'));
  p.$('homeAdd').click();
  const names = () => p.$('homePop').querySelectorAll('.home-item').map((r) => r.querySelector('.home-name').textContent);
  assert.deepEqual(names().slice(0, 4), ['Files and folders', 'Goal', 'Plan mode', 'Sketch']);
  const row = p.$('homePop').querySelectorAll('.home-item')[3];
  assert.equal(row.querySelector('img.home-plugin-icon').getAttribute('src'), S.MARK_URL, 'with Codex\'s mark');
  row.click();
  assert.equal(p.sk.opened, 1);
  p.box.focus();
  p.box.value = '/ske';
  p.box.setSelectionRange(4, 4);
  p.box.dispatchEvent(p.doc.event('input'));
  assert.deepEqual(names(), ['Sketch']);
  p.$('homePop').querySelectorAll('.home-item')[0].click();
  assert.equal(p.box.value, '', 'the "/" command leaves the box');
  assert.equal(p.sk.opened, 2);
  p.box.value = '@draw';
  p.box.setSelectionRange(5, 5);
  p.box.dispatchEvent(p.doc.event('input'));
  assert.ok(names().includes('Sketch'), '"@" finds it by draw, as Codex\'s');
  p.$('homePop').querySelectorAll('.home-item').find((r) => r.querySelector('.home-name').textContent === 'Sketch').click();
  assert.equal(p.box.value, '', 'the @ and its words leave the box');
  assert.equal(p.sk.opened, 3);
  p.drop([file('empty.zip', 'application/zip', 0)]);
  await flush();
  const toast = p.doc.querySelector('.home-toast');
  assert.ok(toast && /Couldn’t attach empty\.zip because it’s empty\./.test(toast.textContent), 'said in Codex\'s note at the top of the page');
  assert.equal(p.note(), '');
  toast.querySelector('.home-toast-x').click();
  p.$('homeAdd').click();
  p.$('homePop').querySelectorAll('.home-item').find((r) => r.querySelector('.home-name').textContent === 'Goal').click();
  assert.equal(p.sk.made.offered(), false, 'not with a goal, as Codex leaves it out in goal mode');
  p.$('homeAdd').click();
  assert.ok(!names().includes('Sketch'));
});

test('on Codex\'s home page Files and folders gives its images as pictures and the rest as files', async () => {
  const p = page({ codex: true });
  p.say({ type: 'homePicked', items: [{ path: '/w/notes.md', name: 'notes.md' }], images: [{ name: 'shot.png', dataUrl: `data:image/png;base64,${PNG}` }] });
  await flush();
  assert.deepEqual(p.cards().map((c) => c.name), ['shot.png']);
  assert.deepEqual(p.cx.picks('').files, ['/w/notes.md']);
});

test('the host takes at most 8 pictures of a type a chat page attaches, of no more than 5 MB, and names each', () => {
  const ok = { mediaType: 'image/png', data: 'AAAA', name: 'a.png' };
  assert.deepEqual(HA.fromPage([ok, { ...ok, mediaType: 'image/svg+xml' }, { ...ok, data: 'not base64!' }, { ...ok, data: 'A'.repeat(Math.ceil(HA.MAX_IMAGE_BYTES / 3) * 4 + 4) }, null, { ...ok, name: '' }]),
    [ok, { ...ok, name: 'image' }]);
  assert.equal(HA.fromPage(Array.from({ length: 12 }, () => ok)).length, 8);
  assert.deepEqual(HA.fromPage('x'), []);
});

test('files dragged from VS Code\'s Explorer go to the host as files picked, their paths read as a conversation\'s page reads them', () => {
  const p = page();
  const uris = 'file:///w/shot.png\r\nfile:///w/notes%20one.txt';
  const over = p.doc.event('dragover', { dataTransfer: { types: ['application/vnd.code.uri-list'] } });
  p.doc.body.dispatchEvent(over);
  assert.equal(over.defaultPrevented, true, 'a drag of VS Code\'s files is let in');
  const ev = p.doc.event('drop', { dataTransfer: { types: ['application/vnd.code.uri-list'], files: [], getData: (t) => (t === 'application/vnd.code.uri-list' ? uris : '') } });
  p.doc.body.dispatchEvent(ev);
  assert.equal(ev.defaultPrevented, true);
  assert.deepEqual(p.sent.pop(), { type: 'homeDropFiles', paths: ['/w/shot.png', '/w/notes one.txt'] });
  assert.deepEqual(p.cards(), [], 'the host reads them, the page adds nothing itself');
  assert.equal(p.doc.activeElement, p.box);
  const none = p.doc.event('drop', { dataTransfer: { types: ['application/vnd.code.uri-list'], files: [], getData: () => 'https://example.com/x.png' } });
  p.doc.body.dispatchEvent(none);
  assert.equal(none.defaultPrevented, false, 'no file among them: the drop is left alone');
});

test('the home page reads a drag the way media/chat.js does, for every form VS Code gives', () => {
  const P = require('../../media/chat.js');
  const URI = 'application/vnd.code.uri-list';
  const cases = [
    { [URI]: 'file:///w/a.png\nfile:///w/a.png\nfile:///c%3A/Work/b.txt' },
    { [URI]: 'vscode-remote://ssh-remote%2Bbox/home/me/c.png?x#y' },
    { resourceurls: JSON.stringify(['file:///w/d.png', 'untitled:Untitled-1']) },
    { codeeditors: JSON.stringify([{ resource: { external: 'file:///w/e.md' } }, { resource: { scheme: 'vscode-remote', path: '/C:/r/f.png' } }]) },
    { resourceurls: 'not json' },
  ];
  for (const c of cases) {
    const get = (t) => c[t] || '';
    assert.deepEqual(HA.dropPaths(get), P.dropPaths(get), JSON.stringify(c));
  }
  for (const types of [['Files'], ['text/uri-list', URI], ['ResourceURLs', 'CodeFiles'], ['codeeditors'], []]) {
    assert.deepEqual(HA.dragKinds(types), P.dragKinds(types), JSON.stringify(types));
  }
});
