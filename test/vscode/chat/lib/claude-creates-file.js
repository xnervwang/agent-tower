// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where "Creates the file." sits on the request card of a Write of a new file, as the Claude Code panel's new look lays
 * out the folder line, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-creates-file.js), at several widths of the chat's page:
 *   beside the folder  while the folder at its own width, up to 22em, the 12px gap and the words fit in the line, the
 *                      words are on the folder's first line, at the line's right end, 12px after the folder, which grows
 *                      into the rest of the line; a folder wider than 22em then wraps over two lines beside them
 *   under the folder   otherwise the folder takes the whole line and the words start at the line's left, on the line
 *                      straight under the folder
 * The folder in the quiet ink and the words in the text colour, each the colour its theme variable resolves to in the
 * page (a channel off by one at most), in Dark Modern, Light Modern and Default High Contrast. Every length within half a
 * pixel. A short folder is beside its words at 354 and 270 pixels; a folder wider than 22em is under them at 354 and 270
 * pixels and beside them, wrapped, on a page wide enough for 22em of it but not for all of it. The folder shown is the
 * one the write's path names relative to the conversation's folder, its names between the slashes the path has, so
 * backslashes on Windows (folderAsked), and the folder's hover names the whole path. The channel setting, the theme, the
 * layout and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { CREATES, folderAsked } = require('../helper/stand-in-turns/claude-creates-file');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-creates-file] Create the two notes files.';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast']]);
/* The folder of a write asks for at most this many of its em on the folder's line. */
const CAP_EM = 22;

/* In the page: the open request card's folder line, its folder and its words, their boxes and inks, and the inks the
   page's quiet and text colour variables resolve to there; null while no card shows one. */
function readLine() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = document.querySelector('#log .permission:not(.settled)');
  const line = card && card.querySelector('.cc-file-line');
  const dir = line && line.querySelector('.cc-file-dir');
  const effect = line && line.querySelector('.cc-file-effect');
  if (!line || line.hidden || !dir || !effect || !line.getClientRects().length) return null;
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
  const tone = (v) => { const s = document.createElement('span'); s.style.color = v; line.append(s); const c = rgba(getComputedStyle(s).color); s.remove(); return c; };
  /* The folder's width on one line, off a copy that takes no part in the line's layout. */
  const copy = dir.cloneNode(true);
  copy.style.cssText = 'position: absolute; visibility: hidden; width: max-content; max-width: none; max-height: none; flex: none';
  line.append(copy);
  const whole = copy.getBoundingClientRect().width;
  copy.remove();
  /* The folder's lines, from where its letters are drawn. */
  const tops = new Set();
  const range = document.createRange();
  const walker = document.createTreeWalker(dir, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    for (let i = 0; i < n.data.length; i++) { range.setStart(n, i); range.setEnd(n, i + 1); const r = range.getBoundingClientRect(); if (r.width > 0) tops.add(Math.round(r.top)); }
  }
  const c = getComputedStyle(line);
  return { page: innerWidth, folder: dir.textContent, title: dir.title, words: effect.textContent.replace(/\s+/g, ' ').trim(), hasWords: line.classList.contains('has-words'),
    line: box(line), dir: box(dir), effect: box(effect), lineHeight: parseFloat(c.lineHeight), gap: parseFloat(c.columnGap), em: parseFloat(getComputedStyle(dir).fontSize),
    whole, dirLines: tops.size,
    ink: { dir: rgba(getComputedStyle(dir).color), effect: rgba(getComputedStyle(effect).color), quiet: tone('var(--cc-quiet)'), primary: tone('var(--cc-primary)') } };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const r2 = (n) => Math.round(n * 100) / 100;
/* The width the line needs for the words beside the folder: the folder at its own width, up to 22em, the gap and the
   words. */
