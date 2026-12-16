// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The unchanged lines an edit's or a write's row shows around its change on a Claude Code or an OpenCode page, as the
 * Claude Code panel's new look keeps them (media/claude-row-context.js rowContext, its wiring in media/chat.js, and the
 * stretches media/claude-card-diff.js changePainter colours one by one): one line next to each change on each side, none
 * that holds only spaces, the lines between two changes or two hunks drawn as a count of them where more than one is left
 * out, and nothing changed for a Codex page, the request card or a change with no line added or removed.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RX = require('../../media/claude-row-context.js');
const RC = require('../../media/claude-request-card.js');
const CD = require('../../media/claude-card-diff.js');
const vm = require('../../src/ui/view-model');
const { patchOf } = require('../../../src/engines/claude/edit-patch');
const { at } = require('./page-order');
const { fakeEl, el, findAll } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const HLJS = path.join(ROOT, '..', 'node_modules', '@highlightjs', 'cdn-assets', 'highlight.min.js');
const hl = fs.existsSync(HLJS) ? require(HLJS) : null;
const NO_HL = !hl && 'no highlight.js here';

/* Rows written short: 'n:text' an unchanged line numbered n on both sides, '-n:text' removed, '+n:text' added, '~n' n
   lines left out, '@' a break between hunks; without a number, a row with none. */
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
/* The rows again in that short form. */
const short = (list) => list.map((r) => (r.k === '~' ? `~${r.count}` : r.k === '@' ? '@' : `${r.k === ' ' ? '' : r.k}${r.k === '-' ? (r.o || '') : (r.n || '')}:${r.t}`));
const edit = (list, extra = {}) => ({ kind: 'edit', path: '/w/a.js', rows: list, added: list.filter((r) => r.k === '+').length, removed: list.filter((r) => r.k === '-').length, more: 0, ...extra });
const thin = (...list) => short(RX.rowContext(edit(rows(...list))).rows);

test('one unchanged line is kept on each side of a change, as the panel keeps them, the same as on the request card', () => {
  const list = rows('1:a', '2:b', '-3:c', '+3:C', '4:d', '5:e', '6:f', '7:g', '-8:h', '9:i', '10:j');
  /* The row's kept lines also carry the line above them (claude-row-above.test.js). */
  const without = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'above'));
  assert.deepEqual(RX.rowContext(edit(list)).rows.map(without), RC.cardRows(list), "a change of one hunk is thinned as the card's");
  assert.deepEqual(thin('1:a', '2:b', '3:c', '-4:d', '+4:D', '5:e', '6:f', '7:g'), ['3:c', '-4:d', '+4:D', '5:e'],
    'of the three lines Claude Code gives around the change, the one next to it on each side');
  assert.deepEqual(thin('-1:a', '+1:A', '2:b', '3:c'), ['-1:a', '+1:A', '2:b'], 'a change on the first line has nothing above it');
  assert.deepEqual(thin('1:a', '2:b', '-3:c'), ['2:b', '-3:c'], 'nor below it one on the last line');
  assert.deepEqual(thin('+1:a', '+2:b'), ['+1:a', '+2:b'], 'a new file\'s lines are all kept');
});

test('an unchanged line that holds only spaces is not kept next to a change', () => {
  assert.deepEqual(thin('1:a', '2:  ', '-3:c', '+3:C', '4:', '5:e'), ['-3:c', '+3:C'], 'a blank line above and below is left out, and with it the lines past it');
  assert.deepEqual(thin('1:a', '2:\t', '-3:c', '+3:C', '4:d'), ['-3:c', '+3:C', '4:d']);
});

