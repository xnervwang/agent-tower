// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page's side of the history list (media/history-list.js): searching, the count line, the label on a waiting or
 * running row, the archived rows under their heading, moving along the rows with the keys, and how the box keeps the
 * page's own keys and clicks.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const L = require('../../media/history-list');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'history-list.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'history-list.css'), 'utf8');
const list = {
  rows: [
    { key: 'a', s: 'codex', title: 'Import bank statements', runs: true },
    { key: 'b', s: 'claude-code', title: 'Budget check', needs: true, wait: 'Needs approval' },
    { key: 'c', s: 'opencode-plus', title: 'Import notes (fork)' },
    { key: 'd', s: 'acme', title: 'Untitled' },
  ],
  sources: [{ id: 'codex', label: 'Codex' }, { id: 'claude-code', label: 'Claude Code' }, { id: 'opencode-plus', label: 'OpenCode' }],
  running: 1, waiting: 1,
};
const keys = (q) => L.shown(list, q).map((r) => r.key);

test('the search keeps the rows whose title and agent hold every word typed, in any case, in their order', () => {
  assert.deepEqual(keys(''), ['a', 'b', 'c', 'd'], 'nothing typed keeps every row');
  assert.deepEqual(keys('   '), ['a', 'b', 'c', 'd']);
  assert.deepEqual(keys('import'), ['a', 'c'], 'a word of the title');
  assert.deepEqual(keys('IMPORT bank'), ['a'], 'every word, in any case');
  assert.deepEqual(keys('claude'), ['b'], 'the agent\'s name');
  assert.deepEqual(keys('code budget'), ['b'], 'the agent and the title together');
  assert.deepEqual(keys('opencode import'), ['c']);
  assert.deepEqual(keys('acme'), ['d'], 'an agent without a name in the list is matched by its id');
  assert.deepEqual(keys('nothing like it'), []);
  assert.deepEqual(L.shown(null, ''), []);
});

test('the search also matches a conversation\'s first message, when its source gives one that differs from the title', () => {
  const named = { rows: [{ key: 'r', s: 'claude-code', title: 'Budget', prompt: 'Check the quarterly budget numbers' }, { key: 's', s: 'codex', title: 'Panel pixel' }],
    archived: [{ key: 'z', s: 'claude-code', title: 'Old', prompt: 'Draft the release notes', archived: true }], sources: [{ id: 'claude-code', label: 'Claude Code' }, { id: 'codex', label: 'Codex' }] };
  assert.deepEqual(L.shown(named, 'quarterly numbers').map((r) => r.key), ['r'], 'words of the first message');
  assert.deepEqual(L.shown(named, 'budget quarterly').map((r) => r.key), ['r'], 'with words of the title');
  assert.deepEqual(L.archivedPart(named, 'release notes').rows.map((r) => r.key), ['z'], 'an archived conversation is found too');
  assert.deepEqual(L.shown(named, 'panel pixel').map((r) => r.key), ['s'], 'a row with no first message is found by its title');
  assert.deepEqual(L.shown({ ...named, self: '' }, 'quarterly', true).map((r) => r.key), [], 'Codex\'s Recent chats matches the titles alone');
  assert.match(PAGE, /'Search sessions by title, first message or agent'/);
});

test('the line under the search says how many run, and how many wait for you when any do', () => {
  assert.equal(L.countWords(list), '1 in progress · 1 needs you');
  assert.equal(L.countWords({ running: 0, waiting: 0 }), '0 in progress');
  assert.equal(L.countWords({ running: 3, waiting: 2 }), '3 in progress · 2 need you');
  assert.equal(L.countWords(null), '0 in progress');
});

test('a row that waits for you says what for once, in the pill where its time goes; one that runs says so, and the others say nothing', () => {
  assert.deepEqual(L.labelOf(list.rows[1]), { text: '', kind: '' }, 'no label beside the pill, which says it already');
  assert.equal(L.needsWords(list.rows[1]), 'Needs approval', 'the pill says what it waits for');
  assert.equal(L.needsWords({ needs: true }), 'Needs input', 'and Needs input when nothing more is known');
  assert.deepEqual(L.labelOf(list.rows[1], false, true), { text: 'Needs approval', kind: 'wait' }, 'the current row, which keeps its time and has no pill, has the label');
  assert.deepEqual(L.labelOf(list.rows[0]), { text: 'Running', kind: 'run' });
  assert.deepEqual(L.labelOf({ runs: true, needs: true, wait: 'Needs input' }), { text: '', kind: '' }, 'waiting comes before running: no Running beside the pill');
  assert.deepEqual(L.labelOf(list.rows[2]), { text: '', kind: '' });
  assert.deepEqual(L.labelOf(null), { text: '', kind: '' });
  assert.match(PAGE, /setText\(r\._p\.needs, L\.needsWords\(row\)\);/, 'the page writes those words in the row\'s pill');
});

