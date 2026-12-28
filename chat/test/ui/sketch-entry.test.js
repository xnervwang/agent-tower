// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Sketch's place on the pages (media/sketch.js): when the three kinds of page offer it, its rows in their "+", "@" and
 * "/" menus and what picking one does, the sidebar's home page's rows, and how the page loads the editor's files.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const S = require('../../media/sketch.js');
const C = require('../../media/composer.js');
const CX = require('../../media/codex-composer.js');
const HOME = require('../../media/codex-home.js');
const pageFiles = require('../../src/ui/page-files.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const PAGE = chatText.script();

test('Sketch is offered where the page takes images, nothing waits for its answer and it is not in goal mode', () => {
  for (const images of [true, false]) for (const waiting of [true, false]) for (const goal of [true, false]) {
    assert.equal(S.offered({ images, waiting, goal }), images && !waiting && !goal, JSON.stringify({ images, waiting, goal }));
  }
  assert.equal(S.offered(), false);
  assert.equal(S.ON, true);
});

test('whether the page offers a sketch depends on whether it takes images, whether a request is waiting and its goal mode, and every entry row checks it', () => {
  assert.match(PAGE, /const sketchOffered = \(\) => !!window\.ChatSketch && window\.ChatSketch\.offered\(\{ images: caps\.images === true, waiting: !!waitingAsk\(\), goal: goalMode === true \}\);/);
  assert.match(PAGE, /const items = C\.addMenu\(\{ \.\.\.takes\(\), browser: !!CR && CR\.offered\(\), sketch: !!SK && sketchOffered\(\) && window\.ChatSketch\.addRow\(\) \}\);/);
  assert.match(PAGE, /sketch: !!SK && sketchOffered\(\) && window\.ChatSketch\.plusRow\(\) \}\),/);
  assert.match(PAGE, /const atSketch = \(query\) => \(SK && sketchOffered\(\) && window\.ChatSketch\.matches\(query\) \? \[window\.ChatSketch\.atRow\(\)\] : \[\]\);/);
  assert.match(PAGE, /if \(SK && sketchOffered\(\)\) own\(window\.ChatSketch\.command\(\(\) => SK\.open\(\)\)\);/);
});

test('picking a row opens the editor: "+" and "/" as they are, "@" with the @ and its words out of the box', () => {
  assert.match(PAGE, /if \(menu\.kind === 'add' && it\.id === 'sketch'\) \{ closeMenu\(\); if \(SK\) SK\.open\(\); return; \}/);
  assert.match(PAGE, /if \(menu\.kind === 'at' && it\.sketch\) \{\n\s*putBox\(input\.value\.slice\(0, menu\.token\.start\) \+ input\.value\.slice\(menu\.token\.end\)\.replace\(\/\^ \/, ''\), menu\.token\.start\);/);
  assert.match(PAGE, /openSketch: \(\) => \{ if \(SK\) SK\.open\(\); \},/);
  const picks = [];
  const cx = CX.create({ api: { postMessage() {} }, input: {}, dock: {}, form: {}, el: () => ({}), icon: () => ({}), images: () => true, openSketch: () => picks.push('sketch') });
  const plus = CX.plusItems({ images: true, adds: { sketch: S.plusRow() } });
  const row = plus.find((it) => it.id === 'sketch');
  assert.equal(cx.accept({ kind: 'plus' }, row, 'hello'), null);
  const put = cx.accept({ kind: 'at', token: { start: 6, end: 10 } }, row, 'hello @ske more');
  assert.deepEqual(picks, ['sketch', 'sketch']);
  assert.deepEqual(put, { text: 'hello more', caret: 6 });
});

test('a Claude Code or OpenCode page\'s "+" lists Sketch after its other rows, where it is offered', () => {
  assert.deepEqual(C.addMenu({ images: true, files: true, browser: true, sketch: S.addRow() }).map((i) => i.id), ['upload', 'files', 'browser', 'sketch']);
  const row = C.addMenu({ images: true, sketch: S.addRow() })[1];
  assert.deepEqual([row.name, row.hint, row.sketch], ['Sketch', 'Draw a sketch', true]);
  assert.deepEqual(C.addMenu({ images: true, sketch: false }).map((i) => i.id), ['upload']);
  assert.deepEqual(C.addMenu({ images: true }).map((i) => i.id), ['upload'], 'not passed: no row');
});

test('a Codex page\'s Add group has Sketch after Goal and Plan mode, and "@" finds it by sketch, draw and drawing', () => {
  const plus = CX.plusItems({ images: true, adds: { files: true, goal: true, plan: true, sketch: S.plusRow() } });
  assert.deepEqual(plus.filter((i) => i.group === 'Add').map((i) => i.id), ['files', 'goal', 'plan', 'sketch']);
  const row = plus.find((i) => i.id === 'sketch');
  assert.deepEqual([row.name, row.description, row.kind], ['Sketch', 'Draw a sketch', 'action']);
  assert.match(row.iconImage, /^data:image\/svg\+xml/);
  for (const q of ['', 'sk', 'sketch', 'draw', 'drawing', 'dra']) assert.ok(CX.atItems(plus, q, []).some((i) => i.id === 'sketch'), q);
  assert.ok(!CX.atItems(plus, 'zz', []).some((i) => i.id === 'sketch'));
  assert.ok(!CX.plusItems({ images: true, adds: { files: true, sketch: false } }).some((i) => i.id === 'sketch'));
});

test('the "@" of a Claude Code or OpenCode page finds Sketch by the start of sketch, draw or drawing', () => {
  for (const q of ['', 's', 'ske', 'SKETCH', 'd', 'draw', 'drawi']) assert.equal(S.matches(q), true, q);
  for (const q of ['e', 'tch', 'pic', 'x']) assert.equal(S.matches(q), false, q);
  assert.deepEqual(S.atRow(), { sketch: true, name: 'Sketch', description: 'Draw a sketch' });
});

test('the "/" command is /sketch on every page, found by draw and drawing, titled Sketch on a Codex page', () => {
  const run = () => {};
  const c = S.command(run);
  assert.deepEqual([c.name, c.description, c.run], ['sketch', 'Draw a sketch', run]);
  assert.deepEqual(c.aliases, ['draw', 'drawing']);
  assert.deepEqual(c.searchAliases, ['draw', 'drawing']);
  const listed = C.slashItems([], [c], 'draw', { agentName: 'Codex', titleOf: (it) => (it.name === 'sketch' ? 'Sketch' : '') });
  assert.ok(listed.some((it) => it.name === 'sketch'), 'Codex finds it by draw');
  const claude = C.slashItems([], [c], 'drawing', { agentName: 'OpenCode' });
  assert.ok(claude.some((it) => it.name === 'sketch'), 'OpenCode finds it by drawing');
  assert.match(read('media', 'codex-chrome.js'), /ultrafast: 'Ultrafast', sketch: 'Sketch' \}\);/);
});

