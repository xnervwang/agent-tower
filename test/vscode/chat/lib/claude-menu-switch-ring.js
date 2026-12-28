// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of Ultracode's switch in the model menu and in the command menu of a Claude Code page under the pointer, after
 * a press and with the keys on it, as the Claude Code panel's new look draws its menus' rows, for
 * test/vscode/chat/run.js on the stand-in claude program with the profile that offers Ultracode
 * (helper/stand-in-profiles/claude-look-sizes.js), in Dark Modern, Light Modern, Default High Contrast and Default High
 * Contrast Light. Each colour is compared with what the panel's formula gives from the theme's colours, worked out in
 * the page apart from the page's CSS, a channel off by one at most; each length within half a pixel.
 *
 *   under the pointer   the row on the menu's fill, the text colour 8% over nothing (6% in a light theme); in a high
 *                       contrast theme no fill and a dashed ring of the focus colour 1px wide, 1px inside the row
 *   after a press       the same while the pointer stays on it, the switch turned on, read once the browser counts
 *                       the row the press drew anew as under the pointer
 *   with the keys on it the model menu's row ringed 2px inside it: the theme's accent with nothing let through, 1px
 *                       wide, the focus colour 2px wide in a high contrast theme
 *   the command menu    /ultracode's row the same under the pointer and after a press
 *
 * Ultracode is turned off again in each theme; the theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { inks, EXPECT } = require('./claude-styleset');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['hc', 'Default High Contrast', 'vscode-high-contrast'], ['hcl', 'Default High Contrast Light', 'vscode-high-contrast-light']]);
/* The panel's colours from the theme's: a menu's fill and the focus ring. */
const FORMULAS = Object.freeze({
  dark: { P: EXPECT.dark.P, fill: 'color-mix(in srgb, $P 8%, transparent)', ring: 'oklab(from var(--vscode-focusBorder) clamp(.64, l, .8) a b / 1)' },
  light: { P: EXPECT.light.P, fill: 'color-mix(in srgb, $P 6%, transparent)', ring: 'oklab(from var(--vscode-focusBorder) clamp(.4, l, .56) a b / 1)' },
  hc: { P: 'var(--vscode-foreground)', fill: 'transparent', ring: 'var(--vscode-focusBorder)' },
  hcl: { P: 'var(--vscode-foreground)', fill: 'transparent', ring: 'var(--vscode-focusBorder)' },
});
const MODEL_ROW = '#modelMenu button.model-switch[data-option="ultracode"]';

/* In the page: Ultracode's row in the open model menu (`where` 'model') or command menu ('slash'), with the keys moved
   onto it first when `focus`: whether it is under the pointer and has the focus, its fill, its ring and its switch. */
function readRow({ where, focus }) {
  const menu = document.getElementById(where === 'model' ? 'modelMenu' : 'menu');
  if (!menu || menu.hidden || !menu.getClientRects().length) return { open: false };
  const row = where === 'model' ? menu.querySelector('button.model-switch[data-option="ultracode"]')
    : [...menu.querySelectorAll('.menu-item.menu-switch')].find((r) => [...r.querySelectorAll('.menu-name')].some((n) => n.textContent.trim() === 'Ultracode'));
  if (!row || !row.getClientRects().length) return { open: true, row: false };
  if (focus) row.focus({ preventScroll: true });
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const s = getComputedStyle(row);
  const track = row.querySelector('.switch-track');
  return { open: true, row: true, hover: row.matches(':hover'), focused: document.activeElement === row, visible: row.matches(':focus-visible'),
    on: !!track && track.classList.contains('on'), bg: rgba(s.backgroundColor),
    outline: { style: s.outlineStyle, width: parseFloat(s.outlineWidth), offset: parseFloat(s.outlineOffset), color: rgba(s.outlineColor) } };
}

