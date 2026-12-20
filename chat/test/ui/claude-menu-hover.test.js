// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code or OpenCode page's menus under the pointer, as the Claude Code panel's new look draws them
 * (media/claude-pointer-leads.js, media/claude-menu-hover.css). The / and @ lists and the model list light the row the
 * pointer moves onto and are marked data-pointer-leads while the pointer leads them; in a high contrast theme their lit
 * row is then framed by a dashed 1px line of the focus colour, and otherwise ringed 2px wide in it, the model in use
 * keeping a 1px edge of the contrast border while another row is lit. The rows of the mode menu, of the menus of a
 * message, a reply and a queued message, and the output styles are framed by the same dashed line under the pointer
 * there, the mode menu's and Build a custom style on the list's hover fill.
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
const SHEETS = ['chat.css', 'claude-extras.css', 'claude-look.css', 'effort-slider.css', 'claude-menu-hover.css'];
const RULES = Object.fromEntries(SHEETS.map((f) => [f, rulesOf(chatText.sheet(f) ?? read(f))]));
const MINE = RULES['claude-menu-hover.css'];
/* What `selector` sets in sheet `sheet`. */
const set = (selector, sheet = 'claude-menu-hover.css') => {
  assert.ok(RULES[sheet].some((r) => r.selector === selector), `${selector}: in ${sheet}`);
  return of(RULES[sheet], selector);
};
/* Whether the rule for `x` in sheet `xs` wins over the rule for `y` in sheet `ys` on an element both match: the more
   specific, or the later in the page's order. */
function beats(x, xs, y, ys) {
  set(x, xs);
  set(y, ys);
  const c = compare(specificity(x), specificity(y));
  if (c) return c > 0;
  if (xs !== ys) return at(xs) > at(ys);
  const place = (s) => RULES[xs].map((r) => r.selector).lastIndexOf(s);
  return place(x) > place(y);
}

const HC = 'body.vscode-high-contrast[data-look="panel"]';
const LIT = `${HC} :is(#menu, #modelMenu) .menu-item.active`;
const LED = `${HC} :is(#menu, #modelMenu)[data-pointer-leads] .menu-item.active`;
const IN_USE = `${HC} #modelMenu .menu-item.current:not(.active)`;
const SLIDER = `${HC} #modelMenu:has(.model-effort-steps[role="slider"]:focus-visible) .menu-item.active`;
const AT_LED = 'body:not(.vscode-high-contrast)[data-look="panel"] #menu[data-pointer-leads] .menu-item.at.active';
const DASHED = `${HC} :is(.mode-menu .mode-row, .copy-menu .menu-item, .cl-style-row:not(:disabled)):hover:not(:focus-visible)`;
const FILL = `${HC} :is(.mode-menu .mode-row:not(.off), .cl-style-build):hover`;
const CURRENT = `${HC} :is(.mode-menu .mode-row.current:not(:focus-visible), .cl-style-row.current)`;
const AT_FILL = `${HC} #menu .menu-item.at.active`;
const STYLE_FILL = `${HC} .cl-style-row:not(.cl-style-build):not(:disabled):hover`;

test('the sheet comes after the sheets whose rules for the rows it replaces, and the pointer\'s part before chat.js', () => {
  for (const f of ['chat.css', 'claude-extras.css', 'claude-look.css', 'effort-slider.css']) assert.ok(at('claude-menu-hover.css') > at(f), f);
  assert.ok(at('claude-pointer-leads.js') >= 0 && at('claude-pointer-leads.js') < at('chat.js'));
});

test('a high contrast theme\'s focus colour and contrast border are what the rules draw with', () => {
  const hc = of(RULES['chat.css'], 'body.vscode-high-contrast');
  assert.equal(hc['--at-accent'], 'var(--vscode-focusBorder)');
  assert.equal(hc['--at-hairline-strong'], 'var(--vscode-contrastBorder)');
});

test('the lit row of the / and @ lists and the model list: a 2px ring of the focus colour, a dashed 1px line of it while the pointer leads', () => {
  assert.deepEqual([set(LIT).outline, set(LIT)['outline-offset']], ['2px solid var(--at-accent)', '-2px']);
  assert.deepEqual([set(LED).outline, set(LED)['outline-offset']], ['1px dashed var(--at-accent)', '-1px']);
  assert.ok(beats(LIT, 'claude-menu-hover.css', 'body.vscode-high-contrast .menu-item.active', 'chat.css'), 'over the 1px ring every page gives the lit row');
  assert.ok(beats(LIT, 'claude-menu-hover.css', '#menu .menu-item.at.active', 'chat.css'), 'over the @ list\'s own ring');
  assert.ok(beats(LED, 'claude-menu-hover.css', LIT, 'claude-menu-hover.css'));
  assert.ok(beats(LED, 'claude-menu-hover.css', '#menu .menu-item.at.active', 'chat.css'));
  assert.ok(beats(SLIDER, 'effort-slider.css', LED, 'claude-menu-hover.css') && beats(SLIDER, 'effort-slider.css', LIT, 'claude-menu-hover.css'),
    'with the keys on the Effort slider the lit model keeps the slider\'s 1px edge');
});

test('the @ list\'s lit row in a high contrast theme on the list\'s fill of the selection, which the other lists\' lit rows have there', () => {
  assert.equal(set(AT_FILL).background, 'var(--vscode-list-activeSelectionBackground)');
  assert.equal(of(RULES['chat.css'], '#menu .menu-item.at.active').background, 'var(--at-fill)');
  assert.equal(of(RULES['chat.css'], 'body.vscode-high-contrast')['--at-fill'], 'transparent', 'which a high contrast theme leaves unfilled');
  assert.ok(beats(AT_FILL, 'claude-menu-hover.css', '#menu .menu-item.at.active', 'chat.css'));
  assert.equal(of(RULES['chat.css'], '.menu-item.active').background, 'var(--vscode-list-activeSelectionBackground)', 'the fill of every other lit row');
});

test('the model in use, while another row is lit, inside a 1px edge of the contrast border', () => {
  assert.deepEqual([set(IN_USE).outline, set(IN_USE)['outline-offset']], ['1px solid var(--at-hairline-strong)', '-1px']);
  assert.ok(IN_USE.endsWith('.menu-item.current:not(.active)'), 'not once it is the lit row, which keeps the lit row\'s line');
});

test('outside a high contrast theme the @ list\'s lit row has no ring while the pointer leads', () => {
  assert.equal(set(AT_LED)['outline-style'], 'none');
  assert.ok(beats(AT_LED, 'claude-menu-hover.css', '#menu .menu-item.at.active', 'chat.css'));
});

test('under the pointer the rows of the mode menu, the menus of a message, a reply and a queued message, and the output styles: a dashed 1px line of the focus colour, unless the keys put the focus there', () => {
  assert.deepEqual([set(DASHED).outline, set(DASHED)['outline-offset']], ['1px dashed var(--at-accent)', '-1px']);
  assert.ok(beats(DASHED, 'claude-menu-hover.css', '.mode-menu .mode-row:hover', 'chat.css'), 'over the mode menu\'s outline: none');
  assert.ok(beats(DASHED, 'claude-menu-hover.css', '.copy-menu .menu-item:hover', 'chat.css'), 'over the menus\' outline: none');
  assert.ok(beats(DASHED, 'claude-menu-hover.css', CURRENT, 'claude-menu-hover.css'), 'the row in use under the pointer dashed too');
  assert.equal(of(RULES['chat.css'], '.copy-menu .menu-item:hover').background, 'var(--vscode-list-hoverBackground)', 'those menus already on the list\'s hover fill');
});

test('the mode menu\'s rows that can be picked and Build a custom style on the list\'s hover fill, a mode that cannot be picked left unfilled', () => {
  assert.equal(set(FILL).background, 'var(--vscode-list-hoverBackground)');
  assert.ok(beats(FILL, 'claude-menu-hover.css', '.mode-menu .mode-row:hover', 'chat.css'));
  assert.ok(beats(FILL, 'claude-menu-hover.css', '.cl-style-row:hover:not(:disabled)', 'claude-extras.css'));
  assert.equal(of(RULES['chat.css'], 'body.vscode-high-contrast')['--at-fill-hover'], 'transparent', 'the fill those rows had there is none');
  assert.equal(of(RULES['chat.css'], '.mode-menu .mode-row.off:hover').background, 'transparent');
  assert.ok(!FILL.includes('.off:hover') && FILL.includes('.mode-row:not(.off)'));
});

test('an output style under the pointer on the list\'s fill of the selection, as the panel lights the style the pointer is on', () => {
  assert.equal(set(STYLE_FILL).background, 'var(--vscode-list-activeSelectionBackground)');
  assert.ok(beats(STYLE_FILL, 'claude-menu-hover.css', '.cl-style-row:hover:not(:disabled)', 'claude-extras.css'));
});

test('the mode and the output style in use inside a 1px edge of the contrast border', () => {
  assert.deepEqual([set(CURRENT).outline, set(CURRENT)['outline-offset']], ['1px solid var(--at-hairline-strong)', '-1px']);
});

test('nothing of the sheet for a Codex page, and no line or ring outside a high contrast theme but the @ list\'s ring taken away', () => {
  assert.ok(MINE.length >= 7);
  for (const r of MINE) {
    const head = r.selector.split(' ')[0];
    assert.ok(head.startsWith('body') && head.includes('[data-look="panel"]'), r.selector);
    if (!r.selector.startsWith('body.vscode-high-contrast')) assert.deepEqual(Object.keys(r.decl), ['outline-style'], r.selector);
  }
});

test('chat.js lights its / and @ lists and its model list by the pointer on every page but a Codex one', () => {
  const js = chatText.script();
  const at2 = js.indexOf('window.ClaudePointerLeads.leadLists(document');
  assert.ok(at2 > 0);
  const wiring = js.slice(js.lastIndexOf('if (', at2), js.indexOf(']);', at2));
  assert.match(wiring, /^if \(LOOK === 'panel' && window\.ClaudePointerLeads\)/);
  assert.match(wiring, /el: menuEl, rows: \(\) => \[\.\.\.menuEl\.querySelectorAll\('\.menu-item\[data-index\]'\)\], pick: \(row\) => \{ if \(menu\) menu\.index = Number\(row\.dataset\.index\); \}/);
  assert.match(wiring, /el: modelMenu, rows: modelRows, pick: \(row\) => \{ modelIndex = modelRows\(\)\.indexOf\(row\); nameLit\(\); \}/,
    'the model button names the row the pointer lit, as it names the one the keys lit (model-menu-focus.js)');
});

/* A page with two lists of rows under a heading, lit by the pointer. */
function page() {
  const doc = fakeEl('#document');
  doc.documentElement = fakeEl('html');
  const list = (n) => {
    const el = fakeEl('div');
    const head = fakeEl('div');
    head.className = 'model-group-label';
    el.append(head);
    const rows = [];
    for (let i = 0; i < n; i++) {
      const r = fakeEl('div');
      r.className = 'menu-item';
      r.append(fakeEl('span'));
      el.append(r);
      rows.push(r);
    }
    return { el, head, rows };
  };
  const a = list(4), b = list(3);
  const picked = [];
  const lead = PL.leadLists(doc, [
    { el: a.el, rows: () => a.rows, pick: (r) => picked.push(['a', a.rows.indexOf(r)]) },
    { el: b.el, rows: () => b.rows, pick: (r) => picked.push(['b', b.rows.indexOf(r)]) },
  ]);
  const lit = (l) => l.rows.map((r, i) => (r.classList.contains('active') ? i : -1)).filter((i) => i >= 0);
  const marked = (l) => l.el.getAttribute(PL.MARK) !== null;
  return { doc, a, b, picked, lead, lit, marked, move: (t) => fire(doc, 'mousemove', { target: t }) };
}

test('the row the pointer moves onto is the lit row, and the list is marked while the pointer leads it', () => {
  const { a, b, picked, lead, lit, marked, move } = page();
  assert.equal(PL.MARK, 'data-pointer-leads');
  move(a.rows[2]);
  assert.deepEqual(lit(a), [2]);
  assert.deepEqual(picked, [['a', 2]]);
  assert.ok(marked(a) && !marked(b));
  assert.equal(lead.marked(), a.el);
  move(a.rows[2].children[0]);
  assert.deepEqual(picked, [['a', 2]], 'moving over the lit row lights nothing again');
  move(a.head);
  assert.deepEqual(lit(a), [2], 'over the heading the lit row stays');
  assert.ok(marked(a));
  move(a.rows[0]);
  assert.deepEqual(lit(a), [0]);
  assert.deepEqual(picked, [['a', 2], ['a', 0]]);
});

test('a row the keys lit loses the light to the row under the pointer', () => {
  const { a, lit, move } = page();
  a.rows[3].classList.add('active');
  move(a.rows[1]);
  assert.deepEqual(lit(a), [1]);
});

test('the mark goes to the other list, off the lists, and away with a key or the pointer leaving the page; the lit row stays', () => {
  const { doc, a, b, lit, marked, move, lead } = page();
  move(a.rows[1]);
  move(b.rows[2]);
  assert.ok(marked(b) && !marked(a));
  assert.deepEqual([lit(a), lit(b)], [[1], [2]], 'each list keeps its own lit row');
  move(fakeEl('div'));
  assert.ok(!marked(a) && !marked(b));
  assert.equal(lead.marked(), null);
  move(a.rows[3]);
  fire(doc, 'keydown', { key: 'ArrowDown' });
  assert.ok(!marked(a));
  assert.deepEqual(lit(a), [3], 'the key moves on from the row the pointer lit');
  move(a.rows[3]);
  assert.ok(marked(a), 'marked again once the pointer moves');
  fire(doc.documentElement, 'mouseleave');
  assert.ok(!marked(a));
});

test('the mode menu opened with the pointer leaves the focus on the mode button without the keyboard focus ring; opened with a key, the focus stays put', () => {
  const js = chatText.script();
  const open = js.slice(js.indexOf('  function openModeMenu(byPointer) {'), js.indexOf('  function modeButtonKey(e) {'));
  assert.match(open, /at\.focus\(\{ preventScroll: true, \.\.\.\(byPointer \? \{ focusVisible: false \} : \{\}\) \}\)/);
  assert.match(js, /e\.preventDefault\(\);\n      if \(modeMenu\.hidden\) openModeMenu\(true\); else closeModeMenu\(true\);/, 'the press on the mode button');
  assert.match(js, /if \(!\['Enter', ' ', 'ArrowDown', 'ArrowUp'\]\.includes\(e\.key\)\) return;\n      e\.preventDefault\(\);\n      openModeMenu\(\);/, 'a key on the mode button');
  /* The function itself on stand-ins. The mode button keeps the focus: opened with the pointer, it is focused with
     focusVisible false; opened with a key, the focus stays where it is. A page without media/model-menu-focus.js puts
     the focus on the mode in use. */
  const make = new Function('MF', 'document', 'modeSelect', 'modeList', 'closeModels', 'closeMenu', 'renderModeMenu', 'modeMenu', 'dock', 'form', 'modePick', 'modeByKeys', `${open}\nreturn openModeMenu;`);
  const box = { getBoundingClientRect: () => ({ top: 500, bottom: 560 }) };
  const run = (mf) => {
    const seen = [];
    const doc = { activeElement: null };
    const sel = { hidden: false, disabled: false, focus: (o) => { seen.push(['button', o]); doc.activeElement = sel; } };
    const row = { focus: (o) => { seen.push(['row', o]); doc.activeElement = row; } };
    const menu = { hidden: true, style: {}, querySelector: (s) => (s === '.mode-row.current' ? row : null) };
    const openIt = make(mf, doc, sel, () => [{ value: 'default' }], () => {}, () => {}, () => {}, menu, box, box, { setAttribute() {} });
    openIt(true);
    openIt();
    assert.equal(menu.hidden, false);
    return seen;
  };
  assert.deepEqual(run({}), [['button', { preventScroll: true, focusVisible: false }]], 'the button, focused once: a key does not focus it again');
  assert.deepEqual(run(null), [['row', { preventScroll: true, focusVisible: false }]], 'the mode in use, focused once: a key does not focus it again');
});
