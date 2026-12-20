// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A new file's lines on Claude Code's request card for a Write and on the Write's row once it is answered, as the
 * Claude Code panel's new look draws a new file, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t2-cards.js, helper/stand-in-turns/claude-whole-file.js; chat/media/claude-whole-file.js and .css): each line
 * with its number in the file, at the right of a column as wide as the widest number and two characters at the least,
 * in the panel's quiet ink on the row and in the text colour on the card; the place of the sign one to two characters
 * wide and empty; each line as far in, a little, with no fill, its text in one column after the number and the sign's
 * place; never side by side; on the row, its code in the
 * colours of its kinds once in view. The card is read in a dark and a light theme, the row in a dark, a light and a
 * high contrast one. The theme and the tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const MESSAGE = '[turn:claude-whole-file] Write the report.';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const HC = 'Default High Contrast';
const CLEAR = 'rgba(0, 0, 0, 0)';

/* The lines of the whole file in the open request card (`where` 'card'), or in the row whose change has a line with
   `has`: whether they are drawn as a whole file, the columns its numbers take (--digits) and whether side by side, the
   width of a character, the panel's quiet ink and its text colour there, and each line: its kind, its number with that number's width,
   colour and alignment, its sign with the sign's width and visibility, the line's fill, padding and border at its
   left, where its text starts from the line's left edge, its text, and how many coloured pieces it has. Null when no
   such box shows. */
