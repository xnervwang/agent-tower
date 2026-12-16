// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A file's call rows on a Claude Code page about 393 pixels wide, for test/vscode/chat/run.js, on the stand-in claude
 * program (lib/t3-replies-common.js, helper/stand-in-turns/tool-file-row.js), as the Claude Code panel's new look draws
 * a Read and an Edit (chat/media/tool-file-row.js, tool-file-row.css), in a dark theme and then a light one:
 *   a folder longer than the row      the file's name whole, as wide as its words; the folder after it, in the rest of
 *                                     the row, one line of the small size in the panel's quiet ink, cut at its start so
 *                                     that its last folders show, its words ending at the box's right edge
 *   a file's name longer than the row the name whole, wrapping under the tool's name, and the folder on the line under it
 *   a folder with a dot and a bracket the dot first and the bracket last, as the path has them
 *   a file outside the workspace      its folder from the root, on lines under the name, breaking after slashes; at
 *                                     most four lines show, one longer cut at the end of the fourth, as the panel
 *                                     clamps it (how many it takes depends on how long the run's temporary folder is)
 * The channel setting, the theme, the layout and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { DEEP, LONG, ODD, OUTSIDE, DONE } = require('../helper/stand-in-turns/tool-file-row');

/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const WIDTH = 393;
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';

/* Each row of the page that shows a folder: the tool's name, the file's name, the folder and where their words are. */
function readFileRows() {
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
  /* How wide `text` is in the font of `e`, on one line. */
  const natural = (e, text) => {
    const s = document.createElement('span');
    const c = getComputedStyle(e);
    Object.assign(s.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre', font: c.font, letterSpacing: c.letterSpacing });
    s.textContent = text;
    document.body.append(s);
    const w = s.getBoundingClientRect().width;
    s.remove();
    return r1(w);
  };
  /* The colour `value` comes to on this page. */
  const colour = (value) => { const p = document.createElement('span'); p.style.color = value; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  /* Where the character at `i` of the text in `e` is drawn. */
  const charLeft = (e, i) => {
    const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    let n, at = 0;
    while ((n = walker.nextNode())) {
      if (i < at + n.length) { const rg = document.createRange(); rg.setStart(n, i - at); rg.setEnd(n, i - at + 1); const r = rg.getClientRects()[0]; return r ? r1(r.left) : null; }
      at += n.length;
    }
    return null;
  };
  return { width: innerWidth, quiet: colour('var(--cc-quiet, var(--at-ink-quiet))'), theme: document.body.className.match(/vscode-(dark|light|high-contrast)/)?.[1] || '',
    rows: [...document.querySelectorAll('#log .tool.tl')].map((row) => {
      const head = row.querySelector(':scope > .tool-head');
      const dir = head && head.querySelector(':scope > .tool-dir');
      if (!dir || dir.hidden) return null;
      const lead = head.querySelector(':scope > .tool-lead');
      const name = head.querySelector('.tool-name');
      const file = head.querySelector('.tool-summary');
      const cut = dir.querySelector(':scope > span');
      const words = dir.querySelector('bdi');
      const ds = getComputedStyle(dir);
      const text = words ? words.textContent : '';
      return { tool: name.textContent, file: file.textContent, folder: text, title: dir.title, whole: dir.hasAttribute('data-whole'),
        lead: lead ? { box: box(lead), display: getComputedStyle(lead).display, scrollW: lead.scrollWidth, clientW: lead.clientWidth, scrollH: lead.scrollHeight, clientH: lead.clientHeight } : null,
        name: { box: box(name), lines: lines(name) },
        fileName: { lines: lines(file), natural: natural(file, file.textContent) },
        dir: { box: box(dir), colour: ds.color, size: ds.fontSize, lineHeight: ds.lineHeight, height: r1(dir.getBoundingClientRect().height) },
        cut: cut ? { box: box(cut), direction: getComputedStyle(cut).direction, overflow: getComputedStyle(cut).textOverflow, clamp: getComputedStyle(cut).webkitLineClamp } : null,
        words: words ? { lines: lines(words), direction: getComputedStyle(words).direction, natural: natural(words, text), breaks: words.querySelectorAll('wbr').length,
          first: charLeft(words, 0), last: charLeft(words, text.length - 1) } : null };
    }).filter(Boolean) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const at = (rel) => path.join(folder, rel);
  for (const [rel, text] of [[DEEP.file, DEEP.before], [LONG.file, LONG.before], [ODD.file, ODD.before]]) {
    fs.mkdirSync(path.dirname(at(rel)), { recursive: true });
    fs.writeFileSync(at(rel), text);
  }
  const outsideDir = path.join(root, OUTSIDE.folder);
  fs.mkdirSync(outsideDir, { recursive: true });
  const outside = path.join(outsideDir, OUTSIDE.name);
  fs.writeFileSync(outside, OUTSIDE.before);

  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'file-row');
  if (!c) return;
  try {
    /* The chat's group the share of the editor area that leaves its page WIDTH wide, an empty group beside it. */
    const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
    const area = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, WIDTH / area)) : 0.3;
    for (let i = 0; i < 3; i++) {
      await layout(share);
      await sleep(800);
      await c.again();
      const w = c.f ? await c.f.evaluate(() => innerWidth) : 0;
      if (!w || Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.8, Math.max(0.15, share * WIDTH / w));
    }
    await c.again();
    await c.send(`[turn:tool-file-row] ${outside}`);
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn of four Reads and an Edit ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the file rows');

    const base = (rel) => rel.split('/').pop();
    const dirOf = (rel) => rel.split('/').slice(0, -1).join('/');
    /* A path with forward slashes, as the checks write it, whatever the system's are. */
    const norm = (p) => String(p || '').replace(/\\/g, '/');
    for (const which of [DARK, LIGHT]) {
      await theme(which);
      await sleep(1500);
      await c.again();
      const got = await until(async () => { const v = await c.f.evaluate(readFileRows); return v.rows.length >= 5 && v.theme === (which === DARK ? 'dark' : 'light') ? v : null; }, 20000, 300)
        || await c.f.evaluate(readFileRows);
      const rows = got.rows;
      const tag = which === DARK ? 'dark' : 'light';
      check(Math.abs(got.width - WIDTH) <= 2, `${tag}: the chat's page is about ${WIDTH} pixels wide`, got.width);
      const deep = rows.filter((r) => r.file === base(DEEP.file) && norm(r.folder) === dirOf(DEEP.file));
      const long = rows.find((r) => r.file === base(LONG.file));
      const odd = rows.find((r) => r.file === base(ODD.file));
      const far = rows.find((r) => r.whole);
      check(deep.length === 2 && deep[0].tool === 'Read' && deep[1].tool === 'Edit', `${tag}: a Read and an Edit of the file in the long folder show its name and its folder`, rows.map((r) => [r.tool, r.file, r.folder]));
      for (const r of deep) {
        const fl = r.fileName.lines;
        check(!!r.lead && r.lead.display === 'flow-root' && fl.length === 1 && Math.abs((fl[0].right - fl[0].left) - r.fileName.natural) <= 1 && fl[0].right <= r.lead.box.right + 0.5
          && r.lead.scrollW <= r.lead.clientW + 1,
          `${tag}: ${r.tool}'s file name is whole on one line, as wide as its words, with nothing cut off`, { lead: r.lead, file: fl, natural: r.fileName.natural });
        const w = r.words;
        check(!!w && !!r.cut && w.lines.length === 1 && w.natural > r.cut.box.width + 20 && w.lines[0].left < r.cut.box.left - 20 && Math.abs(w.lines[0].right - r.cut.box.right) <= 1
          && r.cut.direction === 'rtl' && r.cut.overflow === 'ellipsis' && w.direction === 'ltr',
          `${tag}: ${r.tool}'s folder fills the rest of the row and is cut at its start, its last folders ending at the box's right edge`, { cut: r.cut, words: w });
        check(r.cut && r.cut.box.left >= fl[0].right + 4 && Math.abs(r.dir.box.top - r.name.box.top) <= 6, `${tag}: ${r.tool}'s folder is after the file's name on the same line`, { dir: r.dir.box, name: r.name.box, file: fl });
        check(r.dir.size === '12px' && r.dir.lineHeight === '18px' && r.dir.height === 18 && r.dir.colour === got.quiet && norm(r.title) === dirOf(DEEP.file),
          `${tag}: ${r.tool}'s folder is one 18px line of 12px words in the panel's quiet ink, the folder its hover`, { dir: r.dir, quiet: got.quiet, title: r.title });
      }
      const ll = long && long.fileName.lines;
      check(!!long && ll.length >= 2 && Math.abs(ll[0].left - (long.name.box.right + 6)) <= 1.5 && ll.slice(1).every((l) => Math.abs(l.left - long.name.box.left) <= 1.5)
        && long.lead.scrollH <= long.lead.clientH + 1 && long.dir.box.top >= ll[ll.length - 1].top + 10 && Math.abs(long.dir.box.left - long.name.box.left) <= 1.5,
      `${tag}: a file's name longer than the row is whole, wrapping under the tool's name, and its folder is on the line under it`, long && { name: long.name.box, file: ll, dir: long.dir.box, lead: long.lead });
      check(!!odd && norm(odd.folder) === dirOf(ODD.file) && odd.words.lines.length === 1 && odd.words.natural <= odd.cut.box.width && odd.words.first < odd.words.last
        && Math.abs(odd.words.first - odd.cut.box.left) <= 1,
      `${tag}: a folder that starts with a dot and ends with a bracket is whole, the dot first at its left and the bracket last`, odd && { words: odd.words, cut: odd.cut.box });
      /* The lines of the folder that show: the words' boxes past the clamped fourth line are still laid out under it. */
      const shown = far && far.words ? far.words.lines.filter((l) => l.top < far.cut.box.bottom - 1) : [];
      check(!!far && far.folder === outsideDir && far.title === outsideDir && shown.length >= 2 && shown.length <= 4
        && (far.words.lines.length === shown.length || shown.length === 4) && far.cut.clamp === '4'
        && Math.abs(far.cut.box.height - shown.length * parseFloat(far.dir.lineHeight)) <= 1 && Math.abs(far.words.first - far.cut.box.left) <= 1
        && shown.every((l) => l.left >= far.cut.box.left - 0.5 && l.right <= far.cut.box.right + 0.5) && far.dir.box.top >= far.name.box.bottom - 2
        && far.words.breaks === outsideDir.split(/[\\/]/).filter(Boolean).length - 1,
      `${tag}: a file outside the workspace has its folder from the root on up to four lines of their own under its name, breaking after its slashes, one longer cut at the end of the fourth`,
      far && { folder: far.folder, shown: shown.length, words: far.words, cut: far.cut, dir: far.dir, name: far.name.box });
      await page.mouse.move(2, 450);
      const opts = { features: ['claude-file-row-folder'], part: common.EDITOR,
        expect: `A Claude Code conversation in a ${tag} theme, its page about ${WIDTH} pixels wide on the left, an empty group on the right. In the log, after the message: "Read notes.toml" with notes.toml in the link colour and whole, then after it in smaller grey words the folder cut at its start, "…-groceries-and-household/final" or a little more of it, ending near the row's right end; "Read summary-of-every-household-expense-recorded-during-the-whole-fiscal-year-twenty-twenty-six.toml" with the name in the link colour wrapping over three lines that start under "Read", and "docs" in grey on the line under it; "Read todo.md .drafts/notes (old)" with the dot first and the brackets the right way round; "Read notes.toml" with, on up to four lines of their own under it, its folder from "/" in grey, broken after slashes, ending at "final", or with "…" at the end of the fourth line when it needs more; "Edit notes.toml" with its folder cut at its start as the first Read's, and the reply "${DONE}". No file name cut to "n..", no folder cut at its end with "…" at the right.` };
      if (which === DARK) await shot('tool-file-row-01-dark', opts);
      else await shot('tool-file-row-02-light', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readFileRows };
