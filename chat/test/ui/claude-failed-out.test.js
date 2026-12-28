// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a failed command printed, line by line on a Claude Code or OpenCode page (media/claude-failed-out.js,
 * media/claude-failed-out.css and their wiring in media/chat.js and src/ui/page-files.js), as the Claude Code panel's new
 * look draws it: every line wrapping, set in under itself; the parts that report the failure in the error ink, a
 * PowerShell record's message among them; in a box whose output opens in an editor, each line held to rows (the first
 * six, the next two four, a line with an error four, the rest two, a line whose error starts past the first row eight),
 * one row more when only one would be left unseen, Show more under a box with a line held short; nothing held once the
 * whole output shows; in a high contrast theme the box edged in the error ink. A Codex page keeps its own box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');
const { rulesOf, of } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const F = require(path.join(ROOT, 'media', 'claude-failed-out.js'));
const chatText = require('./page-text');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-failed-out.css'), 'utf8');
const PAGE = chatText.script();
const P = 'body[data-look="panel"] .tool-out';

/* The parts of `line` in the error ink, as text. */
const red = (line, messages = null) => F.errorParts(line, messages).map(([a, b]) => line.slice(a, b));

/* ---------- the parts of a line that report a failure ---------- */

test('a line that opens with a failure\'s word is in the error ink to its end', () => {
  for (const line of ['error: the build stopped', 'Error: Cannot find module \'x\'', 'TypeError: x is not a function', 'npm ERR! code E404',
    'npm error Missing script: "build"', 'fatal: not a git repository (or any of the parent directories): .git', 'FAIL src/app.test.js',
    '--- FAIL: TestThing (0.00s)', 'FAILED tests/test_x.py::test_y - AssertionError', 'E   assert 1 == 2', '\u2717 should work',
    '\u2716 2 problems', 'CONFLICT (content): Merge conflict in a.txt', 'Command timed out after 2m', 'Exception in thread "main" java.lang.Error',
    'panic: runtime error: index out of range', 'ERROR: something', '  error[E0308]: mismatched types', 'ERROR tests/test_x.py - ImportError',
    'ERRORS!', 'FAILURES!', 'Jest: "global" coverage threshold for lines (80%) not met', 'not ok 2 - thing failed']) {
    assert.deepEqual(red(line), [line], line);
  }
});

test('words of a failure inside a line are in the error ink by themselves', () => {
  const cases = [
    ['ls: cannot access missing: No such file or directory', ['No such file or directory']],
    ['bash: foo: command not found', ['command not found']],
    ['cat: secret: Permission denied', ['Permission denied']],
    ['Tests: 2 failed, 3 passed, 5 total', ['2 failed']],
    ['=== 3 failed, 10 passed in 0.5s ===', ['3 failed']],
    ['src/a.ts(1,2): error TS2304: Cannot find name \'x\'.', ['error TS2304']],
    ['curl: (22) The requested URL returned error: HTTP 404', ['error:', 'HTTP 404']],
    ['HTTP 500 Internal Server Error', ['HTTP 500']],
    ['# fail 2', ['fail 2']],
    ['3 failing', ['3 failing']],
    ['Failures: 2', ['Failures: 2']],
    ['BUILD FAILED in 3s', ['BUILD FAILED']],
    ['Found 3 errors in 2 files.', ['3 errors']],
    ['webpack compiled with 2 errors', ['2 errors']],
    ['0 Warning(s), 2 Error(s)', ['2 Error(s)']],
    ['test_x.py::test_b FAILED', ['FAILED']],
    ['something ... FAILED', ['FAILED']],
    [' ELIFECYCLE  Command failed.', ['ELIFECYCLE']],
    ['make: *** [all] Error 2', ['make: ***']],
    ['make[1]: *** [sub] Error 1', ['make[1]: ***']],
    ['Build FAILED.', ['Build FAILED']],
    ['Failed to compile.', ['Failed to compile']],
    ['error Command failed with exit code 1.', ['error Command failed']],
    ['✘ [ERROR] Could not resolve "x"', ['✘ [ERROR]']],
    ['col1  fail  col2', ['  fail']],
    ['checking the list error: the index could not be read', ['error:']],
  ];
  for (const [line, parts] of cases) assert.deepEqual(red(line), parts, line);
});

