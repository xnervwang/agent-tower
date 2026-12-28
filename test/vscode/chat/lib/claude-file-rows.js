// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows of a Claude Code conversation's list of files (the @ list) as the Claude Code panel's new look draws its own
 * (media/claude-file-rows.css), measured in the window (the list's and the rows' boxes, getComputedStyle) for
 * test/vscode/chat/run.js, on the stand-in claude program (helper/claude-stand-in.js), in Dark Modern, Light Modern,
 * Default High Contrast and Default High Contrast Light. The layout is checked for being clean rather than for the
 * panel's pixels, every length within half a pixel; every colour as the theme's inks of claude-look.css resolve in the
 * page, and as the panel draws it in VS Code 1.147.0 (PANEL), within 2 of 255 in each channel.
 *
 *   "@sum"    one file, src/sum.js, lit: the list as far over its first row as under its last, each row as far in from
 *             the list's left and right edges as that, the rows one height, between 1.6 and 2.6 times the name's size;
 *             in each row the mark at its padding, the name after the mark in its normal weight, the folder a short
 *             gap after the name in words no larger than its, all inside the row; no bar. The row in the strong ink,
 *             its mark 80% of the quiet ink into it, its folder a step from the quiet ink; in a high contrast theme its
 *             mark and folder in its own ink, on the theme's selection; the ring round it inside its edge
 *   "@item-"  18 files in a folder: a bar whose room is kept, every row running on up to it, all one width; the rows
 *             not lit in the menu's ink, their marks and folders in its quiet ink, the letters typed in the strong ink
 *             and the name's weight
 *
 * The files the step adds to the workspace folder are taken away again; the theme and the channel setting are put back
 * as they were.
 */
const fs = require('fs');
const path = require('path');
const { kit } = require('./t1-menu');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['hc', 'Default High Contrast', 'vscode-high-contrast'], ['hcl', 'Default High Contrast Light', 'vscode-high-contrast-light']]);
/* What the Claude Code panel draws in each theme, as read from its own list of files in VS Code 1.147.0: a row's ink,
   the quiet ink of its mark and folder, the lit row's ink, mark and folder, and the ring round the lit row (width,
   offset). */
const PANEL = Object.freeze({
  dark: { row: [222, 222, 222], quiet: [174, 174, 174], lit: [238, 238, 238], litMark: [179, 179, 179], litFolder: [199, 199, 199], ring: [1, -1] },
  light: { row: [49, 49, 49], quiet: [96, 96, 96], lit: [39, 39, 39], litMark: [84, 84, 84], litFolder: [74, 74, 74], ring: [1, -1] },
  hc: { row: [255, 255, 255], quiet: [255, 255, 255], lit: [255, 255, 255], litMark: [255, 255, 255], litFolder: [255, 255, 255], ring: [2, -2] },
  hcl: { row: [41, 41, 41], quiet: [41, 41, 41], lit: [41, 41, 41], litMark: [41, 41, 41], litFolder: [41, 41, 41], ring: [2, -2] },
});
const ADDED = 'file-rows';
const MANY = 18;

/* In the page: the list of files, the room its bar takes, each row's box and parts, and the theme's inks as they
   resolve in it (a probe outside the list, so that the list's rows stay its only children). Colours as [r, g, b, a]
   in 0-255, read back from a canvas. */