test('Down from no row marks the first and Up the last; the mark stops at either end', () => {
  assert.equal(L.step(-1, 1, 4), 0);
  assert.equal(L.step(-1, -1, 4), 3);
  assert.equal(L.step(0, 1, 4), 1);
  assert.equal(L.step(3, 1, 4), 3);
  assert.equal(L.step(0, -1, 4), 0);
  assert.equal(L.step(9, 1, 4), 0, 'a mark past the rows left starts again');
  assert.equal(L.step(0, 1, 0), -1, 'no rows, no mark');
});

test('the box: Esc closes it before the page takes Esc to stop a turn, its keys stay its own, and the history button is not a click outside', () => {
  assert.match(PAGE, /document\.addEventListener\('keydown', \(e\) => \{\n    if \(opened && e\.key === 'Escape' && !e\.isComposing\) \{ e\.preventDefault\(\); e\.stopImmediatePropagation\(\); close\(\); \}\n  \}, true\);/,
    'Esc is taken in the capture phase while the box is open');
  assert.match(PAGE, /box\.addEventListener\('keydown', \(e\) => \{\n(?:[^\n]*\n){3}    if \(!\(edit && edit\.fieldOf\(e\.target\) && edit\.goesOn\([^\n]*\)\)\) e\.stopPropagation\(\);/,
    'a key in the box does not reach the page, but the editing keys in its search field (media/edit-keys.js)');
  assert.match(PAGE, /e\.key === 'Enter'\) \{ e\.preventDefault\(\); pick\(rowsShown\(\)\[at >= 0 \? at : 0\]\); \}/, 'Enter opens the row marked, or the first');
  assert.match(PAGE, /e\.target\.closest\('#historyBtn'\)\)\) return;\n    close\(\);/, 'a click on the history button under the message box is left to the button');
  assert.match(PAGE, /input\.focus\(\);\n    input\.select\(\);/, 'the search field has the focus once the box opens');
  assert.match(PAGE, /acts: \['archive', 'unarchive'\],\n    draggable: false,/, 'a row has only an Archive button, or Unarchive when archived, and cannot be dragged');
  assert.match(PAGE, /window\.ChatVsCodeApi/, 'the page\'s VS Code API is shared, as a page may acquire it only once');
  assert.match(PAGE, /send\(\{ type: 'historyReady' \}\);\n\}\(\)\);\s*$/, 'the host hears when the list\'s script has loaded');
});

test('the counts are never cut, at the right of their line', () => {
  const rule = (sel) => (CSS.match(new RegExp(`^\\${sel} \\{([^}]*)\\}`, 'm')) || [])[1] || '';
  assert.match(rule('.hl-head'), /flex-wrap: wrap;/);
  assert.match(rule('.hl-count'), /margin-left: auto;[^]*white-space: nowrap;/);
});