test('nothing is in the error ink in a line that reports a test passing, nor in an ordinary line', () => {
  for (const line of ['test_x.py::test_a PASSED', '  \u2713 passes ok', 'ok 1 - thing passed', 'not ok 3 - thing # TODO later', 'PASS src/a.test.js',
    '=== RUN   TestThing', 'something ... ok', 'warning: some warning', 'all good here', 'the file has 0 errors', 'At line:1 char:1',
    'step one: the quick brown fox', '']) {
    assert.deepEqual(red(line), [], JSON.stringify(line));
  }
  assert.equal(F.lineFails('error: x'), true);
  assert.equal(F.lineFails('all good'), false);
});

test('a failure is read in a line\'s first 2000 characters, where it starts in its first 300', () => {
  const pad = 'x '.repeat(1100);
  assert.deepEqual(red(`${pad}error: late`), [], 'past 2000 characters nothing is read');
  assert.deepEqual(red(`${'x '.repeat(200)}error: there`), ['error:']);
  assert.equal(F.errorStart(`${'x '.repeat(200)}error: there`), -1, 'an error past 300 characters starts nowhere');
  assert.equal(F.errorStart(`${'x '.repeat(75)}error: there`), 150);
  assert.equal(F.errorStart('ls: cannot access missing: No such file or directory'), 27);
  assert.equal(F.errorStart('test_x.py::test_a PASSED'), -1);
});

/* ---------- PowerShell's error records ---------- */

const GET_ITEM = [
  'Get-Item : Cannot find path \'C:\\missing\' because it does not exist.',
  'At line:1 char:1',
  '+ Get-Item C:\\missing',
  '+ ~~~~~~~~~~~~~~~~~~~',
  '    + CategoryInfo          : ObjectNotFound: (C:\\missing:String) [Get-Item], ItemNotFoundException',
  '    + FullyQualifiedErrorId : PathNotFound,Microsoft.PowerShell.Commands.GetItemCommand',
];
const COPY_ITEM = [
  'Copy-Item : Could not find a part of the path \'C:\\build\\output\\release\\packages\\nested\\folder\\that\\does\\not\\exist\\yet\\',
  'notes.txt\'.',
  'At line:1 char:1',
  '+ Copy-Item notes.txt C:\\build\\output\\release\\packages\\nested\\ ...',
  '+ ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
  '    + CategoryInfo          : NotSpecified: (:) [Copy-Item], DirectoryNotFoundException',
  '    + FullyQualifiedErrorId : System.IO.DirectoryNotFoundException,Microsoft.PowerShell.Commands.CopyItemCommand',
];

test('a PowerShell record\'s message is in the error ink, from after its command\'s name to its first sentence\'s end', () => {
  assert.deepEqual(F.records(GET_ITEM), [{ start: 2, end: 6 }], 'the record runs from its "+ " lines to its error id');
  const m = F.powerShellMessages(GET_ITEM);
  assert.deepEqual([...m.values()], [{ at: 11, length: 56 }]);
  assert.deepEqual(red(GET_ITEM[0], m), ['Cannot find path \'C:\\missing\' because it does not exist.']);
  for (const line of GET_ITEM.slice(1)) assert.deepEqual(red(line, m), [], line);
  /* A message wrapped at the console's width goes on to the next line, up to its sentence's end. */
  const w = F.powerShellMessages(COPY_ITEM);
  assert.deepEqual(red(COPY_ITEM[0], w), [COPY_ITEM[0].slice('Copy-Item : '.length)]);
  assert.deepEqual(red(COPY_ITEM[1], w), ['notes.txt\'.']);
  assert.equal(F.errorStart(COPY_ITEM[0], w), 12);
  /* A record with no line naming its command has its message from the line's start; lines with no record have none. */
  const bare = ['Something broke. Then more.', ...GET_ITEM.slice(1)];
  assert.deepEqual(red(bare[0], F.powerShellMessages(bare)), ['Something broke.']);
  assert.equal(F.powerShellMessages(['a', 'b']).size, 0);
  assert.deepEqual(F.records(GET_ITEM.slice(2)), [], 'a record on the first line is none');
});