test('between two changes, more than one line left out is drawn as a count of them; one or none, the lines whole', () => {
  assert.deepEqual(thin('-1:a', '+1:A', '2:b', '3:c', '4:d', '5:e', '6:f', '-7:g', '+7:G'), ['-1:a', '+1:A', '2:b', '~3', '6:f', '-7:g', '+7:G'],
    'five lines between: the first and the last kept, three counted');
  assert.deepEqual(thin('-1:a', '+1:A', '2:b', '3:c', '4:d', '-5:e', '+5:E'), ['-1:a', '+1:A', '2:b', '3:c', '4:d', '-5:e', '+5:E'],
    'three lines between would leave out only one: all three are drawn');
  assert.deepEqual(thin('-1:a', '+1:A', '2:b', '-3:c'), ['-1:a', '+1:A', '2:b', '-3:c'], 'one line between is drawn');
  assert.deepEqual(thin('-1:a', '+1:A', '2:', '3:c', '4:d', '5:e', '-6:f'), ['-1:a', '+1:A', '~3', '5:e', '-6:f'],
    'a blank line after the first change is counted with those left out, not kept');
  assert.deepEqual(thin('-1:a', '+1:A', '2:', '3:', '-4:d'), ['-1:a', '+1:A', '~2', '-4:d'],
    'two blank lines between: neither is kept, so both are counted');
});

test('the lines already left out between two changes are counted with the run they are in', () => {
  /* As src/ui/view-model.js gives a request's whole file: three lines on each side and a count between them. */
  assert.deepEqual(thin('3:c', '-4:d', '+4:D', '5:e', '6:f', '7:g', '~10', '18:r', '19:s', '20:t', '-21:u', '+21:U', '22:v'),
    ['3:c', '-4:d', '+4:D', '5:e', '~14', '20:t', '-21:u', '+21:U', '22:v']);
  assert.deepEqual(thin('-1:a', '~1', '-3:c'), ['-1:a', '~1', '-3:c'], 'one line left out stays a count of one');
});

test('the break between two hunks numbered as in the file is the lines between them, from their numbers', () => {
  assert.deepEqual(thin('1:a', '2:b', '3:c', '-4:d', '+4:D', '5:e', '6:f', '7:g', '@', '17:q', '18:r', '19:s', '-20:t', '+20:T', '21:u', '22:v', '23:w'),
    ['3:c', '-4:d', '+4:D', '5:e', '~13', '19:s', '-20:t', '+20:T', '21:u'], 'nine lines between the hunks, and two of each hunk\'s own');
  assert.deepEqual(short(RX.rowContext(edit(rows('-1:a', '+1:A', '2:b', '@', '3:c', '-4:d'))).rows), ['-1:a', '+1:A', '2:b', '3:c', '-4:d'],
    'two hunks that meet are joined');
  assert.deepEqual(thin('-1:a', '+1:A', '@', '3:c', '-4:d'), ['-1:a', '+1:A', '~1', '3:c', '-4:d'], 'one line between them is counted');
  /* A hunk that ends with lines removed: the line after it, in the file as it is after the change, is the one after its
     last numbered there. */
  const gone = [{ k: ' ', t: 'a', o: 1, n: 1 }, { k: '-', t: 'b', o: 2 }, { k: '-', t: 'c', o: 3 }, { k: '@', t: '' }, { k: ' ', t: 'z', o: 10, n: 8 }, { k: '+', t: 'Z', n: 9 }];
  assert.deepEqual(RX.rowContext(edit(gone)).rows.map((r) => (r.k === '~' ? r.count : r.t)), ['a', 'b', 'c', 6, 'z', 'Z']);
});

test('a break with no numbers around it and a row naming a file stay, the lines on each side of them a change\'s first and last', () => {
  /* The edits of a multi-edit, each the change of its own strings. */
  assert.deepEqual(thin(':a', ':b', '-:c', '+:C', ':d', ':e', '@', ':f', ':g', '-:h', '+:H', ':i'), [':b', '-:c', '+:C', ':d', '@', ':g', '-:h', '+:H', ':i']);
  const patch = { kind: 'patch', path: 'a.js', more: 0, added: 1, removed: 1,
    rows: [{ k: 'f', t: 'Update a.js' }, { k: '@', t: '@@ one' }, { k: ' ', t: 'a' }, { k: ' ', t: 'b' }, { k: '-', t: 'c' }, { k: '+', t: 'C' }, { k: ' ', t: 'd' }, { k: ' ', t: 'e' }, { k: 'f', t: 'Update b.js' }, { k: ' ', t: 'x' }, { k: '+', t: 'y' }] };
  assert.deepEqual(RX.rowContext(patch).rows.map((r) => `${r.k}${r.t}`), ['fUpdate a.js', '@@@ one', ' b', '-c', '+C', ' d', 'fUpdate b.js', ' x', '+y']);
});

