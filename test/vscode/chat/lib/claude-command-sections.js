// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows' corners, the sections and the foot of a Claude Code conversation's command menu as the Claude Code panel's
 * new look draws its own (media/claude-command-sections.css, media/claude-version-row.js), measured in the window (the
 * menu's, the rows', the sections' names' and the version row's boxes, getComputedStyle of the line drawn over a
 * name) for test/vscode/chat/run.js, on the stand-in claude program (helper/claude-stand-in.js) with the profile
 * claude-look-sizes, in Dark Modern, Light Modern, Default High Contrast and Default High Contrast Light. Every length
 * within half a pixel; each colour compared with the theme's variables it is worked out from, both resolved in the page.
 *
 *   only "/"    every row's corners 4px, the lit one's too; every section's name 25px high, its words 12px in from the
 *               list's left inside the menu's 1px border, in the menu's quiet ink (the theme's description colour in a
 *               high contrast theme); over each name after the first a line 1px high, 4px under the row before it and
 *               4px over the name, from 13px to 22px in from the menu's outer edges, in the text colour at 11% (the
 *               contrast border in a high contrast theme), and no border of the name's own; under the last section a
 *               row 25px high with "v" and the program's version, its words ending 22px from the menu's outer edge at
 *               .85 of the rows' text size in the menu's quiet ink, the version selectable and the row not, the menu's
 *               last child with 5px of the list under it
 *   "/s"        no version row; the lines over the names ending 12px from where the rows end, 22px from the menu's
 *               outer edge beside the thinner bar
 *
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { VERSION } = require('../helper/claude-stand-in');
const SP = require('./screen-px');
/* One screen pixel in the page's pixels: a zoomed-out window draws lengths on whole screen pixels (screen-px.js). */
let PX = 1;

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['hc', 'Default High Contrast', 'vscode-high-contrast'], ['hcl', 'Default High Contrast Light', 'vscode-high-contrast-light']]);

/* In the page: the command menu, its rows' corners, its sections' names with the line over each, its version row, and
   the colours those take from the theme's variables, resolved in the menu as the page resolves its own. */