const need = (x) => Math.min(x.whole, CAP_EM * x.em) + x.gap + x.effect.width;
const brief = (x) => x && { page: x.page, line: [r2(x.line.left), r2(x.line.width), r2(x.line.height)], dir: [r2(x.dir.left), r2(x.dir.width), x.dirLines], whole: r2(x.whole),
  effect: [r2(x.effect.left), r2(x.effect.top - x.line.top), r2(x.effect.width)], toRight: r2(x.line.right - x.effect.right), need: r2(need(x)) };

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const log = path.join(root, 'claude-creates-file.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in creates file', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    /* The chat's group the share of the editor area that leaves its page `want` pixels wide, an empty group beside it. */
    const widthTo = async (want) => {
      const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
      let share = area > 0 ? Math.min(0.85, Math.max(0.12, want / area)) : 0.3;
      let w = 0;
      for (let i = 0; i < 4; i++) {
        await layout(share);
        w = await until(async () => { const x = await f.evaluate(() => innerWidth); return Math.abs(x - share * area) < share * area * 0.2 ? x : null; }, 5000, 200) || await f.evaluate(() => innerWidth);
        if (Math.abs(w - want) <= 1) break;
        share = Math.min(0.85, Math.max(0.12, share * want / w));
      }
      await sleep(400);
      return w;
    };
    const inTheme = async (idOf, kind) => {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      await sleep(400);
    };
    const lineOf = (words) => until(async () => { const x = await f.evaluate(readLine); return x && x.folder === words ? x : null; }, 30000, 300);
    const answerYes = async () => {
      await f.locator('#log .permission:not(.settled) .perm-actions > button[data-decision="allowOnce"]').first().click();
      await until(async () => !(await f.evaluate(readLine)) || null, 15000, 200);
      await sleep(300);
    };
    /* The line as it is drawn now, the words checked beside the folder when `beside`, under it otherwise. */
    const placed = async (what, folderName, beside) => {
      const x = await f.evaluate(readLine);
      if (!check(!!x && x.folder === folderName, `${what}: the card's folder line shows ${folderName}`, x && x.folder)) return x;
      const at = x.effect.top - x.line.top;
      if (beside) {
        check(near(at, 0) && near(x.line.right - x.effect.right, 0) && near(x.effect.left - x.dir.right, x.gap) && near(x.dir.left, x.line.left) && near(x.line.height, x.dir.height),
          `${what}: "${x.words}" on the folder's first line at the line's right end, ${x.gap}px after the folder, which grows into the rest of the line`, brief(x));
      } else {
        check(near(x.effect.left, x.line.left) && near(x.effect.top, x.dir.bottom) && near(x.dir.width, x.line.width) && near(x.line.height, x.dir.height + x.effect.height),
          `${what}: "${x.words}" on the line straight under the folder, starting at the line's left, the folder taking the whole line`, brief(x));
      }
      return x;
    };

    await widthTo(354);
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-creates-file]'))), 'the message goes to the stand-in program', sentIn(log));
    const shortFolder = folderAsked(CREATES.short);
    const longFolder = folderAsked(CREATES.long);

    // CF1. A short folder: its words beside it, in each theme, at 354 and 270 pixels.
    const a = await lineOf(shortFolder);
    if (!check(!!a, `the turn asks to write ${CREATES.short}, a file the folder does not hold, and its card shows the folder ${shortFolder}`, a || await f.evaluate(() => document.body.innerText.slice(-400)))) return;
    check(a.words === 'Creates the file.' && a.hasWords, 'the card says "Creates the file." and marks the line as one with words', { words: a.words, hasWords: a.hasWords });
    for (const [name, idOf, kind] of THEMES) {
      await inTheme(idOf, kind);
      const x = await placed(`a short folder at ${await f.evaluate(() => innerWidth)} pixels (${name})`, shortFolder, true);
      if (x) {
        check(same(x.ink.dir, x.ink.quiet) && same(x.ink.effect, x.ink.primary), `a short folder (${name}): the folder in the quiet ink, "Creates the file." in the text colour, as the page's variables resolve them`, x.ink);
      }
      const look = { features: ['claude-creates-file'], part: EDITOR,
        expect: `A Claude Code chat tab about 354 pixels wide in ${name === 'dark' ? 'Dark Modern' : 'Default High Contrast'}, with the card "Allow write to notes.txt?" over the message box. On the one line under the title: the ${name === 'dark' ? 'grey' : 'dimmed white'} folder "created" at the left and "Creates the file." at the right end of the same line, in the brighter text colour. Not: "Creates the file." on a line of its own under "created". Then the card's change and its numbered answers, "1 Yes" lit.` };
      if (name === 'dark') await shot('claude-creates-file-01-short-dark', look);
      else if (name === 'high contrast') await shot('claude-creates-file-02-short-high-contrast', look);
    }
    await inTheme('Default Dark Modern', 'vscode-dark');
    await widthTo(270);
    const a2 = await f.evaluate(readLine);
    check(!!a2 && need(a2) <= a2.line.width + 0.5, 'at 270 pixels a short folder and its words still fit in the line', brief(a2));
    await placed('a short folder at 270 pixels', shortFolder, true);

    // CF2. A folder wider than 22em: its words under it on a narrow page, beside it, the folder wrapped, on a wider one.
    await answerYes();
    const asked = await lineOf(longFolder);
    if (!check(!!asked, `the turn then asks to write ${CREATES.long} and its card shows the folder ${longFolder}`, asked || await f.evaluate(() => document.body.innerText.slice(-400)))) return;
    const filePart = path.join(CREATES.long);
    check(asked.title.length > filePart.length && asked.title.endsWith(`${path.sep}${filePart}`), `the folder's hover names the whole path of the file, ending in ${filePart}`, asked.title);
    /* Allowing the first write closes the group its diff was in, so the page is set to its width again. */
    await widthTo(354);
    const b = await f.evaluate(readLine);
    check(b.whole > CAP_EM * b.em, `the folder is wider than 22em (${CAP_EM * b.em}px) on one line`, brief(b));
    check(need(b) > b.line.width, 'at 354 pixels 22em of the folder, the gap and the words do not fit in the line', brief(b));
    await placed('a folder wider than 22em at 354 pixels', longFolder, false);
    await shot('claude-creates-file-03-long-narrow-dark', { features: ['claude-creates-file'], part: EDITOR,
      expect: `A Claude Code chat tab about 354 pixels wide in Dark Modern, with the card "Allow write to notes.txt?" over the message box. Under the title the grey folder "${longFolder}" over two lines, the first ending in "${path.sep}", and on the line straight under it "Creates the file." starting at the card's left, level with the folder. Not: "Creates the file." beside the folder or at the right end of a line; not the folder's whole path from the drive or the root.` });
    await widthTo(270);
    await placed('a folder wider than 22em at 270 pixels', longFolder, false);
    /* A page wide enough for 22em of the folder beside the words, but not for all of it. Its side padding is the same
       at any width from 400 pixels, so the line is the page less what a 460-pixel page leaves around it. */
    await widthTo(460);
    const m = await f.evaluate(readLine);
    const around = m.page - m.line.width;
    const target = Math.round((need(m) + m.whole + m.gap + m.effect.width) / 2 + around);
    const got = await widthTo(Math.max(400, target));
    const w = await f.evaluate(readLine);
    check(need(w) <= w.line.width + 0.5 && w.whole + w.gap + w.effect.width > w.line.width, `at ${got} pixels 22em of the folder and its words fit in the line, the whole folder and its words do not`, brief(w));
    const wide = await placed(`a folder wider than 22em at ${got} pixels`, longFolder, true);
    check(!!wide && wide.dirLines >= 2, 'the folder wraps over more lines beside the words rather than sending them under it', brief(wide));
    await shot('claude-creates-file-04-long-wide-dark', { features: ['claude-creates-file'], part: EDITOR,
      expect: `A Claude Code chat tab about ${got} pixels wide in Dark Modern, with the card "Allow write to notes.txt?" over the message box. Under the title the grey folder "${longFolder}" over two lines at the left, and "Creates the file." at the right end of the folder's first line, level with it. Not: "Creates the file." on a line of its own under the folder.` });
    await widthTo(354);
    await answerYes();
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once both writes are allowed', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readLine };