/* ---------- how many rows a line is held to ---------- */

test('an output with its exit code over 250 characters or 3 lines opens in an editor, so that its lines are held', () => {
  assert.equal(F.opens('Exit code 2\nls: cannot access missing: No such file or directory'), false);
  assert.equal(F.opens('Exit code 1\na\nb'), false);
  assert.equal(F.opens('Exit code 1\na\nb\nc'), true);
  assert.equal(F.opens(`Exit code 1\n${'x'.repeat(238)}`), false, '250 characters');
  assert.equal(F.opens(`Exit code 1\n${'x'.repeat(239)}`), true, '251 characters');
  assert.equal(F.opens('Exit code 1\na\nb\n\n\n'), false, 'the lines it ends with do not count');
});

test('a row holds as many characters as the box\'s width less four, none past a hundred', () => {
  assert.ok(Math.abs(F.columnsOf(668, 11.05) - 96.75) < 0.01);
  assert.equal(F.columnsOf(800, 11.05), Infinity, 'a wide box');
  assert.equal(F.columnsOf(40, 11.05), 10, 'ten at least');
  assert.equal(F.columnsOf(0, 11.05), Infinity, 'a box not laid out');
});

test('a held line has six rows first, four next, four with an error, two else, eight when its error starts past a row', () => {
  const cols = 96.75;
  const lines = ['step one', 'step two', 'step three', 'step four', 'error: stopped', 'plain', `${'x '.repeat(75)}error: there`];
  assert.deepEqual(lines.map((l, i) => F.rowsOf(i, l, cols, null)), [6, 4, 4, 2, 4, 2, 8]);
  assert.equal(F.rowsOf(0, `${'x '.repeat(75)}error: there`, cols, null), 8, 'past the first row, even the first line');
  assert.equal(F.rowsOf(3, `${'x '.repeat(75)}error: there`, Infinity, null), 4, 'a wide box holds no error past its first row');
  assert.equal(F.rowsOf(1, `${'x '.repeat(40)}error: there`, cols, null), 4);
  assert.deepEqual(F.ROWS, { first: 6, near: 4, error: 4, other: 2, far: 8 });
});

test('a line is set in by its leading spaces and two characters more, ten at most, two with a tab', () => {
  assert.equal(F.hang('plain'), 2);
  assert.equal(F.hang('    four'), 6);
  assert.equal(F.hang(`${' '.repeat(12)}deep`), 10);
  assert.equal(F.hang('  \tx'), 2);
});

test('the box draws a failed shell call whose row says its exit code, and a PowerShell call\'s output with it', () => {
  assert.equal(F.takes('Bash', true, 'ls: x'), true);
  assert.equal(F.takes('Bash', false, 'Exit code 1\nx'), false, 'a shell row draws only what it took the exit code from');
  assert.equal(F.takes('PowerShell', false, 'Exit code 1\nGet-Item : x'), true);
  assert.equal(F.takes('PowerShell', false, 'The user refused this call.'), false);
  assert.equal(F.takes('Read', false, 'Exit code 1\nx'), false);
  assert.deepEqual(F.shape('Exit code 1\na\n  b\n \n'), { exit: 'Exit code 1', lines: ['a', '  b'] });
  assert.deepEqual(F.shape('\na\nb'), { exit: '', lines: ['a', 'b'] });
});

/* ---------- the box ---------- */

