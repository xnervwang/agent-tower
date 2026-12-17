// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stretches of the change on Claude Code's request card for a file and the line above each, as the Claude Code
 * panel's new look draws the card the way it draws a call's row (media/claude-request-card.js cardRows, which keeps on
 * the line a stretch begins with the nearest line with text above it, and media/chat.js cardPainter, which colours the
 * card in stretches between its counts of lines left out with media/claude-card-diff.js changePainter): a stretch that
 * begins inside a string running over several lines, after the lines that open it are left out, is coloured as the
 * rest of that string and the code after it as code, on an Edit's card and on a Write's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const CD = require('../../media/claude-card-diff.js');
const vm = require('../../src/ui/view-model');
const { fakeEl, el, findAll } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const HLJS = path.join(ROOT, '..', 'node_modules', '@highlightjs', 'cdn-assets', 'highlight.min.js');
const hl = fs.existsSync(HLJS) ? require(HLJS) : null;
const NO_HL = !hl && 'no highlight.js here';

const doc = () => ({ createElement: (tag) => fakeEl(tag), createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; } });

/* The source of the page from `from` up to the end of the function it starts. */
function fnOf(from) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf('\n  }\n', a) + 4;
  assert.ok(a > 0 && b > a, `the page has ${from.trim()}`);
  return PAGE.slice(a, b);
}
/* chat.js's cardPainter, with highlight.js `hl`, the painter's file and a fake document. */
function cardPainter(p) {
  return new Function('CD', 'HL', 'document', 'themeColors', `${fnOf('  function cardPainter(')}\nreturn cardPainter;`)(CD, hl, doc(), () => {})(p);
}
/* chat.js's drawChange in one column, run on the fake page's elements. */
function drawChange(...args) {
  const from = PAGE.indexOf('  function diffCell(');
  const to = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function drawChange(')) + 4;
  assert.ok(from > 0 && to > from, 'the page has drawChange');
  return new Function('document', 'el', `${PAGE.slice(from, to)}\nreturn drawChange;`)({ body: { dataset: { cwd: '/w' } } }, el)(...args);
}
/* The card drawn: each of its lines' text as [text, [[kind, text], …]] of its coloured pieces. A painted text is its
   pieces alone, which the fake page's elements keep beside the text they were made with. */
function drawn(change, painter) {
  const box = fakeEl('div');
  drawChange(box, change, false, RC.signOf, painter);
  const textOf = (s) => (s.children.length ? s.children.map((c) => c.textContent).join('') : s._text);
  return findAll(box, /\bdiff-text\b/).map((s) => [textOf(s), findAll(s, /^cc-code-/).map((c) => [c.className.replace(/^cc-code-/, ''), c.textContent])]);
}
const lineOf = (lines, text) => lines.find(([t]) => t === text) || [text, []];

/* A Claude Code conversation whose call `toolu_x1` asks to run `tool` with `input`, the request bringing `diff`. */
function asked(tool, input, request) {
  let s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1 }], vm.initialState(), 1);
  s = vm.reduce(s, { type: 'toolCall', id: 'toolu_x1', name: tool, input }, 2);
  s = vm.reduce(s, { type: 'permission', requestId: 'req-cd1', toolId: 'toolu_x1', request }, 3);
  return s.items.find((x) => x.kind === 'permission');
}
/* The card of an Edit of file `file`, held as `before`, of `old` into `neu`, as chat.js's fileCardOf asks for it. */
function editCard(file, before, old, neu) {
  const after = before.replace(old, neu);
  const item = asked('Edit', { file_path: file, old_string: old, new_string: neu }, { kind: 'edit', tool: 'Edit', path: file, diff: { path: file, before, after } });
  return { item, card: RC.fileCard(item.request, item.change, null, false, (p) => p, item.editChange) };
}
const texts = (change) => change.rows.map((r) => (r.k === '~' ? `~${r.count}` : `${r.k === ' ' ? '' : r.k}${r.t}`));