test('the sidebar\'s home page has Sketch\'s row in Codex\'s "+" and "/" while it is offered, and loads the entry with the editor\'s files named', () => {
  assert.ok(!HOME.plusRows({ plan: false, plugins: [] }).some((i) => i.id === 'sketch'), 'not offered, no row');
  const plus = HOME.plusRows({ plan: false, plugins: [], sketch: S.plusRow() });
  assert.deepEqual(plus.filter((i) => i.group === 'Add').map((i) => i.name), ['Files and folders', 'Goal', 'Plan mode', 'Sketch'], 'after Plan mode, as on a Codex page');
  assert.equal(plus.find((i) => i.id === 'sketch').iconImage, S.MARK_URL);
  assert.deepEqual(HOME.slashRows('', { sketch: S.plusRow() }).map((r) => r.name), ['Feedback', 'Goal', 'IDE context', 'MCP', 'Plan mode', 'Sketch', 'Status']);
  assert.deepEqual(HOME.slashRows('draw', { sketch: S.plusRow() }).map((r) => r.id), ['sketch'], 'draw finds it, as Codex\'s search aliases');
  assert.ok(!HOME.slashRows('', {}).some((r) => r.id === 'sketch'));
  const sidebar = require('../../src/host/chat-sidebar.js');
  const html = sidebar.emptyPage('n0nce', null, 1, undefined, { csp: 'vscode-resource:', files: 'https://x/a.css https://x/b.js' });
  assert.match(html, /<script nonce="n0nce" data-sketch="https:\/\/x\/a\.css https:\/\/x\/b\.js">/, 'sketch.js reads the editor\'s files from its own tag');
  assert.ok(html.includes('window.ChatSketch') && html.includes('window.HomeAttach'));
  assert.doesNotMatch(sidebar.emptyPage('n0nce', null, 1), /data-sketch=/, 'without the chat pages\' folder, no files to load');
});

