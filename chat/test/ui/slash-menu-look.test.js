// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The command menu's text sizes and where its list stands when drawn (media/chat.css, media/chat.js renderMenu):
 *   sizes      as Claude Code's panel's new look sizes them, relative to the rows' text: a section's name at 12/13
 *              in weight 500 (600 in a high contrast theme), the words beside a row's name at .85, Switch model's
 *              model at its right at 12/13; on a Codex page too, the menu being one all the pages share
 *   scrolling  a list opened anew starts at its top, as does the command menu for other words typed; drawn again for
 *              the same words it stays where it was; the lit row comes into view the least way, a section's first row
 *              with the section's name over it and the list's first row with the list at its top
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { el } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* The declarations of the rule whose selector is exactly `selector`, as name -> value. */
function ruleOf(selector) {
  const at = CSS.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, `chat.css has a rule for ${selector}`);
  const body = CSS.slice(CSS.indexOf('{', at) + 1, CSS.indexOf('}', at));
  return Object.fromEntries(body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const i = d.indexOf(':');
    return [d.slice(0, i).trim(), d.slice(i + 1).trim()];
  }));
}
/* A CSS length at a row text size of 13px, the usual one: `calc(1em * 12 / 13)` and `.85em` as px. */
function px(value) {
  const calc = /^calc\(1em \* (\d+) \/ (\d+)\)$/.exec(value);
  if (calc) return Math.round((13 * Number(calc[1]) / Number(calc[2])) * 100) / 100;
  const em = /^(\d*\.?\d+)em$/.exec(value);
  assert.ok(em, `a length in em: ${value}`);
  return Math.round(13 * Number(em[1]) * 100) / 100;
}

/* ---------- sizes ---------- */

test("on a Claude Code or OpenCode page a section's name is 12px at weight 500, as the panel's new look draws it", () => {
  const head = ruleOf('body:not([data-agent="Codex"]) #menu .model-group-label.panel-section');
  assert.equal(px(head['font-size']), 12);
  assert.equal(head['font-weight'], '500');
  const contrast = ruleOf('body.vscode-high-contrast:not([data-agent="Codex"]) #menu .model-group-label.panel-section');
  assert.equal(contrast['font-weight'], '600', 'heavier in a high contrast theme, as the panel draws it there');
  assert.match(CSS, /\n\.model-group-label \{[^}]*font-size: 0\.85em;/, 'the other lists keep their headings as they were');
});