/* A stand-in for the few parts of the DOM the box uses, with a ResizeObserver a test fires itself and the computed
   styles a test sets. */
function fakeBox() {
  const observers = [];
  class RO {
    constructor(cb) { this.cb = cb; this.on = new Set(); observers.push(this); }
    observe(t) { this.on.add(t); }
    unobserve(t) { this.on.delete(t); }
  }
  const classList = (o) => ({
    add: (...cs) => { const s = new Set(o.className.split(' ').filter(Boolean)); cs.forEach((c) => s.add(c)); o.className = [...s].join(' '); },
    remove: (...cs) => { o.className = o.className.split(' ').filter((x) => x && !cs.includes(x)).join(' '); },
    toggle: (c, on) => { const has = o.className.split(' ').includes(c); const want = on === undefined ? !has : !!on; if (want) o.classList.add(c); else o.classList.remove(c); return want; },
    contains: (c) => o.className.split(' ').includes(c),
  });
  const win = { ResizeObserver: RO, getComputedStyle: (o) => o.cs };
  const doc = { defaultView: win };
  const make = (tag) => {
    const o = { tagName: tag.toUpperCase(), className: '', props: {}, dataset: {}, kids: [], scrollWidth: 100, clientWidth: 100, scrollHeight: 20, clientHeight: 20,
      cs: { webkitLineClamp: 'none', lineHeight: '16.575px' } };
    o.classList = classList(o);
    o.style = { setProperty: (k, v) => { o.props[k] = String(v); }, getPropertyValue: (k) => o.props[k] || '', removeProperty: (k) => { delete o.props[k]; } };
    o.append = (...k) => { o.kids.push(...k); };
    Object.defineProperty(o, 'textContent', { configurable: true, get: () => (o.text !== undefined ? o.text : o.kids.map((k) => k.textContent).join('')), set: (t) => { o.text = t; o.kids = []; } });
    return o;
  };
  doc.createElement = make;
  doc.createTextNode = (t) => ({ textContent: t });
  const pre = make('pre');
  pre.ownerDocument = doc;
  pre.children = [];
  pre.cs = { paddingLeft: '4px', paddingRight: '4px', fontSize: '11.05px' };
  pre.clientWidth = 676;
  pre.replaceChildren = (...kids) => { pre.children = kids; };
  Object.defineProperty(pre, 'textContent', { get: () => pre.children.map((k) => k.textContent).join('') });
  const entry = { outPre: pre, outBox: make('div'), outMore: make('button'), outOpen: make('button') };
  entry.outMore.hidden = true;
  entry.outOpen.hidden = true;
  const fire = () => { for (const o of observers) o.cb([...o.on].map((target) => ({ target }))); };
  return { entry, pre, observers, fire };
}

const ROWS_OUT = ['step one', 'step two', 'step three', 'step four', 'error: the build stopped'].join('\n');

test('the box draws a block per line with its errors in spans of their own, its words whole between line breaks', () => {
  const { entry, pre } = fakeBox();
  entry.outShown = 'what was there';
  F.paint(entry, { text: `${ROWS_OUT}\n`, all: ROWS_OUT, folded: false, whole: false, opens: true });
  assert.deepEqual(pre.children.map((s) => s.className), ['out-line out-fail out-first', 'out-line out-fail out-near', 'out-line out-fail out-near',
    'out-line out-fail', 'out-line out-fail out-erring']);
  assert.equal(pre.textContent, ROWS_OUT, 'the box holds the output as it was, for a copy and a search');
  const err = pre.children[4].kids[0];
  assert.equal(err.className, 'out-error');
  assert.equal(err.textContent, 'error: the build stopped');
  assert.equal(pre.children[4].dataset.errAt, '0', 'where its error starts, for the rows it is held to');
  assert.equal(pre.children[0].dataset.errAt, undefined);
  assert.ok(entry.outBox.classList.contains('out-failed'));
  assert.ok(entry.outBox.classList.contains('out-held'), 'an output that opens in an editor holds its lines');
  assert.equal(entry.outShown, null, 'a later write of the text as one run is not skipped');
  /* A line set in by spaces, an error inside a line. */
  F.paint(entry, { text: 'one\n    two\nls: x: No such file or directory', all: '', folded: false, whole: false, opens: false });
  assert.equal(pre.children[1].props['--hang'], '6ch');
  assert.deepEqual(pre.children[2].kids.map((k) => [k.className || '', k.textContent]), [['', 'ls: x: '], ['out-error', 'No such file or directory']]);
  assert.ok(!entry.outBox.classList.contains('out-held'), 'a short output holds none of its lines');
  F.clear(entry);
  assert.ok(!entry.outBox.classList.contains('out-failed'), 'cleared, the box is its text as one run again');
  assert.equal(entry.outFailed, null);
});

