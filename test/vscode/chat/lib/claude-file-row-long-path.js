// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows of files whose paths are longer than 200 characters on a Claude Code page about 393 pixels wide, for
 * test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js,
 * helper/stand-in-turns/claude-file-row-long-path.js), as the Claude Code panel's new look takes a row's file name and
 * folder from the call's path however long it is (chat/media/tool-file-row.js, tool-file-row.css), in a dark theme and
 * then a light one. The paths are joined with the system's own separator, so a run on Windows has backslashes in them:
 *   a file in the workspace           its name whole, then its folder from the workspace after it in the rest of the
 *                                     row, one line of the small size in the panel's quiet ink, cut at its start
 *   a file outside the workspace      its name whole, then its folder from the root on lines of their own under it, at
 *                                     most four, one longer cut at the end of the fourth
 * A Read and an Edit of the first, a Read of the second. The channel setting, the theme, the layout and the tab are put
 * back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { INSIDE, OUTSIDE, DONE } = require('../helper/stand-in-turns/claude-file-row-long-path');
const { pointerAway } = require('./pointer-away');

/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const WIDTH = 393;
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
/* How far a measured position may be from the expected one. */
const SLACK = 0.5;
/* The words other than a path a row's words are cut at (view-model oneLine). */
const CUT = 200;

/* Each row of the page that names a file: the tool's name, the file's name with its hover, the folder and where its
   words are. */
