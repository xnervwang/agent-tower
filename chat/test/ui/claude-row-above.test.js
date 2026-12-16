// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line above a stretch of the change on an edit's or a write's row, as the Claude Code panel's new look colours
 * each stretch of a diff by itself (media/claude-row-context.js rowContext, which keeps on the line a stretch begins
 * with the nearest line with text above it, and media/claude-card-diff.js openingOf and codeOf, which colour from it):
 * a stretch that begins inside a string running over several lines, after the lines that open it are left out, is
 * coloured as the rest of that string and the code after it as code; a stretch whose first line opens such a string,
 * or leaves it unclear, is coloured from its first line; the request card's lines carry no line above.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RX = require('../../media/claude-row-context.js');
const RC = require('../../media/claude-request-card.js');
const CD = require('../../media/claude-card-diff.js');
const { fakeEl, findAll } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const HLJS = path.join(ROOT, '..', 'node_modules', '@highlightjs', 'cdn-assets', 'highlight.min.js');
const hl = fs.existsSync(HLJS) ? require(HLJS) : null;
const NO_HL = !hl && 'no highlight.js here';

/* Rows written short, as in claude-row-context.test.js: 'n:text' an unchanged line numbered n on both sides, '-n:text'
   removed, '+n:text' added, '~n' n lines left out, '@' a break between hunks. */
function rows(...list) {
  return list.map((s) => {
    if (s === '@') return { k: '@', t: '' };
    let m = /^~(\d+)$/.exec(s);
    if (m) return { k: '~', count: Number(m[1]) };
    m = /^([-+]?)(\d*):(.*)$/.exec(s);
    const k = m[1] || ' ';
    const n = m[2] ? Number(m[2]) : null;
    if (n == null) return { k, t: m[3] };
    return k === '-' ? { k, t: m[3], o: n } : k === '+' ? { k, t: m[3], n } : { k, t: m[3], o: n, n };
  });
}
const edit = (list, file = '/w/a.py') => ({ kind: 'edit', path: file, rows: list, added: list.filter((r) => r.k === '+').length, removed: list.filter((r) => r.k === '-').length, more: 0 });
/* Each kept row as [its text or its count, the line it carries above it]. */
const aboves = (change) => change.rows.map((r) => [r.k === '~' ? `~${r.count}` : r.t, r.above]);

test('the unchanged line kept last of a run carries the nearest line with text above it, which the row leaves out, as the panel keeps it', () => {
  assert.deepEqual(aboves(RX.rowContext(edit(rows('1:a', '2:b', '3:c', '-4:d', '+4:D', '5:e', '6:f', '7:g', '8:h', '-9:i')))),
    [['c', 'b'], ['d', undefined], ['D', undefined], ['e', undefined], ['~2', undefined], ['h', 'g'], ['i', undefined]],
    'the line before the change and the line after the count each carry the line above them; the line kept after a change carries none');
  assert.deepEqual(aboves(RX.rowContext(edit(rows('1:a', '2:  ', '3:c', '-4:d')))), [['c', 'a'], ['d', undefined]], 'a line of spaces between is passed over');
  assert.deepEqual(aboves(RX.rowContext(edit(rows('1:a', '-2:b')))), [['a', undefined], ['b', undefined]], 'the file\'s first line has nothing above it');
  assert.deepEqual(aboves(RX.rowContext(edit(rows('-1:a', '2:b', '~5', '8:h', '-9:i')))), [['a', undefined], ['b', undefined], ['~5', undefined], ['h', undefined], ['i', undefined]],
    'a count of lines left out nearer than any line: none, as the panel gives none past a fold');
});

test('between two hunks numbered as in the file, the line above the second\'s kept line is that hunk\'s own', () => {
  const t = RX.rowContext(edit(rows('1:a', '2:b', '3:c', '-4:d', '5:e', '6:f', '7:g', '@', '17:q', '18:r', '19:s', '-20:t')));
  assert.deepEqual(aboves(t), [['c', 'b'], ['d', undefined], ['e', undefined], ['~13', undefined], ['s', 'r'], ['t', undefined]]);
  const met = RX.rowContext(edit(rows('-1:a', '2:b', '3:c', '@', '4:d', '5:e', '6:f', '-7:g')));
  assert.deepEqual(aboves(met), [['a', undefined], ['b', undefined], ['~3', undefined], ['f', 'e'], ['g', undefined]], 'two hunks that meet are one run');
});

