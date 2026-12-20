// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The blue dot before the title of a card folded to it on a Claude Code or OpenCode page (media/claude-folded-dot.css),
 * as the Claude Code panel's new look draws it: 6px across, 8px before the words, centred on the title's line, in the
 * panel's blue held to a lightness of .7 and a chroma of .16 in a dark and a high contrast dark theme and to a lightness
 * of .55 in a light and a high contrast light one, in the text colour with forced colours. A request's folded title is
 * one line cut with an ellipsis, 4px under the card's top padding; a question's folded card has the dot first in its
 * row of headers. Only on a card that waits; a Codex page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const { at } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const CSS = read('claude-folded-dot.css');
const RULES = rulesOf(CSS);
/* On a Codex page the shell call row sets the page's tokens on itself (claude-shell-frame.test.js tests those). */
const SHELL_ROW = /^(:root\S* )?body\S*\[data-look=\"(?:codex|panel)\"\]\S* (\.tool\.cc-shell|\.permission)$/;
const LOOK = rulesOf(read('claude-look.css')).filter((r) => !SHELL_ROW.test(r.selector));
const CHAT_CSS = rulesOf(chatText.style());
const PAGE = chatText.script();

const P = 'body[data-look="panel"]';
const TITLE = `${P} .permission.folded:not(.settled) > .perm-title`;
const DOT = `${TITLE}::before`;
const QDOT = `${P} .question.cc-ask.cc-tabs.q-folded > .q-card-head::before`;

/* The rules inside the sheet's @media (forced-colors: active) block. */
function forcedRules() {
  const text = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const start = text.indexOf('@media (forced-colors: active)');
  assert.ok(start >= 0, 'the sheet has a block for forced colours');
  const open = text.indexOf('{', start);
  let depth = 1, j = open + 1;
  while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
  return rulesOf(text.slice(open + 1, j - 1));
}

test('the page loads the sheet after chat.css and claude-look.css', () => {
  assert.ok(at('claude-folded-dot.css') > at('chat.css'));
  assert.ok(at('claude-folded-dot.css') > at('claude-look.css'));
});

test('the panel\'s blue and the mark drawn in it are claude-look.css\'s, the light formula in a light and a high contrast light theme only', () => {
  const page = of(LOOK, P);
  assert.equal(page['--cc-status-pending'], '#3b82f6');
  assert.equal(page['--cc-waiting-mark'], 'oklch(from var(--cc-status-pending) .7 .16 h)');
  const light = LOOK.filter((r) => r.decl['--cc-waiting-mark'] === 'oklab(from var(--cc-status-pending) .55 a b)').map((r) => r.selector);
  assert.deepEqual(light, ['body.vscode-light[data-look="panel"]', 'body.vscode-high-contrast-light[data-look="panel"]']);
  /* A high contrast dark theme's body has neither class, and so keeps the dark formula. */
  assert.ok(!LOOK.some((r) => '--cc-waiting-mark' in r.decl && /vscode-high-contrast(?!-light)/.test(r.selector)), 'no value for a high contrast dark theme of its own');
  assert.ok(!RULES.some((r) => '--cc-status-pending' in r.decl || '--cc-waiting-mark' in r.decl), 'the sheet declares neither');
});

test('a request\'s folded title is one line cut with an ellipsis, 4px under the card\'s top padding, not positioned', () => {
  assert.deepEqual(of(RULES, TITLE), { 'padding-top': '4px', 'padding-bottom': '0', 'padding-left': '14px', 'white-space': 'nowrap', overflow: 'hidden', 'text-overflow': 'ellipsis' });
  /* claude-look.css's rule for an open card's title sets its other sides; this one outweighs it. */
  const open = `body[data-agent] .permission:not(.settled) .perm-title`;
  assert.equal(of(LOOK, open).display, 'block');
  assert.equal(of(LOOK, open)['padding-right'], '28px');
  assert.ok(compare(specificity(TITLE), specificity(open)) > 0, 'the folded title\'s rule outweighs the open card\'s');
  /* The fold button is in the title and placed in the card, which is positioned: a positioned title would move it. */
  assert.match(PAGE, /entry\.heading\.replaceChildren\([^\n]*, entry\.fold\);/);
  assert.equal(of(LOOK, `body[data-agent] .permission:not(.settled) .perm-fold`).position, 'absolute');
  assert.equal(of(CHAT_CSS, '.permission:not(.settled)').position, 'sticky');
  assert.ok(!RULES.some((r) => r.selector.includes('.perm-title') && 'position' in r.decl), 'the sheet positions neither the title nor its dot');
});

test('what a folded title names runs on in its line, not a block of balanced lines of its own', () => {
  const name = `${TITLE} .tool-name`;
  assert.deepEqual(of(RULES, name), { display: 'inline', 'text-wrap': 'inherit' });
  /* The open card's rule makes it a block that wraps whatever the title's white-space: text-wrap sets the wrap mode. */
  const open = `body[data-agent] .permission:not(.settled) .perm-title .tool-name`;
  assert.deepEqual(of(LOOK, open), { display: 'inline-block', 'text-wrap': 'balance' });
  assert.ok(compare(specificity(name), specificity(open)) > 0, 'the folded rule outweighs the open card\'s');
});

test('the dot of a request\'s folded title: 6px, 8px before the words, centred on the line, in the mark\'s colour', () => {
  const d = of(RULES, DOT);
  assert.deepEqual(d, { content: "''", float: 'left', width: '6px', height: '6px', margin: 'calc(.5lh - 3px) 8px 0 -14px', 'border-radius': '50%', background: 'var(--cc-waiting-mark)' });
  /* The panel's dot takes the 14px of the title's left padding, and its top is 1px plus half a line under the top of a
     title with 4px over its line: here 4px of padding and the margin, for a line of 21px. */
  assert.equal(parseFloat(d.width) + parseFloat(d.margin.split(' ').slice(-3)[0]), 14);
  const lh = 21;
  const top = parseFloat(of(RULES, TITLE)['padding-top']) + (0.5 * lh - 3);
  assert.equal(top, 1 + 0.5 * lh);
  assert.equal(top + parseFloat(d.height) / 2, parseFloat(of(RULES, TITLE)['padding-top']) + lh / 2, 'its middle is the middle of the line');
});

test('a question\'s folded card has the dot first in its row of headers, which centres its items', () => {
  assert.deepEqual(of(RULES, QDOT), { content: "''", flex: 'none', width: '6px', height: '6px', 'margin-right': '8px', 'border-radius': '50%', background: 'var(--cc-waiting-mark)' });
  assert.deepEqual(of(CHAT_CSS, '.q-card-head'), { display: 'flex', 'align-items': 'center', gap: '2px', 'font-weight': '700' });
});

test('with forced colours the dot is the text colour, its fill kept', () => {
  const forced = forcedRules();
  for (const sel of [DOT, QDOT]) assert.deepEqual(of(forced, sel), { 'forced-color-adjust': 'none', background: 'CanvasText' }, sel);
});

test('only a card that waits is folded and dotted, and no rule of the sheet is for a Codex page', () => {
  assert.match(PAGE, /const folded = !decided && foldedAsks\.includes\(item\.requestId\);/);
  assert.match(PAGE, /entry\.el\.className = `permission\$\{decided \? ` settled tl decision-\$\{item\.decision\}` : ''\}\$\{folded \? ' folded' : ''\}`;/);
  assert.match(PAGE, /entry\.el\.classList\.toggle\('q-folded', !decided && !!entry\.askFolded\);/);
  for (const r of [...RULES, ...forcedRules()]) assert.match(r.selector, /^body(\.[\w-]+)?\[data-look="panel"\]/, r.selector);
});