test('a long path may break after its separators, and the spaces a line starts with stay with its first word', () => {
  const { entry, pre } = fakeBox();
  const path = 'fatal: could not copy \'C:\\build\\output\\release\\packages\\nested\\notes.txt\'.';
  F.paint(entry, { text: `${path}\n      Microsoft.PowerShell.Commands.CopyItemCommand\nshort words only`, all: '', folded: false, whole: false, opens: false });
  const [line, lead, plain] = pre.children;
  const red = line.kids.find((k) => k.className === 'out-error');
  assert.deepEqual(red.kids.filter((k) => k.tagName === 'WBR').length, 6, 'a break after C:\\ and after each folder');
  assert.equal(red.textContent, path, 'the breaks add no text');
  assert.equal(red.kids[0].textContent, 'fatal: could not copy \'C:\\');
  assert.equal(lead.kids[0].className, 'out-word');
  assert.equal(lead.kids[0].textContent, '      M', 'the six spaces and the first character together');
  assert.equal(lead.textContent, '      Microsoft.PowerShell.Commands.CopyItemCommand\n');
  assert.ok(plain.kids.every((k) => k.tagName !== 'WBR' && k.className !== 'out-word'), 'a line with no long run has neither');
  assert.equal(pre.textContent, `${path}\n      Microsoft.PowerShell.Commands.CopyItemCommand\nshort words only`);
});

test('a PowerShell call\'s exit code is the box\'s first line, not one of its lines, and its record\'s message is red', () => {
  const { entry, pre } = fakeBox();
  const text = `Exit code 1\n${GET_ITEM.join('\n')}\n `;
  F.paint(entry, { text, all: text, folded: false, whole: false, opens: true });
  assert.equal(pre.children[0].className, 'out-exit');
  assert.equal(pre.children[0].textContent, 'Exit code 1\n');
  assert.equal(pre.children[1].className, 'out-line out-fail out-first out-erring');
  assert.deepEqual(pre.children[1].kids.map((k) => k.textContent), ['Get-Item : ', 'Cannot find path \'C:\\missing\' because it does not exist.', '\n']);
  assert.equal(pre.children.length, 1 + GET_ITEM.length);
});

test('a held line whose error starts past the first row is held to eight rows, as the box\'s width says', () => {
  const { entry, pre, fire } = fakeBox();
  const far = `${'x '.repeat(75)}error: there`;
  F.paint(entry, { text: `running\n${far}`, all: '', folded: false, whole: false, opens: true });
  fire();
  assert.equal(pre.children[1].props['--out-rows'], '8', '150 characters in, past a row of 96');
  pre.clientWidth = 1200;
  fire();
  assert.equal(pre.children[1].props['--out-rows'], undefined, 'a wide box has no error past its first row');
  pre.clientWidth = 676;
  /* Folded, the lines are held and measured, the foot is the page's. */
  entry.outMore.hidden = false;
  entry.outMore.textContent = '7 more lines';
  F.paint(entry, { text: `a\n${far}`, all: '', folded: true, whole: false, opens: true });
  fire();
  assert.equal(pre.children[1].props['--out-rows'], '8');
  assert.equal(entry.outMore.textContent, '7 more lines');
  /* Whole, nothing is held nor watched. */
  F.paint(entry, { text: `b\n${far}`, all: '', folded: false, whole: true, opens: true });
  assert.ok(!entry.outBox.classList.contains('out-held'));
  fire();
  assert.equal(pre.children[1].props['--out-rows'], undefined);
});

