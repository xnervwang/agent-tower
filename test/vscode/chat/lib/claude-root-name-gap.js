// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room between a call's name and the file's name on a row that draws no folder, a file at the top of the workspace
 * folder, on a Claude Code page about 393 pixels wide, for test/vscode/chat/run.js, on the stand-in claude program
 * (lib/t3-replies-common.js, helper/stand-in-turns/claude-root-name-gap.js), as the Claude Code panel's new look leaves
 * it after "Read " and its 3px margin (chat/media/tool-file-row.css): on a Read's, an Edit's, a Write's and a
 * NotebookEdit's row of such a file, the file's name starts a space of the name's font and 3px after the name's last
 * letter, on the name's line, as on the Read's row of a file in a folder, the name's words still only the tool's name
 * (a NotebookEdit's "Edit notebook cell", its words the notebook's name and the cell's id);
 * the file's name is where it was first drawn once the file is found to exist and is linked; in a dark theme and then a
 * light one. The channel setting, the theme, the layout and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { FILES, NOTEBOOK, DONE } = require('../helper/stand-in-turns/claude-root-name-gap');
const { pointerAway } = require('./pointer-away');

/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const WIDTH = 393;
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
/* How far a measured position may be from the expected one. */
const SLACK = 0.5;
const TOP_ROWS = [['Read', FILES.top], ['Edit', FILES.top], ['Write', FILES.created], ['NotebookEdit', `${FILES.notebook}:${FILES.cell}`]];
/* The words a row's name says: the tool's name, but a NotebookEdit's, which the panel names for what it does. */
const NAMES = Object.freeze({ NotebookEdit: 'Edit notebook cell' });

/* Each call row of the page: its tool, its name's words, the file's name and its folder, where the name's last letter
   ends and the file's name starts, how wide a space is in the name's font, and whether the file's name is a link. */
function readRootGap() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const rects = (node, from, to) => { const rg = document.createRange(); rg.setStart(node, from); rg.setEnd(node, to); return [...rg.getClientRects()].filter((r) => r.width > 0); };
  const textOf = (e) => { const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) if (n.data.trim()) return n; return null; };
  const space = (e) => {
    const s = document.createElement('span');
    const c = getComputedStyle(e);
    Object.assign(s.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre', font: c.font, letterSpacing: c.letterSpacing, wordSpacing: c.wordSpacing });
    s.textContent = ' ';
    document.body.append(s);
    const w = s.getBoundingClientRect().width;
    s.remove();
    return r2(w);
  };
  return { width: innerWidth, theme: document.body.className.match(/vscode-(dark|light|high-contrast)/)?.[1] || '',
    rows: [...document.querySelectorAll('#log .tool.tl')].map((row) => {
      const head = row.querySelector(':scope > .tool-head');
      const name = head && head.querySelector('.tool-name');
      const file = head && head.querySelector('.tool-summary');
      const dir = head && head.querySelector(':scope > .tool-dir');
      if (!name || !file || !dir) return null;
      const nt = textOf(name), ft = textOf(file);
      if (!nt || !ft) return null;
      const nr = rects(nt, 0, nt.data.length), fr = rects(ft, 0, 1);
      if (!nr.length || !fr.length) return null;
      const end = nr[nr.length - 1];
      return { tool: row.dataset.tool || '', name: name.textContent, file: file.textContent, folder: dir.hidden ? '' : dir.textContent,
        nameEnd: r2(end.right), fileStart: r2(fr[0].left), sameLine: Math.abs(fr[0].top - end.top) < 2, space: space(name),
        link: file.classList.contains('file-link') };
    }).filter(Boolean) };
}

/* Has the page keep, for each row that draws no folder, where its file's name starts the first time the row is drawn
   with its words, and whether the file's name was a link then (window.__rootGapFirst). */