test('the box\'s look: theme colours only, the corners and the spaces of the chat pages', () => {
  const rules = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const colours = (rules.match(/#[0-9a-fA-F]{3,8}\b/g) || []);
  assert.deepEqual([...new Set(colours)].sort(), ['#00000059', '#22c55e', '#ef4444'], 'only the dots\' red and green, and a shadow behind the theme\'s');
  for (const r of rules.match(/border-radius: [^;]+/g) || []) assert.match(r, /border-radius: (6|8)px/, r);
  for (const p of rules.match(/(?:^|[;{\s])(?:padding|gap|top|left|right): [^;]+/g) || []) {
    /* 28 px clears the search field's icon; 1 px between rows is the session list's own. */
    for (const v of p.split(':')[1].match(/\d+px/g) || []) assert.ok(['0px', '4px', '8px', '12px', '16px', '24px', '28px'].includes(v) || p.trim() === 'gap: 1px', `${p.trim()}: ${v}`);
  }
});

test('the search icon has its size written on it, as every svg of the chat page does, so that it stays small without the stylesheet', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'history-list.js'), 'utf8');
  const made = /const searchIcon = \(\) => \{([\s\S]*?)return s;/.exec(src);
  assert.ok(made, 'history-list.js makes its search icon in searchIcon()');
  assert.match(made[1], /setAttribute\('width', '16'\)/);
  assert.match(made[1], /setAttribute\('height', '16'\)/);
});

test('Codex\'s Recent chats says of a row that waits for the user Needs approval or Needs input, once, and labels no row for running', () => {
  assert.deepEqual(L.labelOf(list.rows[1], true), { text: '', kind: '' }, 'the pill says it');
  assert.equal(L.needsWords(list.rows[1]), 'Needs approval');
  assert.deepEqual(L.labelOf({ needs: true, wait: 'Needs input', runs: true }, true), { text: '', kind: '' });
  assert.deepEqual(L.labelOf({ needs: true, wait: 'Needs input', runs: true }, true, true), { text: 'Needs input', kind: 'wait' }, 'the current row has the label');
  assert.deepEqual(L.labelOf(list.rows[0], true), { text: '', kind: '' }, 'no Running tag there');
  assert.match(PAGE, /const tag = L\.labelOf\(row, recent, current\);/);
  const hidden = CSS.slice(CSS.indexOf('.hl-root.hl-recent .hl-head,'), CSS.indexOf('{ display: none !important; }', CSS.indexOf('.hl-root.hl-recent .hl-head,')));
  assert.ok(hidden && !hidden.includes('.hl-tag') && !hidden.includes('.sl-actions'), 'its tags and its hover buttons are not hidden');
});

test('a row of Codex\'s Recent chats archives from its hover button after a second click on Confirm', () => {
  assert.match(PAGE, /if \(recent && !act\.classList\.contains\('hl-confirm'\)\) \{ confirmArchive\(act, true\); return; \}/, 'the first click asks');
  assert.match(PAGE, /confirmArchive\(act, false\);\n\s+send\(\{ type: 'historyArchive', key: r\._row\.key \}\);/, 'the second archives');
  assert.match(PAGE, /b\.replaceChildren\(document\.createTextNode\('Confirm'\)\);/);
  assert.match(PAGE, /b\.setAttribute\('aria-label', on \? 'Confirm' : 'Archive'\);/);
  assert.match(PAGE, /listEl\.addEventListener\('mouseout', [\s\S]*?if \(b\) confirmArchive\(b, false\);/, 'a Confirm not taken goes back once the pointer leaves');
  assert.match(CSS, /\.hl-root\.hl-recent \.sl-act\.hl-confirm \{/);
});

test('Codex\'s Recent chats matches titles alone, clears its search with a button, and says No chats yet or No chats found', () => {
  const recent = { self: 'c1', rows: [{ id: 'c1', key: 'a', s: 'codex', title: 'Import data' }, { id: 'c2', key: 'b', s: 'codex', title: 'Fix the tests' }, { id: 'x', key: 'c', s: 'claude-code', title: 'Codex notes' }],
    sources: [{ id: 'codex', label: 'Codex' }] };
  assert.deepEqual(L.shown(recent, 'codex', true).map((r) => r.key), [], 'the agent\'s name is not matched there');
  assert.deepEqual(L.shown(recent, 'tests', true).map((r) => r.key), ['b']);
  assert.deepEqual(L.shown(recent, 'codex', false).map((r) => r.key), ['a', 'b', 'c'], 'the history button still matches the agent');
  assert.equal(L.emptyWords(recent, [], true), 'No chats found');
  assert.equal(L.emptyWords({ self: 'c1', rows: [{ id: 'c1', key: 'a', s: 'codex', title: '' }].slice(1) }, [], true), 'No chats yet');
  assert.equal(L.emptyWords({ ...recent, rows: [], self: '' }, [], true), 'No chats yet');
  assert.equal(L.emptyWords(recent, [], false), 'No sessions found');
  assert.equal(L.emptyWords({ rows: [] }, [], false), 'No sessions yet');
  assert.equal(L.emptyWords(null, [], true), 'Loading conversations…');
  assert.equal(L.emptyWords(recent, recent.rows, true), '');
  assert.match(PAGE, /clear\.setAttribute\('aria-label', 'Clear search'\);/);
  assert.match(PAGE, /clear\.hidden = !recent \|\| !input\.value;/, 'only in Recent chats, while something is typed');
  assert.match(PAGE, /clear\.addEventListener\('click', \(\) => \{ input\.value = ''; at = -1; draw\(\); input\.focus\(\); \}\);/);
  assert.match(CSS, /\.hl-clear\[hidden\] \{ display: none; \}/);
});

test('the history button\'s box has the words of the Claude Code panel\'s session history on every agent\'s page: Search sessions…, no heading over the rows, and its empty list\'s words', () => {
  assert.match(PAGE, /input\.placeholder = recent \? 'Search recent chats' : 'Search sessions…';/);
  assert.match(PAGE, /input\.placeholder = 'Search sessions…';/, 'before it first opens too');
  assert.doesNotMatch(PAGE, /Search conversations|Recent conversations/);
  assert.doesNotMatch(PAGE, /hl-title/, 'no heading: the rows come right under the field, the counts at the right');
  assert.doesNotMatch(CSS, /\.hl-title/);
  assert.match(PAGE, /head\.append\(headCount\);/);
  const some = { rows: [{ key: 'a', s: 'codex', title: 'One' }], sources: [] };
  assert.equal(L.emptyWords(null, [], false), 'Loading sessions…');
  assert.equal(L.emptyWords({ rows: [] }, [], false), 'No sessions yet');
  assert.equal(L.emptyWords(some, [], false), 'No sessions found', 'what is typed matches none');
  assert.equal(L.emptyWords(some, some.rows, false), '');
  assert.equal(L.emptyWords(null, [], true), 'Loading conversations…', 'Codex\'s Recent chats keeps its own');
});

test('archived conversations are listed last, under an Archived sessions heading that stays folded until clicked', () => {
  const arch = { rows: [{ key: 'a', s: 'codex', title: 'Fresh work' }], archived: [{ key: 'z', s: 'codex', title: 'Panel pixel', archived: true }, { key: 'y', s: 'claude-code', title: 'Old notes', archived: true }],
    archivedTotal: 2, sources: [{ id: 'codex', label: 'Codex' }, { id: 'claude-code', label: 'Claude Code' }] };
  const part = (q, folded = true) => L.archivedPart(arch, q, false, folded);
  assert.deepEqual(L.shown(arch, '').map((r) => r.key), ['a'], 'with the heading folded, only the rows that are not archived show');
  assert.deepEqual([part('').rows, part('').head], [[], { count: 2, folded: true, toggles: true }], 'folded, the heading shows how many there are');
  assert.deepEqual([part('', false).rows.map((r) => r.key), part('', false).head], [['z', 'y'], { count: 2, folded: false, toggles: true }], 'unfolded, the archived rows show');
  assert.deepEqual([part('panel').rows.map((r) => r.key), part('panel').head], [['z'], { count: 1, folded: false, toggles: false }],
    'a search shows the matching archived rows whether or not the heading was folded, and the heading cannot be toggled during a search');
  assert.deepEqual(part('claude').rows.map((r) => r.key), ['y'], 'matched by the agent\'s name too');
  assert.deepEqual([part('nothing like it').rows, part('nothing like it').head], [[], null], 'with no matches there is no heading');
  assert.deepEqual(L.archivedPart({ rows: [], sources: [] }, '').head, null, 'with no archived rows there is no heading');
  assert.deepEqual(L.archivedPart({ ...arch, archivedTotal: 40 }, '').head.count, 40, 'the count covers all archived rows, including those not sent');
  assert.equal(L.emptyWords(arch, [], false, part('panel')), '', 'a search that only archived rows match does not say No sessions found');
  assert.equal(L.emptyWords({ ...arch, rows: [] }, [], false, part('')), '', 'only archived ones: the heading shows, not No sessions yet');
  assert.equal(L.emptyWords(arch, [], false, part('nothing like it')), 'No sessions found');
  assert.equal(L.emptyWords({ rows: [], archived: [], sources: [] }, [], false, { rows: [], head: null }), 'No sessions yet');
  assert.match(PAGE, /const archHead = el\('button', 'hl-arch'\);/);
  assert.match(PAGE, /el\('span', 'hl-arch-name', 'Archived sessions'\)/, 'in the words of Claude Code\'s session history');
  assert.match(PAGE, /let archFolded = true;/, 'folded at first');
  assert.match(PAGE, /archHead\.addEventListener\('click', \(e\) => \{\n    e\.stopPropagation\(\);\n    if \(archHead\.disabled\) return;\n    archFolded = !archFolded;/, 'a click folds or unfolds them');
  assert.match(PAGE, /const rowsShown = \(\) => \[\.\.\.listEl\.children\]\.filter\(\(x\) => x !== archHead\);/, 'Up and Down move along the rows, not the heading');
  assert.match(CSS, /\.hl-root \.hl-arch\.hl-folded svg\.hl-arch-chev \{ transform: none; \}/, 'its chevron points right while they are folded');
});

test('Codex\'s Recent chats has no heading: a search also finds archived Codex conversations, listed after the others and each marked Archived', () => {
  const arch = { self: 'c1', rows: [{ id: 'c1', key: 'a', s: 'codex', title: 'Fresh panel' }], archived: [{ id: 'c9', key: 'z', s: 'codex', title: 'Panel pixel', archived: true },
    { id: 'x', key: 'y', s: 'claude-code', title: 'Panel notes', archived: true }], sources: [{ id: 'codex', label: 'Codex' }] };
  assert.deepEqual(L.archivedPart(arch, '', true), { rows: [], head: null }, 'with nothing typed, no archived rows show');
  assert.deepEqual(L.archivedPart(arch, 'panel', true).rows.map((r) => r.key), ['z'], 'with a query, the matching archived Codex rows, by title');
  assert.deepEqual(L.archivedPart(arch, 'codex', true).rows, [], 'the agent\'s name is not matched there');
  assert.deepEqual(L.archivedPart({ ...arch, rows: [], self: 'c9' }, 'panel', true).rows.map((r) => r.key), ['z'], 'with the page\'s own conversation archived, the page\'s agent is still known from it');
  assert.deepEqual(L.labelOf(arch.archived[0], true), { text: 'Archived', kind: 'archived' });
  assert.deepEqual(L.labelOf(arch.archived[0], false), { text: '', kind: '' }, 'the history button\'s box has the heading instead');
  assert.deepEqual(L.labelOf({ archived: true, needs: true, wait: 'Needs input' }, true), { text: '', kind: '' }, 'what it waits for comes first, in its pill');
  assert.equal(L.emptyWords({ ...arch, rows: [] }, [], true, L.archivedPart({ ...arch, rows: [] }, '', true)), 'No chats yet');
  assert.equal(L.emptyWords({ ...arch, rows: [] }, [], true, L.archivedPart({ ...arch, rows: [] }, 'panel', true)), '');
  assert.match(CSS, /\.hl-tag\.hl-archived \{/);
});

test('an archived row\'s hover button unarchives it', () => {
  assert.match(PAGE, /if \(act && act\.dataset\.act === 'unarchive'\) \{\n      e\.stopPropagation\(\);\n      send\(\{ type: 'historyUnarchive', key: r\._row\.key \}\);/);
});

test("a supervisor's row, which draws its agent's logo, has its agent's supervisor icon after the title, where the crown was", () => {
  assert.match(PAGE, /stewardMark: \(img, sourceId\) => \{ const src = stewardOf\(sourceId\); if \(!src\) return false; if \(img\.getAttribute\('src'\) !== src\) img\.setAttribute\('src', src\); return true; \}/,
    "the row painter is given the list's supervisor icon of the row's source (src/session-history.js stewards)");
  assert.match(PAGE, /const stewardOf = \(sourceId\) => \{ const l = list && list\.stewards && list\.stewards\[sourceId\]; return l \? \(light\(\) \? l\.light : l\.dark\) \|\| '' : ''; \};/,
    'in the theme in use');
  assert.match(PAGE, /JSON\.stringify\(\(list && list\.stewards\) \|\| \{\}\)\.length/, 'and a row is drawn again when the icons change');
  assert.doesNotMatch(PAGE + CSS, /crown/i, 'no crown is drawn');
});
