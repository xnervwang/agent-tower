// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Checks the Output styles menu of a Claude Code page against the Claude Code panel's new look, for
 * test/vscode/chat/run.js on the stand-in claude program (profile claude-output-style-menu: /output-style and three
 * styles, the default in use). Output styles under Customize in the / list opens a menu, not a dialog. The menu takes
 * the place of the / list over the message box, with its left and bottom edges on the list's, no wider than the box and
 * with the list's corners. Its layout is checked for being clean rather than for the panel's pixels: the heading Output
 * style no larger than the page's words, at weight 500, as far in at its left as at its right, then Default,
 * Explanatory and Learning, rows of one height, as far in from the menu's two sides, with rounded corners and even
 * padding. Default has the drawn check, square and about the words' size, and is lit inside a ring. A hairline set in
 * alike from each side sits over Build a custom style, which has the drawn chevron; the menu holds them all with little
 * to spare. The keyboard stays in the message box, which names the lit row. Down, Up
 * (wrapping from the first row to Build a custom style), End and Home move the lit row; Esc closes the menu and leaves
 * the turn alone; Enter picks the lit style, and once the program reports it in use the menu shows it checked when
 * opened again; a press on the conversation closes the menu; Enter on Build a custom style opens the dialog of that
 * name on its first step with the focus in its Name box, and Esc there closes it and returns the keyboard to the box.
 * Each length is within half a pixel, and the edge and the ring at least one screen pixel where the window is zoomed out
 * (screen-px.js). Then, in a second conversation whose program lists no /output-style (profile
 * claude-output-style-unlisted), as Claude Code's panel offers Output styles all the same: /output-style typed in full
 * lists Customize's Output styles, lit, and Enter opens the menu with its styles, sending nothing to the program. The
 * channel setting is put back as it was.
 */
const path = require('path');
const { kit, sentIn, litRow, startsIn, readMenu } = require('./t1-menu');
const SP = require('./screen-px');
const { pointerAway, quietPoint, HEIGHTS, MARGIN_X } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = 'Reply with the single word ready.';
const CHECK = 'M2.625 8 6.75 12.375 13.375 3.625';
const CHEVRON = 'M6 4 10 8 6 12';