test('one row more for every line when only one would be unseen, else Show more and Open in editor', () => {
  const { entry, pre, fire, observers } = fakeBox();
  F.paint(entry, { text: ROWS_OUT, all: '', folded: false, whole: false, opens: true });
  assert.ok(observers[0].on.has(pre), 'the box is watched');
  const hold = (i, clamp, rows) => { const s = pre.children[i]; s.cs = { webkitLineClamp: String(clamp), lineHeight: '16.575px' }; s.scrollHeight = rows * 16.575; s.clientHeight = Math.min(rows, clamp) * 16.575; };
  [6, 4, 4, 2, 4].forEach((c, i) => hold(i, c, 1));
  fire();
  assert.equal(entry.outMore.hidden, true, 'nothing held short');
  assert.ok(!pre.classList.contains('out-spare'));
  hold(3, 2, 3);
  fire();
  assert.ok(pre.classList.contains('out-spare'), 'one row unseen: a row more');
  assert.equal(entry.outMore.hidden, true, 'and no Show more');
  /* With the row more, that line has all its rows. */
  hold(3, 3, 3);
  fire();
  assert.ok(pre.classList.contains('out-spare'), 'it stays');
  hold(3, 3, 7);
  fire();
  assert.ok(!pre.classList.contains('out-spare'), 'more rows unseen: no row more');
  hold(3, 2, 7);
  fire();
  assert.equal(entry.outMore.hidden, false);
  assert.equal(entry.outMore.textContent, F.SHOW_MORE);
  assert.equal(entry.outOpen.hidden, false, 'with Open in editor beside it');
  F.clear(entry);
  assert.ok(!observers[0].on.has(pre), 'a cleared box is not watched');
});

/* ---------- the style sheet ---------- */

test('every line wraps set in, its errors in the error ink, a held one to its rows, the box as tall as its lines', () => {
  const rules = rulesOf(CSS);
  assert.deepEqual(of(rules, `${P}.out-failed pre`), { 'max-height': 'none' });
  assert.deepEqual(of(rules, `${P}.out-failed .out-fail`), { display: 'block', 'white-space': 'pre-wrap', 'overflow-wrap': 'anywhere',
    'text-indent': 'max(var(--hang, 2ch), 2ch) hanging' });
  assert.deepEqual(of(rules, `${P}.out-failed .out-error`), { color: 'var(--cc-error-text)' });
  assert.deepEqual(of(rules, `${P}.out-failed .out-exit`), { display: 'block', color: 'var(--cc-quiet)' });
  assert.deepEqual(of(rules, `${P}.out-failed .out-word`), { 'white-space': 'pre' });
  const clamp = (n) => ({ '-webkit-line-clamp': `calc(var(--out-rows, ${n}) + var(--out-spare, 0))`, 'line-clamp': `calc(var(--out-rows, ${n}) + var(--out-spare, 0))` });
  assert.deepEqual(of(rules, `${P}.out-held .out-fail`), { display: '-webkit-box', '-webkit-box-orient': 'vertical', ...clamp(2), overflow: 'hidden' });
  assert.deepEqual(of(rules, `${P}.out-held .out-fail.out-erring`), clamp(4));
  assert.deepEqual(of(rules, `${P}.out-held .out-fail.out-near`), clamp(4));
  assert.deepEqual(of(rules, `${P}.out-held .out-fail.out-first`), clamp(6));
  assert.deepEqual(of(rules, `${P}.out-held pre.out-spare`), { '--out-spare': '1' });
  assert.deepEqual(of(rules, 'body.vscode-high-contrast[data-look="panel"] .tool.cc-shell:has(> .tool-head > .exit-code:not([hidden]))'),
    { '--cc-well-border': 'var(--cc-error-text)' }, 'in a high contrast theme a failed command\'s box has the error ink for its edge');
  /* The edge claude-row-look.css draws a shell call's box with, in a high contrast theme the contrast border, and its
     line over the output in a colour of its own. */
  const row = rulesOf(fs.readFileSync(path.join(ROOT, 'media', 'claude-row-look.css'), 'utf8'));
  assert.equal(of(row, 'body[data-agent] .tool.cc-shell > .tool-body').border, '1px solid var(--cc-well-border)');
  assert.equal(of(row, 'body[data-look="panel"].vscode-high-contrast')['--cc-well-border'], 'var(--vscode-contrastBorder)');
  assert.equal(of(row, 'body[data-agent] .tool.cc-shell .tool-row + .tool-row')['border-top-color'], 'var(--cc-box-divider)');
  assert.ok(rules.every((r) => /^body(?:\.vscode-high-contrast)?\[data-look="panel"\]/.test(r.selector)), 'a Codex page keeps its own box');
  /* The row's exit code is that span in its head (chat.js), hidden while it has none. */
  assert.match(PAGE, /entry\.exit = el\('span', 'exit-code'\);/);
  assert.match(PAGE, /entry\.exit\.hidden = shown == null;/);
  /* The error ink is the panel's, worked out in claude-error-ink.css for these pages. */
  const ink = fs.readFileSync(path.join(ROOT, 'media', 'claude-error-ink.css'), 'utf8');
  assert.match(ink, /body\[data-look="panel"\] \{\s*--cc-error:[^}]*--cc-error-text:/);
});

