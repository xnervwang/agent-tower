// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's menus under the pointer as the Claude Code panel's new look draws them, measured in the window
 * (getComputedStyle) for test/vscode/chat/run.js on the stand-in claude program with the profile whose models are more
 * than the model menu shows at once (helper/stand-in-profiles/claude-look-sizes.js), in Default High Contrast, Default
 * High Contrast Light and Dark Modern. Every colour is compared with the theme's colour the page resolves from its
 * variable, a channel off by one at most; every length within half a pixel.
 *
 *   the model, / and @ lists   the row the pointer moves onto is the lit row, and the list is marked
 *                              data-pointer-leads; in a high contrast theme that row is framed by a dashed 1px line of
 *                              the focus colour 1px inside its edge, the model in use inside a 1px edge of the contrast
 *                              border while another row is lit, and the @ list's row on the list's fill of the
 *                              selection; a key then lights the row after the one the pointer lit, the mark goes and
 *                              that row is ringed 2px wide 2px inside its edge in the focus colour. In Dark Modern the
 *                              row the pointer lit is filled with no ring in the / and @ lists, the / list's row a key
 *                              lit then ringed 1px inside its edge in the accent (claude-menu-look.css); the model
 *                              list's row a key lit then ringed 1px inside its edge in the panel's accent
 *                              (model-menu-focus.css).
 *   the mode menu              opened with the pointer, the mode button keeps the focus with no ring of the keys and no
 *                              row has it; the mode in use, in a high contrast theme, inside a 1px edge of the contrast
 *                              border. The button, the pointer still on it, is on the ghost button's hover fill, in a
 *                              high contrast theme unfilled inside a dashed 1px line of the focus colour and a 1px edge
 *                              of the contrast border; the pointer moved off it, the fill (the edge) stays while the
 *                              menu is open and the dashed line goes. The mode under the pointer is on the list's hover
 *                              fill inside the dashed line.
 *   a message's menu           Fork or rewind's row under the pointer is on the list's hover fill inside the dashed line.
 *
 * The theme and the channel setting are put back as they were, and the tab opened closed.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const SP = require('./screen-px');
const { EXPECT } = require('./claude-styleset');

/* [name, theme, the class the page's body has in it]. */
const THEMES = Object.freeze([['hc', 'Default High Contrast', 'vscode-high-contrast'], ['hcl', 'Default High Contrast Light', 'vscode-high-contrast-light'],
  ['dark', 'Default Dark Modern', 'vscode-dark']]);
const HIGH = new Set(['hc', 'hcl']);
const MODELS = '#modelMenu .model-list .menu-item';
const LIST = '#menu .menu-item';

/* In the page: the theme's colours the rules draw with, each resolved from its variable, and the panel's accent by the
   formula `accent` of them. */
function inks(accent) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const probe = document.createElement('span');
  document.body.append(probe);
  const of = (v) => { probe.style.color = `var(${v}, transparent)`; return rgba(getComputedStyle(probe).color); };
  const out = { focus: of('--vscode-focusBorder'), edge: of('--vscode-contrastBorder'), hover: of('--vscode-list-hoverBackground'), selected: of('--vscode-list-activeSelectionBackground') };
  probe.style.color = accent;
  out.accent = rgba(getComputedStyle(probe).color);
  probe.remove();
  return out;
}

/* In the page: the rows `sel` matches, with what is drawn on each, and whether the list `list` is marked. */
function readRows([sel, list]) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const box = list ? document.querySelector(list) : null;
  const rows = [...document.querySelectorAll(sel)].filter((r) => r.getClientRects().length);
  if (!rows.length) return null;
  return {
    marked: !!box && box.hasAttribute('data-pointer-leads'),
    rows: rows.map((r) => {
      const c = getComputedStyle(r);
      return { name: (r.querySelector('.menu-name') || r).textContent.replace(/\s+/g, ' ').trim(), lit: r.classList.contains('active'), current: r.classList.contains('current'),
        off: r.classList.contains('off'), hover: r.matches(':hover'), focus: document.activeElement === r, keys: r.matches(':focus-visible'), bg: rgba(c.backgroundColor),
        outline: { style: c.outlineStyle, width: parseFloat(c.outlineWidth), color: rgba(c.outlineColor), offset: parseFloat(c.outlineOffset) } };
    }),
  };
}

/* In the page: the mode button, whether it has the focus and its ring, its fill, its ring under the pointer and the
   edge of its fill, and the ghost button's fill from the text colour `P` (the panel's 14% over nothing). */
