// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A file's row on a Claude Code or OpenCode page whose folder is written whole from the root, as the Claude Code panel's new look lays
 * it out (media/claude-whole-folder.css): the folder after the file's name on the same line while it fits there with the
 * room its first line keeps at its end, else from the next line; the row's words at its right at the end of the folder's
 * first line, taking no room in the row; that room (--status-room) worked out as the panel works it out
 * (media/claude-status-room.js, wired in media/chat.js). A Codex page keeps its rows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const SR = require('../../media/claude-status-room.js');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const PAGE = read('chat.js');
const TEXT = read('claude-whole-folder.css');
const SCOPED = '@supports (anchor-scope: all) {';
/* What the block that starts with `prelude` in `css` holds, '' for no such block. */
function inside(css, prelude) {
  const at = css.indexOf(prelude);
  if (at < 0) return '';
  let depth = 1, j = at + prelude.length;
  while (j < css.length && depth) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; j++; }
  return css.slice(at + prelude.length, j - 1);
}
const BLOCK = inside(TEXT, SCOPED);
const SHEET = rulesOf(BLOCK);
const FILE_ROW = rulesOf(read('tool-file-row.css'));
const LOOK = rulesOf(read('claude-row-look.css'));
const EFAIL = rulesOf(read('claude-edit-failure.css'));

const CC = 'body:not([data-agent="Codex"])';
const WHOLE = '.tool-dir[data-whole]:not([hidden])';
const ICON = 'clamp(10px, round(down, var(--vscode-chat-font-size, 13px) - 1px, 2px), 24px)';

/* A row as chat.js keeps it: its head (whose style holds the room), its folder, its state with `words` and `classes`. */
function row({ words = '', classes = [], whole = true, hidden = false, change = null, diffShown = false } = {}) {
  const props = {};
  const style = {
    getPropertyValue: (k) => props[k] || '',
    setProperty: (k, v) => { props[k] = String(v); },
    removeProperty: (k) => { delete props[k]; },
  };
  const attrs = whole ? { 'data-whole': '' } : {};
  const set = new Set(classes);
  return {
    props,
    head: { style },
    dir: { hidden, hasAttribute: (k) => Object.prototype.hasOwnProperty.call(attrs, k) },
    state: { textContent: words, classList: { contains: (c) => set.has(c), add: (c) => set.add(c) } },
    change,
    diffBox: { hidden: !diffShown },
  };
}
/* Widths in em, as a canvas gives them at 11px: each figure a nought. */
const WIDTHS = { 'lines 0-0': 4.28, 'line 0': 2.91, 'lines 0-000': 5.39, 'lines 000-0000': 6.53, '+0 −0': 3.27, '+0': 1.38, '+00 −0': 3.82, Failed: 2.87, Declined: 3.73, 'Empty file': 4.61 };
const measure = (t) => { const k = String(t).replace(/\d/g, '0'); assert.ok(k in WIDTHS, `a width for ${k}`); return WIDTHS[k]; };

test('a Read\'s lines keep their width and 4px, at least 6em, as the panel keeps the room of its line count', () => {
  assert.equal(SR.roomOf({ tool: 'Read', words: 'lines 1-5', em: 4.28 }), 'max(6em, 4.28em + 4px)');
  assert.equal(SR.roomOf({ tool: 'Read', words: 'line 7', em: 2.91 }), 'max(6em, 2.91em + 4px)');
  assert.equal(SR.roomOf({ tool: 'Read', words: 'lines 100-2307', em: 6.534 }), 'max(6em, 6.53em + 4px)', 'two decimals');
  assert.equal(SR.roomOf({ tool: 'Read', words: '' }), '', 'no words, no room of their own');
});

test('an edit\'s, a write\'s or a notebook edit\'s words keep the widest the row has shown, a pill\'s em, the arrow\'s icon and 12px', () => {
  assert.equal(SR.roomOf({ tool: 'Edit', words: '+1 −1', em: 3.27, said: 3.27, arrow: true }), `calc(3.27em + 0em + ${ICON} + 12px)`);
  assert.equal(SR.roomOf({ tool: 'Write', words: '+3', em: 1.38, said: 1.38, arrow: true }), `calc(1.38em + 0em + ${ICON} + 12px)`);
  assert.equal(SR.roomOf({ tool: 'Edit', words: 'Failed', em: 2.87, said: 2.87, pill: true, arrow: false }), 'calc(2.87em + 1em + 0px + 12px)');
  assert.equal(SR.roomOf({ tool: 'NotebookEdit', words: '+1 −1', em: 3.27, said: 3.82, arrow: true }), `calc(3.82em + 0em + ${ICON} + 12px)`, 'the widest the row has shown');
});

