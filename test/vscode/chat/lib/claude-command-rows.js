// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows of a Claude Code conversation's command menu across the list as the Claude Code panel's new look lays out
 * its own (media/claude-command-rows.css), measured in the window (the menu's and the rows' boxes, getComputedStyle)
 * for test/vscode/chat/run.js, on the stand-in claude program (helper/claude-stand-in.js) with the profile whose models
 * take the five efforts, Medium applied (helper/stand-in-profiles/claude-look-sizes.js), in Dark Modern, Light Modern
 * and Default High Contrast. Every length within half a pixel.
 *
 *   only "/"    every row 5px in from the menu's left edge inside its 1px border with 7px of padding at each end,
 *               running on up to a bar 14px wide whose room is kept: 551px wide in a menu 572px wide; Effort's slider
 *               ending 7px from its row's right edge
 *   "/eff"      few rows and no bar: each row ending 5px from the menu's right edge inside its border, Effort's slider
 *               7px from its row's right edge
 *   "/e"        enough rows to scroll: a bar 9px wide, each row ending 5px from it
 *
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['hc', 'Default High Contrast', 'vscode-high-contrast']]);

/* In the page: the command menu, the room its bar takes, and each row's place across it. */
function readRows() {
  const menu = document.getElementById('menu');
  if (!menu || menu.hidden || !menu.getClientRects().length) return { open: false };
  const m = menu.getBoundingClientRect(), cs = getComputedStyle(menu);
  const bl = parseFloat(cs.borderLeftWidth), br = parseFloat(cs.borderRightWidth);
  const bar = menu.offsetWidth - menu.clientWidth - bl - br;
  const rows = [...menu.querySelectorAll('.menu-item')].filter((r) => r.getClientRects().length).map((r) => {
    const b = r.getBoundingClientRect(), c = getComputedStyle(r);
    return { name: (r.querySelector('.menu-name') || r).textContent.trim().slice(0, 40), left: b.left - m.left - bl, right: m.right - br - bar - b.right, w: b.width,
      padLeft: parseFloat(c.paddingLeft), padRight: parseFloat(c.paddingRight) };
  });
  const effort = menu.querySelector('.menu-item.menu-effort');
  const slider = effort && effort.querySelector('[role="slider"]');
  return { open: true, kind: menu.dataset.kind, words: menu.dataset.words, width: m.width, border: [bl, br], bar, gutter: cs.scrollbarGutter,
    overflows: menu.scrollHeight > menu.clientHeight, rows,
    effort: effort && slider ? { w: effort.getBoundingClientRect().width, sliderEnd: effort.getBoundingClientRect().right - slider.getBoundingClientRect().right,
      sliderWidth: slider.getBoundingClientRect().width } : null };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-command-rows.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in rows', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const named = await until(async () => /Medium/.test(await f.evaluate(() => (document.querySelector('#model .model-effort') || {}).textContent || '')) || null, 30000, 300);
    check(!!named, 'the model button names the effort the program applies, Medium', await f.evaluate(() => (document.querySelector('#model') || {}).textContent));
    /* The command menu for `words`, once it has Effort's row (and, for `scroll`, once it scrolls or not). */
    const menuFor = (words, scroll) => k.menuFor(f, words, () => true).then(() => until(async () => {
      const x = await f.evaluate(readRows);
      return x.open && x.kind === 'slash' && x.words === words.slice(1) && x.effort && (scroll === undefined || x.overflows === scroll) ? x : null;
    }, 15000, 200));
    const rowsAt = (x, left, right) => x.rows.length > 0 && x.rows.every((r) => near(r.left, left) && near(r.right, right) && near(r.padLeft, 7) && near(r.padRight, 7));
    const pictures = { dark: (o) => shot('command-rows-01-dark', o), light: (o) => shot('command-rows-02-light', o), hc: (o) => shot('command-rows-03-hc', o) };

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);

      // CR1. Only the slash: the bar's room kept, the rows running on up to it, Effort's slider 7px from its row's end.
      const all = await menuFor('/', true);
      if (!check(!!all, `(${name}) "/" opens the command menu with Effort's row in it, enough rows to scroll`, all || await f.evaluate(readRows))) continue;
      check(near(all.bar, 14) && all.gutter === 'stable' && near(all.border[0], 1) && near(all.border[1], 1),
        `(${name}) beside the rows a bar 14px wide, its room kept, inside the menu's 1px border, as the panel's`, { bar: all.bar, gutter: all.gutter, border: all.border });
      check(rowsAt(all, 5, 0), `(${name}) every row 5px in from the menu's left edge with 7px of padding at each end, running on up to the bar`, all.rows.slice(0, 12));
      check(near(all.effort.w, all.width - 2 - 14 - 5) && (!near(all.width, 572) || near(all.effort.w, 551)) && near(all.effort.sliderEnd, 7) && near(all.effort.sliderWidth, 76),
        `(${name}) Effort's row ${Math.round(all.width - 21)}px wide in a menu ${Math.round(all.width)}px wide (551 in 572, as the panel's), its slider ending 7px from the row's right edge`, { width: all.width, effort: all.effort });
      await pictures[name]({ features: ['claude-command-rows'], part: EDITOR,
        expect: `The command menu open over the message box in ${idOf}, its sections Context, Session, Model and more. In the Model section "Effort (Medium)" at the left and a slim rounded slider at the right end of its row, whose right end lines up with the right ends of the model's name on the "Switch model" row above and of the switches on the rows under it, all a little way in from a thin scroll bar at the menu's right edge. The scroll bar is a narrow rounded thumb about as wide as a dot of the slider with a gap on each side, not a wide bar with arrows. No row reaches under the scroll bar.` });

      // CR2. Words after the slash, too few rows to scroll: no bar, each row ending 5px from the menu's edge.
      const few = await menuFor('/eff', false);
      if (check(!!few, `(${name}) "/eff" leaves Effort's row in the menu, too few rows to scroll`, few || await f.evaluate(readRows))) {
        check(near(few.bar, 0) && few.gutter === 'auto' && rowsAt(few, 5, 5) && near(few.effort.sliderEnd, 7) && near(few.effort.w, few.width - 2 - 10),
          `(${name}) with words no bar takes room while the list fits: each row 5px in from both of the menu's edges, Effort's slider 7px from its row's end`, few);
      }

      // CR3. Words after the slash, enough rows to scroll: a bar 9px wide, each row ending 5px from it.
      const many = await menuFor('/e', true);
      if (check(!!many, `(${name}) "/e" lists enough rows to scroll`, many || await f.evaluate(readRows))) {
        check(near(many.bar, 9) && many.gutter === 'auto' && rowsAt(many, 5, 5) && near(many.effort.sliderEnd, 7) && near(many.effort.w, many.width - 2 - 9 - 10),
          `(${name}) with words a bar 9px wide while the list scrolls, each row ending 5px from it, Effort's slider 7px from its row's end`, { bar: many.bar, gutter: many.gutter, rows: many.rows.slice(0, 8), effort: many.effort });
      }
      if (name === 'dark') {
        await shot('command-rows-04-words', { features: ['claude-command-rows'], part: EDITOR,
          expect: 'The command menu for "/e" in Default Dark Modern: its rows with an "e" in their names, the letters typed in bold, "Effort (Medium)" with its slider among them. A thin scroll bar at the menu\'s right edge; the slider, the model\'s name and the switches end a little way in from it, each row\'s right end 5px short of the bar. No row reaches under the scroll bar.' });
      }
      await f.fill('#input', '');
    }
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readRows };