const same = (a, b) => !!a && !!b && ((a[3] === 0 && b[3] === 0) || (a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01));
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
  const log = path.join(root, 'claude-menu-switch-ring.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in menu switch ring', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const row = (where, focus = false) => f.evaluate(readRow, { where, focus });
    const shut = async (where) => {
      if (!(await row(where)).open) return true;
      await page.keyboard.press('Escape');
      return !!await until(async () => !(await row(where)).open || null, 10000, 200);
    };
    /* The model menu open with Ultracode's row in it, its switch `on` or not. */
    const opened = async (on) => {
      if (!(await row('model')).open) { await page.mouse.move(5, 5); await f.click('#model'); }
      return until(async () => { const x = await row('model'); return x.row && x.on === on ? x : null; }, 15000, 200);
    };
    /* Row `x` under the pointer as the panel draws one: on `want.fill`, and in a high contrast theme the dashed ring. */
    const pointed = (x, want, hc) => !!x && x.hover && same(x.bg, want.fill)
      && (hc ? x.outline.style === 'dashed' && near(x.outline.width, 1) && near(x.outline.offset, -1) && same(x.outline.color, want.ring) : x.outline.style === 'none');
    /* A press draws the menu's rows anew (chat.js renderSwitches, and the command menu's list), and the browser counts
       the new row as under the pointer, which has not moved, only when it next looks, which can come after the switch
       already reads on; so a pressed row is read once it is on and under the pointer. */
    const pressedRow = async (where) => (await until(async () => { const x = await row(where); return x.on && x.hover ? x : null; }, 10000, 100)) || row(where);
    const words = (hc) => hc ? "no fill and a dashed ring of the focus colour 1px inside it" : "the menu's fill and no ring";

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      if (!check(!!await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200), `(${name}) the page takes ${idOf}`)) continue;
      await sleep(300);
      const want = await f.evaluate(inks, FORMULAS[name]);
      const hc = name.startsWith('hc');

      // MR1. The model menu: Ultracode's row under the pointer, then pressed.
      if (!check(!!await opened(false), `(${name}) the model button opens the popup with Ultracode's switch, off`, await row('model'))) continue;
      await f.hover(MODEL_ROW);
      const over = await until(async () => { const x = await row('model'); return x.hover ? x : null; }, 5000, 100) || await row('model');
      check(pointed(over, want, hc), `(${name}) Ultracode's row in the model menu under the pointer: ${words(hc)}`, { over, want });
      await f.click(MODEL_ROW);
      const pressed = await pressedRow('model');
      check(pressed.on && pointed(pressed, want, hc), `(${name}) once pressed, its switch on and the pointer on it: ${words(hc)}`, { pressed, want });
      if (name === 'dark') await shot('claude-menu-switch-ring-01-model-dark', { features: ['claude-menu-switch-ring'], part: EDITOR,
        expect: 'The model popup open over the message box in Default Dark Modern, the pointer on its last row "Ultracode", whose switch is on (a purple track, the knob at its right end). That row sits on a faint grey fill a little lighter than the popup, with rounded corners; no ring or outline round it.' });
      else if (name === 'hc') await shot('claude-menu-switch-ring-02-model-hc', { features: ['claude-menu-switch-ring'], part: EDITOR,
        expect: 'The model popup in Default High Contrast (black ground), the pointer on its last row "Ultracode", whose switch is on. That row has no grey fill: it is framed by a thin orange dashed line just inside its edges. The checked model row higher up is not framed in orange dashes.' });
      // MR2. The keys moved onto the row.
      await page.keyboard.press('ArrowDown');
      const keyed = await row('model', true);
      const wide = hc ? 2 : 1;
      check(!!keyed && keyed.focused && keyed.visible && keyed.outline.style === 'solid' && near(keyed.outline.width, wide) && near(keyed.outline.offset, -2) && same(keyed.outline.color, want.ring),
        `(${name}) with the keys on it the row is ringed 2px inside it, ${wide}px of ${hc ? 'the focus colour' : "the theme's accent"}`, { keyed, want: want.ring });
      /* Ultracode off again, the focus given back to the menu first: the press draws the switches anew, and a focus left
         on the row would drop to the page with it. */
      await f.evaluate(() => document.getElementById('modelMenu').focus({ preventScroll: true }));
      await f.click(MODEL_ROW);
      check(!!await opened(false), `(${name}) a second press turns Ultracode off`, await row('model'));
      check(await shut('model'), `(${name}) Escape closes the popup`);

      // MR3. The command menu's /ultracode.
      const slash = await until(async () => { await f.fill('#input', ''); await f.fill('#input', '/ultracode'); const x = await row('slash'); return x.row && !x.on ? x : null; }, 15000, 500);
      if (check(!!slash, `(${name}) typing /ultracode shows Ultracode in the command menu with its switch, off`, slash || await row('slash'))) {
        const SLASH_ROW = f.locator('#menu .menu-item.menu-switch', { hasText: 'Ultracode' }).first();
        await SLASH_ROW.hover();
        const o = await until(async () => { const x = await row('slash'); return x.hover ? x : null; }, 5000, 100) || await row('slash');
        check(pointed(o, want, hc), `(${name}) /ultracode's row under the pointer: ${words(hc)}`, { row: o, want });
        await SLASH_ROW.click();
        const p = await pressedRow('slash');
        check(p.on && pointed(p, want, hc), `(${name}) once pressed, its switch on and the pointer on it: ${words(hc)}`, { row: p, want });
        if (name === 'hc') await shot('claude-menu-switch-ring-03-command-hc', { features: ['claude-menu-switch-ring'], part: EDITOR,
          expect: 'The command menu open over the message box, which holds "/ultracode", in Default High Contrast: the row "Ultracode" with its switch on at the right, the pointer on it, framed by a thin orange dashed line just inside its edges and with no grey fill.' });
        await SLASH_ROW.click();
        await until(async () => { const x = await row('slash'); return x.row && !x.on ? x : null; }, 10000, 200);
      }
      await f.fill('#input', '');
      check(await shut('slash'), `(${name}) the command menu closes once the box is empty or Escape is pressed`);
      await pointerAway(page, f, until);
    }
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
  }
}

module.exports = { run, readRow, FORMULAS };