function readWhole({ where, has }) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = where === 'card'
    ? [...document.querySelectorAll('#log .permission:not(.settled) .perm-diff')].find((d) => !d.hidden && d.getClientRects().length > 0)
    : [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && d.textContent.includes(has));
  const list = box && box.querySelector('.diff-rows');
  if (!list) return null;
  const probe = (css) => {
    const s = document.createElement('span');
    s.style.cssText = css;
    list.append(s);
    const out = { width: s.getBoundingClientRect().width, color: getComputedStyle(s).color };
    s.remove();
    return out;
  };
  const rows = [...list.querySelectorAll('.diff-row')].map((r) => {
    const n = r.querySelector('.diff-n');
    const s = r.querySelector('.diff-sign');
    const t = r.querySelector('.diff-text');
    const rs = getComputedStyle(r);
    const left = r.getBoundingClientRect().left;
    return {
      k: r.classList.contains('d-add') ? 'add' : r.classList.contains('d-del') ? 'del' : 'ctx',
      n: n ? n.textContent : null, nWidth: n ? r2(n.getBoundingClientRect().width) : 0, nColor: n ? getComputedStyle(n).color : '', nAlign: n ? getComputedStyle(n).textAlign : '',
      sign: s ? s.textContent : '', signWidth: s ? r2(s.getBoundingClientRect().width) : 0, signShown: s ? getComputedStyle(s).visibility : '',
      bg: rs.backgroundColor, padLeft: rs.paddingLeft, border: `${rs.borderLeftWidth} ${rs.borderLeftStyle}`,
      textX: t ? r2(t.getBoundingClientRect().left - left) : 0, t: t ? t.textContent : '', code: t ? t.querySelectorAll('[class^="cc-code-"]').length : 0,
    };
  });
  return { whole: list.classList.contains('whole-file'), digits: list.style.getPropertyValue('--digits'), split: !!box.querySelector('.diff-split'),
    ch: r2(probe('display: inline-block; width: 1ch').width), quiet: probe('color: var(--cc-quiet)').color, primary: probe('color: var(--cc-primary)').color,
    fontSize: getComputedStyle(list).fontSize, rows,
    light: document.body.classList.contains('vscode-light'), hc: document.body.classList.contains('vscode-high-contrast') };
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
  const { WRITE, DONE } = C.turnOf('claude-whole-file');
  fs.rmSync(path.join(folder, WRITE.file), { force: true });
  const lines = WRITE.after.split('\n').slice(0, -1);
  const digits = Math.max(2, String(lines.length).length);
  const first = lines[0];
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(DARK);
  const conv = await C.open(t, { channel: 'Stand-in whole file' });
  if (!conv) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const { f } = conv;
  const read = (where) => f.evaluate(readWhole, { where, has: first });
  /* Reads `where` until it is drawn in theme `kind` ('dark', 'light' or 'hc') and, for the row, coloured. */
  const readIn = async (where, kind) => (await until(async () => {
    const v = await read(where);
    const drawn = v && v.whole && v.light === (kind === 'light') && v.hc === (kind === 'hc');
    return drawn && (where === 'card' || v.rows.some((r) => r.code > 0)) ? v : null;
  }, 20000, 300)) || read(where);
  const near = (a, b) => SP.near(a, b, PX);
  /* The row shows a new file's first 6 lines, with a button for the rest (claude-diff-fold.js); the card all of them. */
  const judge = (tag, v, row) => {
    const brief = v && { whole: v.whole, digits: v.digits, split: v.split, ch: v.ch, quiet: v.quiet, primary: v.primary, fontSize: v.fontSize, rows: v.rows.slice(0, 3) };
    const ink = v && (row ? v.quiet : v.primary);
    const want = row ? lines.slice(0, 6) : lines;
    check(!!v && v.whole && v.digits === String(digits) && !v.split && v.rows.length === want.length && v.rows.every((r) => r.k === 'add')
      && v.rows.map((r) => r.t).join('\n') === want.join('\n'),
    `${tag}: the new file is drawn as a whole file, ${row ? `the first ${want.length} of its ${lines.length} lines` : `its ${lines.length} lines`} in one column`, brief);
    check(!!v && v.quiet !== v.primary && v.rows.map((r) => r.n).join(',') === want.map((_, i) => String(i + 1)).join(',') && v.rows.every((r) => r.nAlign === 'right' && r.nColor === ink),
      `${tag}: each line has its number in the file, at the right of its column, in the panel's ${row ? 'quiet ink' : 'text colour'}`,
      v && { quiet: v.quiet, primary: v.primary, numbers: v.rows.map((r) => [r.n, r.nColor, r.nAlign]) });
    const size = v ? parseFloat(v.fontSize) : NaN;
    const pad0 = v && v.rows.length ? parseFloat(v.rows[0].padLeft) : NaN;
    check(!!v && v.rows.every((r) => r.bg === CLEAR && near(parseFloat(r.padLeft), pad0) && r.border.startsWith('0px ')) && pad0 >= 0 && pad0 <= size * 2,
      `${tag}: no line has a fill or an edge at its left, and each starts as far in, a little`, v && v.rows.map((r) => [r.bg, r.padLeft, r.border]));
    check(!!v && v.rows.every((r) => r.signShown === 'hidden'), `${tag}: no plus sign shows before a line`, v && v.rows.map((r) => [r.sign, r.signShown]));
    check(!!v && v.ch > 0 && v.rows.every((r) => near(r.nWidth, digits * v.ch) && r.signWidth >= v.ch - tol(0.5) && r.signWidth <= 2 * v.ch + tol(0.5) && near(r.signWidth, v.rows[0].signWidth)
      && near(r.textX, parseFloat(r.padLeft) + r.nWidth + r.signWidth) && near(r.textX, v.rows[0].textX)),
      `${tag}: the numbers take ${digits} characters and the sign's place one to two, the text starting right after them, in one column`,
      v && { ch: v.ch, rows: v.rows.map((r) => [r.padLeft, r.nWidth, r.signWidth, r.textX]) });
    if (row) check(!!v && v.rows.some((r) => r.code > 0), `${tag}: its code is in the colours of its kinds`, v && v.rows.map((r) => r.code));
  };
  try {
    await C.send(f, MESSAGE);
    const w = await until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((c) => c.label === 'Allow write to' && c.tool === `${path.basename(WRITE.file)}?`) || null; }, 30000, 300);
    if (!check(!!w, 'the Write of report.js asks with its card', await f.evaluate(C.readCards))) return;

    // WF1. The card, dark and then light.
    judge('the card, dark', await readIn('card', 'dark'), false);
    await pointerAway(page, f, until);
    await shot('whole-file-01-card-dark', { features: ['claude-whole-file'], part: C.EDITOR,
      expect: 'Over the message box the card "Allow write to report.js?" with "Creates the file." under it, then a box of the first eight or so lines of the new file, which scrolls, and joined under it a row "4 more lines" with an arrow down: each line with its number from 1 at the left in the text colour, right-aligned in a narrow column, then the code ("const rows = [", "{ name: \'rent\', amount: 1200 },", …) in the colours of its kinds on the box\'s own background. Not: a green line background, a + before any line, or two columns.' });
    await theme(LIGHT);
    judge('the card, light', await readIn('card', 'light'), false);
    await theme(DARK);

    // WF2. The row once the Write is allowed, dark, light and high contrast.
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${w.request}"]`);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    check(C.fileText(folder, WRITE.file) === WRITE.after, 'the file was written', C.fileText(folder, WRITE.file));
    await f.evaluate(bringIn, first);
    judge('the row, dark', await readIn('row', 'dark'), true);
    await pointerAway(page, f, until);
    await shot('whole-file-02-row-dark', { features: ['claude-whole-file'], part: C.EDITOR,
      expect: 'In the conversation the row "Write report.js" with "+12" at its right, open: its first six lines in one column, each with its number, 1 to 6, at the left in grey, right-aligned, and its code in colour (const blue, the strings orange-brown, the numbers light green) on the background of the box, the text of every line starting at the same place; under them, small and grey, "6 more lines" with a chevron down. Not: a green line background, a + before any line, or two columns.' });
    await theme(LIGHT);
    await f.evaluate(bringIn, first);
    judge('the row, light', await readIn('row', 'light'), true);
    await pointerAway(page, f, until);
    await shot('whole-file-03-row-light', { features: ['claude-whole-file'], part: C.EDITOR,
      expect: 'The window in a light theme. The row "Write report.js", open: its first six lines with their numbers 1 to 6 in a mid grey at the left, the code in the light theme\'s colours (keywords blue, strings dark red) on the white of the box, and "6 more lines" under them. Not: a green line background or a + before any line.' });
    await theme(HC);
    await f.evaluate(bringIn, first);
    judge('the row, high contrast', await readIn('row', 'hc'), true);
    await pointerAway(page, f, until);
    await shot('whole-file-04-row-high-contrast', { features: ['claude-whole-file'], part: C.EDITOR,
      expect: 'The window in the high contrast theme, black with white edges. The row "Write report.js", open: its first six lines with their numbers 1 to 6 at the left, the code on black, and "6 more lines" underlined under them. Not: a coloured line background, a coloured bar at the left of the lines, or a + before any line.' });
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readWhole };
