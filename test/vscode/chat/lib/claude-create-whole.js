// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a Write that made its file, when the program's account of the call also gives the new file's lines as a
 * hunk, for test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js,
 * helper/stand-in-turns/claude-create-whole.js; src/engines/claude/edit-patch.js): as Claude Code's panel draws a call
 * whose result's type is 'create', the whole file, each line with its number in the file at the right of a column two
 * characters wide at least in the panel's quiet ink, the place of the sign empty, every line's text starting at one
 * place after them, set in with no fill and no edge, in one column, the row's count the file's lines added and none
 * removed.
 * The row shows the file's first 6 lines, with a button for the rest (chat/media/claude-diff-fold.js).
 * Read in a dark, a light and a high contrast theme. The theme and the tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { readWhole } = require('./claude-whole-file');
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const MESSAGE = '[turn:claude-create-whole] Write the summary.';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const HC = 'Default High Contrast';
const CLEAR = 'rgba(0, 0, 0, 0)';

/* The counts in the head of the row whose change has a line with `has`: the added and the removed, '' for one not
   shown. Null when no such row shows. */
function readCounts(has) {
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && d.textContent.includes(has));
  const state = diff && diff.closest('.tool').querySelector('.tool-state');
  if (!state) return null;
  const text = (sel) => { const e = state.querySelector(sel); return e ? e.textContent : ''; };
  return { add: text('.n-add'), del: text('.n-del') };
}

/* Scrolls the log so that the row with `has` in its change is in the middle. */
function bringIn(has) {
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && d.textContent.includes(has));
  if (diff) diff.closest('.tool').scrollIntoView({ block: 'center' });
  return !!diff;
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder } = t;
  const { WRITE, DONE } = C.turnOf('claude-create-whole');
  fs.rmSync(path.join(folder, WRITE.file), { force: true });
  const lines = WRITE.after.split('\n').slice(0, -1);
  const digits = Math.max(2, String(lines.length).length);
  const first = lines[0];
  const shown = lines.slice(0, 6);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(DARK);
  const conv = await C.open(t, { channel: 'Stand-in create whole' });
  if (!conv) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const { f } = conv;
  const read = () => f.evaluate(readWhole, { where: 'row', has: first });
  /* The row as it is drawn once the page is in theme `kind` ('dark', 'light' or 'hc') and its code is coloured, which
     happens once it is in view; else as it is when that does not come. */
  const readIn = async (kind) => (await until(async () => {
    const v = await read();
    const themed = v && v.light === (kind === 'light') && v.hc === (kind === 'hc');
    return themed && v.rows.some((r) => r.code > 0) ? v : null;
  }, 20000, 300)) || read();
  const near = (a, b) => SP.near(a, b, PX);
  const judge = (tag, v) => {
    const brief = v && { whole: v.whole, digits: v.digits, split: v.split, ch: v.ch, quiet: v.quiet, fontSize: v.fontSize, rows: v.rows.slice(0, 3), n: v.rows.length };
    check(!!v && v.whole && v.digits === String(digits) && !v.split && v.rows.length === shown.length && v.rows.every((r) => r.k === 'add')
      && v.rows.map((r) => r.t).join('\n') === shown.join('\n'),
    `${tag}: the Write that made the file is drawn as the whole file, the first ${shown.length} of its ${lines.length} lines in one column, though its result gives them as a hunk`, brief);
    check(!!v && v.rows.map((r) => r.n).join(',') === shown.map((_, i) => String(i + 1)).join(',') && v.rows.every((r) => r.nAlign === 'right' && r.nColor === v.quiet),
      `${tag}: each line has its number in the file, at the right of its column, in the panel's quiet ink`,
      v && { quiet: v.quiet, numbers: v.rows.map((r) => [r.n, r.nColor, r.nAlign]) });
    check(!!v && v.rows.every((r) => r.bg === CLEAR && parseFloat(r.padLeft) > 0 && r.padLeft === v.rows[0].padLeft && r.border.startsWith('0px ')),
      `${tag}: no line has a fill or an edge at its left, and each is set in as far as the others`, v && v.rows.map((r) => [r.bg, r.padLeft, r.border]));
    check(!!v && v.rows.every((r) => r.signShown === 'hidden'), `${tag}: no plus sign shows before a line`, v && v.rows.map((r) => [r.sign, r.signShown]));
    /* The numbers' column holds its digits whole, the text starts after it and the sign's place, close to them, and
       every line's text starts at one place. */
    const after = (r) => parseFloat(r.padLeft) + r.nWidth + r.signWidth;
    check(!!v && v.ch > 0 && v.rows.every((r) => r.nWidth >= digits * v.ch - tol(0.5) && r.textX >= after(r) - tol(0.5) && r.textX <= after(r) + 3 * v.ch && near(r.textX, v.rows[0].textX)),
      `${tag}: the numbers' column holds its ${digits} digits, the text starting after it and the sign's place, every line's at one place`,
      v && { ch: v.ch, rows: v.rows.map((r) => [r.padLeft, r.nWidth, r.signWidth, r.textX]) });
  };
  try {
    await C.send(f, MESSAGE);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    check(C.fileText(folder, WRITE.file) === WRITE.after, 'the file was written', C.fileText(folder, WRITE.file));
    const counts = await f.evaluate(readCounts, first);
    check(!!counts && counts.add === `+${lines.length}` && counts.del === '', `the row counts the file's ${lines.length} lines added and none removed`, counts);

    // CW1. The row in a dark theme.
    await f.evaluate(bringIn, first);
    judge('the row, dark', await readIn('dark'));
    await pointerAway(page, f, until);
    await shot('create-whole-01-row-dark', { features: ['claude-create-whole'], part: C.EDITOR,
      expect: 'In the conversation the row "Write summary.js created" with "+13" at its right, open: its first six lines in one column, each with its number, 1 to 6, at the left in grey, right-aligned, and its code in colour on the background of the box, the text of every line starting at the same place; under them, small and grey, "7 more lines" with a chevron down. Not: a green line background, a + before any line, a coloured bar at the left of the lines, or two columns.' });

    // CW2. The same row in a light theme.
    await theme(LIGHT);
    await f.evaluate(bringIn, first);
    judge('the row, light', await readIn('light'));
    await pointerAway(page, f, until);
    await shot('create-whole-02-row-light', { features: ['claude-create-whole'], part: C.EDITOR,
      expect: 'The window in a light theme. The row "Write summary.js", open: its first six lines with their numbers 1 to 6 in a mid grey at the left, the code in the light theme\'s colours on the white of the box, and "7 more lines" under them. Not: a green line background or a + before any line.' });

    // CW3. The same row in the high contrast theme.
    await theme(HC);
    await f.evaluate(bringIn, first);
    judge('the row, high contrast', await readIn('hc'));
    await pointerAway(page, f, until);
    await shot('create-whole-03-row-high-contrast', { features: ['claude-create-whole'], part: C.EDITOR,
      expect: 'The window in the high contrast theme, black with white edges. The row "Write summary.js", open: its first six lines with their numbers 1 to 6 at the left, the code on black, and "7 more lines" underlined under them. Not: a coloured line background, a coloured bar at the left of the lines, or a + before any line.' });
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await conv.close();
  }
}

module.exports = { run };
