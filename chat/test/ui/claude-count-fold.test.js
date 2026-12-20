// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A change's count at the end of a call's row and the arrow after it, on a Claude Code or OpenCode page, as the Claude
 * Code panel's new look draws them (media/claude-ended-fold.js counts, media/claude-ended-fold.css, wired in
 * media/chat.js): the count and the new look's caret are one button named for what a screen reader says for the count
 * and "diff" ("1 line added, 1 removed, diff"), expanded while the change shows, the count no image of its own then; so
 * is a write's count of its lines while its request waits with its card folded ("2 lines, diff"). The caret is the one
 * after a pill (claude-ended-fold.test.js), in the row's quiet ink; pointed at, the words, their underline and the caret
 * are in the text's colour; held by the keyboard, and always in a high contrast theme, the words are underlined in 75%
 * of their ink. The row's arrow after a count, where it is still drawn, is in that quiet ink too.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const EF = require('../../media/claude-ended-fold.js');
const RC = require('../../media/claude-request-card.js');
const { el, fakeEl } = require('./codex-fake-page');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const PAGE = chatText.script();
const SHEET = rulesOf(read('claude-ended-fold.css'));
const LOOK = rulesOf(read('claude-row-look.css'));
const WAITS = rulesOf(read('claude-row-waits.css'));
const CHAT = rulesOf(chatText.style());

const PG = 'body[data-look="panel"]';
const COUNT = `${PG} .tool-head > .tool-state.count-fold`;
const MINUS = '−';
/* An edit's lines and a new file's (view-model.js changeOf). */
const EDIT = Object.freeze({ kind: 'edit', path: '/w/rates.py', added: 1, removed: 1, rows: Object.freeze([{ k: '-', t: 'RATE = 1' }, { k: '+', t: 'RATE = 2' }]) });
const NEW = Object.freeze({ kind: 'write', path: '/w/notes.txt', added: 2, removed: 0, rows: Object.freeze([{ k: '+', t: 'alpha' }, { k: '+', t: 'beta' }]) });

