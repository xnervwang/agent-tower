// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Find in session over the lines a Claude Code call's row leaves out of its change, as the Claude Code panel's find
 * has them, for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-find-rest.js;
 * chat/media/claude-find.js, claude-diff-fold.js and .css):
 *   the Write of 24 lines   its row shows the first 6, "item 7" to "item 42", and "18 more lines"; "item 1" counts
 *       11 matches, item 14 drawn and the 10 in the lines left out. Going to the second shows those 18 lines' text as
 *       a box of its own under the 6, between two hairlines of the box edge's ink, as far in at the top as at the
 *       bottom and at the left as at the right, in the lines' size and font on lines spaced evenly, left to right, its
 *       height its lines' and its padding's and edges' with nothing cut, the match lit there and in view; the 6 lines
 *       and "18 more lines" stay as they were. Esc leaves it shown; folding the row hides it again, and the bar finds
 *       there again and shows it.
 *   the Edit of 14 lines   "compute(" counts all 14 removed lines, those folded into "N more removed lines" among
 *       them; going to one of those shows the text, the folded row left as it was.
 *   the Write of 40 lines   "row 40", the last of the 34 left out: shown, the box held to 21 of its lines, scrolled
 *       inside to the match, with a thin scrollbar.
 *   in a light and a high contrast theme   the shown boxes' hairlines in the box edge's ink of that theme.
 * Every length within half a pixel. The theme and the tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { FIND, BEFORE, DONE } = require('../helper/stand-in-turns/claude-find-rest');