function readSections() {
  const menu = document.getElementById('menu');
  if (!menu || menu.hidden || !menu.getClientRects().length) return { open: false };
  const m = menu.getBoundingClientRect(), cs = getComputedStyle(menu);
  const bl = parseFloat(cs.borderLeftWidth), br = parseFloat(cs.borderRightWidth);
  const bar = menu.offsetWidth - menu.clientWidth - bl - br;
  const canvas = document.createElement('canvas');
  canvas.width = 1; canvas.height = 1;
  const cx = canvas.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0, 0, 0, 0)'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].join(','); };
  const resolve = (value) => { const p = document.createElement('div'); p.style.color = value; menu.append(p); const c = getComputedStyle(p).color; p.remove(); return rgba(c); };
  const contrast = document.body.classList.contains('vscode-high-contrast');
  const items = [...menu.querySelectorAll('.menu-item')];
  const corners = (r) => { const c = getComputedStyle(r); return [c.borderTopLeftRadius, c.borderTopRightRadius, c.borderBottomRightRadius, c.borderBottomLeftRadius].map(parseFloat); };
  const heads = [...menu.querySelectorAll('.model-group-label.panel-section')].map((h) => {
    const b = h.getBoundingClientRect(), c = getComputedStyle(h), line = getComputedStyle(h, '::before');
    const prev = items.filter((r) => r.getBoundingClientRect().bottom <= b.top + 0.5).pop();
    const before = prev ? prev.getBoundingClientRect().bottom : null;
    const drawn = line.content !== 'none' && line.content !== 'normal';
    const top = drawn ? b.top + parseFloat(line.top) : 0, height = drawn ? parseFloat(line.height) : 0;
    return { text: h.textContent.trim(), h: b.height, textLeft: b.left - m.left + parseFloat(c.paddingLeft), border: parseFloat(c.borderTopWidth), color: rgba(c.color),
      gap: before === null ? null : b.top - before,
      line: drawn ? { left: b.left - m.left + parseFloat(line.left), right: m.right - (b.right - parseFloat(line.right)), height, over: before === null ? null : top - before,
        under: b.top - (top + height), color: rgba(line.backgroundColor) } : null };
  });
  const foot = menu.querySelector('.menu-version');
  const words = foot && foot.querySelector('.menu-version-text');
  const last = items[items.length - 1];
  const end = m.top + menu.clientTop - menu.scrollTop + menu.scrollHeight;
  const lit = menu.querySelector('.menu-item.active');
  return {
    open: true, kind: menu.dataset.kind, words: menu.dataset.words, width: m.width, border: [bl, br], bar, overflows: menu.scrollHeight > menu.clientHeight,
    rowSize: items.length ? parseFloat(getComputedStyle(items[0]).fontSize) : 0,
    corners: items.map(corners), lit: lit ? { name: (lit.querySelector('.menu-name') || lit).textContent.trim().slice(0, 40), corners: corners(lit), last: lit === last } : null,
    heads,
    version: foot ? { text: foot.textContent, h: foot.getBoundingClientRect().height, left: foot.getBoundingClientRect().left - m.left,
      end: m.right - words.getBoundingClientRect().right, size: parseFloat(getComputedStyle(words).fontSize), color: rgba(getComputedStyle(words).color),
      rowSelect: getComputedStyle(foot).userSelect, select: getComputedStyle(words).userSelect, cursor: getComputedStyle(words).cursor, last: foot === menu.lastElementChild,
      afterLast: last ? foot.getBoundingClientRect().top - last.getBoundingClientRect().bottom : null, under: end - foot.getBoundingClientRect().bottom } : null,
    expect: { hairline: resolve(contrast ? 'var(--vscode-contrastBorder)' : 'color-mix(in srgb, var(--vscode-foreground) 11%, transparent)'),
      head: resolve(contrast ? 'var(--vscode-descriptionForeground)' : 'var(--cc-menu-quiet)'), quiet: resolve('var(--cc-menu-quiet)'), muted: resolve('var(--muted)') },
  };
}

