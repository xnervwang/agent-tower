// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lines of the change on an edit's or a write's row, and a Claude Code reply's code blocks, as the Claude Code
 * panel's new look draws them (media/claude-card-diff.js changePainter, rowNotApplied and blockHtml, their style in
 * media/claude-card-diff.css and their wiring in media/chat.js): the change in the colours of its code with the
 * characters a changed line changed marked, as on the request card, in one column and side by side, each file of a
 * change of several in its own language; nothing coloured or filled for a call that ended in an error; and a code block
 * coloured in the same kinds and colours, within the same bounds.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CD = require('../../media/claude-card-diff.js');
const { fakeEl, el, findAll } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-card-diff.css'), 'utf8');
/* highlight.js's browser build, as the page loads it from Agent Tower's node_modules. */
const HLJS = path.join(ROOT, '..', 'node_modules', '@highlightjs', 'cdn-assets', 'highlight.min.js');
const hl = fs.existsSync(HLJS) ? require(HLJS) : null;
const NO_HL = !hl && 'no highlight.js here';

const doc = () => ({ createElement: (tag) => fakeEl(tag), createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; } });
/* What a painted node holds, written out: its children with their classes and data- flags, text as it is. */
function html(e) {
  if (e.tagName === '#TEXT') return e._text;
  const flags = Object.keys(e.attrs).filter((k) => k.startsWith('data-')).map((k) => ` ${k}`).join('');
  return `<${e.tagName.toLowerCase()}${e.className ? ` class="${e.className}"` : ''}${flags}>${e.children.length ? e.children.map(html).join('') : e._text}</${e.tagName.toLowerCase()}>`;
}
const inner = (span) => span.children.map(html).join('');
/* The kinds of the coloured pieces of a painted text, as [kind, text]. */
const kindsIn = (span) => findAll(span, /^cc-code-/).map((s) => [s.className.replace(/^cc-code-/, ''), s.textContent]);
const marksIn = (span) => findAll(span, /\bcc-word\b/).map((w) => `${w.tagName.toLowerCase()}:${w.textContent}`);
const textSpan = (t) => { const s = fakeEl('span'); s.className = 'diff-text'; s._text = String(t); return s; };

/* chat.js's drawChange with its rows side by side (diffCell, fileHead, splitRows), run on the fake page's elements in
   folder `cwd`. */
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
const drawFrom = PAGE.indexOf('  function diffCell(');
const drawTo = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function drawChange(')) + 4;
function drawChange(...args) {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom && drawFrom > 0 && drawTo > drawFrom, 'the page has its folders and drawChange');
  const document = { body: { dataset: { cwd: '/w' } } };
  return new Function('document', 'el', `${PAGE.slice(cwdFrom, cwdTo)}\n${PAGE.slice(drawFrom, drawTo)}\nreturn drawChange;`)(document, el)(...args);
}

/* An Edit's change as Claude Code's result numbers it: two hunks of total.js, the second a line further down. */
const EDIT = Object.freeze({
  kind: 'edit', path: '/w/total.js', more: 0,
  rows: [
    { k: ' ', t: 'function total(items) {', o: 1, n: 1 },
    { k: '-', t: '  return sum + 1;', o: 2 },
    { k: '+', t: '  return sum + 2;', n: 2 },
    { k: ' ', t: '}', o: 3, n: 3 },
    { k: '@', t: '' },
    { k: '-', t: 'const LIMIT = 10;', o: 9 },
    { k: '+', t: 'const LIMIT = 12;', n: 9 },
  ],
});

/* The request card's signs (claude-request-card.js signOf): a minus sign for a line removed. */
const signOf = (k) => (k === '-' ? '\u2212' : k === '+' ? '+' : '');
const signsIn = (pair) => pair.children.map((c) => (c.children.find((x) => x.className === 'diff-sign') || { textContent: null }).textContent);

