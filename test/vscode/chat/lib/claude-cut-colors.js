// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours of a Claude Code page's call rows' long lines, as the Claude Code panel's new look colours the lines it
 * draws, for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-cut-colors.js;
 * chat/media/claude-card-diff.js colorsOf, claude-diff-fold.js painterOf). On a page about 393 pixels wide, in Dark
 * Modern, Light Modern and Default High Contrast:
 *   the Edit of values.js   its added line of some 700 characters cut to 3 rows of them, "… N more characters" after
 *       it, its code in colour: the declaration, the name, the operator and the numbers each in the theme's colour of
 *       its kind; the line before it and the unchanged line above it in colour too.
 *   the Edit of message.js  its two lines cut off at their start ("… " before them) and at no more than their colour
 *       of text: no piece in the colour of a kind, the word changed marked; the unchanged line under them in colour.
 *   the Write of table.js   its line of some 1,900 characters cut the same way and in colour, its short lines too.
 * Each colour is compared with the theme's colour of its kind, the variable the page sets resolved in the same line.
 * The theme, the layout and the tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { CUT, VALUES, MESSAGE, DONE } = require('../helper/stand-in-turns/claude-cut-colors');

const WIDTH = 393;
const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'high-contrast']]);
/* The kinds the long lines are read for. */
const KINDS = ['declaration', 'variable', 'operator', 'number', 'string', 'function', 'control'];

/* In the page: the lines of the call row for file `file`, each with its text drawn (without the words a cut adds),
   whether it was cut at its start or its end, its colour of text, the colour of each of its kinds' pieces and that
   kind's colour, the variable resolved in the line, and whether a changed word is marked in it. */