test('a change with no line added or removed, and what is not a change, are given back as they are; the same change gives the same rows', () => {
  const same = edit(rows('1:a', '2:b', '3:c'));
  assert.equal(RX.rowContext(same), same);
  assert.equal(RX.rowContext(null), null);
  assert.equal(RX.rowContext(undefined), undefined);
  const c = edit(rows('1:a', '2:b', '-3:c', '4:d', '5:e'), { path: '/w/b.js' });
  const t = RX.rowContext(c);
  assert.equal(RX.rowContext(c), t, 'asked again, the same object, so that the row is not drawn again');
  assert.notEqual(t, c);
  assert.deepEqual([t.kind, t.path, t.added, t.removed, t.more], ['edit', '/w/b.js', 0, 1, 0], 'the counts and the rest of the change are its own');
  assert.equal(c.rows.length, 5, 'the change itself is left as it was');
});

test("an Edit's result, as Claude Code numbers it with three lines around each change, shows one line on each side", () => {
  /* Claude Code's account of an Edit of line 3 of a five-line file, and of lines 2 and 12 of a longer one. */
  const one = patchOf('Edit', { filePath: '/w/config.js', structuredPatch: [{ oldStart: 1, oldLines: 5, newStart: 1, newLines: 5,
    lines: [' // config', ' const NAME = "tool";', '-const VERSION = "0.4.0";', '+const VERSION = "0.5.0";', ' const DEBUG = false;', ' module.exports = { NAME, VERSION, DEBUG };'] }] });
  const two = patchOf('Edit', { filePath: '/w/list.js', structuredPatch: [
    { oldStart: 1, oldLines: 5, newStart: 1, newLines: 5, lines: [' a', '-b', '+B', ' c', ' d', ' e'] },
    { oldStart: 9, oldLines: 7, newStart: 9, newLines: 7, lines: [' i', ' j', ' k', '-l', '+L', ' m', ' n', ' o'] }] });
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  const events = [
    { type: 'turnStart', turnId: 't1' },
    { type: 'toolCall', id: 'e1', name: 'Edit', input: { file_path: '/w/config.js', old_string: 'const VERSION = "0.4.0";', new_string: 'const VERSION = "0.5.0";' } },
    { type: 'toolResult', id: 'e1', content: 'updated', isError: false, display: { patch: one } },
    { type: 'toolCall', id: 'e2', name: 'Edit', input: { file_path: '/w/list.js', old_string: 'b', new_string: 'B' } },
    { type: 'toolResult', id: 'e2', content: 'updated', isError: false, display: { patch: two } },
  ];
  for (const ev of events) s = vm.reduce(s, ev, 1000);
  const [a, b] = s.items.filter((it) => it.kind === 'tool').map((it) => RX.rowContext(it.change));
  assert.deepEqual(short(a.rows), ['2:const NAME = "tool";', '-3:const VERSION = "0.4.0";', '+3:const VERSION = "0.5.0";', '4:const DEBUG = false;'],
    'lines 2 to 4, as the panel draws this edit, not the whole file');
  assert.deepEqual(short(b.rows), ['1:a', '-2:b', '+2:B', '3:c', '~7', '11:k', '-12:l', '+12:L', '13:m']);
  assert.deepEqual([a.added, a.removed, b.added, b.removed], [1, 1, 2, 2], 'the counts are those of the whole change');
});