test("an edit's row draws its lines as the request card does, side by side: each cell coloured, a changed line's changed characters marked", { skip: NO_HL }, () => {
  const box = el('div', 'tool-diff');
  drawChange(box, EDIT, true, signOf, CD.changePainter(hl, EDIT, doc()));
  const pairs = findAll(box, /\bdiff-split\b/);
  assert.equal(pairs.length, 4, 'a pair of cells for each unchanged line and each removed line with the line that replaced it');
  const [ctx, ret, end, limit] = pairs.map((p) => p.children.map((c) => ({ cls: c.className, text: c.children.find((x) => x.className === 'diff-text') })));
  assert.deepEqual(kindsIn(ctx[0].text), kindsIn(ctx[1].text), 'an unchanged line is coloured alike on both sides');
  assert.ok(kindsIn(ctx[0].text).some(([k, t]) => k === 'declaration' && t === 'function'), 'function in the colour of a declaration');
  assert.deepEqual(signsIn(pairs[1]), ['\u2212', '+'], 'each side marked with its sign, a line removed with a minus sign');
  assert.deepEqual(signsIn(pairs[0]), ['', ''], 'an unchanged line with none');
  assert.match(ret[0].cls, /\bd-del\b/);
  assert.match(ret[1].cls, /\bd-add\b/);
  assert.deepEqual(marksIn(ret[0].text), ['del:1'], 'the removed line marks only the number that changed');
  assert.deepEqual(marksIn(ret[1].text), ['ins:2'], 'and the added line its new number');
  assert.ok(kindsIn(ret[0].text).some(([k, t]) => k === 'control' && t === 'return') && kindsIn(ret[1].text).some(([k, t]) => k === 'control' && t === 'return'),
    'return in the colour of control on both sides');
  assert.equal(marksIn(end[0].text).length + marksIn(end[1].text).length, 0, 'an unchanged line has nothing marked');
  assert.deepEqual([marksIn(limit[0].text), marksIn(limit[1].text)], [['del:10'], ['ins:12']], 'the second hunk marks its own change');
  assert.ok(kindsIn(limit[1].text).some(([k, t]) => k === 'number' && /12/.test(t)), 'its number coloured');
});

test("an edit's row in one column draws the same, and a side by side pair with a cell left empty paints nothing in it", { skip: NO_HL }, () => {
  const one = el('div', 'tool-diff');
  drawChange(one, EDIT, false, null, CD.changePainter(hl, EDIT, doc()));
  const texts = findAll(one, /\bdiff-text\b/);
  assert.deepEqual(texts.map(marksIn).flat(), ['del:1', 'ins:2', 'del:10', 'ins:12']);
  const grown = { kind: 'edit', path: '/w/a.js', rows: [{ k: '-', t: 'let a = 1;', o: 1 }, { k: '+', t: 'let a = 2;', n: 1 }, { k: '+', t: 'let b = 3;', n: 2 }] };
  const box = el('div', 'tool-diff');
  drawChange(box, grown, true, null, CD.changePainter(hl, grown, doc()));
  const last = findAll(box, /\bdiff-split\b/)[1];
  assert.match(last.children[0].className, /\bd-none\b/, 'the line added past the removed one has nothing beside it');
  assert.equal(last.children[0].children.length, 0, 'and nothing painted there');
  assert.ok(kindsIn(last.children[1].children.find((x) => x.className === 'diff-text')).some(([k, t]) => k === 'declaration' && t === 'let'));
});

test('a change of several files colours each file in its own language, the rows naming them left as they are', { skip: NO_HL }, () => {
  const rows = [
    { k: 'f', t: 'Update /w/app.py' },
    { k: '@', t: '@@' },
    { k: '-', t: 'def total(items):' },
    { k: '+', t: 'def grand_total(items):' },
    { k: 'f', t: 'Add /w/limit.js' },
    { k: '+', t: 'const LIMIT = 12;' },
  ];
  const paint = CD.changePainter(hl, { path: '/w/app.py', rows }, doc())(rows);
  const spans = rows.map((r) => textSpan(r.t));
  spans.forEach((s, i) => paint(i, s));
  assert.equal(spans[0].children.length + spans[1].children.length + spans[4].children.length, 0, 'a file row and a hunk row are not painted');
  assert.ok(kindsIn(spans[2]).some(([k, t]) => k === 'declaration' && t === 'def'), 'def in Python is a declaration');
  assert.ok(kindsIn(spans[5]).some(([k, t]) => k === 'declaration' && t === 'const'), 'const in the JavaScript file is a declaration');
  assert.ok(!kindsIn(spans[5]).some(([k]) => k === 'keyword'), 'not coloured as Python, where const is no keyword');
  const notes = [{ k: 'f', t: 'Update /w/NOTES.md' }, { k: '-', t: 'const x = 1' }, { k: '+', t: 'const x = 2' }];
  const np = CD.changePainter(hl, { path: '', rows: notes }, doc())(notes);
  const n = textSpan(notes[2].t);
  np(2, n);
  assert.equal(inner(n), 'const x = <ins class="cc-word" data-start data-end>2</ins>', 'a note is not coloured, its change still marked');
});