function watchFirstDraw() {
  const seen = new WeakSet();
  const firsts = [];
  window.__rootGapFirst = firsts;
  const look = () => {
    for (const row of document.querySelectorAll('#log .tool.tl')) {
      if (seen.has(row)) continue;
      const head = row.querySelector(':scope > .tool-head');
      const file = head && head.querySelector('.tool-summary');
      const dir = head && head.querySelector(':scope > .tool-dir');
      if (!file || !dir || !dir.hidden || !row.dataset.tool || !file.textContent.trim()) continue;
      const tw = document.createTreeWalker(file, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = tw.nextNode()) && !n.data.trim());
      if (!n) continue;
      const rg = document.createRange();
      rg.setStart(n, 0);
      rg.setEnd(n, 1);
      const r = [...rg.getClientRects()].find((x) => x.width > 0);
      if (!r) continue;
      seen.add(row);
      firsts.push({ tool: row.dataset.tool, file: file.textContent, fileStart: Math.round(r.left * 100) / 100, link: file.classList.contains('file-link') });
    }
  };
  new MutationObserver(look).observe(document.getElementById('log'), { subtree: true, childList: true, characterData: true, attributes: true });
  return true;
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  fs.writeFileSync(path.join(folder, FILES.top), FILES.topBefore);
  fs.mkdirSync(path.join(folder, path.dirname(FILES.deep)), { recursive: true });
  fs.writeFileSync(path.join(folder, FILES.deep), FILES.deepContent);
  fs.writeFileSync(path.join(folder, FILES.notebook), NOTEBOOK);

  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'root-name-gap');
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
    await c.f.evaluate(watchFirstDraw);
    await c.send('[turn:claude-root-name-gap]');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn of a Read, an Edit, a Write and a NotebookEdit of files at the top of the folder ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the root name gap rows');

    /* Once the files the rows name are found to exist, their names are links: the rows as they stay. */
    const linked = (v) => ['Read', 'Edit', 'Write'].every((tool) => v.rows.some((r) => r.tool === tool && !r.folder && r.link));
    const settled = await until(async () => { const v = await c.f.evaluate(readRootGap).catch(() => null); return v && linked(v) ? v : null; }, 20000, 200) || await c.f.evaluate(readRootGap);
    check(linked(settled), 'the Read\'s, the Edit\'s and the Write\'s file names become links once their files are found', settled.rows.map((r) => [r.tool, r.file, r.link]));
    const firsts = await c.f.evaluate(() => window.__rootGapFirst || []);
    const tops = settled.rows.filter((r) => !r.folder);
    check(firsts.length >= 4 && firsts.some((x) => !x.link), 'the rows that draw no folder were seen as first drawn, some before their file\'s name was a link', firsts);
    const moved = firsts.map((x) => { const r = tops.find((y) => y.tool === x.tool && y.file === x.file); return { ...x, now: r ? r.fileStart : null }; })
      .filter((x) => x.now === null || Math.abs(x.now - x.fileStart) > SLACK);
    check(firsts.length >= 4 && !moved.length, 'each of those file names is where it was first drawn, linked or not', { firsts, now: tops.map((r) => [r.tool, r.file, r.fileStart]) });

    for (const which of [DARK, LIGHT]) {
      const tag = which === DARK ? 'dark' : 'light';
      await theme(which);
      await c.again();
      const got = await until(async () => {
        const v = await c.f.evaluate(readRootGap).catch(() => null);
        return v && v.theme === tag && linked(v) && v.rows.length >= 5 ? v : null;
      }, 20000, 200) || await c.f.evaluate(readRootGap);
      check(Math.abs(got.width - WIDTH) <= 2, `${tag}: the chat's page is about ${WIDTH} pixels wide`, got.width);
      const deep = got.rows.find((r) => r.tool === 'Read' && r.file === path.basename(FILES.deep) && r.folder.replace(/\\/g, '/') === path.dirname(FILES.deep));
      check(!!deep, `${tag}: the Read of a file in a folder names the file and its folder`, got.rows.map((r) => [r.tool, r.file, r.folder]));
      const rows = TOP_ROWS.map(([tool, file]) => got.rows.find((r) => r.tool === tool && r.file === file && !r.folder) || null);
      check(rows.every(Boolean) && rows.every((r) => r.name === (NAMES[r.tool] || r.tool)),
        `${tag}: a Read's, an Edit's, a Write's and a NotebookEdit's row of a file at the top name the file and no folder, the name's words only the tool's name`,
        got.rows.map((r) => [r.tool, r.name, r.file, r.folder]));
      for (const r of rows.filter(Boolean)) {
        const want = r.space + 3;
        check(r.space >= 2 && r.sameLine && Math.abs((r.fileStart - r.nameEnd) - want) <= SLACK,
          `${tag}: ${r.tool}'s file name at the top starts a space of the name's font and 3px after the name's last letter (${want}px), on its line`,
          { nameEnd: r.nameEnd, fileStart: r.fileStart, gap: Math.round((r.fileStart - r.nameEnd) * 100) / 100, space: r.space, sameLine: r.sameLine });
        if (deep) {
          check(Math.abs((r.fileStart - r.nameEnd) - (deep.fileStart - deep.nameEnd)) <= SLACK, `${tag}: ${r.tool}'s row at the top leaves the room the row of a file in a folder leaves`,
            { top: r.fileStart - r.nameEnd, folder: deep.fileStart - deep.nameEnd });
        }
      }
      await pointerAway(page, c.f, until);
      const opts = { features: ['claude-root-row-name-gap'], part: common.EDITOR,
        expect: `A Claude Code conversation in a ${tag} theme, its page about ${WIDTH} pixels wide on the left, an empty group on the right. In the log, after the message: "Read notes.md", "Read books.py ledger", "Edit notes.md" with "+2" at its right end, "Write agenda.md" with "+1", and "Edit notebook cell sheet.ipynb:c1", then the reply "${DONE}". On every one of those rows a word space and a little more between the tool's name and the file's name, the same room on the rows with no folder as on the row with "ledger" after its file; the Read's, the Edit's and the Write's file names and sheet.ipynb in the link colour, ":c1" in grey. No file name touching its tool's name, and none set off by a gap as wide as two spaces.` };
      if (which === DARK) await shot('claude-root-name-gap-01-dark', opts);
      else await shot('claude-root-name-gap-02-light', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRootGap, watchFirstDraw };
