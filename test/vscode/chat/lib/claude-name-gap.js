// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room between a call's name and the file's name on a Claude Code page about 393 pixels wide, for
 * test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js,
 * helper/stand-in-turns/claude-name-gap.js), as the Claude Code panel's new look leaves it after "Read " and its 3px
 * margin (chat/media/tool-file-row.css): on a Read's row and an Edit's row of a file in a folder of the workspace, the
 * file's name starts a space of the name's font and 3px after the name's last letter, on the name's line, the name's
 * words still only the tool's name, and the folder after the file's name, in a dark theme and then a light one. The
 * channel setting, the theme, the layout and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { FILE, DONE } = require('../helper/stand-in-turns/claude-name-gap');
const { pointerAway } = require('./pointer-away');

/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const WIDTH = 393;
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
/* How far a measured position may be from the expected one. */
const SLACK = 0.5;

/* Each row of the page that shows a folder: where the name's last letter ends, where the file's name starts and ends,
   how wide a space is in the name's font, and where the folder starts. */
function readNameGap() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const rects = (node, from, to) => { const rg = document.createRange(); rg.setStart(node, from); rg.setEnd(node, to); return [...rg.getClientRects()].filter((r) => r.width > 0); };
  const textOf = (e) => { const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) if (n.data.trim()) return n; return null; };
  /* How wide a space is in the font of `e`. */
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
    rows: [...document.querySelectorAll('#log .tool.tl > .tool-head')].map((head) => {
      const dir = head.querySelector(':scope > .tool-dir');
      const name = head.querySelector('.tool-name');
      const file = head.querySelector('.tool-summary');
      if (!dir || dir.hidden || !name || !file) return null;
      const nt = textOf(name), ft = textOf(file);
      if (!nt || !ft) return null;
      const nr = rects(nt, 0, nt.data.length), fr = rects(ft, 0, 1), fl = rects(ft, 0, ft.data.length);
      if (!nr.length || !fr.length) return null;
      const end = nr[nr.length - 1];
      return { tool: name.textContent, file: file.textContent, folder: dir.textContent, nameEnd: r2(end.right), fileStart: r2(fr[0].left),
        fileEnd: r2(fl[fl.length - 1].right), sameLine: Math.abs(fr[0].top - end.top) < 2, space: space(name), dirLeft: r2(dir.getBoundingClientRect().left),
        margin: getComputedStyle(name).marginRight, after: getComputedStyle(name, '::after').content };
    }).filter(Boolean) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  const at = path.join(folder, FILE.file);
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.writeFileSync(at, FILE.before);

  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'name-gap');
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
    await c.send('[turn:claude-name-gap]');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn of a Read and an Edit of a file in a folder ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the name gap rows');

    const base = FILE.file.split('/').pop();
    const dirOf = FILE.file.split('/').slice(0, -1).join('/');
    for (const which of [DARK, LIGHT]) {
      const tag = which === DARK ? 'dark' : 'light';
      await theme(which);
      await c.again();
      const got = await until(async () => {
        const v = await c.f.evaluate(readNameGap).catch(() => null);
        return v && v.theme === tag && v.rows.filter((r) => r.file === base).length >= 2 ? v : null;
      }, 20000, 200) || await c.f.evaluate(readNameGap);
      check(Math.abs(got.width - WIDTH) <= 2, `${tag}: the chat's page is about ${WIDTH} pixels wide`, got.width);
      const rows = got.rows.filter((r) => r.file === base && r.folder.replace(/\\/g, '/') === dirOf);
      check(rows.length === 2 && rows[0].tool === 'Read' && rows[1].tool === 'Edit',
        `${tag}: a Read's row and an Edit's row name the file and its folder, the name's words only the tool's name`, got.rows.map((r) => [r.tool, r.file, r.folder]));
      for (const r of rows) {
        const want = r.space + 3;
        check(r.space >= 2 && r.sameLine && Math.abs((r.fileStart - r.nameEnd) - want) <= SLACK,
          `${tag}: ${r.tool}'s file name starts a space of the name's font and 3px after the name's last letter (${want}px), on its line`,
          { nameEnd: r.nameEnd, fileStart: r.fileStart, gap: Math.round((r.fileStart - r.nameEnd) * 100) / 100, space: r.space, sameLine: r.sameLine, margin: r.margin, after: r.after });
        check(r.dirLeft >= r.fileEnd - SLACK, `${tag}: ${r.tool}'s folder comes after the file's name`, { fileEnd: r.fileEnd, dirLeft: r.dirLeft });
      }
      if (rows.length === 2) {
        const gap = (r) => r.fileStart - r.nameEnd;
        check(Math.abs(gap(rows[0]) - gap(rows[1])) <= SLACK, `${tag}: the Read's and the Edit's rows leave the same room after the name`, rows.map(gap));
      }
      await pointerAway(page, c.f, until);
      const opts = { features: ['claude-row-name-gap'], part: common.EDITOR,
        expect: `A Claude Code conversation in a ${tag} theme, its page about ${WIDTH} pixels wide on the left, an empty group on the right. In the log, after the message: "Read store.py ledger" and then "Edit store.py ledger" with "+1" at its right end, each with a word space and a little more between the tool's name and store.py, which is in the link colour, the same room on both rows, then "ledger" in smaller grey words; and the reply "${DONE}". No file name touching its tool's name, and none set off by a gap as wide as two spaces.` };
      if (which === DARK) await shot('claude-name-gap-01-dark', opts);
      else await shot('claude-name-gap-02-light', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readNameGap };
