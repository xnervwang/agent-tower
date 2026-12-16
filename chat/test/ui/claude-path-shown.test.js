// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The characters a path on Claude Code's request card for a file shows by their code, as the Claude Code panel's new
 * look shows a path, so that it does not read as another path (media/claude-request-card.js pathShown, folderWhole and
 * folderShown, and their wiring in media/chat.js paintFileCard): a control below space, delete, a line break and a tab
 * as their control pictures; the characters that turn the direction of the text, those that draw nothing, the other
 * controls and format characters, and the line and paragraph separators as <U+XXXX>; an emoji whole. The folder line
 * shows the folder so, cut or open, and its hover and the words it is read out as are the whole path so; the file's
 * name in the card's question stays as it is, as on the panel.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const { el, fakeEl, fire, fakeDocument } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
/* Any character a path shows by its code, left as it is. */
const RAW = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u;

/* The page's text from `from` up to `to`. */
function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a > 0 && b > a, `the page has ${from.trim().slice(0, 60)}`);
  return PAGE.slice(a, b);
}

test('the characters that turn the direction of the text, and those that draw nothing, show as <U+XXXX>', () => {
  assert.equal(RC.pathShown('cards/abc\u202Edef\u2066ghi\u2069\u200Fjkl'), 'cards/abc<U+202E>def<U+2066>ghi<U+2069><U+200F>jkl');
  for (const c of ['\u061C', '\u200E', '\u202A', '\u202B', '\u202C', '\u202D', '\u2067', '\u2068']) {
    assert.equal(RC.pathShown(`a${c}b`), `a<U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}>b`);
  }
  assert.equal(RC.pathShown('zw\u200Bsp zw\u200Cnj zw\u200Dj'), 'zw<U+200B>sp zw<U+200C>nj zw<U+200D>j', 'zero width characters, a joiner too where it joins no emoji');
  assert.equal(RC.pathShown('bom\uFEFF shy\u00AD word\u2060joiner'), 'bom<U+FEFF> shy<U+00AD> word<U+2060>joiner');
  assert.equal(RC.pathShown('a\uFE0F'), 'a<U+FE0F>', 'a presentation selector after a letter');
  assert.equal(RC.pathShown('x\u2028y\u2029z'), 'x<U+2028>y<U+2029>z', 'the line and paragraph separators');
  assert.equal(RC.pathShown('c1\u0085\u009B'), 'c1<U+0085><U+009B>', 'controls above delete');
  assert.equal(RC.pathShown('a\u{E0041}\u{E0042}'), 'a<U+E0041><U+E0042>', 'tag characters after a letter, each with all its digits');
});

test('a control below space, delete, a line break and a tab show as their control pictures', () => {
  assert.equal(RC.pathShown('a\u0000b\u0001c\u001Bd\u001Fe'), 'a␀b␁c␛d␟e');
  assert.equal(RC.pathShown('l\ni\tn\re\vs\f'), 'l␤i␉n␍e␋s␌');
  assert.equal(RC.pathShown('del\u007F'), 'del␡');
});

test('an emoji keeps its joiners, selectors, skin tones and tag letters; plain text and backslashes stay as they are', () => {
  for (const e of ['👩‍💻', '❤️', '❤︎', '👍🏽', '1️⃣', '#️⃣', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '👨‍👩‍👧']) assert.equal(RC.pathShown(`x/${e}/y`), `x/${e}/y`, e);
  assert.equal(RC.pathShown('🏴\u{E0041}\u{E007F}'), '🏴<U+E0041><U+E007F>', 'tag letters that spell no such flag are shown by their code');
  assert.equal(RC.pathShown('😀\u200Da'), '😀<U+200D>a', 'a joiner to no pictograph');
  const plain = '/home/me/project/src/a b/c.js';
  assert.equal(RC.pathShown(plain), plain);
  assert.equal(RC.pathShown('C:\\work\\u{202E}\\x'), 'C:\\work\\u{202E}\\x', 'a backslash, and words that spell a code, are not codes');
  assert.equal(RC.pathShown('<U+202E>'), '<U+202E>');
  assert.equal(RC.pathShown(''), '');
  assert.equal(RC.pathShown(undefined), '');
});

test('the folder shows its unseen characters by their code, cut or open, and is cut again once they are written out', () => {
  const folder = 'cards/abc\u202Edef\u2066ghi\u2069\u200Fjkl';
  assert.equal(RC.folderWhole(folder), 'cards/abc<U+202E>def<U+2066>ghi<U+2069><U+200F>jkl');
  assert.equal(RC.folderShown(folder), RC.folderWhole(folder), 'short, it is not cut');
  assert.equal(RC.folderWhole('a…b\u202E'), 'a<U+2026>b<U+202E>', 'an ellipsis of its own and an unseen character both by their code');
  /* 95 units, not cut at first; written out, 305, cut again to the first 50 and the last 81, the "…" taking the names it cut. */
  const long = `a/${'\u202E'.repeat(30)}/${'b'.repeat(60)}/c`;
  assert.equal(long.length, 95);
  const shown = RC.folderShown(long);
  assert.equal(shown, `a/…/${'b'.repeat(60)}/c`);
  assert.ok(!RAW.test(shown));
  const astral = `${'a'.repeat(49)}😀${'b'.repeat(100)}`;
  assert.ok(!/[\uD800-\uDFFF]…|…[\uD800-\uDFFF]/.test(RC.folderShown(astral).replace(/😀/g, '')), 'a character of two units is not split by the cut');
});

test("the card's folder line shows the folder so, its hover and its words read out are the whole path so; the question's name is as it is", () => {
  const src = slice('  function paintFileCard(entry, file) {', '\n  /* The second answer of Claude Code');
  const document = { ...fakeDocument(), createElement: (t) => fakeEl(t), defaultView: null };
  const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const paint = new Function('el', 'document', 'put', 'RC', 'fill', `${src}\nreturn paintFileCard;`)(el, document, put, RC, () => {});
  const box = el('div');
  const file = '/w/cards/abc\u202Edef/notes\u202Etxt.md';
  const entry = { cardDiff: el('div'), path: el('div'), what: el('div'), item: { request: { path: file } } };
  box.append(entry.cardDiff);
  paint(entry, { folder: 'cards/abc\u202Edef', effect: '', counts: { added: 1, removed: 1 }, note: '', version: '' });
  assert.equal(entry.fileDir.textContent, 'cards/abc<U+202E>def');
  assert.equal(entry.fileDir.title, '/w/cards/abc<U+202E>def/notes<U+202E>txt.md', 'its hover is the whole path, its unseen characters by their code');
  assert.equal(entry.fileDir.getAttribute('aria-label'), entry.fileDir.title);
  fire(entry.fileDir, 'focus');
  assert.equal(entry.fileDir.textContent, 'cards/abc<U+202E>def', 'open, the same');
  /* The question names the file by its name as it is, as the panel's question does (nameOfFile there). */
  const named = new Function('el', 'document', `${slice('  function toolNameOf(lines) {', '\n  /* How Claude Code')}\nreturn toolNameOf;`)(el, { ...fakeDocument(), createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; } });
  assert.equal(named({ tool: 'notes\u202Etxt.md?', file: 'notes\u202Etxt.md' }).textContent, 'notes\u202Etxt.md?');
});