/* The text of chat.js from the line that starts with `from` up to the one that starts with `to`. */
function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a > 0 && b > a, `chat.js has ${from.trim()}`);
  return PAGE.slice(a, b);
}
const lineOf = (start) => { const line = PAGE.split('\n').find((l) => l.startsWith(start)); assert.ok(line, `chat.js has ${start.trim()}`); return line; };
const document = { createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; } };
/* chat.js's changeLabel and countRole on a Claude Code page. */
const MARKS = new Function('AGENT', 'window', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${lineOf('  const MARKS = ')}\nreturn MARKS;`)('Claude Code', { ClaudeRequestCard: RC });
const PAGE_FNS = new Function('document', 'el', 'inFolder', 'AGENT', 'MARKS',
  `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${slice('  /* `paint`, where given, fills the text of row `i` of the change', '\n  /* A todowrite call\'s list')}\nreturn { changeLabel, countRole };`)(document, el, (t) => t, 'Claude Code', MARKS);

/* The page's document for the caret: elements made as the page makes them. */
const DOC = { createElementNS: (ns, tag) => Object.assign(fakeEl(tag), { ns }) };
/* A call row's head as chat.js makes it: its state, then the row's arrow and the buttons after it. */
function head() {
  const h = fakeEl('div');
  h.className = 'tool-head';
  h.setAttribute('role', 'button');
  const state = fakeEl('span');
  state.className = 'tool-state';
  const chev = fakeEl('span');
  chev.className = 'chev';
  h.append(fakeEl('span'), state, chev, fakeEl('span'));
  return { h, state, chev };
}
const carets = (state) => state.children.filter((c) => c.getAttribute && c.getAttribute('class') === EF.CARET);
const attrs = (s) => ({ role: s.getAttribute('role'), tab: s.getAttribute('tabindex'), label: s.getAttribute('aria-label'), expanded: s.getAttribute('aria-expanded') });
/* What the page does to a done row's state each time it fills the row: writes the count, then paints the button. */
function fillCount(state, change, open) {
  PAGE_FNS.changeLabel(state, change);
  const counted = state.children.some((c) => c.classList && (c.classList.contains('n-add') || c.classList.contains('n-del')));
  EF.paint(state, EF.counts({ counted, lines: false, freed: false, change }), open, DOC);
}

test("a row's count folds its change where the count shows and the change has lines; a write's lines while no request holds the row", () => {
  assert.equal(EF.counts({ counted: true, change: EDIT }), true, "an edit's count");
  assert.equal(EF.counts({ counted: true, change: NEW }), true, "a new file's");
  assert.equal(EF.counts({ lines: true, freed: true, change: NEW }), true, "a write's lines while its request waits with its card folded");
  assert.equal(EF.counts({ lines: true, freed: false, waiting: true, change: NEW }), false, 'not while its card is open');
  /* A write that runs with no request waiting (claude-writing-fold.test.js). */
  assert.equal(EF.counts({ lines: true, freed: false, waiting: false, change: NEW }), true, 'while no request waits');
  assert.equal(EF.counts({ counted: true, change: { kind: 'edit', added: 1, removed: 0, rows: [] } }), false, 'nor a count of a change with no lines to show');
  assert.equal(EF.counts({ counted: true, change: null }), false, 'nor a row with no change');
  assert.equal(EF.counts({ counted: false, lines: false, freed: true, change: EDIT }), false, 'nor words that are no count');
  assert.equal(EF.counts(), false);
});

test("the count and the caret are one button named for the count's words and the diff, the count no image then", () => {
  const { state, chev } = head();
  fillCount(state, EDIT, true);
  assert.equal(state.textContent, `+1 ${MINUS}1`, 'the count reads as before');
  assert.deepEqual(attrs(state), { role: 'button', tab: '0', label: '1 line added, 1 removed, diff', expanded: 'true' });
  assert.equal(state.classList.contains(EF.ON) && state.classList.contains(EF.COUNT), true);
  const [c] = carets(state);
  assert.ok(c, 'the caret is in the button, after the figures');
  assert.equal(state.children[state.children.length - 1], c);
  assert.deepEqual([c.getAttribute('viewBox'), c.getAttribute('aria-hidden'), c.children[0].getAttribute('d')], ['0 0 16 16', 'true', 'M6 4l4 4-4 4'], "the new look's caret");
  assert.equal(chev.hidden, true, "the row's own arrow is not drawn");

  fillCount(state, EDIT, false);
  assert.deepEqual(attrs(state), { role: 'button', tab: '0', label: '1 line added, 1 removed, diff', expanded: 'false' }, 'filled again, folded: the same name');
  assert.equal(carets(state).length, 1, 'one caret');
  EF.expand(state, true);
  assert.equal(state.getAttribute('aria-expanded'), 'true');
  fillCount(state, { ...EDIT, added: 1204, removed: 31 }, true);
  assert.equal(state.getAttribute('aria-label'), '1,204 lines added, 31 removed, diff', 'named again for a new count');

  const w = head();
  fillCount(w.state, NEW, true);
  assert.deepEqual(attrs(w.state), { role: 'button', tab: '0', label: '2 lines added, diff', expanded: 'true' }, "a new file's count, as the panel names it");
});

test("a write's count of lines while its card frees the row is that button, named by its words", () => {
  const { state, chev } = head();
  state.classList.add('write-lines');
  state.textContent = '2 lines';
  EF.paint(state, EF.counts({ counted: false, lines: true, freed: true, change: NEW }), true, DOC);
  assert.deepEqual(attrs(state), { role: 'button', tab: '0', label: '2 lines, diff', expanded: 'true' });
  assert.equal(state.classList.contains(EF.COUNT), true);
  assert.equal(carets(state).length, 1);
  assert.equal(chev.hidden, true);
});

test('a count that no longer folds gets back what it had: an image named for the count, with no tab stop', () => {
  const { state, chev } = head();
  fillCount(state, EDIT, true);
  PAGE_FNS.changeLabel(state, EDIT);
  EF.paint(state, false, true, DOC);
  assert.deepEqual(attrs(state), { role: 'img', tab: null, label: '1 line added, 1 removed', expanded: null }, "the count's own name, as chat.js gives it");
  assert.equal(state.classList.contains(EF.ON) || state.classList.contains(EF.COUNT), false);
  assert.equal(carets(state).length, 0);
  assert.equal(chev.hidden, false, "the row's arrow is back");

  /* Held again (claude-row-waits.js): its head no button and its arrow hidden, its state emptied, then the page paints
     it as folding nothing. */
  const b = head();
  fillCount(b.state, EDIT, true);
  b.h.removeAttribute('role');
  b.chev.hidden = true;
  b.state.textContent = '';
  PAGE_FNS.countRole(b.state, '');
  EF.paint(b.state, false, true, DOC);
  assert.deepEqual(attrs(b.state), { role: null, tab: null, label: null, expanded: null }, 'an empty state has no name of its own');
  assert.equal(b.chev.hidden, true, "the row's arrow stays hidden: the row opens nothing while it is held");

  /* How a call ended is no count: its button is not a count's. */
  const d = head();
  d.state.textContent = 'Declined';
  EF.paint(d.state, true, true, DOC);
  assert.equal(d.state.classList.contains(EF.COUNT), false);
  assert.equal(d.state.getAttribute('aria-label'), 'Declined, diff');
});

test("its look: the pill's caret and room, its words underlined in no colour, in 75% of their ink held by the keyboard or in a high contrast theme, in the text's colour pointed at", () => {
  assert.deepEqual(of(SHEET, COUNT), { 'text-decoration': 'underline transparent', 'text-underline-offset': '2px', outline: 'none' },
    "the panel underlines a button's words 2px under them; the focus ring is the button's, not one of the browser's round the words");
  /* The box that takes the pointer is every such button's, a pill's as well as a count's (claude-pill-caret-hover.test.js). */
  const box = `${PG} .tool-head > .tool-state.ended-fold::after`;
  assert.deepEqual(of(SHEET, box), {
    content: "''", position: 'absolute', top: '50%', right: 'calc(-4px - var(--cc-fold-room))', left: '-4px', height: 'max(24px, 1lh + 4px)', translate: '0 -50%',
  }, 'the box that takes the pointer');
  const ring = of(SHEET, `${PG} .tool-head > .tool-state.ended-fold:focus-visible::before`);
  for (const k of ['top', 'right', 'left', 'height', 'translate']) assert.equal(of(SHEET, box)[k], ring[k], `as the focus ring's ${k}`);
  const held = `${COUNT}:focus-visible`;
  const contrast = `${PG}.vscode-high-contrast .tool-head > .tool-state.count-fold`;
  for (const s of [held, contrast]) assert.deepEqual(of(SHEET, s), { 'text-decoration-color': 'color-mix(in srgb, currentColor 75%, transparent)' }, s);
  const over = `${COUNT}:hover`;
  assert.deepEqual(of(SHEET, over), { color: 'var(--cc-primary, var(--vscode-foreground))', 'text-decoration-color': 'currentColor' });
  /* The caret pointed at is in the text's colour on every such button, the count's words' colour then. */
  const overCaret = `${PG} .tool-head > .tool-state.ended-fold:hover > .ended-caret`;
  assert.deepEqual(of(SHEET, overCaret), { stroke: of(SHEET, over).color });
  /* Pointed at while held, or in a high contrast theme, the text's colour: as specific as those, and after them. */
  const at = (s) => SHEET.findIndex((r) => r.selector === s);
  for (const s of [held, contrast]) {
    assert.equal(compare(specificity(over), specificity(s)), 0, s);
    assert.ok(at(over) > at(s), `after ${s}`);
  }
  const caret = `${PG} .tool-head > .tool-state.ended-fold > .ended-caret`;
  assert.equal(of(SHEET, caret).stroke, 'var(--cc-quiet, var(--at-ink-quiet))', 'at rest the caret is in the quiet ink, as the count');
  assert.ok(compare(specificity(overCaret), specificity(caret)) > 0, "pointed at, the caret's ink wins over that");
  assert.ok(compare(specificity(over), specificity(`${PG} .tool-head > .tool-state`)) > 0, "and the words' over their quiet ink (claude-row-look.css)");
  assert.equal(of(LOOK, `${PG} .tool-head > .tool-state`).color, 'var(--cc-quiet, var(--at-ink-quiet))');
  for (const r of SHEET) assert.doesNotMatch(r.selector, /[+~]/, 'no sibling selector in the log');
});