test('the hunks of one file are coloured each on its own', { skip: NO_HL }, () => {
  /* A string left open at the end of the first hunk does not run into the second. */
  const rows = [{ k: '+', t: 'const a = `open' }, { k: '@', t: '' }, { k: '+', t: 'let b = 1;' }];
  const paint = CD.changePainter(hl, { path: '/w/x.js', rows }, doc())(rows);
  const s = textSpan(rows[2].t);
  paint(2, s);
  assert.ok(kindsIn(s).some(([k, t]) => k === 'declaration' && t === 'let'), 'the second hunk starts as code, not inside the first one\'s string');
});

test("a row's change is coloured once its box comes into view, the last draw asked for it only, and at once where nothing watches", () => {
  const ran = [];
  CD.whenSeen(fakeEl('div'), () => ran.push('now'), undefined);
  assert.deepEqual(ran, ['now'], 'without an IntersectionObserver the draw runs at once');
  let fire = null;
  const watched = new Set();
  class Observer { constructor(fn) { fire = fn; } observe(n) { watched.add(n); } unobserve(n) { watched.delete(n); } }
  const a = fakeEl('div');
  const b = fakeEl('div');
  CD.whenSeen(a, () => ran.push('a1'), Observer);
  CD.whenSeen(a, () => ran.push('a2'), Observer);
  CD.whenSeen(b, () => ran.push('b'), Observer);
  assert.deepEqual(ran, ['now'], 'nothing is drawn before a box is in view');
  assert.deepEqual([...watched], [a, b]);
  fire([{ target: b, isIntersecting: false }]);
  assert.deepEqual(ran, ['now'], 'a box out of view waits');
  fire([{ target: a, isIntersecting: true }]);
  assert.deepEqual(ran, ['now', 'a2'], 'in view, the box gets the last draw asked for it, once');
  assert.deepEqual([...watched], [b], 'and is no longer watched');
  fire([{ target: a, isIntersecting: true }, { target: b, isIntersecting: true }]);
  assert.deepEqual(ran, ['now', 'a2', 'b']);
  assert.equal(watched.size, 0);
});

test('a call that ended in an error draws its change not applied; one that runs or went through, coloured', () => {
  for (const it of [{ state: 'error' }, { state: 'aborted' }, { state: 'done', outcome: 'declined' }, { state: 'done', outcome: 'interrupted' }]) {
    assert.equal(CD.rowNotApplied(it), true, JSON.stringify(it));
  }
  for (const it of [{ state: 'done' }, { state: 'running' }, { state: 'done', outcome: 'approved' }, null, undefined]) {
    assert.equal(CD.rowNotApplied(it), false, JSON.stringify(it));
  }
});

test("a reply's code block takes the change's kinds: its keywords by what they are, its text escaped, its line ends kept", { skip: NO_HL }, () => {
  const out = CD.blockHtml(hl, 'const n = 1;\nreturn "<a>" && n;\n', 'js');
  assert.match(out, /<span class="cc-code-declaration">const<\/span>/);
  assert.match(out, /<span class="cc-code-control">return<\/span>/, 'return is control, not a plain keyword');
  assert.match(out, /<span class="cc-code-number">1<\/span>/);
  assert.match(out, /<span class="cc-code-string">&quot;&lt;a&gt;&quot;<\/span>/, 'the text escaped');
  assert.ok(!/hljs-/.test(out), "highlight.js's own classes are gone");
  assert.equal(out.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'), 'const n = 1;\nreturn "<a>" && n;\n',
    'the block says what it said, its last line end kept');
  assert.match(CD.blockHtml(hl, '{"a": 1}', 'json'), /<span class="cc-code-key">&quot;a&quot;<\/span>/, "a JSON key in the kind of a key");
  assert.match(CD.blockHtml(hl, 'def f():\n    pass', 'python extra words'), /<span class="cc-code-declaration">def<\/span>/, 'the first word after the fence names the language');
});

test('a code block stays plain past the bounds the Claude Code panel colours within, or in a language highlight.js does not know', { skip: NO_HL }, () => {
  assert.equal(CD.blockHtml(hl, 'x = 1', 'no-such-language'), '');
  assert.equal(CD.blockHtml(hl, 'x = 1', ''), '');
  assert.equal(CD.blockHtml(null, 'x = 1', 'js'), '');
  assert.equal(CD.blockHtml(hl, `let a = '${'x'.repeat(CD.LINE_CHARS)}';`, 'js'), '', `a line over ${CD.LINE_CHARS} characters`);
  assert.notEqual(CD.blockHtml(hl, `let a = '${'x'.repeat(CD.LINE_CHARS - 12)}';`, 'js'), '', 'a line of the most is coloured');
  assert.equal(CD.blockHtml(hl, 'x;\n'.repeat(CD.BLOCK_LINES + 1), 'js'), '', `over ${CD.BLOCK_LINES} lines`);
  assert.notEqual(CD.blockHtml(hl, 'x;\n'.repeat(CD.BLOCK_LINES), 'js'), '', `${CD.BLOCK_LINES} lines, the last ending in a line end, is coloured`);
  const long = `${'abcdefghij;'.repeat(40)}\n`.repeat(Math.ceil(CD.BLOCK_CHARS / 441) + 1);
  assert.ok(long.length > CD.BLOCK_CHARS);
  assert.equal(CD.blockHtml(hl, long, 'js'), '', `over ${CD.BLOCK_CHARS} characters`);
  assert.deepEqual([CD.BLOCK_CHARS, CD.BLOCK_LINES, CD.LINE_CHARS], [15000, 1000, 500], "the Claude Code panel's bounds");
});

