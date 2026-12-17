// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lines of the change in Claude Code's request card for a file (media/claude-card-diff.js, its style
 * media/claude-card-diff.css and its wiring in media/chat.js, src/ui/page-files.js and src/ui/chat-panel.js), as the
 * Claude Code panel's new look draws them: the characters a changed line changed marked, its code in the colours of
 * its kinds, within the limits on how much is coloured, and the theme's colours set on the page as the extension gives
 * them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CD = require('../../media/claude-card-diff.js');
const { fakeEl } = require('./codex-fake-page');
const { at } = require('./page-order');
const { STYLES } = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-card-diff.css'), 'utf8');
/* highlight.js's browser build, as the page loads it from Agent Tower's node_modules. */
const HLJS = path.join(ROOT, '..', 'node_modules', '@highlightjs', 'cdn-assets', 'highlight.min.js');
const hl = fs.existsSync(HLJS) ? require(HLJS) : null;

const marks = (rows) => Object.fromEntries([...CD.marksOf(rows)].map(([i, r]) => [i, r.map(([a, b]) => rows[i].t.slice(a, b))]));
const ranges = (rows) => Object.fromEntries([...CD.marksOf(rows)]);
/* A document whose elements are the fake page's. */
/* A row's text span holding `t`, as drawChange makes it. */
const textSpan = (t) => { const s = fakeEl('span'); s.className = 'diff-text'; s.append(doc().createTextNode(t)); return s; };
const doc = () => ({ createElement: (tag) => fakeEl(tag), createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; } });
/* Element `e` written out: tags with their classes and data- flags, text as it is. */
function html(e) {
  if (e.tagName === '#TEXT') return e._text;
  const flags = Object.keys(e.attrs).filter((k) => k.startsWith('data-')).map((k) => ` ${k}`).join('');
  return `<${e.tagName.toLowerCase()}${e.className ? ` class="${e.className}"` : ''}${flags}>${e._text}${e.children.map(html).join('')}</${e.tagName.toLowerCase()}>`;
}

test('a version changed in one digit marks that digit on each line', () => {
  const rows = [{ k: '-', t: 'version = "0.4.0"' }, { k: '+', t: 'version = "0.5.0"' }];
  assert.deepEqual(ranges(rows), { 0: [[13, 14]], 1: [[13, 14]] });
  assert.deepEqual(marks(rows), { 0: ['4'], 1: ['5'] });
});

test('each change of a line is marked on its own, and changes with only spaces between them are one mark', () => {
  assert.deepEqual(marks([{ k: '-', t: 'let a = foo(b, c);' }, { k: '+', t: 'let a = bar(b, d);' }]), { 0: ['foo', 'c'], 1: ['bar', 'd'] });
  assert.deepEqual(marks([{ k: '-', t: 'x = alpha beta gamma delta' }, { k: '+', t: 'x = one two gamma delta' }]), { 0: ['alpha beta'], 1: ['one two'] });
});

test('two lines that keep less than half of what they say are not alike, and nothing of theirs is marked', () => {
  assert.deepEqual(marks([{ k: '-', t: 'alpha beta gamma' }, { k: '+', t: 'totally different words here' }]), {});
  assert.deepEqual(marks([{ k: '-', t: 'foo bar' }, { k: '+', t: 'baz qux' }]), {});
});

test('a word that keeps most of its letters marks those that differ on the line that has more, the word on the other', () => {
  assert.deepEqual(marks([{ k: '-', t: '  configurationValue: 1' }, { k: '+', t: '  configurationValues: 1' }]), { 0: ['configurationValue'], 1: ['s'] });
  assert.deepEqual(marks([{ k: '-', t: 'let total = 10;' }, { k: '+', t: 'let total = 12;' }]), { 0: ['10'], 1: ['12'] }, 'a short number is marked whole');
});