test('the rows given in are left as they are, and the request card\'s lines carry no line above', () => {
  const list = rows('1:a', '2:b', '3:c', '-4:d', '+4:D', '5:e', '6:f', '7:g', '8:h', '-9:i');
  const change = edit(list);
  const t = RX.rowContext(change);
  assert.ok(t.rows.some((r) => r.above === 'b'));
  assert.ok(change.rows.every((r) => !('above' in r)), 'the change itself is left as it was');
  assert.equal(RX.rowContext(change), t, 'asked again, the same object');
  assert.ok(RC.cardRows(list).every((r) => !('above' in r)), "the card's rows, thinned by the same rule, carry none");
  const without = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'above'));
  assert.deepEqual(t.rows.map(without), RC.cardRows(list), 'past the line above, the same rows as the card');
});

test('quotes on a stretch\'s first line that close a string running over several lines are told from those that open one', () => {
  const doc = '    Each item is a number.';
  assert.equal(CD.openingOf('    """\n    return total', 'py', doc), '"""', "Python's closing three double quotes on a line of their own");
  assert.equal(CD.openingOf("    the end.'''\nx = 1", 'py', doc), "'''", 'or three single quotes at the end of the string\'s last line');
  assert.equal(CD.openingOf('    """, LIMIT)', 'py', doc), '"""', 'followed by what may end a value');
  assert.equal(CD.openingOf('    """.strip()', 'pyi', doc), '"""', 'followed by a member of the string, in a stub file');
  assert.equal(CD.openingOf('  """.trimIndent()', 'kt', '  second line'), '"""', "Kotlin's three double quotes");
  assert.equal(CD.openingOf('`;\nrender(page, 12);', 'js', '  <p>All items</p>'), '`', "JavaScript's backquote");
  assert.equal(CD.openingOf('`)', 'go', '  FROM items'), '`', "and Go's");
  assert.equal(CD.openingOf('  `;', 'tsx', '  </main>'), '`', "and TypeScript's");
});

test('quotes that open a string, or leave it unclear, are not taken to close one', () => {
  const doc = '    Each item is a number.';
  assert.equal(CD.openingOf('doc = """\n    text', 'py', 'x = 1'), '', 'after an assignment');
  assert.equal(CD.openingOf('doc = f"""\n    text', 'py', 'x = 1'), '', "after an assignment and the string's prefix");
  assert.equal(CD.openingOf('    """\n    text', 'py', 'print('), '', 'on a line of their own after an opening bracket above');
  assert.equal(CD.openingOf('    return """', 'py', doc), '', 'after a word a value follows');
  assert.equal(CD.openingOf('    """\n    text', 'py', '    # The docs.'), '', 'after a comment line');
  assert.equal(CD.openingOf('    """\n    return 1\n    """', 'py', doc), '', 'with other such quotes in the stretch');
  assert.equal(CD.openingOf('    """ more', 'py', doc), '', 'with words after them');
  assert.equal(CD.openingOf('    # """', 'py', doc), '', 'with a comment sign before them on their line');
  assert.equal(CD.openingOf('    "a" + """', 'py', doc), '', 'with other quotes on their line');
  assert.equal(CD.openingOf('  return html`', 'js', '  const x = 1;'), '', 'a backquote that ends its line after the name of a tag');
  assert.equal(CD.openingOf('`; ${x}', 'js', 'a'), '', 'with a substitution on their line');
});

test('only the languages with such strings, and only with the line above, are looked at', () => {
  assert.equal(CD.openingOf('    """', 'rb', 'text'), '', 'Ruby');
  assert.equal(CD.openingOf('`', 'sh', 'text'), '', 'a shell script');
  assert.equal(CD.openingOf("'''", 'java', 'text'), '', "Java's strings over several lines are not in single quotes");
  assert.equal(CD.openingOf('    """', 'py', undefined), '', 'no line above');
  assert.equal(CD.openingOf('    """', 'py', 'text'), '"""');
});