test("on a Claude Code or OpenCode page the words beside a row's name are 11.05px and Switch model's model 12px", () => {
  assert.equal(px(ruleOf('body:not([data-agent="Codex"]) #menu .menu-item.slash.panel .menu-desc')['font-size']), 11.05);
  assert.equal(px(ruleOf('body:not([data-agent="Codex"]) #menu .menu-item.slash.panel .menu-trail')['font-size']), 12);
  /* The panel's rows are the ones renderMenu draws through panelRow, a note with .menu-desc and a model with .menu-trail. */
  assert.match(PAGE, /row\.append\(matchName\('', it\.label, q\), it\.trail \? el\('span', 'menu-trail', it\.trail\) : matchDesc\(it\.label, it\.note \|\| '', q\)\);/);
  assert.match(PAGE, /const row = el\('div', `menu-item slash panel\$\{it\.page \? ' page' : ''\}/);
});

test("on a Codex page a section's name is 12px at weight 500 and a row's words 11.05px, as on the other pages", () => {
  const head = ruleOf('body[data-agent="Codex"] #menu[data-kind="slash"] .model-group-label.panel-section');
  assert.equal(px(head['font-size']), 12);
  assert.equal(head['font-weight'], '500');
  assert.equal(ruleOf('body.vscode-high-contrast[data-agent="Codex"] #menu[data-kind="slash"] .model-group-label.panel-section')['font-weight'], '600',
    'heavier in a high contrast theme, as on the other pages');
  assert.equal(px(ruleOf('body[data-agent="Codex"] #menu[data-kind="slash"] .menu-item.slash .menu-desc')['font-size']), 11.05);
});

/* ---------- scrolling ---------- */

/* The page's closeMenu and renderMenu (media/chat.js), run on a list of `rows`, each { y, h, head }: where it stands in
   the list's content, how high it is and whether a section's name, 24px high, is right over it. The list is 300px
   high, at y 100 on the page, with a 1px border; its scrollTop is kept within what its content allows, and kept while
   it is hidden, as the browser keeps it. */
function stage(rows, kind = 'slash', agent = 'Claude Code') {
  const height = rows.reduce((m, r) => Math.max(m, r.y + r.h), 0) + 4;
  const menuEl = el('div', 'menu');
  menuEl.hidden = true;
  let scroll = 0;
  Object.defineProperty(menuEl, 'scrollTop', {
    get: () => scroll,
    set: (v) => { scroll = Math.max(0, Math.min(Number(v) || 0, height - 300)); },
  });
  Object.assign(menuEl, { clientHeight: 300, clientTop: 1, getBoundingClientRect: () => ({ top: 100, bottom: 402, left: 0, right: 400, height: 302, width: 400 }) });
  const at = (y, h) => () => ({ top: 101 + y - scroll, bottom: 101 + y + h - scroll, left: 1, right: 399, height: h, width: 398 });
  let current = null;
  const draw = (it, i) => {
    const row = el('div', `menu-item slash panel${i === current.index ? ' active' : ''}`);
    row.getBoundingClientRect = at(it.y, it.h);
    if (!it.head) return [row];
    const head = el('div', 'model-group-label panel-section');
    head.getBoundingClientRect = at(it.y - 24, 24);
    return [head, row];
  };
  const names = ['menu', 'CX', 'CH', 'C', 'AGENT', 'LOOK', 'NEW_LOOK', 'el', 'icon', 'reviewState', 'menuEl', 'fileTimer', 'panelRow', 'matchName', 'matchDesc', 'VR', 'programVersion', 'slashAsked', 'api'];
  const close = PAGE.slice(PAGE.indexOf('  function closeMenu() {'), PAGE.indexOf('  /* The slash commands this page runs itself.'));
  const render = PAGE.slice(PAGE.indexOf('  function renderMenu() {'), PAGE.indexOf('\n  function updateMenu() {'));
  assert.ok(close.length > 0 && render.length > 0, 'the page has closeMenu and renderMenu');
  const page = new Function(...names, `${close}\n${render}\nreturn { closeMenu, renderMenu, set: (m) => { menu = m; } };`)(
    null, null, null, {}, agent, agent === 'Codex' ? 'codex' : 'panel', agent !== 'Codex', el, el, {}, menuEl, 0, draw, () => el('span'), () => el('span'), null, '', false, { postMessage: () => {} });
  const items = rows.map((r) => ({ ...r, panel: true, name: `r${r.y}` }));
  return {
    menuEl,
    get scrollTop() { return scroll; },
    scrollBy: (v) => { menuEl.scrollTop = scroll + v; },
    toBottom: () => { menuEl.scrollTop = height; },
    /* The menu drawn for `query` with row `index` lit (-1 for none). */
    draw: (query = '', index = -1) => {
      current = { kind, items, index, token: { start: 0, end: query.length + 1, query } };
      page.set(current);
      page.renderMenu();
    },
    close: () => page.closeMenu(),
  };
}
/* Eight sections of four 26px rows, each section's name 24px over its first row, as the panel's command menu has,
   after the list's 4px of padding. */
function sections() {
  const rows = [];
  let y = 4;
  for (let s = 0; s < 8; s += 1) {
    y += 24;
    for (let r = 0; r < 4; r += 1) { rows.push({ y, h: 26, head: r === 0 }); y += 26; }
  }
  return rows;
}

test('the command menu scrolled to its end, closed and opened again starts at its top', () => {
  const m = stage(sections());
  m.draw('');
  assert.equal(m.scrollTop, 0, 'opened at its top');
  m.toBottom();
  const end = m.scrollTop;
  assert.ok(end > 500, `scrolled to its end (${end})`);
  m.close();
  assert.equal(m.menuEl.hidden, true);
  m.draw('');
  assert.equal(m.scrollTop, 0, 'opened again at its top, not where it was left');
  m.scrollBy(300);
  m.close();
  m.draw('');
  assert.equal(m.scrollTop, 0, 'and from part way down too');
});

test('the command menu drawn again for the same words stays where it was; other words start it at its top', () => {
  const m = stage(sections());
  m.draw('');
  m.scrollBy(300);
  m.draw('');
  assert.equal(m.scrollTop, 300, 'a switch flipped or the options come: the list stays where it was');
  m.draw('c');
  assert.equal(m.scrollTop, 0, 'a letter typed: the list starts at its top, as the panel draws it for the new words');
  m.scrollBy(120);
  m.draw('c');
  assert.equal(m.scrollTop, 120, 'drawn again for the same letter: where it was');
  m.draw('c', 0);
  assert.equal(m.scrollTop, 0, 'the first row lit: the list back at its top, its section\'s name in view');
});

test('the keys moving the lit row bring it into view the least way, a section\'s first row with its name over it', () => {
  const rows = sections();
  const m = stage(rows);
  m.draw('');
  m.draw('', 0);
  assert.equal(m.scrollTop, 0, 'the first row lit: the list at its top, its section\'s name in view');
  m.draw('', 3);
  assert.equal(m.scrollTop, 0, 'a row in view lit: nothing moves');
  m.draw('', 12);
  const low = rows[12];
  assert.equal(m.scrollTop, low.y + low.h - 300, 'a row below the view lit: the list moves just far enough to show it at the bottom');
  m.draw('', 31);
  const last = rows[31];
  assert.equal(m.scrollTop, last.y + last.h - 300, 'Up from no row lit: the last row at the bottom of the view');
  m.draw('', 8);
  assert.equal(m.scrollTop, rows[8].y - 24, 'a section\'s first row above the view lit: it comes in with its section\'s name over it');
  m.draw('', 9);
  assert.equal(m.scrollTop, rows[8].y - 24, 'the next row, in view: nothing moves');
  m.scrollBy(400);
  m.draw('', 9);
  assert.equal(m.scrollTop, rows[9].y, 'a row that is no section\'s first above the view: it comes in at the top');
  m.draw('', 31);
  m.draw('', 0);
  assert.equal(m.scrollTop, 0, 'Down from the last row round to the first: the list back at its top');
});

test('a list of another kind opened anew starts at its top too, and a Codex page\'s command menu as well', () => {
  const at = stage(sections(), 'at');
  at.draw('');
  at.toBottom();
  at.close();
  at.draw('');
  assert.equal(at.scrollTop, 0, 'the list of files opened again at its top');
  const codex = stage(sections(), 'slash', 'Codex');
  codex.draw('', 0);
  codex.toBottom();
  codex.close();
  codex.draw('', 0);
  assert.equal(codex.scrollTop, 0, 'a Codex page\'s command menu opened again at its top, its first row lit, as Codex\'s composer draws its list anew');
  codex.draw('', 6);
  assert.equal(codex.scrollTop, 0, 'a row in view lit there: nothing moves');
  codex.draw('', 20);
  const rows = sections();
  assert.equal(codex.scrollTop, rows[20].y + rows[20].h - 300, 'a row below the view lit: just far enough');
});

test("on a Claude Code or OpenCode page Switch model's model is cut to the row and the / list never scrolls sideways", () => {
  const trail = ruleOf('body:not([data-agent="Codex"]) #menu .menu-item.slash.panel .menu-trail');
  assert.equal(trail.flex, '0 1 auto', 'the model gives way to the row rather than widening the list');
  assert.equal(trail['min-width'], '0');
  assert.equal(trail.overflow, 'hidden');
  assert.equal(trail['white-space'], 'nowrap');
  assert.equal(trail['text-overflow'], 'ellipsis');
  assert.equal(ruleOf('body:not([data-agent="Codex"]) #menu[data-kind="slash"]')['overflow-x'], 'hidden', 'no sideways scroll bar under the list');
});
