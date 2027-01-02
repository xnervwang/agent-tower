// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Like the pills above the Claude Code panel's message box in its new look, the cards above the message box on a page
 * in the panel's look (Claude Code's, OpenCode's, Antigravity's) wrap, each taking a share of the row and growing to
 * its own width, two lines of them in sight (three where the view has room to spare) and the rest a scroll away; a
 * card narrowed below its width cuts its name short and keeps the name's extension, its icon and × keeping their size;
 * each card is widened where that adds no line (composer.js widenCards, fitCardRow). The chat sidebar's home page
 * draws its cards the same way outside Codex's. Codex pages use the card layout in media/codex-messages.css.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const C = require('../../media/composer.js');
const chatText = require('./page-text');
const fake = require('./codex-fake-page');

const CSS = chatText.style();
const PAGE = chatText.script();
const rule = (sel) => { const i = CSS.indexOf(`\n${sel} {`); assert.ok(i >= 0, `no rule ${sel}`); return CSS.slice(i, CSS.indexOf('}', i)); };
const ROW = 'body[data-look="panel"] #attachments';
const CARD = `${ROW} > .att-chip`;

test('on a page in the panel\'s look the cards wrap; two lines of them show, three where the view has room, and the row scrolls down a line at a time', () => {
  const row = rule(ROW);
  assert.match(row, /flex-wrap: wrap;/);
  assert.doesNotMatch(row, /nowrap|overflow-x: auto/, 'the row no longer keeps one line that scrolls sideways');
  assert.match(row, /--em: var\(--vscode-chat-font-size, 13px\);/);
  assert.match(row, /--spare: calc\(100vh - 400px - 16 \* var\(--em\)\);/);
  assert.match(row, /box-sizing: border-box;/);
  /* Its padding over and under the cards (chat-composer.css #attachments), two lines of 24px cards 4px apart, and one
     line more while the view is taller than 400px and 16 of the chat's lines. */
  assert.match(row, /max-height: calc\(11px \+ 2 \* 24px \+ 4px \+ 5px \+ clamp\(0px, var\(--spare\) \* 999, 28px\)\);/);
  assert.match(CSS, /\n#attachments \{\n {2}gap: 4px;\n {2}padding: 11px 14px 5px;\n\}/, 'the padding and the gap the height is made of');
  assert.match(rule('.att-chip.att-document'), /height: 24px;/);
  assert.match(rule('.att-chip.att-image'), /height: 24px;/);
  assert.match(row, /overflow: hidden auto;/);
  assert.match(row, /scrollbar-width: thin;/);
  assert.match(row, /scroll-padding-top: 11px;/);
  assert.match(row, /scroll-snap-type: y mandatory;/);
});

test('a card takes its share of the row, grows to its own width and no further, and can shrink below it while its icon and × keep their size', () => {
  const card = rule(CARD);
  assert.match(card, /--share: min\(28 \* var\(--em\), max\(50% - 2px, min\(100%, \(22 \* var\(--em\) \+ 4px - 100%\) \* 999\)\)\);/);
  assert.match(card, /flex: 1 1 var\(--share\);/);
  assert.match(card, /max-width: max-content;/, 'not the 260px of a card on a Codex page');
  assert.match(rule('.att-chip'), /max-width: 260px;/);
  assert.match(card, /min-width: 0;/);
  assert.match(card, /overflow: hidden;/);
  assert.match(card, /scroll-snap-align: start;/);
  assert.match(rule(`${ROW}[data-wide-chips] > .att-chip`), /flex-basis: min\(100%, max\(var\(--share\), 14 \* var\(--em\) \+ 16px\)\);/);
  assert.match(rule(`${CARD} > :not(.att-name)`), /flex-shrink: 0;/);
  /* The name ends in an ellipsis when cut. overflow: hidden is also what lets it shrink below its text's width. */
  assert.match(rule('.att-name'), /text-overflow: ellipsis;/);
  assert.match(rule('.att-name'), /overflow: hidden;/);
});

test('these rules come after the row\'s base rule, which wraps the row on every page', () => {
  assert.ok(CSS.indexOf(`\n${ROW} {`) > CSS.indexOf('\n#attachments {\n  display: flex;\n  flex-wrap: wrap;'));
  assert.ok(CSS.indexOf(`\n${CARD} {`) > CSS.indexOf('\n.att-chip {\n'));
});

test('a card\'s name splits before what stays of it, as the Claude Code panel\'s new look splits it', () => {
  assert.deepEqual(C.nameParts('Cell 2 of attach-row.ipynb'), ['Cell 2 of attach-row.', 'ipynb']);
  assert.deepEqual(C.nameParts('attach-row.ipynb, cell 3'), ['attach-row.', 'ipynb, cell 3'], 'a cell after the extension');
  assert.deepEqual(C.nameParts('report.ipynb (cells)'), ['report.', 'ipynb (cells)']);
  assert.deepEqual(C.nameParts('handlers.js#120-180'), ['handlers.', 'js#120-180'], 'the lines after the extension');
  assert.deepEqual(C.nameParts('handlers.js#12'), ['handlers.', 'js#12']);
  assert.deepEqual(C.nameParts('shot-2.png'), ['shot-', '2.png'], 'the number before the dot');
  assert.deepEqual(C.nameParts('notes-v2.md'), ['notes-', 'v2.md'], 'the version before the dot');
  assert.deepEqual(C.nameParts('a.js#3-4'), ['a.js#3-4', ''], 'too short a first part keeps the name whole');
  assert.deepEqual(C.nameParts('Failed test: test_attach_row_totals_add_up_for_every_region'), ['Failed test: test_attach_row_totals_add_up_for_every_region', '']);
  assert.deepEqual(C.nameParts('Image 2'), ['Image 2', '']);
});

test('a name with an end is a first part cut short and an end that stays, told to a screen reader once as the whole name', () => {
  const made = C.attName(fake.el, 'Cell 2 of attach-row.ipynb');
  assert.equal(made.className, 'att-name');
  assert.equal(made.textContent, 'Cell 2 of attach-row.ipynb', 'its text is the name');
  const [said, first, last] = made.children;
  assert.deepEqual(made.children.map((c) => c.className), ['att-name-said', 'att-name-start', 'att-name-end']);
  assert.equal(said.getAttribute('data-whole-name'), 'Cell 2 of attach-row.ipynb');
  assert.equal(said.textContent, '');
  assert.deepEqual([first.textContent, first.getAttribute('aria-hidden')], ['Cell 2 of attach-row.', 'true']);
  assert.deepEqual([last.textContent, last.getAttribute('aria-hidden')], ['ipynb', 'true']);
  const plain = C.attName(fake.el, 'Failed test: test_attach_row_totals_add_up_for_every_region');
  assert.deepEqual([plain.className, plain.textContent, plain.children.length], ['att-name', 'Failed test: test_attach_row_totals_add_up_for_every_region', 0], 'a name without one is its text alone');
  const none = C.attName(fake.el, null);
  assert.deepEqual([none.className, none.textContent], ['att-name', '']);

  const name = `${ROW} .att-name`;
  assert.match(rule(`${name}:has(> .att-name-start)`), /display: flex;/);
  const start = rule(`${name} > .att-name-start`);
  for (const d of ['min-width: 0;', 'overflow: hidden;', 'text-overflow: ellipsis;', 'white-space: pre;']) assert.ok(start.includes(d), d);
  const end = rule(`${name} > .att-name-end`);
  assert.match(end, /flex: none;/);
  assert.match(end, /white-space: pre;/);
  assert.match(rule(`${name} > [data-whole-name]::before`), /content: "" \/ attr\(data-whole-name\);/);
});

test('every card\'s name over the box is written so outside a Codex page, and whole on a Codex page', () => {
  const at = PAGE.indexOf('  function renderAttachments() {');
  const body = PAGE.slice(at, PAGE.indexOf('\n  /* The banner at the top of the message box', at));
  assert.match(body, /chip\.append\(thumb, attName\(imageLabel\(img\)\), x\);/);
  assert.match(body, /chip\.append\(icon\('file'\), attName\(doc\.name\), x\);/);
  assert.match(body, /chip\.append\(el\('span', 'chip-label', 'Selection'\), attName\(sel\.label\), x\);/);
  assert.doesNotMatch(body, /el\('span', 'att-name', (?:imageLabel|doc\.name|sel\.label)/);
  assert.match(body, /\n {2}function attName\(name\) \{\n {4}return CM \? el\('span', 'att-name', name\) : C\.attName\(el, name\);\n {2}\}/);
  assert.match(PAGE, /\n {2}const LOOK = [^\n]*\n(?: {2}\/\*[\s\S]*?\*\/\n)? {2}if \(LOOK === 'panel'\) C\.fitCardRow\(attachEl\);\n/);
});

/* A row of cards as a page draws it: its attributes, the height of its cards' lines, which `lines` gives for the row
   with or without data-wide-chips, and how often it was set to be widened or not (`widened`). */
function row(lines) {
  const attrs = new Set();
  const r = { attrs, widened: 0, scrollTop: 0, setAttribute: (k) => attrs.add(k), removeAttribute: (k) => attrs.delete(k), hasAttribute: (k) => attrs.has(k),
    toggleAttribute: (k, on) => { r.widened += 1; if (on) attrs.add(k); else attrs.delete(k); return on; },
    get scrollHeight() { return 11 + 5 + 28 * lines(attrs.has('data-wide-chips')) - 4; } };
  return r;
}

test('the cards are widened only where that adds no line to their row', () => {
  const same = row(() => 2);
  C.widenCards(same);
  assert.equal(same.hasAttribute('data-wide-chips'), true, 'as many lines either way');
  const more = row((wide) => (wide ? 3 : 2));
  more.setAttribute('data-wide-chips', '');
  C.widenCards(more);
  assert.equal(more.hasAttribute('data-wide-chips'), false, 'a line more: left at its share, whatever it was before');
  assert.doesNotThrow(() => C.widenCards(null));
  const drawnNot = fake.el('div');
  assert.doesNotThrow(() => C.widenCards(drawnNot), 'a row of a stand-in page has no layout to read');
  assert.equal(drawnNot.getAttribute('data-wide-chips'), null);
});

test('a row is kept widened as its cards come and go at once, and in the frame after its width or font size changes; a card added scrolls it to its end', () => {
  const frames = [];
  const sized = [];
  const changed = [];
  let width = 350;
  const win = {
    ResizeObserver: class { constructor(fn) { sized.push(fn); } observe() {} },
    MutationObserver: class { constructor(fn) { changed.push(fn); } observe(on, how) { assert.deepEqual(how, { childList: true }); } },
    requestAnimationFrame: (fn) => frames.push(fn),
    getComputedStyle: () => ({ fontSize: '13px' }),
  };
  const r = row(() => 4);
  Object.defineProperty(r, 'offsetWidth', { get: () => width });
  r.ownerDocument = { defaultView: win };
  C.fitCardRow(r);
  assert.equal(r.widened, 1, 'once as it starts');
  C.fitCardRow(r);
  assert.deepEqual([sized.length, changed.length], [1, 1], 'once for each row');
  const drawn = (removed, added) => ({ addedNodes: { length: added }, removedNodes: { length: removed } });
  changed[0]([drawn(2, 2)]);
  assert.deepEqual([r.widened, r.scrollTop], [2, 0], 'at once as its cards change; drawn again with as many, it keeps its scroll');
  changed[0]([drawn(2, 3)]);
  assert.deepEqual([r.widened, r.scrollTop], [3, r.scrollHeight], 'a card added: scrolled to its end, where the new card is');
  r.scrollTop = 28;
  changed[0]([drawn(3, 0), drawn(0, 2)]);
  assert.deepEqual([r.widened, r.scrollTop], [4, 28], 'one taken out: its scroll kept');
  sized[0]();
  assert.deepEqual([r.widened, frames.length], [4, 1], 'its size changed: in the next frame, not while the observer delivers');
  frames.shift()();
  assert.equal(r.widened, 5);
  sized[0]();
  assert.equal(frames.length, 0, 'not again for the same width and font size, as when only its height changed');
  width = 420;
  sized[0]();
  assert.equal(frames.length, 1);
  assert.doesNotThrow(() => C.fitCardRow(fake.el('div')), 'a stand-in page\'s row, with no window to watch it in');
  assert.doesNotThrow(() => C.fitCardRow(null));
});

test('the chat sidebar\'s home page draws its cards so outside Codex\'s home page, where they keep their own rows', () => {
  const sidebar = require(path.join(__dirname, '..', '..', 'src', 'host', 'chat-sidebar.js'));
  const html = sidebar.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  const line = (sel) => { const i = html.indexOf(`\n${sel} {`); assert.ok(i >= 0, `no rule ${sel}`); return html.slice(i, html.indexOf('}', i)); };
  assert.match(line('#homeImages'), /flex-wrap: wrap;/);
  assert.doesNotMatch(line('#homeImages'), /nowrap|overflow-x: auto/);
  const homeRow = line('body:not([data-agent="Codex"]) #homeImages');
  for (const d of ['--em: var(--vscode-chat-font-size, 13px);', '--spare: calc(100vh - 400px - 16 * var(--em));', 'box-sizing: border-box;',
    'max-height: calc(11px + 2 * 24px + 4px + 5px + clamp(0px, var(--spare) * 999, 28px));', 'overflow: hidden auto;', 'scroll-snap-type: y mandatory;']) assert.ok(homeRow.includes(d), d);
  const homeCard = line('body:not([data-agent="Codex"]) #homeImages > .att-chip');
  for (const d of ['--share: min(28 * var(--em), max(50% - 2px, min(100%, (22 * var(--em) + 4px - 100%) * 999)));', 'flex: 1 1 var(--share);', 'max-width: max-content;']) assert.ok(homeCard.includes(d), d);
  assert.match(line('body:not([data-agent="Codex"]) #homeImages[data-wide-chips] > .att-chip'), /flex-basis: min\(100%, max\(var\(--share\), 14 \* var\(--em\) \+ 16px\)\);/);
  assert.match(line('#homeImages .att-name:has(> .att-name-start)'), /display: flex;/);
  assert.match(line('#homeImages .att-name > .att-name-start'), /text-overflow: ellipsis;/);
  assert.match(line('#homeImages .att-name > .att-name-end'), /flex: none;/);
  assert.match(line('#homeImages .att-name > [data-whole-name]::before'), /content: "" \/ attr\(data-whole-name\);/);
  assert.match(line('body[data-agent="Codex"] #homeImages'), /gap: 8px;/, 'Codex\'s home page keeps its rows 8px apart');
});