const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  PX = await SP.screenPx(page);
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-command-sections.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in sections', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    /* The command menu for `words`, once its sections are drawn and, with only the slash, once its version row is. */
    const menuFor = (words) => k.menuFor(f, words, () => true).then(() => until(async () => {
      const x = await f.evaluate(readSections);
      return x.open && x.kind === 'slash' && x.words === words.slice(1) && x.heads.length > 1 && (words !== '/' || x.version) ? x : null;
    }, 20000, 200));
    const pictures = {
      dark: (o) => shot('command-sections-01-dark', o), light: (o) => shot('command-sections-02-light', o),
      hc: (o) => shot('command-sections-03-hc', o), hcl: (o) => shot('command-sections-04-hcl', o),
    };

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);

      // CS1. Only the slash: the rows' corners, the sections' names and the lines between them, the version row.
      const all = await menuFor('/');
      if (!check(!!all, `(${name}) "/" opens the command menu with its sections and, once the program has started, its version row`, all || await f.evaluate(readSections))) continue;
      check(all.corners.length > 0 && all.corners.every((r) => r.every((v) => near(v, 4))), `(${name}) every row's corners are 4px, as the panel's`, all.corners.slice(0, 6));
      check(all.heads.every((h) => near(h.h, 25) && near(h.textLeft, 13) && h.border === 0),
        `(${name}) every section's name is 25px high with its words 12px in from the list's left inside the 1px border, and no border of its own`, all.heads.map((h) => [h.text, h.h, h.textLeft, h.border]));
      check(all.heads.every((h) => h.color === all.expect.head),
        `(${name}) the sections' names are in the menu's quiet ink${kind.includes('high-contrast') ? ', the theme\'s description colour here' : ''}`, { heads: all.heads.map((h) => h.color), expect: all.expect.head, muted: all.expect.muted });
      const [first, ...after] = all.heads;
      check(!first.line && after.length > 0 && after.every((h) => h.line), `(${name}) a line over every section's name but the first`, all.heads.map((h) => [h.text, !!h.line]));
      const lines = after.filter((h) => h.line);
      check(lines.every((h) => near(h.line.height, 1) && near(h.line.over, 4) && near(h.line.under, 4) && near(h.gap, 9)),
        `(${name}) each line 1px high, 4px under the row before it and 4px over the name`, lines.map((h) => [h.text, h.line.height, h.line.over, h.line.under, h.gap]));
      check(near(all.bar, 14) && lines.every((h) => near(h.line.left, 13) && near(h.line.right, 22)),
        `(${name}) each line from 13px to 22px in from the menu's outer edges, beside a bar 14px wide`, { bar: all.bar, lines: lines.map((h) => [h.text, h.line.left, h.line.right]) });
      check(lines.every((h) => h.line.color === all.expect.hairline),
        `(${name}) the lines in ${kind.includes('high-contrast') ? 'the theme\'s contrast border' : 'the text colour at 11%'}`, { lines: lines.map((h) => h.line.color), expect: all.expect.hairline });
      const v = all.version;
      check(v.text === `v${VERSION}` && near(v.h, 25) && near(v.left, 1) && near(v.end, 22) && near(v.size, all.rowSize * 0.85) && v.color === all.expect.quiet,
        `(${name}) under the last section a row 25px high with v${VERSION}, the program's version, its words ending 22px from the menu's outer edge, at .85 of the rows' text in the menu's quiet ink`,
        { version: v, rowSize: all.rowSize, quiet: all.expect.quiet });
      check(v.last && near(v.afterLast, 0) && near(v.under, 5) && v.rowSelect === 'none' && v.select === 'text' && v.cursor === 'text',
        `(${name}) the version row is the menu's last, right under its last row with 5px of the list under it; the version can be selected, the row not`, v);

      // CS2. The lit row: ArrowUp lights the last row; its corners too.
      await f.press('#input', 'ArrowUp');
      const lit = await until(async () => { const x = await f.evaluate(readSections); return x.open && x.lit ? x : null; }, 10000, 200);
      check(!!lit && lit.lit.last && lit.lit.corners.every((r) => near(r, 4)), `(${name}) ArrowUp lights the last row, whose corners are 4px`, lit && lit.lit);
      await f.evaluate(() => { const m = document.getElementById('menu'); m.scrollTop = m.scrollHeight; });
      await pictures[name]({ features: ['claude-command-sections'], part: EDITOR,
        expect: `The command menu open over the message box in ${idOf}, scrolled to its end: the last section's name in a quiet grey over its rows, a thin line between that section and the one before it that starts a little in from the left edge and ends a little short of the scroll bar, and the last row lit with small rounded corners. Under the last row, at the right, "v${VERSION}" in small quiet words, ending in line with the right ends of the rows' words. The lines between sections are separate thin lines, not the top edges of boxes. The row of the version holds the version alone, with no "Report a problem" button beside it; the list's own last row may read "Report a problem", as the panel's new look lists it last under Support.` });

      // CS3. Words after the slash: no version row; the lines end 12px short of the rows' ends beside the thinner bar.
      const words = await menuFor('/s');
      if (check(!!words, `(${name}) "/s" lists its sections`, words || await f.evaluate(readSections))) {
        const wl = words.heads.filter((h) => h.line);
        check(!words.version && wl.length > 0 && wl.every((h) => near(h.line.right, words.border[1] + words.bar + 12)) && (!near(words.bar, 9) || wl.every((h) => near(h.line.right, 22))),
          `(${name}) with words no version row, and each line ending 12px short of the list's edge or the bar, 22px from the menu's outer edge beside a bar 9px wide`,
          { bar: words.bar, version: words.version, lines: wl.map((h) => [h.text, h.line.right]) });
        check(words.heads.every((h) => near(h.h, 25)), `(${name}) the sections' names still 25px high`, words.heads.map((h) => [h.text, h.h]));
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

module.exports = { run, readSections };
