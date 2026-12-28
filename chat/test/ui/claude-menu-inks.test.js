// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model menu's and the mode menu's inks, lines and frame on a Claude Code or OpenCode page, as the Claude Code
 * panel's new look draws them (media/claude-menu-inks.css), and the Effort row lit by the pointer over its slider
 * (media/claude-pointer-leads.js rowOf).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const PL = require('../../media/claude-pointer-leads.js');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const { at } = require('./page-order');
const { fakeEl, fire } = require('./codex-fake-page');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const SHEETS = ['chat.css', 'claude-look.css', 'claude-menu-hover.css', 'claude-menu-inks.css'];
const RULES = Object.fromEntries(SHEETS.map((f) => [f, rulesOf(chatText.sheet(f) ?? read(f))]));
const set = (selector, sheet = 'claude-menu-inks.css') => {
  assert.ok(RULES[sheet].some((r) => r.selector === selector), `${selector}: in ${sheet}`);
  return of(RULES[sheet], selector);
};
/* Whether the rule for `x` in `xs` wins over the rule for `y` in `ys` on an element both match. */
function beats(x, xs, y, ys) {
  set(x, xs);
  set(y, ys);
  const c = compare(specificity(x), specificity(y));
  if (c) return c > 0;
  return at(xs) > at(ys);
}

const CC = 'body[data-look="panel"]';
const CC_NO_HC = 'body[data-look="panel"]:not(.vscode-high-contrast)';
const HC = 'body.vscode-high-contrast[data-look="panel"]';

test('the sheet comes after the sheets whose rules for the two menus it replaces', () => {
  for (const f of ['chat.css', 'claude-look.css', 'claude-menu-hover.css']) assert.ok(at('claude-menu-inks.css') > at(f), f);
});

test('the model in use keeps the strong ink while another row is lit, and the lit row keeps the menu\'s ink', () => {
  const OLD = `${CC_NO_HC} #modelMenu .menu-item.active .menu-name`;
  assert.equal(set(OLD, 'claude-look.css').color, 'var(--cc-menu-strong)');
  const LIT = `${CC_NO_HC} #modelMenu .menu-item.active:not(.current) .menu-name`;
  const NOW = `${CC_NO_HC} #modelMenu .menu-item.current .menu-name`;
  assert.equal(set(LIT).color, 'var(--cc-menu-ink)');
  assert.equal(set(NOW).color, 'var(--cc-menu-strong)');
  assert.ok(beats(LIT, 'claude-menu-inks.css', OLD, 'claude-look.css'));
  assert.ok(beats(NOW, 'claude-menu-inks.css', OLD, 'claude-look.css'), 'the model in use while lit too');
});

test('in a high contrast theme the lit model\'s line is drawn whole and the list does not fade', () => {
  const DESC = `${HC} #modelMenu .menu-item.active .menu-desc`;
  assert.equal(set(DESC).opacity, '1');
  assert.ok(beats(DESC, 'claude-menu-inks.css', '.menu-item.active .menu-desc', 'chat.css'));
  const LIST = `${HC} #modelMenu > .model-list`;
  assert.equal(set(LIST)['mask-image'], 'none');
  assert.ok(beats(LIST, 'claude-menu-inks.css', `${CC} #modelMenu > .model-list`, 'claude-look.css'));
  assert.equal(of(RULES['claude-look.css'], 'body.vscode-high-contrast[data-look="panel"]')['--cc-menu-quiet'], 'var(--cc-primary)',
    'a high contrast theme\'s quiet ink of a menu is its text colour, drawn whole');
});

test('the mode menu: a menu\'s shadow, 5px over and under its rows, its names on 18px lines and its lines on 15px', () => {
  const MENU = set(`${CC} .mode-menu`);
  assert.equal(MENU['box-shadow'], 'var(--cc-menu-shadow)');
  assert.equal(MENU.padding, '5px 0');
  assert.equal(MENU.width, 'clamp(min(29em, 100%), 34965em - 999 * (100% - 2px), 100%)');
  assert.equal(MENU.width, set(`${CC} #modelMenu`, 'claude-look.css').width, 'as wide as the model menu');
  assert.ok(beats(`${CC} .mode-menu`, 'claude-menu-inks.css', '.mode-menu', 'chat.css'));
  const ROW = set(`${CC} .mode-menu .mode-row`);
  assert.deepEqual([ROW['margin-inline'], ROW['padding-inline'], ROW.gap, ROW['border-radius']], ['5px', '7px', '8px', '4px']);
  const NAME = set(`${CC} .mode-menu .mode-row .menu-name`);
  assert.deepEqual([NAME['line-height'], NAME.color], ['18px', 'var(--cc-menu-ink)']);
  assert.ok(beats(`${CC} .mode-menu .mode-row .menu-name`, 'claude-menu-inks.css', '.mode-row-words .menu-name', 'chat.css'));
  assert.equal(set(`${CC} .mode-menu .mode-row.current .menu-name`).color, 'var(--cc-menu-strong)');
  const DESC = set(`${CC} .mode-menu .mode-row .menu-desc`);
  assert.deepEqual([DESC['line-height'], DESC.color], ['15px', 'var(--cc-menu-quiet)']);
  assert.ok(beats(`${CC} .mode-menu .mode-row .menu-desc`, 'claude-menu-inks.css', '.mode-row-words .menu-desc', 'chat.css'));
});