/* In the page: the open Output styles menu, the / list, whether the message box has the focus, and any dialog shown. */
function readStyles() {
  const R = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
  const input = document.getElementById('input');
  const ae = document.activeElement;
  const out = { focused: ae === input, active: ae ? `${ae.tagName.toLowerCase()}${ae.className ? `.${String(ae.className).split(' ')[0]}` : ''}` : '',
    ad: input ? input.getAttribute('aria-activedescendant') : null, controls: input ? input.getAttribute('aria-controls') : null,
    status: document.body.dataset.status || '', em: parseFloat(getComputedStyle(document.body).fontSize) };
  const slash = document.getElementById('menu');
  out.slash = slash && !slash.hidden && slash.getClientRects().length ? { ...R(slash), radius: getComputedStyle(slash).borderTopLeftRadius } : null;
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
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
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
    check(!!trust && trust.trusted, 'Claude Code\'s own record shows the workspace folder as trusted', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w === MESSAGE)), 'the message goes to the stand-in program', sentIn(log));
    const idle = await until(async () => (await f.evaluate(() => document.body.dataset.status === 'idle')) || null, 30000, 300);
    if (!check(!!idle, 'the stand-in answers the message and the turn ends', await f.evaluate(() => document.body.innerText.slice(-300)))) return;

    const read = () => f.evaluate(readStyles);
    /* Opens the menu from the keyboard, as a person would: types /output into the box, presses Down until Output
       styles under Customize is lit in the / list, then presses Enter, with the pointer away from both. Returns the
       / list's box from before Enter, and the menu's reading once its styles are drawn (null if they are not). */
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
    check(!x.dialog && x.menu.inDock && x.focused, 'no dialog opens; the menu sits in the dock over the message box and the keyboard stays in the box', { dialog: x.dialog, inDock: x.menu.inDock, active: x.active });
    const em = x.em;
    const widest = Math.min(44 * em, x.dock.w);
    check(!!o.slash && near(x.menu.x, o.slash.x) && near(x.menu.b, o.slash.b), 'the menu takes the / list\'s place: its left and bottom edges match the list\'s', { menu: x.menu, slash: o.slash });
    check(x.menu.w <= x.dock.w + tol(0.5) && x.menu.w >= Math.min(x.dock.w, 20 * em) - tol(0.5) && !!o.slash && x.menu.radius === o.slash.radius && SP.isEdge(x.menu.border, 1, PX),
      'the menu is no wider than the message box, with a hairline edge and the / list\'s corners', { menu: x.menu, dock: x.dock, em, slash: o.slash && o.slash.radius });
    /* Four lengths of a padding or margin, from its computed one to four. */
    const four = (v) => { const p = String(v).split(' ').map(parseFloat); return [p[0], p[1] ?? p[0], p[2] ?? p[0], p[3] ?? p[1] ?? p[0]]; };
    const hp = x.head ? four(x.head.pad) : [];
    check(!!x.head && x.head.text === 'Output style' && x.head.font <= em && x.head.font >= em * 0.75 && x.head.weight === '500' && hp[1] > 0 && near(hp[1], hp[3]) && hp[0] >= 0 && hp[2] >= 0,
      'the heading Output style is no larger than the page\'s words, weight 500, as far in at its left as at its right', x.head);
    const rows = x.rows;
    check(rows.map((r) => r.name).join('|') === 'Default|Explanatory|Learning|Build a custom style', 'the rows: Default, Explanatory, Learning, then Build a custom style', rows.map((r) => r.name));
    /* Rows of one height, 1.6 to 2.6 times the words' size; at one left edge and width, as far in from the menu's left
       side as from its right; rounded less than half their height; as much padding over as under and at each side. */
    const r0 = rows[0];
    const inL = r0.x - x.menu.x, inR = x.menu.r - r0.r;
    check(inL > 0 && near(inL, inR) && rows.every((r) => near(r.h, r0.h) && r.h >= em * 1.6 && r.h <= em * 2.6 && near(r.x, r0.x) && near(r.w, r0.w)
      && parseFloat(r.radius) > 0 && parseFloat(r.radius) < r.h / 2 && (([a, b, c, d]) => near(a, c) && near(b, d) && b > 0)(four(r.pad))),
      'each row one height, as far in from the menu\'s two sides, with rounded corners and even padding', rows.map((r) => ({ name: r.name, x: r.x, w: r.w, h: r.h, pad: r.pad, radius: r.radius })));
    check(rows[0].selected === 'true' && rows[0].lit && rows[0].outline === 'solid' && parseFloat(rows[0].ring) >= SP.edge(1, PX) - 0.02 && rows.slice(1).every((r) => !r.lit && r.selected === 'false'),
      'Default is the selected option, lit inside a ring', rows.map((r) => ({ name: r.name, lit: r.lit, selected: r.selected, outline: r.outline, ring: r.ring })));
    /* The drawn check square, 0.9 to 1.6 times the words' size, drawn in lines a thirteenth to a sixth of it thick. */
    const m0 = rows[0].mark;
    check(!!m0 && m0.d === CHECK && near(m0.w, m0.h) && m0.w >= em * 0.9 && m0.w <= em * 1.6 && m0.stroke >= em / 13 - 0.05 && m0.stroke <= em / 6 && !rows[1].mark && !rows[2].mark,
      'Default has the drawn check, square and about the words\' size, in thin lines; the other styles have none', rows.map((r) => r.mark));
    const lm = x.line ? four(x.line.margin) : [];
    check(!!rows[3].mark && rows[3].mark.d === CHEVRON && !!x.line && near(x.line.h, 1) && lm[1] > 0 && near(lm[1], lm[3]),
      'Build a custom style has the drawn chevron, under a hairline set in alike from each side', { mark: rows[3].mark, line: x.line });
    /* The menu holds its heading and rows with no more than twice the words' size to spare for its padding and line. */
    const parts = (x.head ? x.head.h : 0) + rows.reduce((s, r) => s + r.h, 0);
    check(x.menu.h >= parts - tol(0.5) && x.menu.h <= parts + 2 * em, 'the menu holds its heading, its rows and the line with little to spare', { h: x.menu.h, parts, em });
    check(x.ad === rows[0].id && x.controls === 'cl-style-list', 'the message box points to the list and its lit row', { ad: x.ad, controls: x.controls });
    await shot('output-style-menu-01-dark', { features: ['claude-output-style-menu'], part: EDITOR,
      expect: 'A Claude Code chat tab with a menu open just above the message box, aligned with the box\'s left edge and about half as wide as the box on a wide tab, no title bar and no ×. At its top the small grey heading "Output style"; then the rows "Default", with a thin check at its right end and a thin blue ring round the row on a light fill, "Explanatory" and "Learning"; a thin line across, a little in from each side; then "Build a custom style" with a thin chevron ">" at its right end. The conversation above with the message "Reply with the single word ready." and the answer.' });

    let y = await press('ArrowDown');
    check(litName(y) === 'Explanatory' && y.focused && y.ad === y.rows[1].id, 'Down lights Explanatory; the keyboard stays in the box, which names that row', { lit: litName(y), focused: y.focused, ad: y.ad });
    await press('ArrowUp');
    y = await press('ArrowUp');
    check(litName(y) === 'Build a custom style' && y.ad === 'cl-style-list-build', 'Up from Default lights Build a custom style, the last row', { lit: litName(y), ad: y.ad });
    y = await press('Home');
    check(litName(y) === 'Default', 'Home lights the first row', litName(y));
    y = await press('End');
    check(litName(y) === 'Build a custom style', 'End lights the last row', litName(y));
    y = await press('Escape');
    const shut = await until(async () => { const z = await read(); return !z.menu ? z : null; }, 5000, 100);
    check(!!shut && shut.focused && shut.status === 'idle' && shut.ad === null, 'Esc closes the menu; the keyboard stays in the box, which names no row, and the conversation stays idle', shut || await read());

    let again = (await open()).menu;
    if (check(!!again, 'the menu opens again', await read())) {
      await press('ArrowDown');
      await press('ArrowDown');
      await page.keyboard.press('Enter');
      const picked = await until(async () => { const z = await read(); return !z.menu ? z : null; }, 5000, 100);
      check(!!picked && picked.focused && !picked.dialog, 'Enter on Learning picks it and closes the menu at once, leaving the keyboard in the box', picked || await read());
      again = await until(async () => { const z = (await open()).menu; return z && (z.rows.find((r) => r.selected === 'true') || {}).name === 'Learning' ? z : null; }, 20000, 500);
      check(!!again && litName(again) === 'Learning', 'once the program has Learning in use, the menu opened again shows it checked and lit', again ? again.rows.map((r) => ({ name: r.name, selected: r.selected, lit: r.lit })) : await read());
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
        'Enter on Build a custom style closes the menu and opens the Build a custom style dialog on Step 1 of 4, with the focus in its Name box and no Back button', form || await read());
      await page.keyboard.press('Escape');
      const back = await until(async () => { const z = await read(); return !z.dialog && z.focused ? z : null; }, 5000, 100);
      check(!!back && !back.menu, 'Esc on the first step closes the dialog and returns the focus to the message box', back || await read());
    }

    /* A program that lists no /output-style. */
    await k.close(id);
    id = '';
    const unlisted = path.join(root, 'claude-output-style-unlisted.jsonl');
    await k.standIn('Stand-in output styles unlisted', 'claude-output-style-unlisted', unlisted);
    const c2 = await k.open();
    id = c2.id;
    const g = c2.f;
    if (check(!!g, 'a second Claude Code conversation opens, on a program that lists no /output-style', c2.id)) {
      check(!!await until(() => (startsIn(unlisted).length ? true : null), 30000), 'its stand-in program starts once the page is up', startsIn(unlisted));
      const typed = await k.menuFor(g, '/output-style', (m) => m.open && (litRow(m) || {}).name === 'Output styles');
      if (check(!!typed && !typed.empty, '/output-style typed in full lists Customize\'s Output styles, lit, not No matching commands', typed || await g.evaluate(readMenu))) {
        await g.press('#input', 'Enter');
        const shown = await until(async () => { const z = await g.evaluate(readStyles); return z.menu && z.rows && z.rows.length === 4 ? z : null; }, 15000, 200);
        check(!!shown && !shown.dialog && shown.focused && shown.rows.map((r) => r.name).join('|') === 'Default|Explanatory|Learning|Build a custom style',
          'Enter opens the Output styles menu with the program\'s styles, the focus still in the box', shown || await g.evaluate(readStyles));
        const box = await g.evaluate(() => document.getElementById('input').value);
        check(!sentIn(unlisted).length && box === '', 'nothing is sent to the program, and the box is left as it was before the slash', { sent: sentIn(unlisted), box });
        await page.keyboard.press('Escape');
      }
    }
  } finally {
    if (id) await k.close(id);
    await k.putBack(was);
  }
}

module.exports = { run, readStyles };