test('any other words keep 6em, or their width and 4px where that is more', () => {
  assert.equal(SR.roomOf({ tool: 'Read', words: 'Empty file', em: 4.61 }), 'max(6em, 4.61em + 0em + 4px)');
  assert.equal(SR.roomOf({ tool: 'Read', words: 'Declined', em: 3.73, pill: true }), 'max(6em, 3.73em + 1em + 4px)');
});

test('an OpenCode row, whose tool names are in lower case, keeps the room a Claude Code row of the same tool keeps', () => {
  assert.equal(SR.roomOf({ tool: 'read', words: 'lines 1-5', em: 4.28 }), SR.roomOf({ tool: 'Read', words: 'lines 1-5', em: 4.28 }));
  for (const tool of ['edit', 'write']) {
    const o = { words: '+1 −1', em: 3.27, said: 3.27, arrow: true };
    assert.equal(SR.roomOf({ tool, ...o }), SR.roomOf({ tool: tool === 'edit' ? 'Edit' : 'Write', ...o }), tool);
  }
  const r = row({ words: '+3' });
  SR.paint(r, { name: 'edit', state: 'done' }, measure);
  SR.paint(r, { name: 'edit', state: 'done' }, () => 1);
  assert.equal(r.props['--status-room'], SR.roomOf({ tool: 'Edit', words: '+3', em: measure('+3'), said: measure('+3') }), 'the widest its words have been, as a change keeps it');
});

test('the page writes the room on the head of a row whose folder is whole and whose state has words, and takes it back', () => {
  const r = row({ words: 'lines 1-5', classes: ['read-lines'] });
  SR.paint(r, { name: 'Read', state: 'done' }, measure);
  assert.deepEqual(r.props, { '--status-room': 'max(6em, 4.28em + 4px)' });
  r.state.textContent = '';
  SR.paint(r, { name: 'Read', state: 'done' }, measure);
  assert.deepEqual(r.props, {}, 'no words: the sheet\'s 6em');
  for (const o of [{ whole: false }, { hidden: true }]) {
    const n = row({ words: 'lines 1-5', ...o });
    n.props['--status-room'] = 'max(6em, 4.28em + 4px)';
    SR.paint(n, { name: 'Read', state: 'done' }, measure);
    assert.deepEqual(n.props, {}, `a folder ${o.whole === false ? 'not whole' : 'not shown'} keeps no room`);
  }
});

test('a change\'s row keeps the widest words it has shown, and whether they were a pill or had an arrow, as the panel does', () => {
  const change = { rows: [{ k: '+', t: 'x' }] };
  const r = row({ words: '+12 −3', classes: ['ended-fold', 'count-fold'], change, diffShown: true });
  SR.paint(r, { name: 'Edit', state: 'done' }, measure);
  assert.equal(r.props['--status-room'], `calc(3.82em + 0em + ${ICON} + 12px)`);
  r.state.textContent = '+1 −1';
  SR.paint(r, { name: 'Edit', state: 'done' }, measure);
  assert.equal(r.props['--status-room'], `calc(3.82em + 0em + ${ICON} + 12px)`, 'narrower words later keep the room');
  const f = row({ words: 'Failed', classes: ['ef-word'], change, diffShown: true });
  SR.paint(f, { name: 'Write', state: 'error' }, measure);
  assert.equal(f.props['--status-room'], `calc(2.87em + 1em + ${ICON} + 12px)`, 'a pill with the arrow after it');
});

test('the canvas measures words at 11px in their font, each figure a nought, in em', () => {
  const asked = [];
  const doc = { createElement: () => ({ getContext: () => ({ set font(v) { asked.push(v); }, get font() { return asked[asked.length - 1]; }, measureText: (t) => { asked.push(t); return { width: 66.55 }; } }) }) };
  assert.equal(SR.widthEm('lines 12-345', 'Fira Sans, sans-serif', doc), 6.05);
  assert.deepEqual(asked, ['11px Fira Sans, sans-serif', 'lines 00-000']);
});

