// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A sketch opened again from its card, and the editor's history and eraser, which work as in Codex's Sketch: Undo
 * and Redo give back the whole style picked with the object, Undo cancels a gesture being drawn, the eraser takes
 * away words whose letters it goes over (media/sketch-editor.js, media/sketch-text.js erasedBy); the page keeps the
 * editor with the picture attached, a sketch's card opens the editor again and its new picture takes the old one's
 * place (media/chat.js addImageFile and the cards' click and keys, media/sketch.js reopen, media/sketch-ui.js open).
 * The window step sketch-pages opens a card again on each agent's page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const D = require('../../media/sketch-doc.js');
const T = require('../../media/sketch-text.js');
const Ed = require('../../media/sketch-editor.js');
const S = require('../../media/sketch.js');
const C = require('../../media/composer.js');
const fake = require('./codex-fake-page');
const chatText = require('./page-text');
const { fire } = fake;

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const PAGE = chatText.script();
const UI = read('media', 'sketch-ui.js');
const BOX = { x: 0, y: 0, width: 400, height: 300 };
/* Every letter 10 wide at 24 pixels, white space 5. */
const ten = (s) => [...s].reduce((w, c) => w + (/\s/.test(c) ? 5 : 10), 0);
const fixed = () => ({ ...T.rough(), family: 'x', measure: ten, lines: (text, width, size) => {
  const w = Math.round(Math.max(width - 2 * T.PADDING, 1) / (size / T.BASE) * 1e6) / 1e6;
  return text.split('\n').flatMap((p) => T.wrapParagraph(p, w, ten));
}, narrowest: (text, size) => 10 * (size / T.BASE) + 2 * T.PADDING });
const editor = (opts = {}) => Ed.create({ color: '#000000', wait: (fn) => fn(), text: fixed(), ...opts });
const at = (id, x, y) => ({ pointerId: id, x, y });
const stroke = (e, pts, id = 1) => { e.down(at(id, ...pts[0]), BOX); for (const p of pts.slice(1)) e.move(at(id, ...p)); return e.up(id); };
const kinds = (e) => e.getSnapshot().document.objects.map((o) => o.kind);
/* Words "hello" put on the canvas with the text tool at (40, 40). */
function words(e, text = 'hello') {
  e.setTool('text');
  e.down(at(9, 40, 40), BOX);
  e.setText(text);
  e.commitText();
  return e.getSnapshot().document.objects.find((o) => o.kind === 'text');
}

test('Undo and Redo restore both the colour and the width of the picked object, as Codex\'s history does', () => {
  const e = editor();
  e.setTool('rectangle');
  stroke(e, [[20, 20], [120, 90]]);
  assert.equal(e.getSnapshot().activeTool, 'select', 'the rectangle drawn is picked');
  e.setColor('#dc2626');
  e.setWidth(30);
  assert.deepEqual([e.getSnapshot().style.color, e.getSnapshot().drawingWidthPx], ['#dc2626', 30]);
  e.undo();
  const s = e.getSnapshot();
  assert.equal(s.selection.style.color, '#000000');
  assert.deepEqual([s.style.color, s.drawingWidthPx], ['#000000', 12], 'the style before the step');
  e.redo();
  assert.deepEqual([e.getSnapshot().style.color, e.getSnapshot().drawingWidthPx], ['#dc2626', 12], 'the style after it');
  e.setTool('pen');
  e.setWidth(40);
  e.undo();
  assert.equal(e.getSnapshot().drawingWidthPx, 40, 'with any tool but select, the style stays as it is');
});

test('Undo while a line is being drawn cancels that line and undoes nothing else; Redo cancels it and then redoes, as in Codex', () => {
  const e = editor();
  stroke(e, [[20, 50], [200, 50]]);
  e.down(at(2, 20, 120), BOX);
  e.move(at(2, 200, 120));
  assert.equal(e.getSnapshot().canUndo, true);
  assert.equal(e.undo(), true);
  assert.equal(e.getSnapshot().hasActiveGesture, false);
  assert.deepEqual(kinds(e), ['stroke'], 'the line drawn before is still there');
  assert.equal(e.up(2), false, 'the cancelled line adds nothing when the pointer lifts');
  assert.deepEqual(kinds(e), ['stroke']);
  e.undo();
  assert.deepEqual(kinds(e), []);
  e.down(at(3, 20, 120), BOX);
  e.move(at(3, 200, 120));
  assert.equal(e.getSnapshot().canRedo, false);
  assert.equal(e.redo(), true);
  assert.equal(e.getSnapshot().hasActiveGesture, false);
  assert.deepEqual(kinds(e), ['stroke'], 'the line undone is back, the one being drawn gone');
  e.setTool('rectangle');
  e.down(at(4, 10, 10), BOX);
  e.move(at(4, 90, 90));
  assert.equal(e.redo(), false, 'with nothing to redo it only cancels the shape');
  assert.equal(e.getSnapshot().hasActiveGesture, false);
});

test('the eraser takes words away whole where it goes over their letters, as Codex\'s does; Undo brings them back', () => {
  const e = editor();
  const o = words(e);
  const r = T.wordBoxes(o, e.layout)[0];
  assert.ok(r && r.width === 50, 'one line, as wide as its five letters');
  e.setTool('eraser');
  stroke(e, [[r.x + 10, r.y - 30], [r.x + 10, r.y + r.height + 30]]);
  assert.deepEqual(kinds(e), [], 'gone whole, not cut');
  e.undo();
  assert.deepEqual(kinds(e), ['text']);
  assert.equal(e.getSnapshot().document.objects[0].text, 'hello');
  /* The eraser 32 wide reaches 16 off its path: 17 off the letters' end misses them. */
  stroke(e, [[r.x + r.width + 17, r.y - 30], [r.x + r.width + 17, r.y + r.height + 30]]);
  assert.deepEqual(kinds(e), ['text'], 'a path past the letters leaves them');
  stroke(e, [[r.x + r.width + 15, r.y - 30], [r.x + r.width + 15, r.y + r.height + 30]]);
  assert.deepEqual(kinds(e), [], 'a path 15 off, within half the eraser\'s width, takes them');
});

test('the eraser takes words when its path comes within half its width of one of their lines, up to where that line ends', () => {
  const L = fixed();
  const o = { kind: 'text', text: 'ab\nabcd', bounds: { x: 0, y: 0, width: 200, height: 80 }, style: { color: '#000000', size: 24 } };
  const [a, b] = T.wordBoxes(o, L);
  assert.deepEqual([a.width, b.width], [20, 40]);
  const down = (x) => [{ x, y: -50 }, { x, y: 200 }];
  assert.equal(T.erasedBy(o, down(a.x + 30), 10, L), true, 'past the first line\'s end, over the second\'s');
  assert.equal(T.erasedBy(o, down(b.x + b.width + 4), 10, L), true, 'within 5 of the longer line');
  assert.equal(T.erasedBy(o, down(b.x + b.width + 6), 10, L), false, 'more than 5 off');
  assert.equal(T.erasedBy(o, [{ x: a.x + 5, y: a.y + 5 }], 10, L), true, 'a dot on a letter');
  assert.equal(T.erasedBy(o, [{ x: 150, y: -40 }, { x: 150, y: -20 }, { x: a.x + 5, y: a.y + 5, breakBefore: true }], 10, L), true, 'a new piece starting on a letter');
  assert.equal(T.erasedBy(o, [{ x: 150, y: -40 }, { x: 160, y: 300, breakBefore: true }], 10, L), false, 'no segment joins two pieces');
  assert.equal(T.erasedBy({ ...o, text: '' }, down(a.x + 5), 10, L), false);
});

test('closing asks about the drawing including the words being typed', () => {
  const e = editor();
  e.setTool('text');
  e.down(at(1, 40, 40), BOX);
  e.setText('hi');
  assert.deepEqual(e.getSnapshot().document.objects, []);
  assert.deepEqual(e.effectiveDocument().objects.map((o) => o.text), ['hi']);
  e.cancelText();
  assert.equal(e.effectiveDocument(), e.getSnapshot().document);
});

test('the box opens a sketch attached before as it was left, and asks before closing only when its drawing is not the one attached', () => {
  assert.match(UI, /const editor = sketch \? sketch\.editor : Ed\.create\(/, 'the same editor, its drawing, history, tool and style');
  assert.match(UI, /const size = sketch && sketch\.size \? sketch\.size : \{/, 'the canvas of the size it was drawn on');
  assert.match(UI, /return kept\.saved \? !D\.same\(editor\.effectiveDocument\(\), kept\.saved\) : !editor\.isEmpty\(\);/);
  assert.match(UI, /if \(kept\.saved\) editor\.replaceDocument\(kept\.saved\);\n\s*finish\(\);/, 'discarded, the drawing attached comes back');
  assert.match(UI, /if \(kept\.saved && D\.same\(drawing, kept\.saved\)\) \{ editor\.replaceDocument\(drawing\); finish\(\); return; \}/, 'unchanged, nothing is attached again');
  assert.match(UI, /\{ sketch: kept, added: \(\) => \{ kept\.saved = drawing; \} \}/, 'the drawing attached once the page has its picture');
  assert.match(UI, /drop\.addEventListener\('click', \(\) => discard\(\)\);/);
});

test('a sketch opened again is attached in place of the old one, with its editor state', () => {
  const got = [];
  const sk = S.create({ offered: () => true, addImage: (f, o) => { got.push([f.name, o]); return true; } });
  const kept = { editor: {} };
  const added = () => {};
  assert.deepEqual(sk.attach({ blob: new Blob(['x'], { type: 'image/png' }) }, null, { replace: 7, sketch: kept, added }), { attached: true });
  assert.equal(got[0][0], 'Sketch.png');
  assert.equal(got[0][1].replace, 7);
  assert.equal(got[0][1].sketch, kept);
  assert.equal(got[0][1].added, added);
  sk.attach({ blob: new Blob(['x'], { type: 'image/png' }) }, null);
  assert.deepEqual(got[1][1], { replace: null, sketch: null, added: null }, 'a new one replaces nothing');
  assert.equal(sk.reopen({ id: 3 }), false, 'an image with no sketch is not opened in the editor');
  assert.equal(sk.reopen(null), false);
  const off = S.create({ offered: () => false, addImage() {} });
  assert.equal(off.reopen({ id: 3, sketch: kept }), false, 'nor on a page that does not offer sketches');
});

/* chat.js's cards and addImageFile as the page loads them, with the page's own FileReader. */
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
/* The page's elements, whose closest() also finds the × of a card by its button[data-remove]. */
const el = (tag, cls, text) => {
  const e = fake.el(tag, cls, text);
  const own = e.closest.bind(e);
  e.closest = (sel) => {
    if (sel !== 'button[data-remove]') return own(sel);
    for (let n = e; n; n = n.parent) if (n.tagName === 'BUTTON' && n.dataset.remove) return n;
    return null;
  };
  return e;
};
function page(reopened) {
  const attachEl = el('div');
  const images = [];
  const opened = [];
  const later = [];
  const deps = {
    AGENT: 'Claude Code', caps: { images: true }, input: { focus() {}, value: '' }, attachEl, documents: [], images, selections: [], C, CM: null, el,
    icon: (n) => el('span', `codicon codicon-${n}`), imageLabel: (i) => i.name, renderCtx: () => {}, paintSend: () => {}, prunePasteHeld: () => {},
    openImage: (img) => opened.push(img), openPasted: () => {}, api: { postMessage() {} }, sayToReader: () => {}, leftOutLater: (w) => later.push(w),
    MAX_IMAGES: 8, MAX_IMAGE_BYTES: 5 * 1024 * 1024, FileReader: Reader,
    SK: { reopen: (item) => { reopened.push(item); return item.sketch.offered !== false; } },
  };
  const names = Object.keys(deps);
  const body = [
    slice('  let imagesReading = 0;', '\n  /* What the agent takes from the computer'),
    slice('  function renderAttachments() {', '\n  /* The banner at the top of the message box'),
    slice('  attachEl.addEventListener(\'click\', (e) => {', '\n  /* On a Codex page "+" opens its menu'),
  ].join('\n');
  const made = new Function(...names, `let attSeq = 0;\n${body}\nreturn { addImageFile, renderAttachments };`)(...names.map((n) => deps[n]));
  return { attachEl, images, opened, later, ...made };
}
const png = (n) => new File([Buffer.alloc(n, 1)], 'Sketch.png', { type: 'image/png' });
const settle = async (p, n) => { for (let i = 0; i < 50 && p.images.length < n; i++) await new Promise((r) => setTimeout(r, 5)); };

test('a sketch\'s new picture takes the old one\'s place in its card, its id kept, even with the message\'s 8 images', async () => {
  const p = page([]);
  const kept = { editor: 'k' };
  p.addImageFile(png(10), [], { sketch: kept });
  for (let i = 0; i < 7; i++) p.addImageFile(new File([Buffer.alloc(20 + i, 2)], `image-${i}.png`, { type: 'image/png' }), []);
  await settle(p, 8);
  assert.equal(p.images.length, 8);
  const first = p.images[0];
  assert.equal(first.sketch, kept, 'the sketch goes with its image');
  const refused = [];
  p.addImageFile(png(30), refused);
  assert.deepEqual(refused, ['A message can have at most 8 images.'], 'another image has no room');
  let added = 0;
  const swapped = [];
  p.addImageFile(png(40), swapped, { replace: first.id, sketch: kept, added: () => { added += 1; } });
  assert.deepEqual(swapped, [], 'the sketch put back has its own place');
  for (let i = 0; i < 50 && !added; i++) await new Promise((r) => setTimeout(r, 5));
  assert.equal(added, 1, 'told once it is in');
  assert.equal(p.images.length, 8);
  assert.equal(p.images[0].id, first.id, 'in the same place, with the same id');
  assert.notEqual(p.images[0].url, first.url, 'the new picture');
  assert.equal(p.images[0].sketch, kept);
  const chips = p.attachEl.children.filter((c) => /\batt-image\b/.test(c.className));
  assert.equal(chips.length, 8);
  assert.equal(chips[0].dataset.sketch, String(first.id), 'its card is a sketch\'s');
  assert.equal(chips[1].dataset.sketch, undefined, 'another image\'s is not');
});

test('a sketch\'s card opens its editor again on a click, Enter or Space; another image\'s, or one where Sketch is not offered now, opens the viewer', async () => {
  const reopened = [];
  const p = page(reopened);
  const kept = { editor: 'k' };
  p.addImageFile(png(10), [], { sketch: kept });
  p.addImageFile(new File([Buffer.alloc(12, 2)], 'image.png', { type: 'image/png' }), []);
  await settle(p, 2);
  const [sketch, other] = p.attachEl.children.filter((c) => /\batt-image\b/.test(c.className));
  const thumb = (c) => { const t = c.children.find((x) => x.tagName === 'IMG'); t.setAttribute('src', t.src); return t; };
  assert.equal(fire(p.attachEl, 'click', { target: thumb(sketch) }).prevented, true);
  assert.deepEqual(reopened.map((i) => i.id), [p.images[0].id], 'the editor, for that sketch');
  assert.equal(p.opened.length, 0, 'not the viewer');
  fire(p.attachEl, 'keydown', { target: sketch, key: 'Enter' });
  fire(p.attachEl, 'keydown', { target: sketch, key: ' ' });
  assert.equal(reopened.length, 3);
  fire(p.attachEl, 'click', { target: thumb(other) });
  assert.equal(p.opened.length, 1, 'another image opens in the viewer');
  assert.equal(reopened.length, 3);
  kept.offered = false;
  fire(p.attachEl, 'click', { target: thumb(sketch) });
  assert.equal(p.opened.length, 2, 'on a page that no longer offers sketches, a sketch opens in the viewer, as on Codex\'s page');
  const x = sketch.children.find((c) => /att-remove/.test(c.className));
  fire(p.attachEl, 'click', { target: x });
  assert.equal(p.images.length, 1, 'its × removes the sketch and the editor state kept with it');
  assert.equal(reopened.length, 4);
});

test('a sketch\'s card keeps the name of its file, Sketch.png, for a screen reader, as Codex\'s card names it', () => {
  assert.match(PAGE, /chip\.setAttribute\('aria-label', imageLabel\(img\)\);/);
  assert.match(PAGE, /if \(img\.sketch\) chip\.dataset\.sketch = String\(img\.id\);/);
  assert.match(PAGE, /if \(!\(sketch && SK && SK\.reopen\(sketch\)\)\) openImage\(pic\);/);
  assert.equal(S.WORDS.file, 'Sketch.png');
  assert.ok(D.same(D.empty(), D.empty()));
});
