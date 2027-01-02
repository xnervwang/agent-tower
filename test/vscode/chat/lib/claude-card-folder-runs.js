// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The folder Claude Code's request card names for a Write whose path has a run of separators in it, as the Claude Code
 * panel's new look names it, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-card-folder-runs.js; chat/media/claude-request-card.js folderOf):
 *   two separators   created//a/notes.txt in the conversation's folder (backslashes on Windows): the folder line says
 *                    created/a, one separator between the names
 *   a "." name       created/./b/notes.txt: the folder line says created/b
 * Each line on one line, its words as wide as the folder's words alone, in the quiet ink as the page's variable resolves
 * it; its hover and the words it is read out as the path as it was asked for, the run in it. In Dark Modern and Light
 * Modern, every length within half a pixel, a colour channel off by one at most. The theme and the tab are put back.
 */
const path = require('path');
const common = require('./t3-replies-common');
const { RUNS, folderShown } = require('../helper/stand-in-turns/claude-card-folder-runs');

const MESSAGE = '[turn:claude-card-folder-runs] Create the two notes files.';
const THEMES = Object.freeze([['Default Dark Modern', 'vscode-dark', 'dark'], ['Default Light Modern', 'vscode-light', 'light']]);
const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;

/* In the page: the open request card's folder, its words and their box, the width the words `want` take on their own
   in the same box, its line height and font, its hover and the words it is read out as, its ink and the ink the page's
   quiet colour variable resolves to; null while no card shows a folder. */
function readFolder(want) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const card = document.querySelector('#log .permission:not(.settled)');
  const line = card && card.querySelector('.cc-file-line');
  const dir = line && line.querySelector('.cc-file-dir');
  const words = dir && dir.querySelector('.cc-file-words');
  if (!line || line.hidden || !dir || !words || !dir.getClientRects().length) return null;
  const copy = dir.cloneNode(true);
  copy.style.cssText = 'position: absolute; visibility: hidden; width: max-content; max-width: none; max-height: none; height: auto; flex: none';
  copy.querySelector('.cc-file-words').textContent = want;
  line.append(copy);
  const alone = copy.querySelector('.cc-file-words').getBoundingClientRect().width;
  copy.remove();
  const probe = document.createElement('span');
  probe.style.color = 'var(--cc-quiet)';
  line.append(probe);
  const quiet = rgba(getComputedStyle(probe).color);
  probe.remove();
  const s = getComputedStyle(dir);
  const r = dir.getBoundingClientRect();
  const w = words.getBoundingClientRect();
  /* The line under the folder of a file outside the conversation's folder, where it shows: its words and how far its
     top is under the folder line's bottom. */
  const out = card.querySelector('.cc-file-outside');
  const outShown = !!out && out.getClientRects().length > 0;
  return { folder: dir.textContent, title: dir.title, label: dir.getAttribute('aria-label'), width: w.width, alone, height: r.height,
    wordsHeight: w.height, lineHeight: parseFloat(s.lineHeight), fontSize: parseFloat(s.fontSize), ink: rgba(s.color), quiet,
    outside: outShown ? out.textContent : '', outsideGap: outShown ? out.getBoundingClientRect().top - line.getBoundingClientRect().bottom : null,
    theme: ['vscode-high-contrast', 'vscode-light', 'vscode-dark'].find((k) => document.body.classList.contains(k)) || '' };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][0]);
  const c = await common.open(t, 'card-folder-runs');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    /* The card's folder once it says `want` in the theme whose page class is `kind`; the last one read, or null, after
       20 seconds. */
    const folderIn = async (want, kind) => (await until(async () => {
      const x = await c.f.evaluate(readFolder, want).catch(() => null);
      return x && x.folder === want && x.theme === kind ? x : null;
    }, 20000, 200)) || c.f.evaluate(readFolder, want).catch(() => null);
    /* The checks of the card's folder `x` for a write of `parts`, in theme `name`. */
    const checked = (x, parts, name) => {
      const want = folderShown(parts);
      const asked = parts.join(path.sep);
      check(!!x && x.folder === want, `${name}: the card for ${asked} names the folder ${want}, one separator between its names`, x && x.folder);
      check(!!x && x.title.endsWith(`${path.sep}${asked}`) && x.title.length > asked.length + 1 && x.label === x.title,
        `${name}: its hover and the words it is read out as are the path as asked, ending in ${asked}`, x && { title: x.title, label: x.label });
      check(!!x && near(x.width, x.alone) && near(x.wordsHeight, x.lineHeight) && near(x.height, x.lineHeight),
        `${name}: the folder on one line, its words as wide as ${want} on its own`, x && { width: x.width, alone: x.alone, height: x.height, wordsHeight: x.wordsHeight, lineHeight: x.lineHeight, fontSize: x.fontSize });
      check(!!x && same(x.ink, x.quiet), `${name}: the folder in the quiet ink, as the page's variable resolves it`, x && { ink: x.ink, quiet: x.quiet });
      check(!!x && x.outside === '', `${name}: a file in the conversation's folder has no "Outside the … folder." line`, x && x.outside);
    };
    const answerYes = async (next) => {
      await c.f.locator('#log .permission:not(.settled) .perm-actions > button[data-decision="allowOnce"]').first().click();
      return until(async () => { const x = await c.f.evaluate(readFolder, next).catch(() => null); return next ? (x && x.folder === next ? x : null) : (!x || null); }, 20000, 200);
    };

    await c.send(MESSAGE);
    const doubled = folderShown(RUNS.doubled);
    const dotted = folderShown(RUNS.dotted);

    // FR1. Two separators between two names.
    for (const [name, kind, tag] of THEMES) {
      await theme(name);
      const x = await folderIn(doubled, kind);
      checked(x, RUNS.doubled, `two separators (${tag})`);
      if (tag === 'dark') {
        await shot('claude-card-folder-runs-01-doubled-dark', { features: ['claude-card-folder-runs'], part: common.EDITOR,
          expect: `A Claude Code chat tab in Dark Modern with the card "Allow write to notes.txt?" over the message box. On the line under the title the grey folder "${doubled}" at the left, one ${path.sep === '\\' ? 'backslash' : 'slash'} between "created" and "a", and "Creates the file." after it. Not: two ${path.sep === '\\' ? 'backslashes' : 'slashes'} between them, or the folder's whole path from the ${path.sep === '\\' ? 'drive' : 'root'}.` });
      }
    }

    // FR2. A "." name between two names.
    check(!!(await answerYes(dotted)), `allowing the first write, the turn asks to write ${RUNS.dotted.join(path.sep)}`, await c.f.evaluate(() => document.body.innerText.slice(-400)));
    for (const [name, kind, tag] of [...THEMES].reverse()) {
      await theme(name);
      const x = await folderIn(dotted, kind);
      checked(x, RUNS.dotted, `a "." name (${tag})`);
      if (tag === 'light') {
        await shot('claude-card-folder-runs-02-dotted-light', { features: ['claude-card-folder-runs'], part: common.EDITOR,
          expect: `A Claude Code chat tab in Light Modern with the card "Allow write to notes.txt?" over the message box. On the line under the title the dark grey folder "${dotted}" at the left and "Creates the file." after it. Not: "created${path.sep}.${path.sep}b" with the dot between them.` });
      }
    }
    check(!!(await answerYes('')), 'allowing the second write, no card waits', await c.f.evaluate(() => document.body.innerText.slice(-400)));
    const ended = await c.ended(RUNS.done);
    check(!!ended, 'the turn ends once both writes are allowed', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the cards of paths with runs of separators');
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readFolder };