const FIND_KEY = process.platform === 'darwin' ? 'Meta+F' : 'Control+F';
const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'high-contrast']]);
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out, an edge a whole number
   of screen pixels (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* Whether computed borders `e` (the top's width, style and colour, the bottom's width and colour, the left's and the
   right's width) are a 1px hairline in `ink` over and under, none at the sides, as a screen of pixel `px` draws it. */
const hairlines = (e, ink, px) => SP.isEdge(e[0], 1, px) && e[1] === 'solid' && e[2] === ink && SP.isEdge(e[3], 1, px) && e[4] === ink && e[5] === '0px' && e[6] === '0px';

/* In the page: the call row whose change has `has` in it, marked `mark`: whether it is open, its lines drawn and their
   size, its buttons and the row in place of removed lines, the rest's text (hidden, shown) and, shown, its box; the
   box edge's ink and the theme. */
function readRow({ has, mark }) {
  const r2 = (n) => Math.round(n * 1000) / 1000;
  const box = [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => !d.hidden && d.textContent.includes(has));
  if (!box) return null;
  box.dataset.testFind = mark;
  const tool = box.closest('.tool');
  const head = tool ? tool.querySelector(':scope > .tool-head') : null;
  if (head) head.dataset.testFindHead = mark;
  const list = box.querySelector(':scope > .diff-rows');
  const rest = box.querySelector(':scope > .diff-rest');
  const probe = (expr) => { const p = document.createElement('span'); p.style.color = expr; box.appendChild(p); const v = getComputedStyle(p).color; p.remove(); return v; };
  let look = null;
  if (rest && rest.getClientRects().length) {
    const s = getComputedStyle(rest);
    const b = rest.getBoundingClientRect();
    look = { top: r2(b.top), bottom: r2(b.bottom), height: r2(b.height), under: list ? r2(list.getBoundingClientRect().bottom) : null,
      inside: { top: r2(b.top + rest.clientTop), bottom: r2(b.top + rest.clientTop + rest.clientHeight) },
      font: parseFloat(s.fontSize), line: parseFloat(s.lineHeight), max: parseFloat(s.maxHeight), padding: s.padding, family: s.fontFamily,
      pad: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat),
      edges: [s.borderTopWidth, s.borderTopStyle, s.borderTopColor, s.borderBottomWidth, s.borderBottomColor, s.borderLeftWidth, s.borderRightWidth],
      white: s.whiteSpace, dir: s.direction, color: s.color, scroll: { top: rest.scrollTop, height: rest.scrollHeight, client: rest.clientHeight }, bar: rest.offsetWidth - rest.clientWidth };
  }
  return {
    open: !!tool && tool.classList.contains('open'), width: box.clientWidth,
    rows: list ? list.children.length : 0, rowsFont: list ? parseFloat(getComputedStyle(list).fontSize) : 0,
    rowsFamily: list ? getComputedStyle(list.querySelector('.diff-text') || list).fontFamily : '', color: getComputedStyle(box).color,
    removed: [...box.querySelectorAll(':scope > .diff-rows > .d-removed button')].map((b) => b.textContent.trim()),
    buttons: [...box.querySelectorAll(':scope > .diff-foot > .diff-fold-more')].map((b) => b.textContent.trim()),
    rest: rest ? { hidden: rest.getAttribute('hidden'), lines: rest.textContent.split('\n').length, shown: rest.getClientRects().length > 0 } : null,
    look, edge: probe('var(--at-box-border)'),
    theme: document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark',
  };
}

/* In the page: the find bar, its count, and the match it has lit most: its line, the row it is in (data-test-find),
   whether it is in the text left out, and where it is on the screen, with the part of the log in view. */
function readFind() {
  const bar = document.getElementById('claudeFind');
  const field = bar ? bar.querySelector('input') : null;
  const count = bar ? bar.querySelector('.cf-count') : null;
  const lit = window.CSS && CSS.highlights ? CSS.highlights.get('claude-found-now') : null;
  let at = null;
  if (lit) {
    for (const r of lit) {
      const n = r.startContainer;
      const e = n.nodeType === 1 ? n : n.parentElement;
      const range = document.createRange();
      range.setStart(r.startContainer, r.startOffset);
      range.setEnd(r.endContainer, r.endOffset);
      const b = range.getBoundingClientRect();
      const d = n.nodeType === 3 ? n.data : '';
      const from = d.lastIndexOf('\n', r.startOffset - 1) + 1;
      const to = d.indexOf('\n', r.startOffset);
      const diff = e.closest('.tool-diff');
      at = { line: d.slice(from, to < 0 ? d.length : to), rest: !!e.closest('.diff-rest'), row: diff ? diff.dataset.testFind || '' : '', top: b.top, bottom: b.bottom, height: b.height };
      break;
    }
  }
  const log = document.getElementById('log').getBoundingClientRect();
  return { open: !!bar && !bar.hidden && bar.getClientRects().length > 0, words: field ? field.value : '', count: count ? count.textContent.trim() : '', at,
    inField: !!field && document.activeElement === field, log: { top: log.top, bottom: log.bottom } };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  PX = await SP.screenPx(page);
  const file = path.join(folder, FIND.fold);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, BEFORE);
  for (const rel of [FIND.list, FIND.long]) fs.rmSync(path.join(folder, rel), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][0]);
  const c = await common.open(t, 'find-rest');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    const rowOf = (has, mark) => c.f.evaluate(readRow, { has, mark });
    const rowIn = async (has, mark, want) => (await until(async () => { const v = await rowOf(has, mark); return v && want(v) ? v : null; }, 20000, 200)) || rowOf(has, mark);
    const findIn = async (want) => (await until(async () => { const v = await c.f.evaluate(readFind); return want(v) ? v : null; }, 10000, 100)) || c.f.evaluate(readFind);
    /* Types `words` over what the field holds, as a reader does. */
    const typeWords = async (words) => { await c.f.fill('#claudeFind input', words); };
    const enter = () => c.f.press('#claudeFind input', 'Enter');
    const away = async () => {
      await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
      await until(() => c.f.evaluate(() => !document.querySelector('#log .tool-head:hover')), 5000, 50);
    };
    /* Shown box `x.look` of a row: under its lines, its hairlines, its size the lines', `lines` lines high or held to
       21 of them; `tag` names it. */
    const judgeLook = (tag, x, lines) => {
      const l = x && x.look;
      /* As far in at the top as at the bottom and at the left as at the right, each a quarter of the words' size to one
         and a half times it. */
      const even = !!l && near(l.pad[0], l.pad[2]) && near(l.pad[1], l.pad[3]) && l.pad.every((p) => p >= l.font / 4 && p <= l.font * 1.5);
      check(!!l && near(l.top, l.under) && even && hairlines(l.edges, x.edge, PX),
        `${tag}: the text left out shows right under the lines drawn, as far in at the top as at the bottom and at the left as at the right, between two hairlines of the box edge's ink`, l && { top: l.top, under: l.under, padding: l.padding, edges: l.edges, edge: x.edge });
      check(!!l && near(l.font, x.rowsFont) && l.family === x.rowsFamily && l.line >= l.font * 1.2 && l.line <= l.font * 1.8 && l.white === 'pre' && l.dir === 'ltr' && l.color === x.color,
        `${tag}: in the lines' size (${x ? x.rowsFont : '?'}px) and font on evenly spaced lines, as they are, left to right, in the text's ink`, l && { font: l.font, rowsFont: x.rowsFont, family: l.family, rowsFamily: x.rowsFamily, line: l.line, white: l.white, dir: l.dir, color: l.color, text: x.color });
      /* Its height its lines' with its own padding and edges over and under: no line cut, no room left empty. */
      const high = l ? Math.min(lines, 21) * l.line + l.pad[0] + l.pad[2] + parseFloat(l.edges[0]) + parseFloat(l.edges[3]) : 0;
      check(!!l && near(l.max, 21 * l.line) && near(l.height, high), `${tag}: ${Math.min(lines, 21)} of its lines high, held to 21`, l && { height: l.height, want: high, max: l.max });
    };

    await c.send('[turn:claude-find-rest] Write the two lists and rename the calls.');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn ends with its reply', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the three rows');

    // FR1. The Write of 24 lines: 11 matches, the second shows the text left out.
    let list = await rowIn('item 42', 'list', (x) => x.rows === 6);
    check(!!list && list.rows === 6 && list.buttons[0] === '18 more lines' && list.rest && list.rest.hidden === 'until-found' && list.rest.lines === 18 && !list.rest.shown,
      'the Write\'s row shows its first 6 lines and "18 more lines", the other 18 hidden until found', list && { rows: list.rows, buttons: list.buttons, rest: list.rest });
    await c.f.click('#input');
    await page.keyboard.press(FIND_KEY);
    let bar = await findIn((v) => v.open && v.inField);
    check(bar.open && bar.inField, `${FIND_KEY} opens Find in session with the keyboard in it`, bar);
    await typeWords('item 1');
    bar = await findIn((v) => v.count === '1 of 11');
    check(bar.count === '1 of 11' && !!bar.at && bar.at.row === 'list' && !bar.at.rest && bar.at.line === 'item 14',
      '"item 1" counts 11: item 14 drawn, the first, and the 10 in the lines left out', bar);
    list = await rowOf('item 42', 'list');
    check(!!list && list.rest.hidden === 'until-found', 'with the match drawn the text left out stays hidden', list && list.rest);
    await enter();
    bar = await findIn((v) => v.count === '2 of 11');
    list = await rowIn('item 42', 'list', (x) => !!x.look);
    check(bar.count === '2 of 11' && !!bar.at && bar.at.rest && bar.at.row === 'list' && bar.at.line === 'item 105' && bar.at.height > 0,
      'Enter goes to item 105 in the lines left out, lit there', bar);
    check(!!list && list.rest.hidden === null && list.rest.shown, 'the text left out is shown', list && list.rest);
    check(!!bar.at && !!list && !!list.look && bar.at.top >= list.look.inside.top - 0.5 && bar.at.bottom <= list.look.inside.bottom + 0.5 && bar.at.top >= bar.log.top && bar.at.bottom <= bar.log.bottom,
      'the match is in view, in the box and in the log', { at: bar.at, box: list && list.look && list.look.inside, log: bar.log });
    check(!!list && list.rows === 6 && list.buttons.join() === '18 more lines', 'the 6 lines drawn and "18 more lines" stay as they were', list && { rows: list.rows, buttons: list.buttons });
    judgeLook('dark, the Write of 24', list, 18);
    await away();
    await shot('claude-find-rest-01-dark', { features: ['claude-find-rest'], part: common.EDITOR,
      expect: 'A Claude Code conversation in a dark theme with the Find in session bar at the top, "item 1" typed and "2 of 11" beside it. The row "Write list.txt" open: its six numbered lines "item 7" to "item 42" with "item 14" lit, then under them a box of its own between two faint hairlines holding "item 49" down to "item 168" as plain text, no numbers or colours, "item 105" lit most strongly and the other "item 1…" lines lit; the box may run on under the message box, where "18 more lines" stays under it. Not: all 24 lines drawn as rows with numbers, "Show less", or "No results".' });
    for (let i = 3; i <= 11; i++) await enter();
    bar = await findIn((v) => v.count === '11 of 11');
    check(bar.count === '11 of 11' && !!bar.at && bar.at.rest && bar.at.line === 'item 168', 'Enter goes on through them to item 168', bar);
    await c.f.press('#claudeFind input', 'Escape');
    bar = await findIn((v) => !v.open);
    list = await rowOf('item 42', 'list');
    check(!bar.open && !!list && list.rest.shown, 'Esc closes the bar and leaves the text shown, as the panel does', { bar, rest: list && list.rest });
    /* Folded and opened again by its count, the row's one button (claude-ended-fold.js), the row hides the text; the
       bar finds there again and shows it. */
    await c.f.click('[data-test-find-head="list"] > .tool-state');
    list = await rowIn('item 42', 'list', (x) => !x.open);
    check(!!list && !list.open && list.rest.hidden === 'until-found', 'folding the row hides the text left out again', list && { open: list.open, rest: list.rest });
    await c.f.click('[data-test-find-head="list"] > .tool-state');
    list = await rowIn('item 42', 'list', (x) => x.open);
    check(!!list && list.open && list.rest.hidden === 'until-found' && !list.rest.shown, 'opened again, it stays hidden', list && { open: list.open, rest: list.rest });
    await c.f.click('#input');
    await page.keyboard.press(FIND_KEY);
    bar = await findIn((v) => v.open && v.words === 'item 1' && /of 11$/.test(v.count));
    check(bar.open && /of 11$/.test(bar.count), 'the bar opens again on "item 1" and counts the 11 again', bar);
    for (let i = 0; i < 11 && !(bar.at && bar.at.rest && bar.at.row === 'list'); i++) { await enter(); bar = await c.f.evaluate(readFind); }
    list = await rowIn('item 42', 'list', (x) => !!x.look);
    check(!!bar.at && bar.at.rest && !!list && list.rest.shown, 'going to one left out shows the text again', { at: bar.at, rest: list && list.rest });

    // FR2. The Edit of 14 lines: the removed lines folded into "N more removed lines" are found. The log is at its end
    // first, following it: the text the bar shows then grows the log under the view, and in FR3 over it.
    await c.f.evaluate(() => document.getElementById('toBottom').click());
    const end = await until(() => c.f.evaluate(() => { const g = document.getElementById('log'); return g.scrollHeight - g.scrollTop - g.clientHeight < 2 || null; }), 5000, 100);
    check(!!end, 'Jump to bottom puts the log at its end', end);
    let fold = await rowIn('value_1 = ', 'fold', (x) => x.removed.length === 1);
    check(!!fold && fold.removed.length === 1 && /^\d+ more removed lines$/.test(fold.removed[0]) && fold.rest && fold.rest.hidden === 'until-found',
      'the Edit\'s row folds some of its removed lines into "N more removed lines", their text hidden until found', fold && { rows: fold.rows, removed: fold.removed, buttons: fold.buttons, rest: fold.rest });
    await typeWords('compute(');
    bar = await findIn((v) => /of 14$/.test(v.count));
    check(/of 14$/.test(bar.count), '"compute(" counts all 14 removed lines, those folded among them', bar);
    for (let i = 0; i < 14 && !(bar.at && bar.at.rest && bar.at.row === 'fold'); i++) { await enter(); bar = await c.f.evaluate(readFind); }
    fold = await rowIn('value_1 = ', 'fold', (x) => !!x.look);
    const folded = fold && fold.removed[0] ? Number(fold.removed[0].split(' ')[0]) : 0;
    check(!!bar.at && bar.at.rest && bar.at.row === 'fold' && /^-?value_\d+ = compute\(\d+\)$/.test(bar.at.line.replace(/^−/, '-')) && !!fold && fold.rest.shown,
      'going to a folded one shows the text left out, the match lit there', { at: bar.at, rest: fold && fold.rest });
    check(!!fold && fold.removed.length === 1 && folded > 0, 'the row in place of the removed lines stays as it was', fold && { removed: fold.removed, rows: fold.rows });
    if (fold && fold.look) judgeLook('dark, the Edit of 14', fold, fold.rest.lines);

    // FR3. The Write of 40 lines: the last line, in a box held to 21 lines, scrolled to; the text shown over the view
    // does not send the log back to its end.
    let long = await rowIn('row 6', 'long', (x) => x.rows === 6);
    check(!!long && long.rows === 6 && long.rest && long.rest.lines === 34, 'the Write of 40 lines shows 6, the other 34 hidden until found', long && { rows: long.rows, rest: long.rest });
    await typeWords('row 40');
    bar = await findIn((v) => v.count === '1 of 1' && !!v.at && v.at.rest);
    long = await rowIn('row 6', 'long', (x) => !!x.look);
    check(bar.count === '1 of 1' && !!bar.at && bar.at.row === 'long' && bar.at.line === 'row 40', '"row 40" is found in the text left out, and gone to', bar);
    /* The log settles: a frame for its scroll event and one for anything that event schedules. */
    await c.f.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
    bar = await c.f.evaluate(readFind);
    const l = long && long.look;
    check(!!l && l.scroll.top > 0 && !!bar.at && bar.at.top >= l.inside.top - 0.5 && bar.at.bottom <= l.inside.bottom + 0.5 && bar.at.top >= bar.log.top && bar.at.bottom <= bar.log.bottom,
      'the box scrolls inside to the match, in view in the log too, the log not sent back to its end', { at: bar.at, box: l && { inside: l.inside, scroll: l.scroll }, log: bar.log });
    /* The box's width less its inner width, both whole page pixels, holds the scrollbar: there, and thin beside the
       words, a quarter of their size to one. */
    check(!!l && l.bar >= l.font / 4 && l.bar <= l.font, 'its scrollbar is thin beside the words', l && { bar: l.bar, font: l.font });
    judgeLook('dark, the Write of 40', long, 34);
    await c.f.press('#claudeFind input', 'Escape');

    // FR4. The light and the high contrast themes: the shown boxes' hairlines in that theme's box edge ink.
    for (const [name, tag] of THEMES.slice(1)) {
      await theme(name);
      const x = await rowIn('item 42', 'list', (v) => v.theme === tag && !!v.look);
      judgeLook(`${tag}, the Write of 24`, x, 18);
      await c.f.evaluate(() => { const d = document.querySelector('[data-test-find="list"]'); if (d) d.closest('.tool').scrollIntoView({ block: 'center' }); });
      await away();
      if (tag === 'high-contrast') {
        await shot('claude-find-rest-02-hc', { features: ['claude-find-rest'], part: common.EDITOR,
          expect: 'The high contrast theme, black with white edges. The row "Write list.txt": its six numbered lines, then a box of plain text "item 49" to "item 168" between two thin lines in the theme\'s light blue border colour, then "18 more lines" underlined. Not: the plain text missing, grey hairlines, or a box with a fill of its own.' });
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRow, readFind, hairlines };