test('the page loads sketch.js before kit.js, and the editor\'s files only once Sketch opens', () => {
  const scripts = pageFiles.SCRIPTS.map((e) => e[1]);
  const at = scripts.indexOf('sketch.js');
  assert.ok(at > 0 && at < scripts.indexOf('kit.js'), scripts.join(' '));
  assert.equal(pageFiles.SCRIPTS[at][2], 'sketch');
  assert.ok(pageFiles.STYLES.some((e) => e[1] === 'sketch.css'));
  const lazy = [...pageFiles.SKETCH.scripts, ...pageFiles.SKETCH.styles].map((e) => e[1]);
  assert.deepEqual(lazy, ['sketch-doc.js', 'sketch-erase.js', 'sketch-text.js', 'sketch-editor.js', 'sketch-view.js', 'sketch-ui.js', 'sketch-editor.css']);
  for (const f of lazy) {
    assert.ok(!scripts.includes(f) && !pageFiles.STYLES.some((e) => e[1] === f), `${f} is not a page file`);
    assert.ok(fs.existsSync(path.join(ROOT, 'media', f)), f);
  }
  const uri = (k, n) => `${k}/${n}`;
  assert.equal(pageFiles.sketchFiles({ uri }), ['polygon-clipping/polygon-clipping.umd.min.js', 'media/sketch-editor.css', ...pageFiles.SKETCH.scripts.map((e) => `media/${e[1]}`)].join(' '));
  assert.equal(pageFiles.sketchFiles({ uri, withBundle: true }), 'bundle/sketch.css polygon-clipping/polygon-clipping.umd.min.js bundle/sketch.js');
  assert.equal(pageFiles.sketchFiles({ uri, has: () => false }).split(' ')[0], 'media/sketch-editor.css', 'without the library its address is left out');
  assert.ok(pageFiles.roots(true).includes('polygon-clipping') && pageFiles.roots(false).includes('polygon-clipping'));
});

test('the panel names the editor\'s files on sketch.js\'s tag', () => {
  const panel = read('src', 'ui', 'chat-panel.js');
  assert.match(panel, /const sketch = pageFiles\.sketchFiles\(\{ uri: fileUri, has, withBundle: this\.pageBundled === true \}\);/);
  assert.match(panel, /attrs: \{ library, sketch \}/);
  const tags = pageFiles.tags({ uri: (k, n) => `${k}/${n}`, attrs: { library: 'm.js', sketch: 'a.css b.js' } });
  assert.match(tags.scripts, /<script src="media\/sketch\.js" data-sketch="a\.css b\.js"><\/script>/);
});

test('each of the editor\'s scripts runs on its own in a page, as the bundle runs it, and names itself', () => {
  for (const [f, name] of [['sketch-doc.js', 'ChatSketchDoc'], ['sketch-text.js', 'ChatSketchText']]) {
    const ctx = vm.createContext({});
    vm.runInContext(read('media', f), ctx);
    assert.ok(ctx[name], name);
  }
  const ctx = vm.createContext({ document: undefined });
  vm.runInContext(read('media', 'sketch.js'), ctx);
  assert.equal(typeof ctx.ChatSketch.create, 'function');
});

test('a sketch the page has no room for is refused with the page\'s words, and the editor stays open; one with room goes in as Sketch.png', () => {
  const got = [];
  const full = S.create({ offered: () => true, addImage: (f) => { got.push(f); return { refused: 'A message can have at most 8 images.' }; } });
  assert.deepEqual(full.attach({ blob: new Blob(['x'], { type: 'image/png' }) }, null), { refused: 'A message can have at most 8 images.' });
  const room = S.create({ offered: () => true, addImage: (f) => { got.push(f); return true; } });
  assert.deepEqual(room.attach({ blob: new Blob(['x'], { type: 'image/png' }) }, null), { attached: true });
  assert.deepEqual(got.map((f) => [f.name, f.type]), [['Sketch.png', 'image/png'], ['Sketch.png', 'image/png']]);
  /* sketchImage() answers with what addImageFile() refused, in the words used for a refused file, or true once it took the file. */
  assert.match(PAGE, /function sketchImage\(file, opts\) \{\n\s*const refused = \[\];\n\s*addImageFile\(file, refused, opts\);\n\s*if \(!refused\.length\) return true;\n\s*showLeftOut\(refused\.join\(' '\)\);\n\s*return \{ refused: refused\.join\(' '\) \};/);
  assert.match(PAGE, /addImage: \(f, o\) => sketchImage\(f, o\)/);
  assert.match(PAGE, /if \(!swap && images\.length \+ imagesReading >= MAX_IMAGES\) \{ say\(`A message can have at most \$\{MAX_IMAGES\} images\.`\); return; \}/);
});

test('the editor that cannot load says Codex\'s words, and is asked for again the next time', async () => {
  const notes = [];
  const sk = S.create({ offered: () => true, showNote: (t) => notes.push(t), addImage() {} });
  assert.equal(sk.open(), true);
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(notes, ['Sketch couldn\u2019t be opened. Please try again']);
  assert.equal(sk.isOpen(), false);
  assert.equal(sk.open(), true, 'tried again');
  const off = S.create({ offered: () => false, showNote: (t) => notes.push(t) });
  assert.equal(off.open(), false, 'not offered: nothing opens');
});