test('on a Claude Code or OpenCode page a whole folder follows the name while it fits, at most 1px short of the row, as the panel\'s', () => {
  const sel = `${CC} .tool-head > ${WHOLE}`;
  assert.deepEqual(of(SHEET, sel), { order: '0', flex: '1000 1 auto', 'max-width': 'calc(100% - 1px)', 'anchor-name': '--whole-folder' });
  const shared = 'body:not([data-agent="Codex"]) .tool-head > .tool-dir[data-whole]:not([hidden])';
  assert.equal(of(FILE_ROW, shared).order, '9', 'the shared sheet keeps its own rule, which a page without anchor-scope keeps');
  assert.ok(compare(specificity(sel), specificity(shared)) >= 0 && at('claude-whole-folder.css') > at('tool-file-row.css'), 'and this one wins over it');
  assert.match(BLOCK, /@supports \(flex-basis: calc-size\(max-content, size\)\) \{\n {4}body:not\(\[data-agent="Codex"\]\) \.tool-head:has\(> \.tool-dir\[data-whole\]:not\(\[hidden\]\)\) > \.tool-lead \{\n {6}flex-basis: calc-size\(max-content, max\(size, \(size - 100% \+ 6em\) \* 999\)\);/,
    'within 6em of filling the row, the name takes the row');
});

test('its first line keeps the room at its end, on a Read always and on any row whose state has words', () => {
  const room = { content: '""', float: 'right', width: 'var(--status-room, 6em)', height: '1lh' };
  assert.deepEqual(of(SHEET, `${CC} .tool[data-tool="Read" i] > .tool-head > ${WHOLE} bdi::before`), room);
  assert.deepEqual(of(SHEET, `${CC} .tool-head:has(> .tool-state:not(:empty)) > ${WHOLE} bdi::before`), room);
});

test('the row\'s words stand at the end of the folder\'s first line, as wide as they are, and take no room in the row', () => {
  const sel = `${CC} .tool-head:has(> ${WHOLE}) > .tool-state:not(:empty)`;
  assert.deepEqual(of(SHEET, sel), { position: 'absolute', 'position-anchor': '--whole-folder', top: 'anchor(top)', right: 'anchor(right)', translate: '0 calc(.75em - 50%)' });
  const look = 'body:not([data-agent="Codex"]) .tool-head > .tool-state:not(:empty)';
  assert.equal(of(LOOK, look).position, 'relative');
  assert.ok(compare(specificity(sel), specificity(look)) > 0, 'over the row look\'s place for them');
  assert.equal(of(SHEET, sel).width, undefined, 'no width of their own: a pill keeps its fill round its word');
});

test('an arrow in the row\'s flow after those words keeps its place after them and takes no room; the words stand in by it', () => {
  const counts = `${CC} .tool-head:has(> ${WHOLE}):has(> .tool-state > :is(.n-add, .n-del)) > .chev:not([hidden])`;
  const failed = `${CC} .tool:has(> .tool-body > .tool-diff:not([hidden])) > .tool-head:has(> ${WHOLE}):has(> .tool-state.ef-word) > .chev:not([hidden])`;
  for (const s of [counts, failed]) assert.deepEqual(of(SHEET, s), { margin: '0 0 0 -18px' });
  const lookCounts = 'body:not([data-agent="Codex"]) .tool-head:has(> .tool-state > :is(.n-add, .n-del)) > .chev';
  const lookFailed = 'body:not([data-agent="Codex"]) .tool:has(> .tool-body > .tool-diff:not([hidden])) > .tool-head:has(> .tool-state.ef-word) > .chev';
  assert.equal(of(LOOK, lookCounts).margin, '0 -2px 0 -3px', 'the row look\'s arrow 3px after the words, 2px past the column');
  /* A failed edit's head has the new look's caret as its fold button (claude-edit-failure.css), with no margin of its own
     for the arrow to win over. */
  assert.equal(of(EFAIL, lookFailed).margin, undefined);
  assert.ok(compare(specificity(counts), specificity(lookCounts)) > 0);
  /* The arrow's box: 6px of the row's gap and its -18px margin put its left 12px before the folder's right edge, its 12px
     its right edge at it with no room taken, as the panel's; the words' 15px margin leaves 3px between them. */
  assert.equal(6 - 18 + 12, 0);
  const wordsCounts = `${CC} .tool-head:has(> ${WHOLE}):has(> .chev:not([hidden])) > .tool-state:not(.ended-fold):has(> :is(.n-add, .n-del))`;
  const wordsFailed = `${CC} .tool:has(> .tool-body > .tool-diff:not([hidden])) > .tool-head:has(> ${WHOLE}):has(> .chev:not([hidden])) > .tool-state.ef-word`;
  for (const s of [wordsCounts, wordsFailed]) assert.deepEqual(of(SHEET, s), { 'margin-right': '15px' });
});

test('the folder\'s anchor is kept to its row with the names the row look keeps there, and nothing applies where it cannot be', () => {
  assert.deepEqual(rulesOf(TEXT), [], 'every rule is inside @supports (anchor-scope: all)');
  const look = 'body:not([data-agent="Codex"]) .tool-head';
  const theirs = of(rulesOf(inside(read('claude-row-look.css'), SCOPED)), look)['anchor-scope'];
  const mine = of(SHEET, `${CC} .tool-head`)['anchor-scope'];
  const list = (v) => String(v || '').split(',').map((n) => n.trim()).filter(Boolean).sort();
  assert.ok(list(theirs).length > 0, 'the row look keeps names to the row');
  assert.deepEqual(list(mine), [...list(theirs), '--whole-folder'].sort(), 'this list, which replaces the row look\'s on a Claude Code or OpenCode page, keeps all of them and the folder\'s');
  assert.ok(compare(specificity(`${CC} .tool-head`), specificity(look)) >= 0 && at('claude-whole-folder.css') > at('claude-row-look.css'));
});

test('every rule is for a Claude Code or OpenCode page only, with no sibling selector', () => {
  for (const r of SHEET) {
    assert.ok(r.selector.startsWith(CC), r.selector);
    assert.doesNotMatch(r.selector, /[+~]/, r.selector);
  }
});

test('the page paints the room on a Claude Code or OpenCode page only, once the row\'s words are written and the fold has painted them', () => {
  assert.match(PAGE, /const SRM = AGENT !== 'Codex' && window\.ClaudeStatusRoom \? window\.ClaudeStatusRoom : null;/);
  const fold = PAGE.indexOf('        if (EFOLD) EFOLD.paint(entry.state, EFOLD.folds(');
  const painted = PAGE.indexOf('        if (SRM) SRM.paint(entry, item);\n');
  assert.ok(fold > 0 && painted > fold, 'after the fold, which adds its class and caret to the state');
  const block = PAGE.lastIndexOf("      case 'tool': {", painted);
  assert.ok(block > 0 && PAGE.indexOf("case 'subagent':", block) > painted, "in the call's part of fill");
  for (const s of ["entry.state.classList.toggle('declined', !!declined);", "entry.state.classList.toggle('ef-word', !!failedWord);", 'entry.diffBox.hidden = !change;',
    'FR.paintFolder(entry.dir, entry.dirWords']) {
    const i = PAGE.indexOf(s, block);
    assert.ok(i > block && i < painted, `after ${s}`);
  }
});

test('the page loads the sheet after those whose rules it replaces, and the script before chat.js', () => {
  for (const f of ['tool-file-row.css', 'claude-row-look.css', 'claude-ended-fold.css', 'claude-edit-failure.css']) assert.ok(at('claude-whole-folder.css') > at(f), f);
  assert.ok(at('claude-status-room.js') >= 0 && at('claude-status-room.js') < at('chat.js'));
});

test('a count that folds its change, its arrow in its button, ends with the arrow at the folder\'s right edge', () => {
  const sel = `${CC} .tool-head:has(> ${WHOLE}) > .tool-state.ended-fold`;
  assert.deepEqual(of(SHEET, sel), { '--cc-fold-tuck': '0px' });
  const fold = 'body:not([data-agent="Codex"]) .tool-head > .tool-state.ended-fold';
  const FOLD = rulesOf(read('claude-ended-fold.css'));
  assert.equal(of(FOLD, fold)['--cc-fold-tuck'], '2px', 'elsewhere tucked 2px past the column');
  assert.equal(of(FOLD, fold)['--cc-fold-room'], 'calc(var(--cc-fold-gap) + var(--cc-fold-icon) - var(--cc-fold-tuck))', 'the room follows it');
  assert.ok(compare(specificity(sel), specificity(fold)) > 0);
});