test("the row's arrow after a count or a write's lines, where it is drawn, is in the count's quiet ink", () => {
  const counts = `${PG} .tool-head:has(> .tool-state > :is(.n-add, .n-del)) > .chev::before`;
  assert.equal(of(LOOK, counts).color, 'var(--cc-quiet, var(--muted))');
  assert.equal(of(LOOK, `${PG} .tool.shut-row:not(.open) > .tool-head > .chev::before`).color, 'var(--cc-quiet, var(--muted))', 'and after Command while its request waits');
  const lines = `${PG} .tool.waits-folded > .tool-head:has(> .tool-state.write-lines) > .chev::before`;
  assert.equal(of(WAITS, lines).color, 'var(--cc-quiet, var(--muted))');
  const base = '.tool-head .chev::before';
  assert.equal(of(CHAT, base).color, 'var(--muted)', "chat.css's arrow is in the muted ink");
  for (const s of [counts, lines]) assert.ok(compare(specificity(s), specificity(base)) > 0, `${s} wins over it`);
});

test('the page paints a count as that button each time it fills a call row, with what decides it known by then', () => {
  const call = '        if (EFOLD) EFOLD.paint(entry.state, EFOLD.folds({ item, words: entry.state.textContent, declined, failed: !!failedWord, change })\n'
    + "          || EFOLD.counts({ counted: !!entry.state.querySelector(':scope > :is(.n-add, .n-del, .n-lead)'), lines: !!lines, freed, waiting, change })\n"
    + '          || EFOLD.commands({ words: entry.state.textContent, shut: shut && waiting })\n'
    + '          || (listed && SCT.foldOf(entry.countEnd)), entry.open);';
  const at = PAGE.indexOf(call);
  assert.ok(at > 0, 'how a call ended, or else its count');
  const block = PAGE.lastIndexOf("      case 'tool': {", at);
  assert.ok(block > 0 && PAGE.indexOf("case 'subagent':", block) > at, "in the call's part of fill");
  for (const name of ['        const freed = ', '        const lines = ', '        const waiting = ', '        const failedWord = ', '        const shut = ', '        const listed = ']) {
    const def = PAGE.indexOf(name, block);
    assert.ok(def > block && def < at, `${name.trim()} is set before, in the same part`);
  }
  assert.ok(at > PAGE.indexOf('        else changeLabel(entry.state, change);', block), 'after the count is written and named');
  assert.ok(at > PAGE.indexOf('        if (HR) HR.paint(entry, HR.holds(item, card), freed);', block), "after the row's arrow is given back (claude-row-waits.js)");
});