test("a call's row draws the thinned change: the kept lines and a row saying how many unchanged lines are left out", () => {
  const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
  const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
  const drawFrom = PAGE.indexOf('  function diffCell(');
  const drawTo = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function drawChange(')) + 4;
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom && drawFrom > 0 && drawTo > drawFrom, 'the page has its folders and drawChange');
  const document = { body: { dataset: { cwd: '/w' } } };
  const drawChange = new Function('document', 'el', `${PAGE.slice(cwdFrom, cwdTo)}\n${PAGE.slice(drawFrom, drawTo)}\nreturn drawChange;`)(document, el);
  const box = el('div', 'tool-diff');
  drawChange(box, RX.rowContext(edit(rows('1:a', '2:b', '-3:c', '+3:C', '4:d', '5:e', '6:f', '7:g', '-8:h', '+8:H', '9:i', '10:j'))));
  const drawn = findAll(box, /\bdiff-row\b/).map((r) => (r.className.includes('d-gap') ? r.textContent : (r.children.find((c) => c.className === 'diff-text') || {}).textContent));
  assert.deepEqual(drawn, ['b', 'c', 'C', 'd', '2 unchanged lines', 'g', 'h', 'H', 'i']);
  const once = el('div', 'tool-diff');
  drawChange(once, RX.rowContext(edit(rows('-1:a', '~1', '-3:c'))));
  assert.deepEqual(findAll(once, /\bd-gap\b/).map((r) => r.textContent), ['1 unchanged line']);
});

test('each stretch between unchanged lines left out is coloured by itself, as the panel colours each stretch of a diff', { skip: NO_HL }, () => {
  const doc = { createElement: (tag) => fakeEl(tag), createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; } };
  const change = RX.rowContext(edit(rows('1:/* note', '-2:x', '+2:y', '3:a', '4:b', '5:c', '6:const LIMIT = 10;', '-7:z')));
  assert.deepEqual(short(change.rows), ['1:/* note', '-2:x', '+2:y', '3:a', '~2', '6:const LIMIT = 10;', '-7:z']);
  const paint = CD.changePainter(hl, change, doc)(change.rows);
  const span = fakeEl('span');
  span._text = change.rows[5].t;
  paint(5, span);
  const kinds = findAll(span, /^cc-code-/).map((s) => [s.className.replace(/^cc-code-/, ''), s.textContent]);
  assert.ok(kinds.some(([k, t]) => k === 'declaration' && t === 'const'), 'past the count, the comment the first stretch opened does not run on');
  assert.ok(!kinds.some(([k]) => k === 'comment'));
});

