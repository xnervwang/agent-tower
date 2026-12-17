// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The folder line Claude Code's request card shows for a Write of a file whose name is not plain, as the Claude Code
 * panel's new look writes it, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-card-folder-names.js; chat/media/claude-request-card.js namesFile and folderOf,
 * chat/media/claude-file-named.css), on a page about 354 pixels wide:
 *   a space        created/my notes.txt (backslashes on Windows): the line names the whole path, the file's name at its
 *                  end, and carries data-has-name; the card's title is held to four lines, the name in it inline
 *   a long name    a name with spaces whose title needs more than four lines: the line names the whole path, and the
 *                  title is four lines high, the rest of it cut
 *   a plain name   quarterly-summary-for-the-north-east-region.txt: the line names the folder created alone, without
 *                  data-has-name, and the title is not held
 *   a backslash    dir/we\ird.txt where a backslash is not a separator: the line names dir/we\ird.txt whole
 * Each folder in the quiet ink as the page's variable resolves it, its hover the path as Claude asked for it; in Dark
 * Modern and Light Modern, every length within half a pixel, a colour channel off by one at most. The theme, the layout
 * and the tab are put back.
 */
const path = require('path');
const common = require('./t3-replies-common');
const { NAMES, namesFor, relOf, namesFile, lineOf } = require('../helper/stand-in-turns/claude-card-folder-names');

const MESSAGE = '[turn:claude-card-folder-names] Create the files.';
const THEMES = Object.freeze([['Default Dark Modern', 'vscode-dark', 'dark'], ['Default Light Modern', 'vscode-light', 'light']]);
const WIDTH = 354;
const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;

/* In the page: the open request card's folder line, its words, whether it carries data-has-name, its hover, its ink and
   the ink the page's quiet colour variable resolves to; the card's title, its line clamp, overflow, height and how its
   file's name is laid out, and its lines as they are drawn (the tops and bottoms of their letters, relative to the
   title's top, a line on from where the one before it ends), those cut off by the title's bottom too; null while no
   card shows a folder. */