/* ---------- the page ---------- */

test('the page draws a failed command\'s output so on a Claude Code or OpenCode page, a PowerShell call\'s too, not on Codex\'s', () => {
  const m = PAGE.match(/function showOutput\(entry, result\) \{[\s\S]*?\n {2}\}\n/);
  assert.ok(m, 'showOutput is found');
  const body = m[0];
  assert.match(body, /const failedOf = hook\('failedOut'\);\n\s*const FO = failedOf \? failedOf\(it, ended, shell, entry, result\) : null;/);
  assert.match(PAGE, /function failedOut\(it, ended, shell, entry, result\) \{\n\s*return it\.state === 'error' && !ended && window\.ClaudeFailedOut\s*&& window\.ClaudeFailedOut\.takes\(it\.name, shell && \(entry\.exitAtEnd \|\| entry\.exitKept\), result\) \? window\.ClaudeFailedOut : null;/);
  assert.match(body, /if \(!FO && window\.ClaudeFailedOut\) window\.ClaudeFailedOut\.clear\(entry\);/, 'any other box is cleared of its lines');
  assert.match(body, /if \(!FO\) setText\(entry, 'outShown', entry\.outPre, fold \? fold\.head : result\);/, 'and gets its text as one run');
  const paint = "if (FO) FO.paint(entry, { text: fold ? fold.head : result, all: result, folded: !!fold, whole: !!entry.outAll, opens: FO.opens(it.result) });";
  assert.ok(body.includes(paint), 'painted with what it shows, the whole output, its fold and whether it opens in an editor');
  assert.ok(body.indexOf(paint) > body.indexOf("entry.outMore.title = 'Show the whole output';"), 'after the page has set its foot');
  /* The exit code a shell row says at its end is taken out of its output before (P.exitLess). */
  assert.ok(body.indexOf('if (entry.exitAtEnd) result = P.exitLess(it.name, result);') < body.indexOf('const FO ='));
});

test('the page loads the failed lines\' style after chat.css and their script before chat.js', () => {
  assert.ok(at('claude-failed-out.css') > at('chat.css'));
  assert.ok(at('claude-failed-out.js') >= 0 && at('claude-failed-out.js') < at('chat.js'));
});