function readLongRows() {
  const r1 = (n) => Math.round(n * 10) / 10;
  const box = (e) => { const b = e.getBoundingClientRect(); return { left: r1(b.left), right: r1(b.right), top: r1(b.top), bottom: r1(b.bottom), width: r1(b.width), height: r1(b.height) }; };
  /* The boxes of the words of `e` on screen, one per line. */
  const lines = (e) => {
    const rg = document.createRange();
    rg.selectNodeContents(e);
    const by = new Map();
    for (const r of rg.getClientRects()) {
      if (r.width < 0.5) continue;
      const k = Math.round(r.top);
      const was = by.get(k);
      by.set(k, was ? { left: Math.min(was.left, r.left), right: Math.max(was.right, r.right), top: k } : { left: r.left, right: r.right, top: k });
    }
    return [...by.values()].sort((a, b) => a.top - b.top).map((l) => ({ left: r1(l.left), right: r1(l.right), top: l.top }));
  };
  /* The colour `value` comes to on this page. */
  const colour = (value) => { const p = document.createElement('span'); p.style.color = value; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  return { width: innerWidth, quiet: colour('var(--cc-quiet, var(--at-ink-quiet))'), theme: document.body.className.match(/vscode-(dark|light|high-contrast)/)?.[1] || '',
    rows: [...document.querySelectorAll('#log .tool.tl')].map((row) => {
      const head = row.querySelector(':scope > .tool-head');
      const name = head && head.querySelector('.tool-name');
      const file = head && head.querySelector('.tool-summary');
      const dir = head && head.querySelector(':scope > .tool-dir');
      if (!name || !file) return null;
      const cut = dir && dir.querySelector(':scope > span');
      const words = dir && dir.querySelector('bdi');
      const ds = dir ? getComputedStyle(dir) : null;
      const all = words ? lines(words) : [];
      const bottom = cut ? cut.getBoundingClientRect().bottom : 0;
      const shown = all.filter((l) => l.top < bottom - 1);
      /* The hover shown over the file's name: the title of the nearest element from the name out that has one, as the
         browser picks it; null for none. */
      const tipped = file.closest('[title]');
      return { tool: name.textContent, file: file.textContent, hover: tipped ? tipped.getAttribute('title') : null, fileLines: lines(file).length,
        dir: dir && !dir.hidden ? { folder: words ? words.textContent : dir.textContent, title: dir.title, whole: dir.hasAttribute('data-whole'),
          colour: ds.color, size: ds.fontSize, lineHeight: ds.lineHeight, box: box(dir),
          cut: cut ? { box: box(cut), direction: getComputedStyle(cut).direction, overflow: getComputedStyle(cut).textOverflow, clamp: getComputedStyle(cut).webkitLineClamp } : null,
          lines: all.length, shown: shown.length, first: all.length ? all[0].left : null, lastRight: shown.length ? shown[shown.length - 1].right : null } : null,
        name: box(name) };
    }).filter(Boolean) };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const inside = path.join(folder, ...INSIDE.file.split('/'));
  fs.mkdirSync(path.dirname(inside), { recursive: true });
  fs.writeFileSync(inside, INSIDE.before);
  const outsideDir = path.join(root, ...OUTSIDE.folder.split('/'));
  fs.mkdirSync(outsideDir, { recursive: true });
  const outside = path.join(outsideDir, OUTSIDE.name);
  fs.writeFileSync(outside, OUTSIDE.before);
  const insideDir = path.dirname(INSIDE.file);
  check(inside.length > CUT && outside.length > CUT, `both files' paths are longer than the ${CUT} characters other words are cut at`, { inside: inside.length, outside: outside.length });

  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'file-row-long-path');
  if (!c) return;
  try {
    /* The chat's group the share of the editor area that leaves its page WIDTH wide, an empty group beside it; each
       time it waits for the page to take its new width. */
    const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
    const widthNow = () => c.f.evaluate(() => innerWidth).catch(() => 0);
    const area = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, WIDTH / area)) : 0.3;
    for (let i = 0; i < 4; i++) {
      const was = await widthNow();
      await layout(share);
      const w = await until(async () => { const n = await widthNow(); return n && (n !== was || Math.abs(n - WIDTH) <= 1) ? n : null; }, 10000, 100) || await widthNow();
      if (!w || Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.8, Math.max(0.15, share * WIDTH / w));
    }
    await c.again();
    await c.send(`[turn:claude-file-row-long-path] ${outside}`);
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn of two Reads and an Edit of files with long paths ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the long path rows');

    /* A path with forward slashes, as the checks write it, whatever the system's are. */
    const norm = (p) => String(p || '').replace(/\\/g, '/');
    for (const which of [DARK, LIGHT]) {
      const tag = which === DARK ? 'dark' : 'light';
      await theme(which);
      await c.again();
      const got = await until(async () => {
        const v = await c.f.evaluate(readLongRows).catch(() => null);
        return v && v.theme === tag && v.rows.filter((r) => r.file === OUTSIDE.name).length >= 3 ? v : null;
      }, 20000, 200) || await c.f.evaluate(readLongRows);
      check(Math.abs(got.width - WIDTH) <= 2, `${tag}: the chat's page is about ${WIDTH} pixels wide`, got.width);
      const rows = got.rows.filter((r) => r.file === OUTSIDE.name);
      const near = rows.filter((r) => r.dir && !r.dir.whole);
      const far = rows.find((r) => r.dir && r.dir.whole);
      check(rows.length === 3 && rows.every((r) => !!r.dir) && near.length === 2 && near[0].tool === 'Read' && near[1].tool === 'Edit' && !!far && far.tool === 'Read',
        `${tag}: a Read and an Edit of the file in the workspace and a Read of the one outside it each name the file, ${OUTSIDE.name}, and then its folder`,
        got.rows.map((r) => [r.tool, r.file, r.dir && r.dir.folder]));
      for (const r of near) {
        const d = r.dir;
        /* As on the panel, the name has no hover of its own, nor the row's: the folder after it gives the rest of the
           path (claude-file-name-link.js tipOf). */
        check(r.fileLines === 1 && !r.hover,
          `${tag}: ${r.tool}'s file name is whole on one line, with no hover`, { file: r.file, lines: r.fileLines, hover: r.hover });
        check(norm(d.folder) === insideDir && norm(d.title) === insideDir,
          `${tag}: ${r.tool}'s folder is the file's whole folder from the workspace, which is also its hover`, { folder: d.folder, title: d.title });
        check(!!d.cut && d.cut.direction === 'rtl' && d.cut.overflow === 'ellipsis' && d.lines === 1 && d.first < d.cut.box.left - 20
          && Math.abs(d.lastRight - d.cut.box.right) <= SLACK && d.cut.box.left >= r.name.right,
          `${tag}: ${r.tool}'s folder takes the rest of the row after the name and is cut at its start, its last folders ending at the box's right edge`, d);
        check(d.size === '12px' && d.lineHeight === '18px' && Math.abs(d.box.height - 18) <= SLACK && d.colour === got.quiet,
          `${tag}: ${r.tool}'s folder is one 18px line of 12px words in the panel's quiet ink`, { size: d.size, lineHeight: d.lineHeight, height: d.box.height, colour: d.colour, quiet: got.quiet });
      }
      if (far) {
        const d = far.dir;
        check(far.fileLines === 1 && !far.hover, `${tag}: the outside Read's file name is whole on one line, with no hover`, { file: far.file, lines: far.fileLines, hover: far.hover });
        check(d.folder === outsideDir && d.title === outsideDir, `${tag}: the outside Read's folder is its whole folder from the root, which is also its hover`, { folder: d.folder, title: d.title });
        check(!!d.cut && d.cut.clamp === '4' && d.shown >= 2 && d.shown <= 4 && (d.lines === d.shown || d.shown === 4)
          && Math.abs(d.cut.box.height - d.shown * parseFloat(d.lineHeight)) <= SLACK && Math.abs(d.first - d.cut.box.left) <= SLACK && d.box.top >= far.name.bottom - 2,
        `${tag}: the outside Read's folder is on up to four lines of their own under its name, one longer cut at the end of the fourth`, d);
        check(d.size === '12px' && d.lineHeight === '18px' && d.colour === got.quiet, `${tag}: in the panel's quiet ink, 12px on 18px lines`, { size: d.size, lineHeight: d.lineHeight, colour: d.colour, quiet: got.quiet });
      }
      await pointerAway(page, c.f, until);
      const opts = { features: ['claude-file-row-long-path'], part: common.EDITOR,
        expect: `A Claude Code conversation in a ${tag} theme, its page about ${WIDTH} pixels wide on the left, an empty group on the right. In the log, after the message: "Read notes.toml" with notes.toml in the link colour and whole, then after it on the same line in smaller grey words its folder cut at its start, "…household-supplies/final-reviewed" or a little more of it, ending near the row's right end; "Read notes.toml" with, on four lines of their own under it, its folder from the root in grey, broken after slashes, the fourth ending in "…"; "Edit notes.toml" with its folder cut at its start as the first Read's, "+1 −1" at its right and its change under it; and the reply "${DONE}". No row shows a path in place of the file's name, and none has a path cut at its end with "…" after the tool's name.` };
      if (which === DARK) await shot('claude-file-row-long-path-01-dark', opts);
      else await shot('claude-file-row-long-path-02-light', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readLongRows };