function readCard() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = document.querySelector('#log .permission:not(.settled)');
  const line = card && card.querySelector(':scope > .cc-file-line');
  const dir = line && line.querySelector('.cc-file-dir');
  const head = card && card.querySelector(':scope > .perm-title');
  if (!line || line.hidden || !dir || !head || !dir.getClientRects().length) return null;
  const probe = document.createElement('span');
  probe.style.color = 'var(--cc-quiet)';
  line.append(probe);
  const quiet = rgba(getComputedStyle(probe).color);
  probe.remove();
  const hs = getComputedStyle(head);
  const name = head.querySelector('.tool-name');
  const top = head.getBoundingClientRect().top;
  const rects = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(head, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    for (let i = 0; i < n.data.length; i++) { range.setStart(n, i); range.setEnd(n, i + 1); for (const r of range.getClientRects()) if (r.width > 0) rects.push([r.top - top, r.bottom - top]); }
  }
  rects.sort((a, b) => a[0] - b[0]);
  const lines = [];
  for (const [t, b] of rects) {
    const last = lines[lines.length - 1];
    if (last && t < last.bottom - 2) last.bottom = Math.max(last.bottom, b);
    else lines.push({ top: t, bottom: b });
  }
  const height = head.getBoundingClientRect().height;
  return { page: innerWidth, folder: dir.textContent, title: dir.title, hasName: line.hasAttribute('data-has-name'), ink: rgba(getComputedStyle(dir).color), quiet,
    head: { text: head.textContent, clamp: hs.webkitLineClamp, overflow: hs.overflow, height, client: head.clientHeight, scroll: head.scrollHeight,
      name: name ? getComputedStyle(name).display : '', lines, shown: lines.filter((l) => l.top < height - 1).length },
    theme: ['vscode-high-contrast', 'vscode-light', 'vscode-dark'].find((k) => document.body.classList.contains(k)) || '' };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  await theme(THEMES[0][0]);
  const c = await common.open(t, 'card-folder-names');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    /* The chat's group the share of the editor area that leaves its page about WIDTH pixels wide, an empty group beside
       it; the page's width once the layout has taken. */
    const widthTo = async () => {
      const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, common.EDITOR);
      let share = area > 0 ? Math.min(0.85, Math.max(0.12, WIDTH / area)) : 0.3;
      let w = 0;
      for (let i = 0; i < 4; i++) {
        await layout(share);
        w = await until(async () => { const x = await c.f.evaluate(() => innerWidth); return Math.abs(x - share * area) < share * area * 0.2 ? x : null; }, 5000, 200) || await c.f.evaluate(() => innerWidth);
        if (Math.abs(w - WIDTH) <= 1) break;
        share = Math.min(0.85, Math.max(0.12, share * WIDTH / w));
      }
      return w;
    };
    /* The card of case `key` once it shows in the theme whose page class is `kind`; the last one read, or null, after
       20 seconds. */
    const cardOf = async (key, kind) => (await until(async () => {
      const x = await c.f.evaluate(readCard).catch(() => null);
      return x && x.title.endsWith(relOf(key)) && x.theme === kind ? x : null;
    }, 20000, 200)) || c.f.evaluate(readCard).catch(() => null);
    /* The checks of the card `x` of case `key`, in theme `name`. */
    const checked = (x, key, name) => {
      const rel = relOf(key);
      const want = lineOf(key);
      if (key === 'long') {
        check(!!x && x.folder.startsWith(`created${path.sep}a very long file name`) && x.folder.endsWith('at this width.txt'),
          `${name}: the folder line names the whole path of ${rel}, from created${path.sep} to the end of the file's name`, x && x.folder);
      } else check(!!x && x.folder === want, `${name}: the folder line says ${want}`, x && x.folder);
      check(!!x && x.hasName === namesFile(key), `${name}: the line ${namesFile(key) ? 'carries' : 'does not carry'} data-has-name`, x && x.hasName);
      check(!!x && x.title.endsWith(`${path.sep}${rel}`) && x.title.length > rel.length + 1, `${name}: its hover is the path as asked, ending in ${rel}`, x && x.title);
      check(!!x && same(x.ink, x.quiet), `${name}: the folder in the quiet ink, as the page's variable resolves it`, x && { ink: x.ink, quiet: x.quiet });
      const h = x && x.head;
      if (namesFile(key)) {
        check(!!h && h.clamp === '4' && h.overflow === 'hidden' && h.name === 'inline', `${name}: the card's title is held to four lines, the file's name inline in them`, h);
        check(!!h && h.shown >= 1 && h.shown <= 4 && h.lines[h.shown - 1].bottom <= h.height + 0.5, `${name}: the title shows at most four lines, the last of them whole`, h);
      } else {
        check(!!h && h.clamp === 'none' && h.overflow === 'visible' && h.scroll <= h.client + 1 && h.shown === h.lines.length, `${name}: the card's title is not held, none of it cut`, h);
      }
      if (key === 'long') {
        check(!!h && h.shown === 4 && h.lines.length > 4 && h.lines[4].top >= h.height - 0.5 && h.scroll > h.client + 1,
          `${name}: the long title shows four lines and ends where its fifth would start, the rest of it cut`, h);
      }
      if (key === 'spaced') check(!!h && h.lines.length === 1 && h.shown === 1 && h.lines[0].bottom <= h.height + 0.5 && h.scroll <= h.client + 1, `${name}: the short title stays on its one line, none of it cut`, h);
    };
    const answerYes = async (next) => {
      await c.f.locator('#log .permission:not(.settled) .perm-actions > button[data-decision="allowOnce"]').first().click();
      return until(async () => { const x = await c.f.evaluate(readCard).catch(() => null); return next ? (x && x.title.endsWith(relOf(next)) ? x : null) : (!x || null); }, 20000, 200);
    };

    await widthTo();
    await c.send(MESSAGE);
    const keys = namesFor();
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (i > 0) check(!!(await answerYes(key)), `allowing the write before, the turn asks to write ${relOf(key)}`, await c.f.evaluate(() => document.body.innerText.slice(-400)));
      /* Allowing a write closes the group its diff was in, so the page is set to its width again. */
      const w = await widthTo();
      check(near(w, WIDTH, 1), `the page is about ${WIDTH} pixels wide for the card of ${relOf(key)}`, w);
      for (const [name, kind, tag] of key === 'spaced' || key === 'long' ? THEMES : [THEMES[0]]) {
        await theme(name);
        const x = await cardOf(key, kind);
        checked(x, key, `${key === 'spaced' ? 'a space' : key === 'long' ? 'a long name' : key === 'plain' ? 'a plain name' : 'a backslash'} (${tag})`);
        if (key === 'spaced' && tag === 'dark') {
          await shot('claude-card-folder-names-01-spaced-dark', { features: ['claude-card-folder-names'], part: common.EDITOR,
            expect: `A Claude Code chat tab about ${WIDTH} pixels wide in Dark Modern with the card "Allow write to my notes.txt?" over the message box. On the line under the title the grey "${lineOf('spaced')}" at the left, the file's name at its end, and "Creates the file." at the right. Not: the grey folder "created" alone.` });
        }
        if (key === 'long' && tag === 'light') {
          await shot('claude-card-folder-names-02-long-light', { features: ['claude-card-folder-names'], part: common.EDITOR,
            expect: `A Claude Code chat tab about ${WIDTH} pixels wide in Light Modern with the card "Allow write to a very long file name with spaces that keeps going …" over the message box: its bold title on four lines, the fourth ending in an ellipsis, the name starting on the first line right after "Allow write to". Under it the dark grey path from "created${path.sep}a very long file name" to "at this width.txt", cut in its middle with "…", and "Creates the file." under that. Not: a title of five lines or more, nor the name starting on a line of its own under "Allow write to".` });
        }
      }
    }
    check(!!(await answerYes('')), 'allowing the last write, no card waits', await c.f.evaluate(() => document.body.innerText.slice(-400)));
    const ended = await c.ended(NAMES.done);
    check(!!ended, 'the turn ends once every write is allowed', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the cards of files with odd names');
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readCard };
