// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The / and @ lists of a Claude Code or OpenCode page as the Claude Code panel's new look draws its menus
 * (media/claude-menu-look.css): their corners and shadow, the / list's inks and lit row, the layout of a command's
 * name and the words beside it, with the sheet's place among the page's style sheets and the page's marking of an
 * action's words (chat.js panelRow); and the words of an empty list of files.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { rulesOf, of } = require('./css-rules');
const { at } = require('./page-order');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const CSS = read('claude-menu-look.css');
const RULES = rulesOf(CSS);
const PAGE = chatText.script();
const NOT_CODEX = 'body[data-look="panel"]';

test('the sheet comes after the sheets whose rules for the lists it replaces', () => {
  const me = at('claude-menu-look.css');
  assert.ok(me > 0, 'the page loads the sheet');
  for (const f of ['chat.css', 'claude-look.css', 'claude-command-rows.css', 'claude-command-sections.css', 'claude-menu-hover.css', 'claude-file-rows.css']) {
    assert.ok(at(f) >= 0 && at(f) < me, `after ${f}`);
  }
});

test('both lists have the corners of a large control and the menu shadow, as the model menu', () => {
  const d = of(RULES, `${NOT_CODEX} #menu:is([data-kind="slash"], [data-kind="at"])`);
  assert.strictEqual(d['border-radius'], '8px');
  assert.strictEqual(d['box-shadow'], 'var(--cc-menu-shadow)');
  /* The shadow the model menu has, none in a high contrast theme. */
  const look = read('claude-look.css');
  assert.match(look, /--cc-menu-shadow: 0 1px 3px #0003, 0 8px 24px #00000052;/);
  assert.match(look, /--cc-menu-shadow: 0 1px 3px #00000014, 0 8px 24px #0000001a;/);
  assert.match(look, /--cc-menu-shadow: none;/);
});

test('the / list is in the menu ink, the words beside a name in the quiet ink at full strength', () => {
  assert.strictEqual(of(RULES, `${NOT_CODEX} #menu[data-kind="slash"]`).color, 'var(--cc-menu-ink)');
  assert.strictEqual(of(RULES, `${NOT_CODEX} #menu[data-kind="slash"] .menu-item`).color, 'var(--cc-menu-ink)');
  const words = of(RULES, `${NOT_CODEX} #menu[data-kind="slash"] .menu-item :is(.menu-desc, .menu-trail, .menu-effort-now)`);
  assert.strictEqual(words.color, 'var(--cc-menu-quiet)');
  assert.strictEqual(words.opacity, '1');
});

test('the lit row of the / list is on the light fill, inside a 1px ring of the focus colour only while the keys lit it', () => {
  const d = of(RULES, `${NOT_CODEX}:not(.vscode-high-contrast) #menu[data-kind="slash"] .menu-item.active`);
  assert.strictEqual(d.background, 'var(--at-fill)');
  assert.strictEqual(d.color, 'var(--cc-menu-ink)');
  assert.strictEqual(d.outline, undefined, 'no ring under the pointer');
  /* As the panel's .activeCommandItem:not(:hover), with no ring while the pointer leads the list either. */
  const ring = of(RULES, `${NOT_CODEX}:not(.vscode-high-contrast) #menu[data-kind="slash"]:not([data-pointer-leads]) .menu-item.active:not(:hover)`);
  assert.strictEqual(ring.outline, '1px solid var(--at-accent)');
  assert.strictEqual(ring['outline-offset'], '-1px');
});

test('a command name is at least min(8.6em, 30vw) wide and wraps onto up to four lines', () => {
  const row = of(RULES, `${NOT_CODEX} #menu[data-kind="slash"] .menu-item.panel:not(.menu-switch):has(> .menu-desc)`);
  assert.strictEqual(row['flex-wrap'], 'wrap');
  assert.strictEqual(row['align-items'], 'baseline');
  assert.strictEqual(row['column-gap'], '10px');
  const name = of(RULES, `${NOT_CODEX} #menu[data-kind="slash"] .menu-item.panel > .menu-name`);
  assert.strictEqual(name['white-space'], 'normal');
  assert.strictEqual(name['-webkit-line-clamp'], '4');
  assert.strictEqual(name.overflow, 'hidden');
  assert.strictEqual(of(RULES, `${NOT_CODEX} #menu[data-kind="slash"] .menu-item.panel:has(> .menu-desc) > .menu-name`)['min-width'], 'min(8.6em, 30vw)');
  const words = of(RULES, `${NOT_CODEX} #menu[data-kind="slash"] .menu-item.panel:not(.menu-switch) > .menu-desc`);
  assert.strictEqual(words.flex, '1 1 8em');
  assert.strictEqual(words['min-width'], '3em');
  assert.strictEqual(words['line-height'], 'calc(var(--vscode-chat-font-size, 13px) + 2px)');
});

test('an action\'s words show whole or not at all', () => {
  const row = of(RULES, `${NOT_CODEX} #menu[data-kind="slash"] .menu-item.panel[data-noted="hint"]`);
  assert.strictEqual(row.overflow, 'clip');
  assert.strictEqual(row['overflow-clip-margin'], 'content-box');
  const words = of(RULES, `${NOT_CODEX} #menu[data-kind="slash"] .menu-item.panel[data-noted="hint"] > .menu-desc`);
  assert.strictEqual(words['flex-basis'], 'auto');
  assert.strictEqual(words['margin-bottom'], '-2em');
  assert.match(PAGE, /if \(!it\.trail && it\.note\) row\.dataset\.noted = 'hint';/);
});

test('an empty list of files says No files found on a Claude Code or OpenCode page, Codex keeping its words', () => {
  assert.match(PAGE, /'Unable to search files' : \(LOOK === 'codex' \? 'No file matches' : 'No files found'\)/);
});

test('the lit command\'s words are shown whole, under its name when they do not fit beside it', () => {
  const d = of(RULES, `${NOT_CODEX} #menu[data-kind="slash"] .menu-item.panel.active:not(.menu-switch):not([data-noted="hint"]) > .menu-desc`);
  assert.strictEqual(d['flex-basis'], 'auto');
  assert.strictEqual(d['white-space'], 'normal');
  assert.strictEqual(d['-webkit-line-clamp'], '5');
  assert.strictEqual(d.display, '-webkit-box');
});

test('a switch\'s words show whole or not at all, its switch staying on the name\'s line', () => {
  const d = of(RULES, `${NOT_CODEX} #menu[data-kind="slash"] .menu-item.panel.menu-switch > .menu-desc`);
  assert.strictEqual(d.display, 'flex');
  assert.strictEqual(d['flex-wrap'], 'wrap');
  assert.strictEqual(d.overflow, 'hidden');
  assert.strictEqual(d.height, d['line-height']);
  assert.strictEqual(of(RULES, `${NOT_CODEX} #menu[data-kind="slash"] .menu-item.panel.menu-switch > .menu-desc::before`).content, '""');
});

test('a switch\'s words start 10px after its name, in the column of the other rows\' words', () => {
  assert.strictEqual(of(RULES, `${NOT_CODEX} #menu[data-kind="slash"] .menu-item.panel.menu-switch:has(> .menu-desc)`)['column-gap'], '10px');
});

test('while the agent map is open the rail goes under the bar and its shade, by a mark the page sets, not a :has() on the body', () => {
  assert.strictEqual(of(RULES, `${NOT_CODEX} #rail`)['z-index'], '21', 'over the bar otherwise');
  assert.strictEqual(of(RULES, `${NOT_CODEX} #rail[data-under-shade]`)['z-index'], '6', 'under it while the map is open');
  assert.doesNotMatch(CSS, /:has\(#background/, 'no rule asks the body whether the map is open');
  const i = PAGE.indexOf("  bgEl.addEventListener('toggle', () => {");
  assert.ok(i > 0, 'the map\'s toggle handler');
  assert.match(PAGE.slice(i, PAGE.indexOf('\n  });\n', i)), /\n(?:\s*\/\*[^*]*\*\/\n)?\s*if \(rail\) rail\.toggleAttribute\('data-under-shade', bgEl\.open\);\n\s*if \(!bgEl\.open\) \{/,
    'it marks the rail first, on opening and on closing');
});