/* A Python file whose docstring closes on line 6, edited on lines 1 and 7, the edit's old string the whole file. */
const TOTAL = 'RATE = 1\ndef total(items):\n    """Add up the items.\n\n    Each item is a number.\n    """\n    return sum(items) * RATE';
/* A JavaScript file whose template closes on line 5, edited on lines 1 and 6. */
const PAGE_JS = 'const LIMIT = 10;\nconst page = `\n  <h1>Totals</h1>\n  <p>All items</p>\n`;\nrender(page, 10);';

test("an Edit's card keeps on the line it shows after a count of lines left out the nearest line with text above it, as the panel's card does", () => {
  const { item, card } = editCard('/w/total.py', `${TOTAL}\n`, TOTAL, TOTAL.replace('RATE = 1', 'RATE = 2').replace('* RATE', '* RATE + 1'));
  assert.deepEqual(texts(card.change), ['-RATE = 1', '+RATE = 2', 'def total(items):', '~3', '    """', '-    return sum(items) * RATE', '+    return sum(items) * RATE + 1'],
    "the card shows line 2, a count of three, then the docstring's closing line 6");
  const close = card.change.rows.find((r) => r.t === '    """');
  assert.equal(close.above, '    Each item is a number.', 'the closing line carries line 5, which the card leaves out');
  assert.equal(card.change.rows.find((r) => r.t === 'def total(items):').above, undefined, 'the line kept after a change carries none');
  assert.ok(card.change.rows.every((r) => !('o' in r) && !('n' in r)), "an Edit's lines still have no numbers");
  assert.ok(item.change.rows.every((r) => !('above' in r)), "the request's change is left as it was");
});

test("a card's kept lines carry the line above as a call's row does: past a blank line, none past a count, none for the file's first line", () => {
  const rows = (...list) => list.map((s) => {
    if (/^~\d+$/.test(s)) return { k: '~', count: Number(s.slice(1)) };
    const k = s[0] === '-' || s[0] === '+' ? s[0] : ' ';
    return { k, t: k === ' ' ? s : s.slice(1) };
  });
  const aboves = (list) => RC.cardRows(list).map((r) => [r.k === '~' ? `~${r.count}` : r.t, r.above]);
  assert.deepEqual(aboves(rows('a', '  ', 'c', '-d', '+D', 'e', 'f', 'g', 'h', '-i')),
    [['c', 'a'], ['d', undefined], ['D', undefined], ['e', undefined], ['~2', undefined], ['h', 'g'], ['i', undefined]],
    'the line before the first change and the line after the count each carry the nearest line with text above them');
  assert.deepEqual(aboves(rows('-a', 'b', '~5', 'h', '-i')), [['a', undefined], ['b', undefined], ['~5', undefined], ['h', undefined], ['i', undefined]],
    'a count of lines left out nearer than any line: none');
  assert.deepEqual(aboves(rows('a', '-b')), [['a', undefined], ['b', undefined]], "the file's first line has nothing above it");
  const list = rows('a', 'b', 'c', '-d');
  RC.cardRows(list);
  assert.ok(list.every((r) => !('above' in r)), 'the rows given in are left as they are');
});