test("the page draws an edit's row with the painter on a Claude Code or OpenCode page, and a Claude Code reply's code blocks in its kinds", () => {
  assert.match(PAGE, /const split = !!change && change\.rows\.some\(\(r\) => r\.k === '-'\);\n\s*drawChange\(entry\.diffBox, change, split, RC \? RC\.signOf : null\);\n\s*const painter = rowPainter\(change\);\n\s*if \(painter\) CD\.whenSeen\(entry\.diffBox, \(\) => \{ if \(entry\.change === change\) drawChange\(entry\.diffBox, change, split, RC \? RC\.signOf : null, painter\); \}, window\.IntersectionObserver\);/,
    'a row is drawn at once, a line removed marked with the minus sign its request card uses, and coloured once it is in view, unless its change has been replaced by then');
  assert.match(PAGE, /entry\.diffBox\.classList\.toggle\('cc-row', !!CD\);/);
  assert.match(PAGE, /entry\.diffBox\.classList\.toggle\('not-applied', !!CD && !!change && CD\.rowNotApplied\(item\)\);/);
  assert.match(PAGE, /function rowPainter\(change\) \{\n\s*if \(!CD \|\| !change\) return null;\n\s*themeColors\(\);\n\s*return CD\.changePainter\(HL, change, document\);/);
  assert.match(PAGE, /if \(CD && AGENT === 'Claude Code'\) blockKinds = \(str, lang\) => \{ themeColors\(\); return CD\.blockHtml\(HL, str, lang\); \};/,
    "only a Claude Code page's code blocks take the kinds");
  assert.match(PAGE, /html = blockKinds \? blockKinds\(str, lang\) : P\.highlightCode\(HL, str, lang\);/);
  assert.match(PAGE, /if \(split\) rows\.push\(\.\.\.splitRows\(change, numbered, paint, signOf\)\);/, 'side by side drawn with the painter and the signs too');
  /* The other two changes the page draws are Codex's (a turn's diff and its change card), left as Codex draws them. */
  assert.match(PAGE, /if \(entry\.change !== change\) \{ entry\.change = change; drawChange\(entry\.diffBox, change\); \}\n\s*entry\.diffBox\.hidden = !change;/);
  assert.match(PAGE, /if \(entry\.change !== change\) \{ entry\.change = change; drawChange\(entry\.diffBox, change\); \}\n\s*if \(CX\) CX\.undoFill\(entry, item\);/);
});

test("the row's change and a code block take the card's colours, and a row not applied loses its red and green", () => {
  for (const k of CD.KINDS) {
    assert.ok(CSS.includes(`:is(.perm-diff.cc-card, .tool-diff.cc-row, .md pre code) .cc-code-${k} { color: var(--cc-code-${k}); }`), `the kind ${k} on the card, a row and a code block`);
  }
  assert.ok(CSS.includes(':is(.perm-diff.cc-card, .tool-diff.cc-row) .d-add .cc-word {\n  background: var(--cc-word-add);'), "a row's changed characters on the card's fill");
  assert.ok(CSS.includes(':is(.perm-diff.cc-card, .tool-diff.cc-row) .d-del .cc-word {\n  background: var(--cc-word-del);'));
  assert.ok(CSS.includes('.tool-diff.cc-row.not-applied .diff-row:is(.d-add, .d-del) {\n  background: transparent;\n}'), 'a row not applied has no red or green lines');
  assert.ok(CSS.includes('.tool-diff.cc-row.not-applied .diff-sign {\n  color: var(--muted);\n}'), 'and its signs are quiet');
  assert.ok(CSS.includes(':is(.perm-diff.cc-card, .tool-diff.cc-row).not-applied [class^="cc-code-"], :is(.perm-diff.cc-card, .tool-diff.cc-row).not-applied .cc-word {'),
    'nor any colour or mark');
});