test('a removed line goes with the added line that looks like it, a few lines ahead at most, else with the next one', () => {
  const rows = [{ k: '-', t: 'first line here' }, { k: '-', t: 'let total = 10;' }, { k: '+', t: 'let total = 12;' }];
  assert.deepEqual([...CD.partners(rows)].sort(), [[1, 2], [2, 1]]);
  assert.deepEqual(marks(rows), { 1: ['10'], 2: ['12'] });
  const runs = [{ k: ' ', t: 'a' }, { k: '-', t: 'one = 1' }, { k: '+', t: 'one = 2' }, { k: ' ', t: 'b' }, { k: '-', t: 'two = 1' }, { k: '+', t: 'two = 3' }];
  assert.deepEqual([...CD.partners(runs)].sort(), [[1, 2], [2, 1], [4, 5], [5, 4]], 'each run of changes is paired on its own');
  assert.equal(CD.alike('version = 1', 'version = 2'), true);
  assert.equal(CD.alike('abc', 'xyz'), false);
});

test("a line of a file that only gained indentation marks the indentation it gained, and the line that had less none", () => {
  const numbered = [{ k: '-', t: '  return x;', o: 3 }, { k: '+', t: '    return x;', n: 3 }];
  assert.deepEqual(ranges(numbered), { 1: [[2, 4]] });
  const own = [{ k: '-', t: '  return x;' }, { k: '+', t: '    return x;' }];
  assert.deepEqual(ranges(own), { 0: [[0, 2]], 1: [[0, 4]] }, "an edit's own strings, which have no line numbers, mark the spaces as they differ");
});

test('lines too long to compare are not marked', () => {
  const long = (c) => Array.from({ length: 600 }, (_, i) => `${c}${i}`).join(' ');
  assert.equal(CD.diffPieces(CD.piecesOf(long('a')), CD.piecesOf(long('b'))), null);
  assert.deepEqual(marks([{ k: '-', t: long('a') }, { k: '+', t: long('b') }]), {});
});

test('the pieces a line is cut into: words, runs of spaces and single other characters; a script without spaces a letter at a time', () => {
  assert.deepEqual(CD.piecesOf('foo_bar  = "0.1"'), ['foo_bar', '  ', '=', ' ', '"', '0', '.', '1', '"']);
  assert.deepEqual(CD.piecesOf('名前 abc'), ['名', '前', ' ', 'abc']);
});

test("the language a file is coloured in comes from its name's end, and notes and plain text are not coloured", { skip: !hl && 'no highlight.js here' }, () => {
  assert.equal(CD.languageOf(hl, '/w/pyproject.toml'), 'toml');
  assert.equal(CD.languageOf(hl, 'C:\\w\\src\\app.ts'), 'ts');
  assert.equal(CD.languageOf(hl, '/w/Makefile'), 'makefile');
  assert.equal(CD.languageOf(hl, '/w/notes.md'), '');
  assert.equal(CD.languageOf(hl, '/w/log.txt'), '');
  assert.equal(CD.languageOf(hl, '/w/data.unknownext'), '');
  assert.equal(CD.languageOf(null, '/w/app.js'), '');
});

test("a key, a string and keywords take their kinds, a keyword's by the word it is", () => {
  assert.equal(CD.kindOf('attr', 'version', 'TOML, also INI'), 'tag');
  assert.equal(CD.kindOf('attr', 'name', 'JSON'), 'key');
  assert.equal(CD.kindOf('attr', 'x', 'Python'), 'variable');
  assert.equal(CD.kindOf('keyword', 'return', 'JavaScript'), 'control');
  assert.equal(CD.kindOf('keyword', 'const', 'JavaScript'), 'declaration');
  assert.equal(CD.kindOf('keyword', 'static', 'Java'), 'modifier');
  assert.equal(CD.kindOf('keyword', 'new', 'JavaScript'), 'wordOperator');
  assert.equal(CD.kindOf('keyword', 'lambda2', 'Python'), 'keyword');
  assert.equal(CD.kindOf('built_in', 'int', 'C'), 'primitive');
  assert.equal(CD.kindOf('built_in', 'print', 'Python'), 'function');
  assert.equal(CD.kindOf('title.function', 'f', 'JavaScript'), 'function', 'a part of a scope takes the kind of the scope');
  assert.equal(CD.kindOf('title.class.inherited', 'Base', 'JavaScript'), 'type');
  assert.equal(CD.kindOf('params', 'a', 'JavaScript'), '');
  assert.equal(CD.scopeOf('hljs-title class_ inherited__'), 'title.class.inherited');
  assert.equal(CD.scopeOf('language-xml'), '');
});

test("highlight.js's HTML read as lines of coloured pieces, a piece that runs over a line end coloured on both lines", () => {
  const tree = CD.treeOf('<span class="hljs-comment">/* a\nb */</span> x = <span class="hljs-string">&quot;&lt;&amp;&#x27;&quot;</span>');
  assert.deepEqual(CD.linesOf(tree, 'JavaScript'), [[{ text: '/* a', kind: 'comment' }], [{ text: 'b */', kind: 'comment' }, { text: ' ', kind: '' }, { text: 'x', kind: 'variable' },
    { text: ' ', kind: '' }, { text: '=', kind: 'operator' }, { text: ' ', kind: '' }, { text: '"<&\'"', kind: 'string' }]]);
});

test('each side of a change is coloured as one text: a removed line by the old side, any other by the new one', { skip: !hl && 'no highlight.js here' }, () => {
  const toml = [{ k: '-', t: 'version = "0.4.0"' }, { k: '+', t: 'version = "0.5.0"' }];
  const code = CD.codeOf(hl, toml, 'toml');
  assert.deepEqual(code.get(0), [{ text: 'version', kind: 'tag' }, { text: ' = ', kind: '' }, { text: '"0.4.0"', kind: 'string' }]);
  assert.deepEqual(code.get(1), [{ text: 'version', kind: 'tag' }, { text: ' = ', kind: '' }, { text: '"0.5.0"', kind: 'string' }]);
  const js = [{ k: ' ', t: 'const s = `one' }, { k: '-', t: 'two`;' }, { k: '+', t: 'three`; // done' }];
  const c2 = CD.codeOf(hl, js, 'js');
  assert.equal(c2.get(0)[0].kind, 'declaration');
  assert.deepEqual(c2.get(1).map((x) => x.kind), ['string', ''], 'the removed line goes on from the string of the line before it');
  assert.deepEqual(c2.get(2).filter((x) => x.kind).map((x) => x.kind), ['string', 'comment']);
  assert.equal(CD.codeOf(hl, js, '').size, 0, 'no language, no colour');
});

test('a side is coloured up to its limits, and not at all when one of its lines is too long', { skip: !hl && 'no highlight.js here' }, () => {
  const long = [{ k: '-', t: `x = "${'a'.repeat(CD.LINE_CHARS)}"` }, { k: '+', t: 'x = "b"' }];
  const c = CD.codeOf(hl, long, 'js');
  assert.equal(c.has(0), false, 'the old side has a line too long and stays plain');
  assert.equal(c.has(1), true, 'the new side is coloured');
  const many = Array.from({ length: CD.SIDE_LINES + 20 }, (_, i) => ({ k: '+', t: `if (${i});` }));
  const cm = CD.codeOf(hl, many, 'js');
  assert.equal(cm.has(CD.SIDE_LINES - 1), true);
  assert.equal(cm.has(CD.SIDE_LINES), false, `lines past the first ${CD.SIDE_LINES} of a side are plain`);
  const wide = Array.from({ length: 200 }, (_, i) => ({ k: '+', t: `let value${i} = "${'w'.repeat(80)}";` }));
  const cw = CD.codeOf(hl, wide, 'js');
  const reach = wide.reduce((n, r, i) => (n.sum + r.t.length + 1 <= CD.SIDE_CHARS ? { sum: n.sum + r.t.length + 1, last: i } : n), { sum: 0, last: -1 }).last;
  assert.equal(cw.has(reach), true);
  assert.equal(cw.has(reach + 2), false, `a side is coloured for its first ${CD.SIDE_CHARS} characters`);
});