function readRows({ file, kinds }) {
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const tool = [...document.querySelectorAll('#log .tool')].find((t) => shown(t.querySelector('.tool-diff.cc-row')) && (t.querySelector('.tool-head') || t).textContent.includes(file));
  if (!tool) return null;
  const box = tool.querySelector('.tool-diff.cc-row');
  const lines = [...box.querySelectorAll(':scope > .diff-rows > .diff-row')].filter((r) => r.querySelector(':scope > .diff-text')).map((row) => {
    const text = row.querySelector(':scope > .diff-text');
    const own = [...text.childNodes].filter((n) => !(n.nodeType === 1 && n.classList.contains('diff-cut'))).map((n) => n.textContent).join('');
    const probe = (expr) => { const s = document.createElement('span'); s.style.color = expr; text.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
    const pieces = {};
    for (const e of text.querySelectorAll('[class^="cc-code-"]')) {
      const k = e.className.replace(/^cc-code-/, '');
      (pieces[k] = pieces[k] || []).push(getComputedStyle(e).color);
    }
    return {
      kind: row.classList.contains('d-add') ? '+' : row.classList.contains('d-del') ? '-' : ' ',
      text: own, front: !!text.querySelector(':scope > .diff-cut:not(.diff-cut-end)'), end: (text.querySelector(':scope > .diff-cut-end') || {}).textContent || '',
      ink: getComputedStyle(text).color, pieces, inks: Object.fromEntries(kinds.map((k) => [k, probe(`var(--cc-code-${k})`)])),
      marked: [...text.querySelectorAll('.cc-word')].map((w) => w.textContent),
    };
  });
  return { lines, theme: document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark' };
}

/* Scrolls the log so that the call row for file `file` is in the middle. */
function bringIn(file) {
  const tool = [...document.querySelectorAll('#log .tool')].find((t) => { const d = t.querySelector('.tool-diff.cc-row'); return d && !d.hidden && (t.querySelector('.tool-head') || t).textContent.includes(file); });
  if (tool) tool.scrollIntoView({ block: 'center' });
  return !!tool;
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  for (const [rel, text] of [[CUT.values, VALUES], [CUT.message, MESSAGE]]) {
    fs.mkdirSync(path.dirname(path.join(folder, rel)), { recursive: true });
    fs.writeFileSync(path.join(folder, rel), text);
  }
  fs.rmSync(path.join(folder, CUT.table), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][0]);
  const c = await common.open(t, 'cut-colors');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, common.EDITOR);
    const frameWidth = async () => { const fe = c.f ? await c.f.frameElement().catch(() => null) : null; const b = fe ? await fe.boundingBox() : null; return b ? Math.round(b.width) : 0; };
    /* The chat's group the share of the editor area that leaves its page `px` wide, an empty group beside it; laid out
       once the frame has its new width and the page inside it has taken it. */
    const sizeTo = async (px) => {
      let share = area > 0 ? Math.min(0.8, Math.max(0.15, px / area)) : 0.3;
      let w = 0;
      for (let i = 0; i < 4; i++) {
        const was = await frameWidth();
        await layout(share);
        w = await until(async () => {
          await c.again(5000);
          const fw = await frameWidth();
          const iw = c.f ? await c.f.evaluate(() => innerWidth) : 0;
          return fw && iw === fw && (fw !== was || Math.abs(fw - px) <= 1) ? iw : null;
        }, 15000, 100) || (c.f ? await c.f.evaluate(() => innerWidth) : 0);
        if (!w || Math.abs(w - px) <= 1) break;
        share = Math.min(0.8, Math.max(0.15, share * px / w));
      }
      return w;
    };
    const rowsOf = (file) => c.f.evaluate(readRows, { file, kinds: KINDS });
    const rowsIn = async (file, want) => (await until(async () => { const v = await rowsOf(file); return v && want(v) ? v : null; }, 20000, 200)) || rowsOf(file);
    const away = async () => {
      await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
      await until(() => c.f.evaluate(() => !document.querySelector('#log .tool-head:hover')), 5000, 50);
    };
    /* What of line `l` is not in its theme's colours: each kind of `want` with no piece, or a piece not in its kind's
       colour as the page's variable resolves it there. */
    const offKinds = (l, want) => want.flatMap((k) => (!l || !l.pieces[k] ? [`${k}: none`] : l.pieces[k].filter((x) => x !== l.inks[k]).map((x) => `${k}: ${x} not ${l.inks[k]}`)));
    const cutAt = (l) => !!l && /^… [\d,]+ more characters$/.test(l.end);

    const got = await sizeTo(WIDTH);
    check(Math.abs(got - WIDTH) <= 2, `the chat's page is about ${WIDTH} pixels wide`, got);
    await c.send('[turn:claude-cut-colors]');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn ends with its reply', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the rows with long lines');

    for (const [name, tag] of THEMES) {
      if (tag !== 'dark') await theme(name);
      const coloured = (v) => v.theme === tag && v.lines.length >= 1 && v.lines.some((l) => Object.keys(l.pieces).length > 0);
      // CC1. The Edit's long added line cut short, in colour, as the lines around it.
      await c.f.evaluate(bringIn, path.basename(CUT.values));
      const v = await rowsIn(path.basename(CUT.values), (x) => coloured(x) && x.lines.length >= 5 && cutAt(x.lines[3]));
      const long = v && v.lines.find((l) => l.kind === '+' && cutAt(l));
      check(!!long && CUT.long.startsWith(long.text) && !long.front && long.text.length < CUT.long.length,
        `${tag}: the Edit's added line of ${CUT.long.length} characters is cut short off its end`, long && { text: long.text.length, end: long.end, front: long.front });
      const off = offKinds(long, ['declaration', 'variable', 'operator', 'number']);
      check(!!long && off.length === 0, `${tag}: what is left of it is in colour, each kind in the theme's colour of it`, long ? { off, pieces: long.pieces, inks: long.inks } : null);
      const before = v && v.lines.find((l) => l.kind === '+' && l.text === '  return 2;');
      const head = v && v.lines.find((l) => l.kind === ' ' && l.text === 'function load() {');
      check(!!before && offKinds(before, ['control']).length === 0 && !!head && offKinds(head, ['declaration', 'function']).length === 0,
        `${tag}: the line before it and the unchanged line above in colour too`, { before, head });

      // CC2. The Edit of a line changed far from its start: both lines cut off at their start and not in colour.
      await c.f.evaluate(bringIn, path.basename(CUT.message));
      const m = await rowsIn(path.basename(CUT.message), (x) => x.theme === tag && x.lines.length >= 3 && x.lines[0].front);
      const [gone, come, after] = m ? m.lines : [];
      for (const [l, what, word] of [[gone, 'removed', 'one'], [come, 'added', 'two']]) {
        check(!!l && l.front && l.text.endsWith(`${word}";`) && Object.keys(l.pieces).length === 0 && l.marked.includes(word),
          `${tag}: the ${what} line, cut off at its start, has no piece in the colour of a kind, the word "${word}" marked`, l && { front: l.front, text: l.text, pieces: l.pieces, marked: l.marked });
      }
      check(!!after && after.text === 'send(message);' && offKinds(after, ['function', 'variable']).length === 0,
        `${tag}: the unchanged line under them is in colour`, after);
      if (tag === 'dark') {
        await away();
        await shot('claude-cut-colors-01-dark', { features: ['claude-cut-colors'], part: common.EDITOR,
          expect: 'A Claude Code conversation in a dark theme, its page about 393 pixels wide. The row "Edit message.js": its red removed line and its green added line each start with a grey "… " and go on "word word word…", ending in "one";" and "two";", the words plain grey-white like the text around them, not light blue like a string, "one" and "two" brighter; under them "send(message);" with "send" in yellow and "message" in light blue. Not: the two long lines in the light blue of a string.' });
      }

      // CC3. The Write's line of some 1,900 characters cut the same way and in colour.
      await c.f.evaluate(bringIn, path.basename(CUT.table));
      const w = await rowsIn(path.basename(CUT.table), (x) => coloured(x) && x.lines.length === 3 && cutAt(x.lines[1]));
      const huge = w && w.lines[1];
      check(!!huge && CUT.huge.startsWith(huge.text) && offKinds(huge, ['declaration', 'variable', 'operator', 'number']).length === 0,
        `${tag}: the Write's line of ${CUT.huge.length} characters, cut short, is in colour, each kind in the theme's colour of it`, huge && { text: huge.text.length, end: huge.end, pieces: huge.pieces, inks: huge.inks });
      check(!!w && offKinds(w.lines[0], ['declaration', 'string']).length === 0 && offKinds(w.lines[2], ['declaration', 'function']).length === 0,
        `${tag}: its short lines in colour`, w && [w.lines[0], w.lines[2]]);
      if (tag !== 'dark') {
        await c.f.evaluate(bringIn, path.basename(CUT.values));
        await away();
        const seen = (ground) => `A Claude Code conversation in the ${ground}, its page about 393 pixels wide. The row "Edit values.js": its added line "const values = [0, 1, 2, …" over three rows, "const" and the numbers in colours of their own, then "… N more characters" in grey; the line "return 2;" above it with "return" in colour. Under it the row "Edit message.js" with its two lines starting "… word word…" in the plain colour of the text. Not: the long line all in one colour.`;
        if (tag === 'light') await shot('claude-cut-colors-02-light', { features: ['claude-cut-colors'], part: common.EDITOR, expect: seen('Light Modern theme, white') });
        else await shot('claude-cut-colors-03-high-contrast', { features: ['claude-cut-colors'], part: common.EDITOR, expect: seen('high contrast theme, black with white edges') });
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRows };
