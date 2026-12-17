// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Output styles menu of a Claude Code page as the Claude Code panel's new look opens it, for
 * test/vscode/chat/run.js on the stand-in claude program (profile claude-output-style-menu: /output-style and three
 * styles, the default in use). Customize's Output styles in the / list opens a menu, not a dialog: where the / list
 * stood over the message box, its left and bottom edges on the list's, 44em wide at most, with the heading Output
 * style (12px, 500, 4px 12px 3px), then Default, Explanatory and Learning 26px high each, 5px in from the menu's sides
 * with corners of 4px and 7px of padding at the sides, Default checked with the drawn check and lit inside a 1px ring;
 * a hairline 12px in from each side over Build a custom style with its drawn chevron. The keyboard stays in the
 * message box, which names the lit row: Down, Up (round from the first to Build a custom style), End and Home light a
 * row, Esc closes the menu with the turn untouched, Enter picks the lit style (the program then says it is in use, so
 * the menu opened again checks it), a press on the conversation closes it, and Enter on Build a custom style opens the
 * dialog of that name on its first step, the focus in its Name box, Esc there closing it and giving the box the
 * keyboard back. Each length within half a pixel, and the 1px edge and ring one screen pixel, where the window is
 * zoomed out (screen-px.js). The channel setting is put back as it was.
 */
const path = require('path');
const { kit, sentIn, litRow } = require('./t1-menu');
const SP = require('./screen-px');
const { pointerAway, quietPoint, HEIGHTS, MARGIN_X } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = 'Reply with the single word ready.';
const CHECK = 'M2.625 8 6.75 12.375 13.375 3.625';
const CHEVRON = 'M6 4 10 8 6 12';

/* In the page: the open Output styles menu and the / list, the message box's focus and the dialog over the page. */
function readStyles() {
  const R = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
  const input = document.getElementById('input');
  const ae = document.activeElement;
  const out = { focused: ae === input, active: ae ? `${ae.tagName.toLowerCase()}${ae.className ? `.${String(ae.className).split(' ')[0]}` : ''}` : '',
    ad: input ? input.getAttribute('aria-activedescendant') : null, controls: input ? input.getAttribute('aria-controls') : null,
    status: document.body.dataset.status || '', em: parseFloat(getComputedStyle(document.body).fontSize) };
  const slash = document.getElementById('menu');
  out.slash = slash && !slash.hidden && slash.getClientRects().length ? R(slash) : null;
  const dock = document.getElementById('dock');
  out.dock = dock ? R(dock) : null;
  const box = document.querySelector('.cl-cover > .cl-dialog-box');
  out.dialog = box && box.getClientRects().length ? { title: ((box.querySelector('.cl-dialog-title') || {}).textContent || '').trim(),
    step: ((box.querySelector('.cl-style-step') || {}).textContent || '').trim(), back: !!box.querySelector('.cl-step-back'),
    inName: !!ae && ae.classList && ae.classList.contains('cl-style-input') } : null;
  const menu = document.querySelector('.cl-style-menu');
  if (!menu || !menu.getClientRects().length) { out.menu = null; return out; }
  const cs = getComputedStyle(menu);
  out.menu = { ...R(menu), radius: cs.borderTopLeftRadius, border: cs.borderTopWidth, pointer: menu.hasAttribute('data-pointer-leads'), inDock: menu.parentElement === dock };
  const head = menu.querySelector('.cl-style-head');
  if (head) { const hs = getComputedStyle(head); out.head = { ...R(head), text: head.textContent.trim(), font: parseFloat(hs.fontSize), weight: hs.fontWeight, pad: hs.padding }; }
  out.rows = [...menu.querySelectorAll('.cl-style-row')].map((row) => {
    const rs = getComputedStyle(row);
    const mark = row.querySelector('.cl-style-check, .cl-style-chevron');
    const svg = mark && mark.querySelector('svg');
    const line = svg && svg.querySelector('path');
    return { ...R(row), id: row.id, name: (row.querySelector('.cl-style-name') || {}).textContent, lit: row.classList.contains('active'), selected: row.getAttribute('aria-selected'),
      pad: rs.padding, radius: rs.borderTopLeftRadius, outline: rs.outlineStyle, ring: rs.outlineWidth, fill: rs.backgroundColor,
      mark: svg ? { ...R(svg), d: line ? line.getAttribute('d') : '', stroke: line ? parseFloat(getComputedStyle(line).strokeWidth) : 0 } : null };
  });
  const sec = menu.querySelector('.cl-style-build-section');
  if (sec) { const before = getComputedStyle(sec, '::before'); out.line = { h: parseFloat(before.height), margin: before.margin }; }
  return out;
}

let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const log = path.join(root, 'claude-output-style-menu.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in output styles', 'claude-output-style-menu', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w === MESSAGE)), 'the message goes to the stand-in program', sentIn(log));
    const idle = await until(async () => (await f.evaluate(() => document.body.dataset.status === 'idle')) || null, 30000, 300);
    if (!check(!!idle, 'the stand-in answers the message and the turn ends', await f.evaluate(() => document.body.innerText.slice(-300)))) return;

    const read = () => f.evaluate(readStyles);
    /* Opens the menu as a person does, from the keys: Customize's Output styles lit in the / list typed into the box,
       then Enter, the pointer away from both; the / list's box as it stood, and the menu's reading once its styles are
       drawn, or null. */
    const open = async () => {
      await pointerAway(page, f, until);
      let list = await k.menuFor(f, '/output', (m) => m.open && m.sections.some((s) => s.rows.some((r) => r.name === 'Output styles')));
      for (let i = 0; list && i < 12 && (litRow(list) || {}).name !== 'Output styles'; i += 1) {
        await page.keyboard.press('ArrowDown');
        list = await f.evaluate(require('./t1-menu').readMenu);
      }
      if (!list || (litRow(list) || {}).name !== 'Output styles') return { slash: null, menu: null };
      const slash = (await read()).slash;
      await page.keyboard.press('Enter');
      const got = await until(async () => { const x = await read(); return x.menu && x.rows && x.rows.length === 4 ? x : null; }, 15000, 200);
      return { slash, menu: got };
    };
    const press = async (key) => { await page.keyboard.press(key); return until(async () => read(), 2000, 50); };
    const litName = (x) => ((x.rows || []).find((r) => r.lit) || {}).name || '';

    const o = await open();
    const x = o.menu;
    if (!check(!!x, 'Customize\'s Output styles in the / list opens the Output styles menu, not a dialog', await read())) return;
    check(!x.dialog && x.menu.inDock && x.focused, 'no dialog opens; the menu stands in the dock over the message box and the keyboard stays in the box', { dialog: x.dialog, inDock: x.menu.inDock, active: x.active });
    const em = x.em;
    const widest = Math.min(44 * em, x.dock.w);
    check(!!o.slash && near(x.menu.x, o.slash.x) && near(x.menu.b, o.slash.b), 'the menu stands where the / list stood: its left and bottom edges on the list\'s', { menu: x.menu, slash: o.slash });
    check(near(x.menu.w, widest) && x.menu.radius === '8px' && SP.isEdge(x.menu.border, 1, PX), `the menu is ${widest}px wide (44em, or the box's width), with a 1px edge and corners of 8px, as the / list`, { menu: x.menu, dock: x.dock, em });
    check(!!x.head && x.head.text === 'Output style' && near(x.head.font, em - 1) && x.head.weight === '500' && x.head.pad === '4px 12px 3px',
      'the heading Output style at the panel\'s secondary size, 500, padded 4px 12px 3px', x.head);
    const rows = x.rows;
    check(rows.map((r) => r.name).join('|') === 'Default|Explanatory|Learning|Build a custom style', 'the rows: Default, Explanatory, Learning, then Build a custom style', rows.map((r) => r.name));
    const inner = { x: x.menu.x + 1 + 5, w: x.menu.w - 2 - 10 };
    check(rows.every((r) => near(r.h, 26) && near(r.x, inner.x) && near(r.w, inner.w) && r.radius === '4px' && r.pad === '4px 7px'),
      'each row 26px high, 5px in from the menu\'s sides, with corners of 4px and padding of 4px 7px', rows.map((r) => ({ name: r.name, x: r.x, w: r.w, h: r.h, pad: r.pad, radius: r.radius })));
    check(rows[0].selected === 'true' && rows[0].lit && rows[0].outline === 'solid' && SP.isEdge(rows[0].ring, 1, PX) && rows.slice(1).every((r) => !r.lit && r.selected === 'false'),
      'Default is the selected option, lit inside a 1px ring', rows.map((r) => ({ name: r.name, lit: r.lit, selected: r.selected, outline: r.outline, ring: r.ring })));
    check(!!rows[0].mark && rows[0].mark.d === CHECK && near(rows[0].mark.w, 16) && near(rows[0].mark.stroke, 1.25, 0.01) && !rows[1].mark && !rows[2].mark,
      'Default has the drawn check, 16px, stroked 1.25px; the others none', rows.map((r) => r.mark));
    check(!!rows[3].mark && rows[3].mark.d === CHEVRON && !!x.line && near(x.line.h, 1) && x.line.margin === '0px 12px 4px',
      'Build a custom style has the drawn chevron, under a hairline 12px in from each side', { mark: rows[3].mark, line: x.line });
    check(near(x.menu.h, 1 + 4 + 25 + 3 * 26 + 5 + 1 + 4 + 26 + 5 + 1), 'the menu as high as its heading, three rows, the line and Build a custom style with their paddings (150px)', x.menu.h);
    check(x.ad === rows[0].id && x.controls === 'cl-style-list', 'the message box names the list and its lit row', { ad: x.ad, controls: x.controls });
    await shot('output-style-menu-01-dark', { features: ['claude-output-style-menu'], part: EDITOR,
      expect: 'A Claude Code chat tab with a menu open just above the message box, its left edge on the box\'s left edge and about half the box wide on a wide tab, no title bar and no ×. At its top the small grey heading "Output style"; then the rows "Default", with a thin check at its right end and a thin blue ring round the row on a light fill, "Explanatory" and "Learning"; a thin line across, a little in from each side; then "Build a custom style" with a thin chevron ">" at its right end. The conversation above with the message "Reply with the single word ready." and the answer.' });

    let y = await press('ArrowDown');
    check(litName(y) === 'Explanatory' && y.focused && y.ad === y.rows[1].id, 'Down lights Explanatory, the keyboard still in the box, which names it', { lit: litName(y), focused: y.focused, ad: y.ad });
    await press('ArrowUp');
    y = await press('ArrowUp');
    check(litName(y) === 'Build a custom style' && y.ad === 'cl-style-list-build', 'Up from Default lights Build a custom style, the last row', { lit: litName(y), ad: y.ad });
    y = await press('Home');
    check(litName(y) === 'Default', 'Home lights the first row', litName(y));
    y = await press('End');
    check(litName(y) === 'Build a custom style', 'End lights the last row', litName(y));
    y = await press('Escape');
    const shut = await until(async () => { const z = await read(); return !z.menu ? z : null; }, 5000, 100);
    check(!!shut && shut.focused && shut.status === 'idle' && shut.ad === null, 'Esc closes the menu, the keyboard still in the box, which names no row, and the conversation as it was', shut || await read());

    let again = (await open()).menu;
    if (check(!!again, 'the menu opens again', await read())) {
      await press('ArrowDown');
      await press('ArrowDown');
      await page.keyboard.press('Enter');
      const picked = await until(async () => { const z = await read(); return !z.menu ? z : null; }, 5000, 100);
      check(!!picked && picked.focused && !picked.dialog, 'Enter on Learning picks it and closes the menu at once, the keyboard in the box', picked || await read());
      again = await until(async () => { const z = (await open()).menu; return z && (z.rows.find((r) => r.selected === 'true') || {}).name === 'Learning' ? z : null; }, 20000, 500);
      check(!!again && litName(again) === 'Learning', 'the program has Learning in use: the menu opened again checks and lights it', again ? again.rows.map((r) => ({ name: r.name, selected: r.selected, lit: r.lit })) : await read());
    }

    if (again) {
      const frame = await f.frameElement().catch(() => null);
      const fb = frame && await frame.boundingBox().catch(() => null);
      const size = await f.evaluate(() => [innerWidth, innerHeight]);
      const at = await f.evaluate(quietPoint, HEIGHTS.map((h) => [MARGIN_X, Math.round(size[1] * h)])).catch(() => null);
      if (fb && at) await page.mouse.click(fb.x + at[0] * fb.width / size[0], fb.y + at[1] * fb.height / size[1]);
      const out = await until(async () => { const z = await read(); return !z.menu ? z : null; }, 5000, 100);
      check(!!out, 'a press on the conversation closes the menu', await read());
    }

    const b = (await open()).menu;
    if (check(!!b, 'the menu opens a third time', await read())) {
      await press('End');
      await page.keyboard.press('Enter');
      const form = await until(async () => { const z = await read(); return z.dialog && z.dialog.inName ? z : null; }, 10000, 100);
      check(!!form && !form.menu && form.dialog.title === 'Build a custom style' && form.dialog.step === 'Step 1 of 4' && !form.dialog.back,
        'Enter on Build a custom style closes the menu and opens the dialog Build a custom style on Step 1 of 4, the focus in its Name box, with no list to go back to', form || await read());
      await page.keyboard.press('Escape');
      const back = await until(async () => { const z = await read(); return !z.dialog && z.focused ? z : null; }, 5000, 100);
      check(!!back && !back.menu, 'Esc on the first step closes the dialog and gives the message box the keyboard back', back || await read());
    }
  } finally {
    if (id) await k.close(id);
    await k.putBack(was);
  }
}

module.exports = { run, readStyles };