function readPick(P) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const pick = document.querySelector('.send-group .mode-pick');
  const sel = document.getElementById('mode');
  if (!pick || !sel) return null;
  const c = getComputedStyle(pick);
  const probe = document.createElement('span');
  document.body.append(probe);
  probe.style.color = `color-mix(in srgb, ${P} 14%, transparent)`;
  const ghost = rgba(getComputedStyle(probe).color);
  probe.remove();
  const inset = (c.boxShadow.match(/^(rgba?\([^)]*\)|oklab\([^)]*\)|color\([^)]*\))/) || [''])[0];
  return { focus: document.activeElement === sel, keys: sel.matches(':focus-visible'), own: getComputedStyle(sel).outlineStyle, expanded: pick.getAttribute('aria-expanded') === 'true', hover: pick.matches(':hover'),
    bg: rgba(c.backgroundColor), ghost, inset: inset ? rgba(inset) : null, shadow: c.boxShadow,
    outline: { style: c.outlineStyle, width: parseFloat(c.outlineWidth), color: rgba(c.outlineColor), offset: parseFloat(c.outlineOffset) } };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
const clear = (c) => !!c && c[3] === 0;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* Whether outline `o` is a `style` line `width` wide of colour `color`, `offset` from the edge. */
const line = (o, style, width, color, offset) => !!o && o.style === style && near(o.width, width) && near(o.offset, offset) && same(o.color, color);
const none = (o) => !!o && o.style === 'none';

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-menu-hover.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in menu hover', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const named = await until(async () => /Medium/.test(await f.evaluate(() => (document.querySelector('#model .model-effort') || {}).textContent || '')) || null, 30000, 300);
    check(!!named, 'the model button names the effort the program applies, Medium', await f.evaluate(() => (document.querySelector('#model') || {}).textContent));
    const went = await k.send(f, log, 'Say hello.');
    check(went && !!(await k.readIn(log, (w) => w === 'Say hello.')), 'the message goes to the stand-in program', sentIn(log));
    const idle = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!idle, 'the turn ends', await f.evaluate(() => document.body.dataset.status));

    /* Puts theme [name, id, class] on, waits for the page to follow, and gives the theme's colours. */
    const inTheme = async ([, idOf, kind]) => {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x) && (x !== 'vscode-high-contrast' || !document.body.classList.contains('vscode-high-contrast-light')), kind)) || null, 15000, 200);
      return until(async () => { const w = await f.evaluate(inks, EXPECT.dark.accent); return w.focus[3] > 0 || kind === 'vscode-dark' ? w : null; }, 5000, 200);
    };
    /* The rows read once `ok` holds of them, or the last read. */
    const rowsWhen = async (sel, list, ok) => (await until(async () => { const x = await f.evaluate(readRows, [sel, list]); return x && ok(x) ? x : null; }, 5000, 100)) || f.evaluate(readRows, [sel, list]);
    const shut = async (sel) => {
      await page.keyboard.press('Escape');
      await until(async () => !(await f.evaluate(readRows, [sel, null])) || null, 5000, 100);
    };
    /* The pointer beside the menus, over the conversation, so that no row is under it. */
    const away = () => f.locator('#log').hover({ position: { x: 10, y: 10 } });

    for (const th of THEMES) {
      const [name, label] = th;
      const want = await inTheme(th);
      const high = HIGH.has(name);
      const dashed = (r) => (high ? line(r.outline, 'dashed', 1, want.focus, -1) : none(r.outline));

      // MH1. The model menu.
      await away();
      await f.locator('#model').click();
      const opened = await rowsWhen(MODELS, '#modelMenu', (x) => x.rows.some((r) => r.lit));
      const cur = opened ? opened.rows.findIndex((r) => r.current) : -1;
      if (check(!!opened && cur >= 0 && opened.rows[cur].lit && !opened.marked, `the model menu in ${label} opens with the model in use lit, not marked`, opened)) {
        const at = cur === 2 ? 3 : 2;
        await f.locator(MODELS).nth(at).hover();
        const over = await rowsWhen(MODELS, '#modelMenu', (x) => x.marked && x.rows[at].lit);
        const lit = over.rows[at];
        check(over.marked && lit.lit && over.rows.filter((r) => r.lit).length === 1 && dashed(lit) && (high || !clear(lit.bg)),
          `the model menu in ${label}, the pointer on "${lit.name}": that row lit${high ? ', framed by a dashed 1px line of the focus colour 1px inside its edge' : ', filled and not framed'}, the menu marked`, { lit, want });
        const used = over.rows[cur];
        check(!used.lit && (high ? line(used.outline, 'solid', 1, want.edge, -1) : none(used.outline)),
          `the model menu in ${label}: the model in use, no longer lit, ${high ? 'inside a 1px edge of the contrast border' : 'not framed'}`, { used, want });
        if (name === 'hc') {
          await shot('claude-menu-hover-01-models', { features: ['claude-menu-hover-high-contrast'],
            expect: 'Default High Contrast (black ground, thin cyan edges): the model menu open over the message box, headed Model, its list of stand-in models. The pointer is on the third row, "Stand-in 2", which is inside a thin dashed orange line; the model in use, Default at the top with its tick, has a thin solid cyan edge. No row has a solid orange ring and no other row is framed or filled.' });
        }
        await page.keyboard.press('ArrowDown');
        const keyed = await rowsWhen(MODELS, '#modelMenu', (x) => !x.marked && x.rows[at + 1] && x.rows[at + 1].lit);
        const next = keyed.rows[at + 1];
        check(!keyed.marked && next && next.lit && (high ? line(next.outline, 'solid', 2, want.focus, -2) : line(next.outline, 'solid', 1, want.accent, -1)),
          `the model menu in ${label}: Down lights the row after the one the pointer lit, the mark gone, that row ringed ${high ? '2px wide 2px inside its edge in the focus colour' : '1px inside its edge in the panel\'s accent'}`, { next, marked: keyed.marked, want });
      }
      await shut(MODELS);

      // MH2 and MH3. The / list and the @ list.
      for (const [kind, typed] of [['slash', '/'], ['at', '@']]) {
        await away();
        /* The / list as soon as the program's commands are in, typed again while they are not; the @ list typed once and
           waited for, as the host's search of the folder answers it. */
        const listed = () => f.evaluate((k2) => { const m = document.getElementById('menu'); return !m.hidden && m.dataset.kind === k2 && m.querySelectorAll('.menu-item').length > 3; }, kind);
        let got = null;
        if (kind === 'slash') got = await k.menuFor(f, typed, (m) => m.open && m.kind === kind && m.sections.flatMap((s) => s.rows).length > 3);
        else {
          await f.fill('#input', '');
          await f.fill('#input', typed);
          got = await until(async () => (await listed()) || null, 20000, 200);
        }
        if (!check(!!got, `"${typed}" opens the ${kind === 'at' ? '@' : '/'} list with more than three rows in ${label}`, got)) continue;
        await f.locator(LIST).nth(1).hover();
        const over = await rowsWhen(LIST, '#menu', (x) => x.marked && x.rows[1].lit);
        const lit = over.rows[1];
        const fill = kind === 'at' && high ? same(lit.bg, want.selected) : true;
        /* Outside a high contrast theme the row the pointer lit is filled with no ring, as the panel's command menu drops
           its lit row's ring under the pointer and while the pointer leads (claude-menu-look.css). */
        const framed = high ? dashed(lit) : lit.outline.style === 'none';
        check(over.marked && lit.lit && over.rows.filter((r) => r.lit).length === 1 && framed && fill && (high || !clear(lit.bg)),
          `the ${kind === 'at' ? '@' : '/'} list in ${label}, the pointer on "${lit.name}": that row lit${high ? ', framed by the dashed line of the focus colour' : ', filled and not framed'}${kind === 'at' && high ? ', on the list\'s fill of the selection' : ''}, the list marked`, { lit, want });
        if (name === 'hc' && kind === 'slash') {
          await shot('claude-menu-hover-02-commands', { features: ['claude-menu-hover-high-contrast'],
            expect: 'Default High Contrast: the command menu open over the message box with its sections. The pointer is on the second row, which is inside a thin dashed orange line and has no fill; no other row is framed or filled.' });
        }
        if (name === 'hcl' && kind === 'at') {
          await shot('claude-menu-hover-03-files-light', { features: ['claude-menu-hover-high-contrast'],
            expect: 'Default High Contrast Light (white ground, dark blue edges): the list of files of the folder open over the message box. The pointer is on the second file, which has a faint blue fill inside a thin dashed blue line; no other row is filled or framed, the first file without a ring.' });
        }
        await page.keyboard.press('ArrowDown');
        const keyed = await rowsWhen(LIST, '#menu', (x) => !x.marked && x.rows[2].lit);
        const next = keyed.rows[2];
        /* Outside a high contrast theme the / list's row the keys lit, not under the pointer, takes its 1px ring of the
           accent. */
        const ringed = high ? line(next.outline, 'solid', 2, want.focus, -2) : kind === 'slash' ? !next.hover && line(next.outline, 'solid', 1, want.accent, -1) : true;
        check(!keyed.marked && next.lit && ringed,
          `the ${kind === 'at' ? '@' : '/'} list in ${label}: Down lights the row after the one the pointer lit, the mark gone${high ? ', that row ringed 2px wide in the focus colour' : kind === 'slash' ? ', that row ringed 1px inside its edge in the accent' : ''}`, { next, marked: keyed.marked, want });
        await page.keyboard.press('Escape');
        await f.fill('#input', '');
      }

      // MH4. The mode menu.
      await away();
      await f.locator('.send-group .mode-pick').click();
      const modes = await rowsWhen('.mode-menu .mode-row', null, (x) => x.rows.some((r) => r.current));
      const used = modes ? modes.rows.find((r) => r.current) : null;
      const pressed = await until(async () => { const x = await f.evaluate(readPick, EXPECT.dark.P); return x && x.focus && x.expanded ? x : null; }, 5000, 100) || await f.evaluate(readPick, EXPECT.dark.P);
      check(!!pressed && pressed.focus && !pressed.keys && pressed.own === 'none' && !!modes && !modes.rows.some((r) => r.focus),
        `the mode menu in ${label}, opened with the pointer: the mode button keeps the focus, with no ring of the keys and none round its select, and no row has it`, { pressed, modes });
      check(!!used && !used.focus && (high ? line(used.outline, 'solid', 1, want.edge, -1) : none(used.outline)),
        `the mode menu in ${label}: the mode in use ${high ? 'inside a 1px edge of the contrast border' : 'not framed'}`, used);
      check(!!pressed && pressed.hover && (high ? clear(pressed.bg) && line(pressed.outline, 'dashed', 1, want.focus, -1) && same(pressed.inset, want.edge)
        : same(pressed.bg, pressed.ghost) && none(pressed.outline)),
        `the mode menu in ${label}, the pointer still on the mode button: ${high ? 'unfilled, inside a dashed 1px line of the focus colour and a 1px edge of the contrast border' : 'on the ghost button\'s hover fill (the text colour 14% over nothing), not framed'}`, { pressed, want });
      await away();
      const left = await until(async () => { const x = await f.evaluate(readPick, EXPECT.dark.P); return x && !x.hover ? x : null; }, 5000, 100);
      check(!!left && left.focus && none(left.outline) && (high ? clear(left.bg) && same(left.inset, want.edge) : same(left.bg, left.ghost)),
        `the mode menu in ${label}, the pointer off the mode button: ${high ? 'the dashed line gone, the edge of the contrast border kept' : 'the fill kept while the menu is open'}`, { left, want });
      const other = modes ? modes.rows.findIndex((r) => !r.current && !r.off) : -1;
      if (check(other >= 0, `the mode menu in ${label} lists a mode that can be picked other than the one in use`, modes)) {
        await f.locator('.mode-menu .mode-row').nth(other).hover();
        const over = await rowsWhen('.mode-menu .mode-row', null, (x) => x.rows[other].hover);
        const r = over.rows[other];
        check((high ? same(r.bg, want.hover) && line(r.outline, 'dashed', 1, want.focus, -1) : !clear(r.bg) && none(r.outline)),
          `the mode menu in ${label}, the pointer on "${r.name}": ${high ? 'on the list\'s hover fill inside the dashed line of the focus colour' : 'filled, not framed'}`, { r, want });
        if (name === 'hc') {
          await shot('claude-menu-hover-04-modes', { features: ['claude-menu-hover-high-contrast'],
            expect: 'Default High Contrast: the mode menu open at the right over the message box, headed Mode. The pointer is on a mode other than the one in use, which has a faint light fill inside a thin dashed orange line; the mode in use, with its tick, has a thin solid cyan edge and no orange ring.' });
        }
      }
      await page.keyboard.press('Escape');
      await until(async () => !(await f.evaluate(readRows, ['.mode-menu .mode-row', null])) || null, 5000, 100);

      // MH5. A message's Fork or rewind menu.
      await f.locator('.msg.user').first().hover();
      const btn = f.locator('.msg.user button.msg-actions').first();
      if (await btn.isVisible().catch(() => false)) {
        await btn.click();
        const opened2 = await rowsWhen('.msg-menu .menu-item', null, (x) => x.rows.length >= 2);
        if (check(!!opened2 && opened2.rows.length >= 2, `the message's Fork or rewind menu opens in ${label}`, opened2)) {
          await f.locator('.msg-menu .menu-item').nth(1).hover();
          const over = await rowsWhen('.msg-menu .menu-item', null, (x) => x.rows[1].hover);
          const r = over.rows[1];
          check(!r.keys && (high ? same(r.bg, want.hover) && line(r.outline, 'dashed', 1, want.focus, -1) : !clear(r.bg) && none(r.outline)),
            `the message's menu in ${label}, the pointer on "${r.name}": ${high ? 'on the list\'s hover fill inside the dashed line of the focus colour' : 'filled, not framed'}`, { r, want });
        }
        await page.keyboard.press('Escape');
        await until(async () => !(await f.evaluate(readRows, ['.msg-menu .menu-item', null])) || null, 5000, 100);
      } else check(false, `the message shows its Fork or rewind button under the pointer in ${label}`, await f.evaluate(() => (document.querySelector('.msg.user') || {}).outerHTML || '').then((s) => s.slice(0, 600)));
    }
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readRows, inks };