test("a line's text drawn in its coloured pieces, its changed characters in ins or del with their ends flagged", () => {
  const span = textSpan('version = "0.5.0"');
  const tokens = [{ text: 'version', kind: 'tag' }, { text: ' = ', kind: '' }, { text: '"0.5.0"', kind: 'string' }];
  CD.paintText(doc(), span, 'version = "0.5.0"', tokens, [[13, 14]], '+');
  assert.equal(span.textContent, 'version = "0.5.0"', 'the words stay as they were');
  assert.equal(span.children.map(html).join(''),
    '<span class="cc-code-tag">version</span> = <span class="cc-code-string">"0.<ins class="cc-word" data-start data-end>5</ins>.0"</span>');
  const old = textSpan('let a = foo(b);');
  CD.paintText(doc(), old, 'let a = foo(b);', [], [[8, 11]], '-');
  assert.equal(old.children.map(html).join(''), 'let a = <del class="cc-word" data-start data-end>foo</del>(b);', 'a removed line marks in del');
  const across = textSpan('ab cd');
  CD.paintText(doc(), across, 'ab cd', [{ text: 'ab', kind: 'keyword' }, { text: ' ', kind: '' }, { text: 'cd', kind: 'string' }], [[1, 4]], '+');
  assert.equal(across.children.map(html).join(''),
    '<span class="cc-code-keyword">a<ins class="cc-word" data-start>b</ins></span><ins class="cc-word"> </ins><span class="cc-code-string"><ins class="cc-word" data-end>c</ins>d</span>',
    'a mark over several pieces is cut at them, flagged only where it begins and ends');
  const plain = textSpan('same');
  const before = plain.children.length;
  CD.paintText(doc(), plain, 'same', [], [], ' ');
  assert.equal(plain.children.length, before, 'nothing to colour or mark leaves the text as it is');
  assert.equal(plain.textContent, 'same');
  const short = textSpan('abcdef');
  CD.paintText(doc(), short, 'abcdef', [{ text: 'abc', kind: 'string' }], [], '+');
  assert.equal(short.children.map(html).join(''), '<span class="cc-code-string">abc</span>def', 'what the pieces do not reach is plain');
});

test("the painter draws a change's rows with their colours and marks, an unchanged line coloured and not marked", { skip: !hl && 'no highlight.js here' }, () => {
  const rows = [{ k: ' ', t: '[project]' }, { k: '-', t: 'version = "0.4.0"' }, { k: '+', t: 'version = "0.5.0"' }];
  const paint = CD.painter(hl, '/w/pyproject.toml', doc())(rows);
  const spans = rows.map((r) => textSpan(r.t));
  spans.forEach((s, i) => paint(i, s));
  assert.equal(spans[1].children.map(html).join(''),
    '<span class="cc-code-tag">version</span> = <span class="cc-code-string">"0.<del class="cc-word" data-start data-end>4</del>.0"</span>');
  assert.equal(spans[2].children.map(html).join(''),
    '<span class="cc-code-tag">version</span> = <span class="cc-code-string">"0.<ins class="cc-word" data-start data-end>5</ins>.0"</span>');
  assert.ok(!spans[0].children.some((c) => /cc-word/.test(html(c))), 'an unchanged line has no marks');
  const notes = CD.painter(hl, '/w/notes.md', doc())([{ k: '-', t: '- second item' }, { k: '+', t: '- second item, revised' }]);
  const n = textSpan('- second item, revised');
  notes(1, n);
  assert.equal(n.children.map(html).join(''), '- second item<ins class="cc-word" data-start data-end>, revised</ins>', 'a note is not coloured, its change still marked');
});

test("the page asks for the theme's colours, takes its last answer and asks again when the theme changes", () => {
  const body = fakeEl('body');
  body.dataset.vscodeThemeId = 'Dark Modern';
  const props = {};
  body.style = { setProperty: (k, v) => { props[k] = v; }, removeProperty: (k) => { delete props[k]; } };
  const sent = [];
  let hear = null;
  let changed = null;
  const watched = [];
  class Observer { constructor(fn) { changed = fn; } observe(n, o) { watched.push({ n, o }); } disconnect() {} }
  CD.followThemeColors({ doc: { body }, post: (m) => sent.push(m), listen: (fn) => { hear = fn; }, Observer });
  assert.deepEqual(sent, [{ type: 'codeColors', themeId: 'Dark Modern', ask: 1 }]);
  assert.deepEqual(watched[0].o, { attributes: true, attributeFilter: ['data-vscode-theme-id', 'data-vscode-theme-kind'] });
  hear({ type: 'codeColors', ask: 1, colors: { string: '#ce9178', comment: null, keyword: 'red', unknownKind: '#fff' }, boldKeywords: true });
  assert.deepEqual(props, { '--cc-code-string': '#ce9178', '--cc-code-comment': 'currentColor', '--cc-code-keyword': 'currentColor' },
    'a colour is set; a kind the theme leaves uncoloured, or one not a colour, is the colour of the text; others keep the page\'s');
  assert.equal(body.getAttribute('data-cc-bold-keywords'), '');
  body.dataset.vscodeThemeId = 'Solarized Light';
  changed();
  assert.deepEqual(props, {}, "a change of theme puts the page's own colours back");
  assert.equal(body.getAttribute('data-cc-bold-keywords'), null);
  assert.deepEqual(sent[1], { type: 'codeColors', themeId: 'Solarized Light', ask: 2 });
  hear({ type: 'codeColors', ask: 1, colors: { string: '#000000' } });
  assert.deepEqual(props, {}, 'an answer to an earlier ask is left');
  hear({ type: 'codeColors', ask: 2, colors: { string: '#2aa198' } });
  assert.deepEqual(props, { '--cc-code-string': '#2aa198' });
  hear({ type: 'other', ask: 2 });
  assert.deepEqual(props, { '--cc-code-string': '#2aa198' });
});