function readFiles() {
  const menu = document.getElementById('menu');
  if (!menu || menu.hidden || !menu.getClientRects().length || menu.dataset.kind !== 'at') return { open: false };
  const cv = document.createElement('canvas');
  cv.width = 1; cv.height = 1;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { g.clearRect(0, 0, 1, 1); g.fillStyle = '#010203'; g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3]]; };
  const probe = document.createElement('span');
  document.body.append(probe);
  const ink = (expr) => { probe.style.color = ''; probe.style.color = expr; return rgba(getComputedStyle(probe).color); };
  const inks = {
    row: ink('var(--cc-menu-ink)'), quiet: ink('var(--cc-menu-quiet)'), strong: ink('var(--cc-menu-strong)'),
    litMark: ink('color-mix(in oklab, var(--cc-quiet) 80%, var(--cc-menu-strong))'),
    litFolderDark: ink('oklab(from var(--cc-quiet) calc(l + .11) a b)'), litFolderLight: ink('oklab(from var(--cc-quiet) calc(l - .08) a b)'),
    selection: ink('var(--vscode-list-activeSelectionBackground, transparent)'),
  };
  probe.remove();
  const m = menu.getBoundingClientRect(), cs = getComputedStyle(menu);
  const bl = parseFloat(cs.borderLeftWidth), br = parseFloat(cs.borderRightWidth);
  const bar = menu.offsetWidth - menu.clientWidth - bl - br;
  const textBox = (n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect(); };
  const rows = [...menu.children].filter((r) => r.classList.contains('menu-item')).map((r) => {
    const b = r.getBoundingClientRect(), c = getComputedStyle(r);
    const mark = r.querySelector(':scope > .codicon'), name = r.querySelector(':scope > .menu-name'), folder = r.querySelector(':scope > .menu-desc');
    const hit = name && name.querySelector('.menu-match');
    const mk = mark && mark.getBoundingClientRect(), nt = name && textBox(name), ft = folder && folder.textContent ? textBox(folder) : null;
    return {
      name: name ? name.textContent : '', folder: folder ? folder.textContent : '', lit: r.classList.contains('active'),
      left: b.left - m.left - bl, right: m.right - br - bar - b.right, top: b.top - m.top - parseFloat(cs.borderTopWidth), w: b.width, h: b.height,
      padLeft: parseFloat(c.paddingLeft), padRight: parseFloat(c.paddingRight), radius: c.borderTopLeftRadius,
      ink: rgba(c.color), fill: rgba(c.backgroundColor), ring: [parseFloat(c.outlineWidth), parseFloat(c.outlineOffset)], ringStyle: c.outlineStyle,
      mark: mk ? { left: mk.left - b.left, w: mk.width, ink: rgba(getComputedStyle(mark).color) } : null,
      nameLeft: nt ? nt.left - b.left : null, nameWeight: name ? getComputedStyle(name).fontWeight : '', nameRight: nt ? nt.right - b.left : null,
      folderLeft: ft ? ft.left - b.left : null, folderRight: ft ? ft.right - b.left : null, folderSize: folder ? parseFloat(getComputedStyle(folder).fontSize) : null, nameSize: name ? parseFloat(getComputedStyle(name).fontSize) : null,
      folderInk: folder ? rgba(getComputedStyle(folder).color) : null,
      hit: hit ? { weight: getComputedStyle(hit).fontWeight, ink: rgba(getComputedStyle(hit).color), shadow: getComputedStyle(hit).textShadow !== 'none', line: getComputedStyle(hit).textDecorationLine } : null,
    };
  });
  const last = rows[rows.length - 1];
  return { open: true, width: m.width, bar, gutter: cs.scrollbarGutter, overflows: menu.scrollHeight > menu.clientHeight,
    padTop: parseFloat(cs.paddingTop), padBottom: parseFloat(cs.paddingBottom), rows, inks,
    under: last ? menu.scrollHeight - parseFloat(cs.paddingBottom) - (last.top + last.h) : null };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const same = (a, b, d = 2) => Array.isArray(a) && Array.isArray(b) && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= d) && (b.length < 4 || Math.abs(a[3] - b[3]) <= d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-file-rows.jsonl');
  const added = path.join(folder, ADDED);
  let id = '';
  try {
    fs.mkdirSync(added, { recursive: true });
    for (let i = 1; i <= MANY; i++) fs.writeFileSync(path.join(added, `item-${String(i).padStart(2, '0')}.txt`), `Item ${i}.\n`);
    await k.standIn('Stand-in files', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    /* The list for `words` once `ok` holds, typed again each time it shows rows that do not (the files come from the
       window's search, which reads the folder again once its last reading is 30s old). */
    const listFor = (words, ok, ms = 15000) => k.menuFor(f, words, () => true).then(() => until(async () => {
      const x = await f.evaluate(readFiles);
      if (x.open && ok(x)) return x;
      if (x.open && x.rows.length) { await f.fill('#input', ''); await f.fill('#input', words); }
      return null;
    }, ms, 500));
    /* The lit row moved down to the file named `name`, at most once for each row above it. */
    const lightUp = async (x, name) => {
      for (let i = 0; i < x.rows.length && ((x.rows.find((r) => r.lit) || {}).name || '') !== name; i++) {
        const at = x.rows.findIndex((r) => r.lit);
        await f.press('#input', 'ArrowDown');
        x = (await until(async () => { const y = await f.evaluate(readFiles); return y.open && y.rows.findIndex((r) => r.lit) !== at ? y : null; }, 5000, 100)) || x;
      }
      return x;
    };
    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x) && (x !== 'vscode-high-contrast' || !document.body.classList.contains('vscode-high-contrast-light')), kind)) || null, 15000, 200);
      const want = PANEL[name];
      const hc = name === 'hc' || name === 'hcl';

      // FR1. One file, lit, with its folder: the list's insets, the row's padding and corners, its mark, name and folder.
      let one = await listFor('@sum', (x) => x.rows.some((r) => r.name === 'sum.js' && r.folder === 'src/'));
      if (!check(!!one, `(${name}) "@sum" lists src/sum.js with its folder`, one || await f.evaluate(readFiles))) continue;
      one = await lightUp(one, 'sum.js');
      const lit = one.rows.find((r) => r.lit);
      if (!check(!!lit && lit.name === 'sum.js', `(${name}) src/sum.js is the lit row`, one.rows)) continue;
      check(one.padTop > 0 && near(one.padBottom, one.padTop) && near(one.bar, 0) && one.gutter === 'auto' && near(one.rows[0].top, one.padTop),
        `(${name}) with so few rows no bar takes room, the list as far over its first row as under its last`, { padTop: one.padTop, padBottom: one.padBottom, bar: one.bar, gutter: one.gutter, top: one.rows[0].top });
      /* Rows of one height, 1.6 to 2.6 times the name's size; in from the list's sides as far as from its top; the
         padding at each end of a row more than none; corners under half the row's height. */
      const h0 = one.rows[0].h;
      check(one.rows.every((r) => near(r.left, one.padTop) && near(r.right, r.left) && near(r.h, h0) && r.h >= r.nameSize * 1.6 && r.h <= r.nameSize * 2.6
        && r.padLeft > 0 && r.padRight > 0 && parseFloat(r.radius) < r.h / 2),
        `(${name}) every row one height, as far in from each of the list's sides as from its top, a little padding at each end`, one.rows);
      /* The mark at the row's padding in a column 1 to 2 times the name's size; the name after that column; the folder a
         quarter of the name's size to one after the name, in words no larger and not much smaller, ending inside the
         row's padding. */
      const gap = lit.folderLeft - lit.nameRight;
      check(!!lit.mark && near(lit.mark.left, lit.padLeft) && lit.mark.w >= lit.nameSize && lit.mark.w <= lit.nameSize * 2 && lit.nameLeft >= lit.mark.left + lit.mark.w - tol(0.5)
        && lit.nameWeight === '400' && gap >= lit.nameSize / 4 && gap <= lit.nameSize
        && lit.folderSize <= lit.nameSize && lit.folderSize >= lit.nameSize * 0.75 && lit.folderRight <= lit.w - lit.padRight + tol(0.5),
        `(${name}) the mark in a column of its own at the row's padding, the name after it, the folder a short gap after the name a little smaller, inside the row`, lit);
      const litFolder = hc ? lit.ink : name === 'light' ? one.inks.litFolderLight : one.inks.litFolderDark;
      check(same(lit.ink, hc ? one.inks.row : one.inks.strong) && same(lit.mark.ink, hc ? lit.ink : one.inks.litMark) && same(lit.folderInk, litFolder),
        `(${name}) the lit row in the ${hc ? "menu's ink, its mark and folder in it too" : 'strong ink, its mark 80% of the quiet ink into it, its folder a step from the quiet ink'}, as the theme's inks resolve`,
        { ink: lit.ink, mark: lit.mark.ink, folder: lit.folderInk, inks: one.inks });
      check(same(lit.ink, want.lit) && same(lit.mark.ink, want.litMark) && same(lit.folderInk, want.litFolder),
        `(${name}) the lit row's ink, mark and folder as the Claude Code panel draws them in this theme`, { ink: lit.ink, mark: lit.mark.ink, folder: lit.folderInk, panel: want });
      /* The ring drawn inside the row's edge, so that it is not cut by the list's edge nor runs into the next row. */
      check(lit.ringStyle === 'solid' && lit.ring[0] >= 1 && lit.ring[1] <= 0 && -lit.ring[1] >= lit.ring[0] - tol(0.5) && (name !== 'hcl' || same(lit.fill, one.inks.selection)) && (name !== 'hc' || lit.fill[3] === 0),
        `(${name}) the lit row ringed inside its edge${name === 'hcl' ? ", on the theme's selection" : name === 'hc' ? ', unfilled' : ''}`, { ring: lit.ring, style: lit.ringStyle, fill: lit.fill, selection: one.inks.selection });
      const expect = `The list of files open over the message box in ${idOf}, for "@sum": the row "sum.js" with its letters s, u, m marked${hc ? ' and underlined' : ' in a stronger ink, not bold'}, then "src/" a little smaller and quieter just after it. A page mark at the row's left in a column a little wider than the mark. The row lit with a ring in the theme's accent${hc ? ', a clearly visible one' : ', thin, round a faint fill'}, corners only slightly rounded, a small even gap between the ring and the list's edge on each side and above and below. No scroll bar.`;
      const picture = { features: ['claude-file-rows'], part: EDITOR, expect };
      if (name === 'dark') await shot('file-rows-01-dark', picture);
      else if (name === 'light') await shot('file-rows-02-light', picture);
      else if (name === 'hc') await shot('file-rows-03-hc', picture);
      else await shot('file-rows-04-hcl', picture);

      // FR2. 18 files: the bar's room kept and the rows running on up to it; the inks of the rows that are not lit.
      const many = await listFor('@item-', (x) => x.rows.filter((r) => /^item-\d\d\.txt$/.test(r.name)).length >= MANY && x.rows.length >= 17, 60000);
      if (!check(!!many, `(${name}) "@item-" lists the ${MANY} files added in ${ADDED}/`, many || await f.evaluate(readFiles))) continue;
      /* The bar a quarter of a name's size to one and a half: there to be seen, narrower than a row's mark. */
      const size = many.rows[0].nameSize;
      check(many.bar >= size / 4 && many.bar <= size * 1.5 && many.gutter === 'stable' && many.overflows
        && many.rows.every((r) => near(r.left, many.rows[0].left) && r.left > 0 && near(r.right, 0) && near(r.w, many.rows[0].w)),
        `(${name}) from 17 rows on a bar keeps its room and every row runs on up to it, all of one width`,
        { bar: many.bar, gutter: many.gutter, width: many.width, rows: many.rows.slice(0, 4) });
      const rest = many.rows.filter((r) => !r.lit && r.folder === `${ADDED}/`);
      check(rest.length >= MANY - 1 && rest.every((r) => same(r.ink, one.inks.row) && same(r.mark.ink, one.inks.quiet) && same(r.folderInk, one.inks.quiet)),
        `(${name}) the rows not lit in the menu's ink, their marks and folders in its quiet ink, as the theme's inks resolve`, { row: rest[0], inks: one.inks });
      check(!!rest[0] && same(rest[0].ink, want.row) && same(rest[0].mark.ink, want.quiet) && same(rest[0].folderInk, want.quiet),
        `(${name}) a row's ink and its mark's and folder's as the Claude Code panel draws them in this theme`, { ink: rest[0] && rest[0].ink, mark: rest[0] && rest[0].mark.ink, folder: rest[0] && rest[0].folderInk, panel: want });
      const hit = rest[0] && rest[0].hit;
      check(!!hit && hit.weight === '400' && hit.shadow && same(hit.ink, one.inks.strong) && (hc ? /underline/.test(hit.line) : !/underline/.test(hit.line)),
        `(${name}) the letters typed in the strong ink, in the name's weight with a shadow to make them heavier${hc ? ', underlined' : ''}`, hit);
      if (name === 'dark') {
        await shot('file-rows-05-many', { features: ['claude-file-rows'], part: EDITOR,
          expect: 'The list of files for "@item-" in Default Dark Modern: rows of files named "item-" and two digits, in no particular order, each with "file-rows/" a little smaller and quieter just after the name, the letters typed marked in a stronger ink and not bold. A thin scroll bar at the list\'s right edge, a narrow rounded thumb with a gap on each side and no arrows; the lit row\'s ring and every row run on up to the bar\'s left edge, none under it.' });
      }
      await f.fill('#input', '');
    }
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    fs.rmSync(added, { recursive: true, force: true });
    await sleep(500);
  }
}

module.exports = { run, readFiles, PANEL };