test('the page thins the change of a call\'s row on a Claude Code or OpenCode page, and loads the file before chat.js', () => {
  assert.match(PAGE, /const RX = AGENT !== 'Codex' && window\.ClaudeRowContext \? window\.ClaudeRowContext : null;/);
  assert.match(PAGE, /const change = RX \? RX\.rowContext\(item\.change \|\| null\) : item\.change \|\| null;/, 'the row takes the thinned change');
  assert.equal((PAGE.match(/RX\.rowContext\(/g) || []).length, 1, 'and nothing else: the request card keeps its own lines');
  assert.ok(at('claude-request-card.js') > 0 && at('claude-request-card.js') < at('claude-row-context.js') && at('claude-row-context.js') < at('chat.js'),
    'after the request card, whose rule it takes, and before chat.js');
});

test("the row's count of unchanged lines is drawn as the panel's: quiet words between two hairlines, in the chat's font", () => {
  const css = fs.readFileSync(path.join(ROOT, 'media', 'claude-row-context.css'), 'utf8');
  /* The body of the rule whose whole selector is `sel`. */
  const rule = (sel) => { const m = new RegExp(`(?:^|\\}|\\*/)\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css); return m ? m[1] : ''; };
  const gap = rule('.tool-diff.cc-row .diff-row.d-gap');
  for (const d of ['display: flex;', 'align-items: center;', 'gap: 8px;', 'padding: 0 10px;', 'color: var(--cc-quiet);', 'font-style: normal;', 'white-space: nowrap;',
    'font-family: var(--vscode-chat-font-family, var(--vscode-font-family));', 'font-size: calc(var(--vscode-chat-font-size, 13px) * .85);']) assert.ok(gap.includes(d), d);
  const lines = rule('.tool-diff.cc-row .diff-row.d-gap::before,\n.tool-diff.cc-row .diff-row.d-gap::after');
  for (const d of ['content: "";', 'flex: 0 1 12px;', 'border-top: 1px solid var(--at-hairline);']) assert.ok(lines.includes(d), d);
  assert.ok(rule('.tool-diff.cc-row .diff-row.d-gap::after').includes('flex: 1;'), 'the hairline after the words runs to the end of the row');
  assert.ok(!/perm-diff|cc-card/.test(css), "the request card's count is left as it is");
  assert.ok(at('chat.css') >= 0 && at('chat.css') < at('claude-row-context.css'), 'after chat.css, whose rules for the row it replaces');
});

test("a Claude Code Edit's row keeps the change of its own strings while its request waits and after a declined call, as the panel's row does; its result numbers it", () => {
  const BEFORE = '[project]\nname = "expense-tracker"\nversion = "0.4.0"\nrequires-python = ">=3.9"\n';
  const AFTER = BEFORE.replace('0.4.0', '0.5.0');
  const ask = (engine, tool, input, result) => {
    let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
    s = vm.reduce(s, { type: 'turnStart', turnId: 't1' }, 1);
    s = vm.reduce(s, { type: 'toolCall', id: 'c1', name: tool, input }, 2);
    s = vm.reduce(s, { type: 'permission', requestId: 'p1', toolId: 'c1', request: { kind: 'edit', tool, path: '/w/pyproject.toml', diff: { path: '/w/pyproject.toml', before: BEFORE, after: AFTER } } }, 3);
    const asked = { call: s.items.find((it) => it.kind === 'tool'), perm: s.items.find((it) => it.kind === 'permission') };
    if (result) s = vm.reduce(s, { type: 'toolResult', id: 'c1', ...result }, 4);
    return { ...asked, done: s.items.find((it) => it.kind === 'tool') };
  };
  const input = { file_path: '/w/pyproject.toml', old_string: 'version = "0.4.0"', new_string: 'version = "0.5.0"' };
  const waiting = ask('claude', 'Edit', input);
  assert.deepEqual(short(waiting.call.change.rows), ['-:version = "0.4.0"', '+:version = "0.5.0"'], 'its own strings, unnumbered, while the request waits');
  assert.deepEqual(short(waiting.perm.change.rows).slice(0, 3), ['1:[project]', '2:name = "expense-tracker"', '-3:version = "0.4.0"'], "the request keeps the whole file's change for View diff");
  const declined = ask('claude', 'Edit', input, { content: 'The user doesn\'t want to proceed with this tool use.', isError: true, outcome: 'declined' });
  assert.deepEqual(short(declined.done.change.rows), ['-:version = "0.4.0"', '+:version = "0.5.0"'], 'and after the call is declined');
  const patch = patchOf('Edit', { filePath: '/w/pyproject.toml', structuredPatch: [{ oldStart: 1, oldLines: 4, newStart: 1, newLines: 4,
    lines: [' [project]', ' name = "expense-tracker"', '-version = "0.4.0"', '+version = "0.5.0"', ' requires-python = ">=3.9"'] }] });
  const ran = ask('claude', 'Edit', input, { content: 'updated', isError: false, display: { patch } });
  assert.deepEqual(short(RX.rowContext(ran.done.change).rows), ['2:name = "expense-tracker"', '-3:version = "0.4.0"', '+3:version = "0.5.0"', '4:requires-python = ">=3.9"'],
    "once its result gives the lines numbered as in the file, those, one on each side");
  const other = ask('opencode', 'edit', { filePath: '/w/pyproject.toml', oldString: 'version = "0.4.0"', newString: 'version = "0.5.0"' });
  assert.equal(other.call.change, other.perm.change, "another agent's call still shows the whole file's change, numbered");
  const write = ask('claude', 'Write', { file_path: '/w/pyproject.toml', content: AFTER });
  assert.equal(write.call.change, write.perm.change, "and so does a Claude Code Write, which has no strings of its own");
});