test('the mode menu\'s head and keys at 12px and weight 500 in the quiet ink, its icons quiet but the one in use and its check strong', () => {
  const HEAD = set(`${CC} .mode-menu-head`);
  assert.deepEqual([HEAD['font-size'], HEAD['font-weight'], HEAD.color], ['calc(var(--vscode-chat-font-size, 13px) * 12 / 13)', '500', 'var(--cc-menu-quiet)']);
  const KEY = set(`${CC} .mode-menu-keys kbd`);
  assert.deepEqual([KEY['font-weight'], KEY.color], ['500', 'var(--cc-menu-quiet)']);
  assert.ok(beats(`${CC} .mode-menu-keys kbd`, 'claude-menu-inks.css', '.mode-menu-keys kbd', 'chat.css'));
  const ICON = `${CC} .mode-menu .mode-row > :first-child`;
  const STRONG = `${CC} .mode-menu .mode-row.current > :is(:first-child, .codicon-check)`;
  assert.equal(set(ICON).color, 'var(--cc-menu-quiet)');
  assert.equal(set(STRONG).color, 'var(--cc-menu-strong)');
  assert.ok(beats(ICON, 'claude-menu-inks.css', '.mode-row > .codicon:first-child', 'chat.css'));
  assert.ok(beats(ICON, 'claude-menu-inks.css', '.menu-item .codicon', 'chat.css'));
  assert.ok(beats(STRONG, 'claude-menu-inks.css', '.mode-row > .codicon-check', 'chat.css'));
  assert.ok(beats(STRONG, 'claude-menu-inks.css', ICON, 'claude-menu-inks.css'));
});

test('the message box keeps its focus edge while the mode menu is open', () => {
  const BOX = `${CC} #dock:has(> .mode-menu:not([hidden])) #composer`;
  assert.equal(set(BOX)['border-color'], 'var(--box-mode)');
  assert.equal(of(RULES['chat.css'], '#composer:focus-within')['border-color'], 'var(--box-mode)', 'the edge the box has with the focus in it');
  const HC_BOX = `${HC} #dock:has(> .mode-menu:not([hidden])) #composer`;
  assert.deepEqual([set(HC_BOX).outline, set(HC_BOX)['outline-offset']], ['2px solid var(--box-mode)', '-1px']);
  assert.deepEqual(of(RULES['chat.css'], 'body.vscode-high-contrast #composer:focus-within').outline, '2px solid var(--box-mode)');
});

test('the pointer over the effort slider lights the Effort row, which the list\'s rows then lose', () => {
  const doc = fakeEl('#document');
  doc.documentElement = fakeEl('html');
  const menu = fakeEl('div');
  const rows = [0, 1, 2].map(() => { const r = fakeEl('div'); menu.append(r); return r; });
  const box = fakeEl('div');
  const label = fakeEl('span');
  const slider = fakeEl('div');
  box.append(label, slider);
  menu.append(box);
  doc.append(menu);
  const all = [...rows, label];
  const picked = [];
  PL.leadLists(doc, [{ el: menu, rows: () => all, pick: (r) => picked.push(all.indexOf(r)),
    rowOf: (t) => (box.contains(t) ? label : null) }]);
  rows[0].classList.add('active');
  fire(doc, 'mousemove', { target: slider });
  assert.deepEqual(all.map((r) => r.classList.contains('active')), [false, false, false, true]);
  assert.deepEqual(picked, [3]);
  fire(doc, 'mousemove', { target: rows[1] });
  assert.deepEqual(all.map((r) => r.classList.contains('active')), [false, true, false, false]);
});

test('a list with no rowOf lights nothing over what is in none of its rows', () => {
  const doc = fakeEl('#document');
  doc.documentElement = fakeEl('html');
  const menu = fakeEl('div');
  const row = fakeEl('div');
  const other = fakeEl('div');
  menu.append(row, other);
  doc.append(menu);
  const picked = [];
  PL.leadLists(doc, [{ el: menu, rows: () => [row], pick: (r) => picked.push(r) }]);
  fire(doc, 'mousemove', { target: other });
  assert.deepEqual(picked, []);
});

test('the page wires the effort slider to the Effort row of its model list', () => {
  const js = chatText.script();
  assert.match(js, /rowOf: \(t\) => \(effortBox\.contains\(t\) && modelRows\(\)\.find\(\(r\) => effortBox\.contains\(r\)\)\) \|\| null/);
});

test('the model in use is checked with a drawn check in the strong ink on a Claude Code or OpenCode page, the codicon on a Codex page', () => {
  const js = chatText.script();
  assert.match(js, /if \(current\) row\.append\(LOOK === 'codex' \? icon\('check'\) : drawnCheck\(\)\);/);
  assert.match(js, /function drawnCheck\(\) \{[^}]*'model-check'[^}]*'stroke-width', '1\.25'[^}]*'M2\.625 8L6\.75 12\.375L13\.375 3\.625'/, 'the panel\'s check, in 1.25px strokes');
  const CHECK = set(`${CC} #modelMenu .model-check`);
  assert.deepEqual([CHECK.flex, CHECK.width, CHECK.height, CHECK.color], ['none', '16px', '16px', 'var(--cc-menu-strong)']);
});

test('Plan\'s icon is the panel\'s scroll and Manual\'s its raised hand, drawn on 20 units through a 16-unit view box; the other modes keep their icons', () => {
  const js = chatText.script();
  assert.match(js, /plan: 'plan', auto: 'auto'/);
  /* Each in its own box and line width (claude-official-glyphs.test.js checks how modeIcon draws them). */
  assert.match(js, /\n    plan: Object\.freeze\(\{ view: '2 2 16 16', line: 1\.25, d: \['M14\.375 12\.62L14\.375 5\.22C/);
  assert.match(js, /\n    hand: Object\.freeze\(\{ view: '2 2 16 16', line: 1\.25, d: \['M16\.375 10\.35L16\.375 7\.406C/);
  assert.equal((js.match(/\n    plan: /g) || []).length, 1, 'drawn once');
  assert.match(js, /acceptEdits: 'code'/);
});