/* A Python file whose docstring closes on line 6, edited on lines 1 and 7, as Claude Code's result numbers it. */
const PY = rows('-1:RATE = 1', '+1:RATE = 2', '2:def total(items):', '3:    """Add up the items.', '4:', '5:    Each item is a number.', '6:    """',
  '-7:    return sum(items) * RATE', '+7:    return sum(items) * RATE + 1');
const doc = () => ({ createElement: (tag) => fakeEl(tag), createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; } });
/* The coloured pieces, as [kind, text], of row `i` of `change` painted by changePainter. */
function kindsAt(change, i) {
  const paint = CD.changePainter(hl, change, doc())(change.rows);
  const span = fakeEl('span');
  span._text = change.rows[i].t;
  paint(i, span);
  return findAll(span, /^cc-code-/).map((s) => [s.className.replace(/^cc-code-/, ''), s.textContent]);
}

test("a stretch that begins inside a docstring, after the lines that open it are left out, is coloured as the panel's: the docstring's end a string, the code after it code", { skip: NO_HL }, () => {
  const change = RX.rowContext(edit(PY, '/w/total.py'));
  const at = (t) => change.rows.findIndex((r) => r.t === t);
  assert.deepEqual(change.rows.map((r) => (r.k === '~' ? `~${r.count}` : r.t)), ['RATE = 1', 'RATE = 2', 'def total(items):', '~3', '    """',
    '    return sum(items) * RATE', '    return sum(items) * RATE + 1'], 'the second stretch begins with the line that closes the docstring');
  assert.equal(change.rows[at('    """')].above, '    Each item is a number.');
  for (const line of ['    return sum(items) * RATE + 1', '    return sum(items) * RATE']) {
    const kinds = kindsAt(change, at(line));
    assert.ok(kinds.some(([k, t]) => k === 'control' && t === 'return'), `${line.trim()}: return in the colour of control`);
    assert.ok(!kinds.some(([k]) => k === 'string'), `${line.trim()}: nothing in it a string`);
  }
  assert.ok(kindsAt(change, at('    """')).some(([k, t]) => k === 'string' && t.includes('"""')), "the docstring's closing quotes in the colour of strings");
  /* Without the line above, the quotes would open a string that runs on over the code after them. */
  const bare = { ...change, rows: change.rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'above'))) };
  assert.ok(kindsAt(bare, at('    return sum(items) * RATE + 1')).some(([k, t]) => k === 'string' && t.includes('return')), 'drawn from its first line alone, the code a string');
});

test('a stretch that begins inside a template, after a count of the lines left out, is coloured as code after it', { skip: NO_HL }, () => {
  const change = RX.rowContext(edit(rows('-1:const LIMIT = 10;', '+1:const LIMIT = 12;', '2:const page = `', '3:  <h1>Totals</h1>', '4:  <p>All items</p>', '5:`;',
    '-6:render(page, 10);', '+6:render(page, 12);'), '/w/page.js'));
  assert.deepEqual(change.rows.map((r) => (r.k === '~' ? `~${r.count}` : r.t)), ['const LIMIT = 10;', 'const LIMIT = 12;', 'const page = `', '~2', '`;',
    'render(page, 10);', 'render(page, 12);'], 'the second stretch begins with the line that closes the template');
  const i = change.rows.findIndex((r) => r.t === 'render(page, 12);');
  const kinds = kindsAt(change, i);
  assert.ok(kinds.some(([k, t]) => k === 'number' && t === '12'), '12 in the colour of numbers');
  assert.ok(!kinds.some(([k]) => k === 'string'), 'nothing a string');
});

test('a stretch whose first line opens a string is coloured from it, as before', { skip: NO_HL }, () => {
  const change = RX.rowContext(edit(rows('-1:A = 1', '+1:A = 2', '2:x = 1', '3:y = 2', '4:z = 3', '5:doc = """', '-6:    text', '+6:    more text'), '/w/b.py'));
  const at = change.rows.findIndex((r) => r.t === 'doc = """');
  assert.equal(change.rows[at].above, 'z = 3');
  assert.ok(kindsAt(change, at + 2).some(([k, t]) => k === 'string' && t.includes('more text')), 'the line after it inside the string');
});