test("the card is coloured in stretches, the one after the count from the line above it: the docstring's end a string, the code after it code", { skip: NO_HL }, () => {
  const { card } = editCard('/w/total.py', `${TOTAL}\n`, TOTAL, TOTAL.replace('RATE = 1', 'RATE = 2').replace('* RATE', '* RATE + 1'));
  const lines = drawn(card.change, cardPainter('/w/total.py'));
  for (const line of ['    return sum(items) * RATE', '    return sum(items) * RATE + 1']) {
    const [, kinds] = lineOf(lines, line);
    assert.ok(kinds.some(([k, t]) => k === 'control' && t === 'return'), `${line.trim()}: return in the colour of control words`);
    assert.ok(kinds.some(([k, t]) => k === 'function' && t === 'sum'), `${line.trim()}: sum in that of functions`);
    assert.ok(!kinds.some(([k]) => k === 'string'), `${line.trim()}: nothing in it a string`);
  }
  assert.ok(lineOf(lines, '    """')[1].some(([k, t]) => k === 'string' && t.includes('"""')), "the docstring's closing quotes in the colour of strings");
  assert.ok(lineOf(lines, 'def total(items):')[1].some(([k, t]) => k === 'declaration' && t === 'def'), 'the first stretch coloured by itself');
  /* Coloured as one stretch, as the card was before, the quotes open a string that runs on over the code after them. */
  const whole = drawn(card.change, CD.painter(hl, '/w/total.py', doc()));
  assert.ok(lineOf(whole, '    return sum(items) * RATE + 1')[1].some(([k, t]) => k === 'string' && t.includes('return')), 'one stretch: the code a string');
});

test("a card whose stretch begins inside a template is coloured as code after it", { skip: NO_HL }, () => {
  const { card } = editCard('/w/page.js', `${PAGE_JS}\n`, PAGE_JS, PAGE_JS.replace('LIMIT = 10', 'LIMIT = 12').replace('render(page, 10)', 'render(page, 12)'));
  assert.deepEqual(texts(card.change), ['-const LIMIT = 10;', '+const LIMIT = 12;', 'const page = `', '~2', '`;', '-render(page, 10);', '+render(page, 12);']);
  assert.equal(card.change.rows.find((r) => r.t === '`;').above, '  <p>All items</p>');
  const lines = drawn(card.change, cardPainter('/w/page.js'));
  for (const [line, n] of [['render(page, 12);', '12'], ['render(page, 10);', '10']]) {
    const [, kinds] = lineOf(lines, line);
    assert.ok(kinds.some(([k, t]) => k === 'number' && t === n), `${line}: ${n} in the colour of numbers`);
    assert.ok(kinds.some(([k, t]) => k === 'function' && t === 'render'), `${line}: render in that of functions`);
    assert.ok(!kinds.some(([k]) => k === 'string'), `${line}: nothing a string`);
  }
});

test("a Write's card, numbered, whose first line kept closes a docstring is coloured from the line above it", { skip: NO_HL }, () => {
  const before = 'def f():\n    """Doc.\n\n    More.\n    """\n    return 1\n';
  const change = vm.changeOfTexts('/w/f.py', before, before.replace('return 1', 'return 2'));
  const card = RC.fileCard({ tool: 'Write', path: '/w/f.py', hasDiff: true }, change, null, false, (p) => p);
  assert.deepEqual(card.change.rows.map((r) => [r.k, r.n || r.o, r.t, r.above]), [[' ', 5, '    """', '    More.'], ['-', 6, '    return 1', undefined], ['+', 6, '    return 2', undefined]],
    'the card keeps line 5 before the change, with line 4 above it');
  const lines = drawn(card.change, cardPainter('/w/f.py'));
  assert.ok(lineOf(lines, '    """')[1].some(([k]) => k === 'string'), 'the closing quotes a string');
  for (const line of ['    return 1', '    return 2']) {
    const [, kinds] = lineOf(lines, line);
    assert.ok(kinds.some(([k, t]) => k === 'control' && t === 'return') && !kinds.some(([k]) => k === 'string'), `${line.trim()}: return a control word, nothing a string`);
  }
});

test('the page colours a file card with the painter of stretches, the one a call\'s row has', () => {
  assert.match(fnOf('  function cardPainter('), /return CD\.changePainter\(HL, \{ path \}, document\);/);
  assert.match(PAGE, /drawChange\(entry\.cardDiff, shown, false, file \? RC\.signOf : null, file \? cardPainter\(req\.path\) : null, CARD_CUT\)/);
});
