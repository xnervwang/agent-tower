// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a call ended and the arrow after it, on a Claude Code or OpenCode page, as the Claude Code panel's new look draws
 * the row of an edit or a write that did not end done (media/claude-ended-fold.js, media/claude-ended-fold.css, wired in
 * media/chat.js): where the row's box is the lines of its change, its pill (Declined, Stopped, Interrupted) and the new
 * look's caret after it are one button named "Declined, diff", expanded while the change shows; the caret 3px after the
 * pill, its right edge 2px past the words' column, the row's own arrow not drawn. Any other row keeps its state.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const EF = require('../../media/claude-ended-fold.js');
const P = require('../../media/chat.js');
const { fakeEl } = require('./codex-fake-page');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const { at } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const PAGE = chatText.script();
const SHEET = rulesOf(read('claude-ended-fold.css'));
const LOOK = rulesOf(read('claude-row-look.css'));
const CHAT = rulesOf(chatText.style());

const PG = 'body[data-look="panel"]';
const FOLD = `${PG} .tool-head > .tool-state.ended-fold`;
const NO = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
/* An edit's lines (view-model.js changeOf). */
const EDIT = Object.freeze({ kind: 'edit', path: '/w/README.md', added: 1, removed: 1, rows: Object.freeze([{ k: '-', t: '# old' }, { k: '+', t: '# new' }]) });

/* The page's document for the caret: elements made as the page makes them. */
const DOC = { createElementNS: (ns, tag) => Object.assign(fakeEl(tag), { ns }) };
/* A call row's head as chat.js makes it: its state's words, then the row's arrow and the buttons after it. */
function head(words) {
  const h = fakeEl('div');
  h.className = 'tool-head';
  h.setAttribute('role', 'button');
  const state = fakeEl('span');
  state.className = 'tool-state';
  state.textContent = words;
  const chev = fakeEl('span');
  chev.className = 'chev';
  h.append(fakeEl('span'), state, chev, fakeEl('span'));
  return { h, state, chev };
}
const carets = (state) => state.children.filter((c) => c.getAttribute('class') === EF.CARET);

test('a row ends in the pill that folds its change where its call did not end done and its box is its lines', () => {
  const declined = (item) => P.outcomeOf('Claude Code', item);
  const edit = { kind: 'tool', name: 'Edit', state: 'error', result: NO, change: EDIT };
  assert.deepEqual(declined(edit), { label: 'Declined', reason: '' });
  assert.equal(EF.folds({ item: edit, words: 'Declined', declined: declined(edit), change: EDIT }), true, 'an edit you declined');
  const stopped = { kind: 'tool', name: 'Edit', state: 'aborted', result: '', change: EDIT };
  assert.equal(EF.folds({ item: stopped, words: 'Stopped', declined: declined(stopped), change: EDIT }), true, 'one stopped before its answer, as its turn ended');
  const cut = { kind: 'tool', name: 'Write', state: 'aborted', result: '[Request interrupted by user for tool use]', change: EDIT };
  assert.deepEqual(declined(cut), { label: 'Interrupted', reason: '' });
  assert.equal(EF.folds({ item: cut, words: 'Interrupted', declined: declined(cut), change: EDIT }), true, 'a write interrupted');
  const said = { kind: 'tool', name: 'Edit', state: 'error', outcome: 'interrupted', change: EDIT };
  assert.equal(EF.folds({ item: said, words: 'Stopped', declined: declined(said), change: EDIT }), true, 'the engine saying it was stopped');

  assert.equal(EF.folds({ item: { state: 'done', change: EDIT }, words: '+1 -1', declined: null, change: EDIT }), false, 'an edit that went through keeps its counts');
  assert.equal(EF.folds({ item: { state: 'error', result: 'Error: no such file', change: EDIT }, words: '', declined: null, change: EDIT }), false, 'a failed edit has no words there');
  assert.equal(EF.folds({ item: { state: 'done', outcome: 'approved' }, words: 'Approved', declined: { label: 'Approved' }, change: EDIT }), false, 'an approved plan ended done');
  const bash = { kind: 'tool', name: 'Bash', state: 'error', result: NO };
  assert.equal(EF.folds({ item: bash, words: 'Declined', declined: declined(bash), change: null }), false, 'a declined command has no change to fold');
  assert.equal(EF.folds({ item: edit, words: 'Declined', declined: declined(edit), change: { kind: 'write', rows: [] } }), false, 'nor a change without lines');
  assert.equal(EF.folds({ item: edit, words: '', declined: declined(edit), change: EDIT }), false, 'nor a state without words');
  assert.equal(EF.folds(), false);
});

test('the pill and the caret are one button named for the words and the diff, expanded while the change shows', () => {
  assert.equal(EF.label('Declined'), 'Declined, diff');
  assert.equal(EF.label(' Stopped '), 'Stopped, diff');
  const { state, chev } = head('Declined');
  EF.paint(state, true, true, DOC);
  assert.equal(state.classList.contains(EF.ON), true);
  assert.deepEqual([state.getAttribute('role'), state.getAttribute('tabindex'), state.getAttribute('aria-label'), state.getAttribute('aria-expanded')],
    ['button', '0', 'Declined, diff', 'true']);
  assert.equal(state.textContent, 'Declined', 'its words are the pill as before');
  const [c] = carets(state);
  assert.ok(c, 'the caret is in the button, after the words');
  assert.deepEqual([c.ns, c.tagName, c.getAttribute('viewBox'), c.getAttribute('aria-hidden'), c.children[0].getAttribute('d')],
    ['http://www.w3.org/2000/svg', 'SVG', '0 0 16 16', 'true', 'M6 4l4 4-4 4'], "the new look's caret, which a screen reader does not read");
  assert.equal(chev.hidden, true, "the row's own arrow is not drawn");

  EF.expand(state, false);
  assert.equal(state.getAttribute('aria-expanded'), 'false', 'folded');
  EF.paint(state, true, true, DOC);
  assert.equal(carets(state).length, 1, 'painted again, still one caret');
  state.textContent = 'Declined';
  EF.paint(state, true, false, DOC);
  assert.equal(carets(state).length, 1, 'its words written again, the caret again after them');
  assert.equal(state.getAttribute('aria-expanded'), 'false');

  const other = head('Fetched').state;
  EF.expand(other, true);
  assert.equal(other.getAttribute('aria-expanded'), null, 'any other state is not expanded');
});

test('a state that no longer folds a change gets back what it had, and keeps what chat.js gave it since', () => {
  const { state, chev } = head('Declined');
  EF.paint(state, true, true, DOC);
  state.textContent = '';
  state.setAttribute('role', 'img');
  state.setAttribute('aria-label', 'Added 1 line, removed 1 line');
  EF.paint(state, false, true, DOC);
  assert.equal(state.classList.contains(EF.ON), false);
  assert.deepEqual([state.getAttribute('role'), state.getAttribute('aria-label'), state.getAttribute('aria-expanded'), state.getAttribute('tabindex')],
    ['img', 'Added 1 line, removed 1 line', null, null], "a count's name stays");
  assert.equal(chev.hidden, false, "the row's arrow is back");

  const b = head('Declined');
  EF.paint(b.state, true, false, DOC);
  b.state.dataset.opens = 'output';
  EF.paint(b.state, false, false, DOC);
  assert.deepEqual([b.state.getAttribute('role'), b.state.getAttribute('aria-label'), b.state.getAttribute('tabindex')], [null, null, '0'], 'words that open something keep their tab stop');
  assert.equal(carets(b.state).length, 0, 'and no caret');

  const c = head('No output');
  c.state.setAttribute('role', 'img');
  EF.paint(c.state, false, false, DOC);
  assert.equal(c.state.getAttribute('role'), 'img', 'a state never folded is left alone');
});

test("the caret is the panel's small icon 3px after the pill, its right edge 2px past the words' column, in the quiet ink, down while open", () => {
  const fold = of(SHEET, FOLD);
  assert.equal(fold['--cc-fold-icon'], 'clamp(10px, round(down, var(--vscode-chat-font-size, 13px) - 1px, 2px), 24px)', "the panel's small icon: 12px at the chat's 13px");
  assert.equal(fold['--cc-fold-icon'], of(CHAT, 'body .tool-head > .tool-request .thought-caret').width, "as big as Request's caret, the same icon of the panel");
  assert.equal(fold['--cc-fold-gap'], '3px');
  assert.equal(fold['--cc-fold-tuck'], '2px');
  assert.equal(fold['--cc-fold-room'], 'calc(var(--cc-fold-gap) + var(--cc-fold-icon) - var(--cc-fold-tuck))');
  assert.equal(fold['margin-right'], 'var(--cc-fold-room)', 'the pill stands in by the caret and its gap, less the 2px it reaches past');

  const caret = of(SHEET, `${FOLD} > .ended-caret`);
  assert.deepEqual(caret, {
    position: 'absolute', top: 'calc(50% - var(--cc-fold-icon) / 2)', left: 'calc(100% + var(--cc-fold-gap))', width: 'var(--cc-fold-icon)', height: 'var(--cc-fold-icon)',
    fill: 'none', stroke: 'var(--cc-quiet, var(--at-ink-quiet))', 'stroke-width': '1.67', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'pointer-events': 'none',
  }, 'outside the pill, so that its fill and its edge are round the words alone, at the middle of their line, placed by its top and not by a translation');
  assert.equal(of(LOOK, `${PG} .tool-head > .tool-state`).color, caret.stroke, "the quiet ink of the row's words at its end");
  assert.deepEqual(of(SHEET, `${PG} .tool.open > .tool-head > .tool-state.ended-fold > .ended-caret`), { rotate: '90deg' }, 'down while the change shows');
});