test('every kind has its colour on the card, the kinds and the marks in the colours the panel takes them from', () => {
  for (const k of CD.KINDS) {
    assert.match(CSS, new RegExp(`:is\\(\\.perm-diff\\.cc-card, \\.tool-diff\\.cc-row, \\.md pre code\\) \\.cc-code-${k} \\{ color: var\\(--cc-code-${k}\\); \\}`), `the kind ${k} has its colour`);
    assert.match(CSS, new RegExp(`--cc-code-${k}:`), `and a colour of its own on the page`);
  }
  const block = (sel) => { const i = CSS.indexOf(`\n${sel} {`); assert.ok(i >= 0, sel); return CSS.slice(i, CSS.indexOf('}', i)); };
  assert.match(block('body'), /--cc-code-string: #ce9178;/, "Dark+'s string colour by default");
  assert.match(block('body.vscode-light, body.vscode-high-contrast-light'), /--cc-code-string: #a31515;/, "Light+'s in a light theme");
  assert.match(block('body.vscode-high-contrast-light'), /--cc-code-control: #b5200d;/);
  assert.match(block('body'), /--cc-word-add: oklch\(from var\(--vscode-diffEditor-insertedTextBackground/, "a changed word on the theme's inserted text fill");
  assert.match(block('body'), /--cc-word-del: rgb\(from var\(--vscode-diffEditor-removedTextBackground/, "and on its removed text fill");
  assert.match(block(':is(.perm-diff.cc-card, .tool-diff.cc-row) .cc-word'), /color: var\(--at-ink-strong\);/, 'a changed word in the strong ink');
  assert.match(CSS, /:is\(\.perm-diff\.cc-card, \.tool-diff\.cc-row\)\.not-applied \[class\^="cc-code-"\], :is\(\.perm-diff\.cc-card, \.tool-diff\.cc-row\)\.not-applied \.cc-word \{\n {2}color: inherit;\n {2}background: none;/,
    'a change Yes does not make has nothing coloured or filled');
  assert.match(CSS, /body\[data-cc-bold-keywords\] :is\(\.perm-diff\.cc-card, \.tool-diff\.cc-row, \.md pre code\) :is\(\.cc-code-declaration, \.cc-code-modifier\)/);
});

test("the page draws a file card's lines with the painter, and loads the painter and its style", () => {
  assert.match(PAGE, /const CD = AGENT !== 'Codex' && window\.ClaudeCardDiff \? window\.ClaudeCardDiff : null;/);
  assert.match(PAGE, /drawChange\(entry\.cardDiff, shown, false, file \? RC\.signOf : null, file \? cardPainter\(req\.path\) : null, CARD_CUT\)/,
    "only a Claude Code card for a file is drawn with it");
  assert.match(PAGE, /const paint = painter \? painter\(change\.rows\) : null;/);
  assert.match(PAGE, /if \(paint\) paint\(i, text\);/);
  assert.ok(at('claude-request-card.js') >= 0 && at('claude-request-card.js') < at('claude-card-diff.js') && at('claude-card-diff.js') < at('chat.js'),
    'the painter loads after the card and before the page script');
  assert.ok(at('chat.css') >= 0 && at('claude-card-diff.css') > at('chat.css') && STYLES.some((e) => e[0] === 'media' && e[1] === 'claude-card-diff.css'),
    'its style is one of the page\'s style sheets, after the page style');
  assert.match(PANEL, /case 'codeColors':\n\s*require\('\.\.\/host\/claude-code-colors'\)\.answer\(this\.vscode, msg, \(m\) => this\.post\(m\)\);/);
});