test("held by the keyboard, the button has the page's focus ring round the pill and the caret", () => {
  const ring = of(SHEET, `${FOLD}:focus-visible::before`);
  assert.deepEqual(ring, {
    content: "''", position: 'absolute', top: '50%', right: 'calc(-4px - var(--cc-fold-room))', left: '-4px', height: 'max(24px, 1lh + 4px)', translate: '0 -50%',
    padding: '0', 'border-radius': '6px', outline: 'var(--at-focus-outline, 1px solid var(--vscode-focusBorder))', 'outline-offset': '-1px', background: 'none', 'box-shadow': 'none',
  });
  assert.equal(of(CHAT, PG)['--at-focus-outline'], '1px solid var(--at-accent)', "the page's focus ring: 1px of the panel's accent");
  assert.equal(of(CHAT, `body.vscode-high-contrast${PG.slice(4)}`)['--at-focus-outline'], '2px solid var(--at-accent)', '2px in a high contrast theme');
  const base = `${PG} .tool-head > .tool-state::before`;
  assert.ok(Object.keys(of(LOOK, base)).length > 0, "claude-row-look.css's arrow before a state's words");
  assert.ok(compare(specificity(`${FOLD}:focus-visible::before`), specificity(base)) > 0, 'the edge over that arrow, whose place it takes here');
});

test("the row's arrows before and after the words give way to the caret: drawn only while the row's own arrow is", () => {
  const hover = LOOK.filter((r) => /> \.tool-state:not\(:empty\)::before$/.test(r.selector) && r.decl.content);
  assert.ok(hover.length >= 2, 'the arrow before the words while the row is pointed at, right and down');
  for (const r of hover) assert.match(r.selector, /:has\(> \.chev:not\(\[hidden\]\)\)/, r.selector);
  assert.equal(of(LOOK, `${PG} .tool-head:has(> .tool-state:not(:empty)) > .chev::before`).content, 'none', 'nor is the arrow at the end drawn after words');
  for (const r of SHEET) assert.doesNotMatch(r.selector, /[+~]/, 'no sibling selector in the log');
});

test('the page paints the button on a Claude Code or OpenCode page, not on a Codex one, and loads the files in their order', () => {
  assert.match(PAGE, /const EFOLD = LOOK === 'panel' && window\.ClaudeEndedFold \? window\.ClaudeEndedFold : null;/);
  const painted = PAGE.indexOf('        if (EFOLD) EFOLD.paint(entry.state, EFOLD.folds({ item, words: entry.state.textContent, declined, failed: !!failedWord, change })\n');
  assert.ok(painted > 0, 'each time the row is filled');
  assert.ok(painted > PAGE.indexOf("        if (!entry.state.firstElementChild) countRole(entry.state, '');") && painted > PAGE.indexOf("        if (opensWords) { entry.state.dataset.opens = opensWords;"),
    "after its words are written and named, and after words that open something are made a link, whose tab stop it keeps");
  const held = PAGE.indexOf('HR.paint(entry, HR.holds(item, ');
  assert.ok(held > 0 && painted > held, "after the row's arrow is given back to a row whose request no longer waits (claude-row-waits.js), so that it stays hidden");
  assert.ok(painted < PAGE.indexOf("case 'subagent':", painted), "in the call's part of fill");
  assert.match(PAGE, /function setOpen\(entry, open\) \{\n\s+entry\.open = open;\n\s+entry\.el\.classList\.toggle\('open', open\);\n\s+entry\.head\.setAttribute\('aria-expanded', open \? 'true' : 'false'\);\n\s+if \(EFOLD\) EFOLD\.expand\(entry\.state, open\);/,
    'expanded or folded with the row');
  assert.ok(at('claude-ended-fold.js') >= 0 && at('claude-ended-fold.js') < at('chat.js'));
  assert.ok(at('claude-ended-fold.css') > at('claude-row-look.css') && at('claude-ended-fold.css') > at('claude-open-diff.css'), 'after the sheets whose rules it replaces');
});
