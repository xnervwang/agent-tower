// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code page's call row folds the removed lines of an edit that changes all of its 14 lines, as the Claude
 * Code panel's new look draws it, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-removed-fold.js; chat/media/claude-diff-fold.js, claude-removed-fold.css):
 *   the page 346px wide   the first 2 removed lines, a row "12 more removed lines" with a chevron, the first 3 added
 *       lines, and under them "11 more lines" and Open diff. The row is as tall as its line, between a hairline 12px
 *       wide and one to its end, its words the button 23px in from it and a pixel over it, in the chat's font at the
 *       meta size, in the quiet ink. Pressing it shows all 28 lines, the button under them saying Show less with the
 *       focus; Show less folds them again.
 *   the page 566px wide   the first 3 removed lines, "11 more removed lines", the first 6 added, "8 more lines".
 *   a light theme   the row's words drawn at a lightness of at most .48 of the quiet ink's; a high contrast theme   its
 *       words underlined, its hairlines the contrast border.
 * Every length within half a pixel, every ink as the theme's tokens give it. The theme, the layout and the tabs are put
 * back.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { FOLD, LINES, BEFORE, DONE } = require('../helper/stand-in-turns/claude-removed-fold');

const NARROW = 346;
const WIDE = 566;
const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'high-contrast']]);
const NEAR = 0.5;
const SP = require('./screen-px');
let PX = 1;
const near = (a, b, d = NEAR) => SP.near(a, b, PX, d);

/* In the page: the call row whose change has `has` in it, marked `mark` for the test to click in: its rows (a line by
   its kind, the row in place of removed lines by its words in brackets), that row's box, its button's and its
   hairlines', the words under the lines, what has the focus, and the inks of the page's theme. */
function readRow({ has, mark }) {
  const r2 = (n) => Math.round(n * 1000) / 1000;
  const box = [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => !d.hidden && d.getClientRects().length > 0 && d.textContent.includes(has));
  if (!box) return null;
  box.dataset.testRemoved = mark;
  const probe = (css) => { const p = document.createElement('span'); p.style.cssText = css; box.appendChild(p); const s = getComputedStyle(p); const v = { color: s.color, fill: s.webkitTextFillColor }; p.remove(); return v; };
  const rect = (e) => { const b = e.getBoundingClientRect(); return { left: r2(b.left), top: r2(b.top), width: r2(b.width), height: r2(b.height), bottom: r2(b.bottom) }; };
  const list = box.querySelector(':scope > .diff-rows');
  const kinds = [...(list ? list.children : [])].map((c) => {
    if (c.classList.contains('d-del')) return '-';
    if (c.classList.contains('d-add')) return '+';
    if (c.classList.contains('d-ctx')) return ' ';
    const b = c.querySelector('button');
    return b ? `[${b.textContent.trim()}]` : `{${c.textContent.trim()}}`;
  }).join('');
  const fold = list && list.querySelector(':scope > .diff-row.d-removed');
  let row = null;
  if (fold) {
    const b = fold.querySelector(':scope > button');
    const s = getComputedStyle(fold);
    const bs = getComputedStyle(b);
    const before = getComputedStyle(fold, '::before');
    const after = getComputedStyle(fold, '::after');
    const prev = fold.previousElementSibling;
    const next = fold.nextElementSibling;
    row = { box: rect(fold), button: rect(b), words: b.textContent.trim(), label: b.getAttribute('aria-label'), icon: (() => { const c = b.querySelector(':scope > svg.diff-fold-caret'); return c ? `caret ${getComputedStyle(c).rotate}` : ''; })(),
      color: bs.color, fill: bs.webkitTextFillColor, size: parseFloat(bs.fontSize), family: bs.fontFamily, line: parseFloat(bs.lineHeight), deco: bs.textDecorationLine,
      gap: parseFloat(s.columnGap), padding: [parseFloat(s.paddingLeft), parseFloat(s.paddingRight)],
      before: { width: parseFloat(before.width), top: parseFloat(before.borderTopWidth), color: before.borderTopColor },
      after: { top: parseFloat(after.borderTopWidth), color: after.borderTopColor, right: r2(fold.getBoundingClientRect().right - parseFloat(s.paddingRight)) },
      prev: prev ? r2(prev.getBoundingClientRect().bottom) : null, next: next ? r2(next.getBoundingClientRect().top) : null };
  }
  const foot = box.querySelector(':scope > .diff-foot');
  const a = document.activeElement;
  const quiet = probe('color: var(--cc-quiet)');
  return {
    width: box.clientWidth, page: innerWidth, kinds, row,
    foot: foot ? [...foot.children].map((c) => c.textContent.trim()) : [],
    focus: a && box.contains(a) ? a.textContent.trim() : null,
    quiet: quiet.color,
    clamped: probe('color: var(--cc-quiet); -webkit-text-fill-color: oklab(from currentColor min(l, .48) a b / alpha)').fill,
    hairline: probe('color: var(--at-hairline)').color, contrast: probe('color: var(--vscode-contrastBorder)').color,
    chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    theme: document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark',
  };
}

/* Scrolls the log so that the row with `has` in its change is in the middle. */
function bringIn(has) {
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && d.textContent.includes(has));
  if (diff) diff.closest('.tool').scrollIntoView({ block: 'center' });
  return !!diff;
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder } = t;
  const file = path.join(folder, FOLD.file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, BEFORE);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][0]);
  const c = await common.open(t, 'removed-fold');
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
    const rowOf = () => c.f.evaluate(readRow, { has: 'value_1 = ', mark: 'edit' });
    const rowIn = async (want) => (await until(async () => { const v = await rowOf(); return v && want(v) ? v : null; }, 20000, 200)) || rowOf();
    const away = async () => {
      await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
      await until(() => c.f.evaluate(() => !document.querySelector('#log .tool-head:hover')), 5000, 50);
    };
    const folded = (n, before, after) => `${'-'.repeat(n)}[${before} more removed lines]${'+'.repeat(after)}`;

    let got = await sizeTo(NARROW);
    check(Math.abs(got - NARROW) <= 2, `the chat's page is about ${NARROW} pixels wide`, got);
    await c.send('[turn:claude-removed-fold]');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn ends with its reply', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the row with its removed lines folded');

    // RF1. 346px: 2 removed lines, the row for the other 12, 3 added, "11 more lines" under them.
    await c.f.evaluate(bringIn, 'value_1 = ');
    let e = await rowIn((x) => !!x.row);
    check(!!e && e.kinds === folded(2, 12, 3), 'at 346px the Edit of 14 lines shows 2 removed lines, "12 more removed lines" and 3 added', e && { kinds: e.kinds, width: e.width });
    check(!!e && e.foot[0] === `${LINES - 3} more lines` && e.foot.includes('Open diff'), 'under the lines "11 more lines", the added lines left, and Open diff', e && e.foot);
    const r = e && e.row;
    check(!!r && r.label === 'Show 12 more removed lines' && r.icon === 'caret 90deg', 'the row\'s words are a button, "Show 12 more removed lines" to a reader, with the new look\'s caret turned down', r && { label: r.label, icon: r.icon });
    check(!!r && near(r.size, e.chat * 0.85) && near(r.line, e.chat * 0.85 * 1.5) && near(r.box.height, r.line) && near(r.prev, r.box.top) && near(r.next, r.box.bottom),
      'the row is as tall as its line, 1.5 of the meta size, right under the removed lines and over the added ones', r && { size: r.size, line: r.line, box: r.box, prev: r.prev, next: r.next, chat: e.chat });
    check(!!r && near(r.button.left - r.box.left, 10 + 12 + 8 - 7) && near(r.button.top, r.box.top - 1) && near(r.button.height, r.box.height + 2),
      'its button 23px in from the row (10 in, a hairline of 12, 8 between, 7 over it) and a pixel over it at its top and bottom', r && { button: r.button, box: r.box });
    check(!!r && (PX > 1 ? near(r.before.width, 12) : r.before.width === 12) && SP.isEdge(r.before.top, 1, PX) && SP.isEdge(r.after.top, 1, PX) && r.before.color === e.hairline && r.after.color === e.hairline && r.gap === 8 && r.padding.join() === '10,10',
      'between a hairline 12px wide and one to the row\'s end, 8px from the words, in the hairline\'s ink', r && { before: r.before, after: r.after, gap: r.gap, padding: r.padding, hairline: e.hairline });
    check(!!r && r.color === e.quiet && r.fill === e.quiet && r.deco === 'none', 'its words in the quiet ink, not underlined', r && { color: r.color, fill: r.fill, quiet: e.quiet, deco: r.deco });
    await away();
    await shot('claude-removed-fold-01-dark-346', { features: ['claude-removed-fold'], part: common.EDITOR,
      expect: 'A Claude Code conversation in a dark theme, its page about 346 pixels wide. The row "Edit fold14.py" open: two red lines "value_1 = compute(1)" and "value_2 = compute(2)", then a row with a short grey hairline, the small grey words "12 more removed lines" with a chevron down and a hairline to the row\'s end, then three green lines "value_1 = evaluate(1)" to "value_3 = evaluate(3)"; under them "11 more lines" with a chevron at the left and "Open diff" underlined at the right. Not: fourteen red lines in a row, a single green line after them, or "13 more lines".' });

    /* Pressing the row shows all 28 lines, the focus on the button under them, Show less; that folds them again. */
    await c.f.locator('[data-test-removed="edit"] > .diff-rows > .d-removed > .diff-fold-more').click();
    e = await rowIn((x) => !x.row);
    check(!!e && e.kinds === `${'-'.repeat(LINES)}${'+'.repeat(LINES)}` && e.foot[0] === 'Show less' && e.focus === 'Show less',
      'pressing it draws all 28 lines, Show less under them with the focus', e && { kinds: e.kinds, foot: e.foot, focus: e.focus });
    await c.f.locator('[data-test-removed="edit"] > .diff-foot > .diff-fold-more').first().click();
    e = await rowIn((x) => !!x.row);
    check(!!e && e.kinds === folded(2, 12, 3) && e.foot[0] === '11 more lines', 'Show less folds the removed lines again', e && { kinds: e.kinds, foot: e.foot });

    // RF2. 566px: 3 removed lines, the row for the other 11, 6 added, "8 more lines".
    got = await sizeTo(WIDE);
    check(Math.abs(got - WIDE) <= 2, `the chat's page is about ${WIDE} pixels wide`, got);
    await c.f.evaluate(bringIn, 'value_1 = ');
    e = await rowIn((x) => x.page === got && !!x.row && x.kinds.startsWith('---'));
    check(!!e && e.kinds === folded(3, 11, 6) && e.foot[0] === '8 more lines', 'at 566px 3 removed lines, "11 more removed lines", 6 added and "8 more lines"', e && { kinds: e.kinds, foot: e.foot, width: e.width });
    await away();
    await shot('claude-removed-fold-02-dark-566', { features: ['claude-removed-fold'], part: common.EDITOR,
      expect: 'The page about 566 pixels wide in a dark theme. The row "Edit fold14.py": three red lines, then "11 more removed lines" with a chevron between two grey hairlines, then six green lines up to "value_6 = evaluate(6)"; under them "8 more lines" and "Open diff". Not: the 346-pixel fold of 2 and 3 lines.' });

    // RF3. The light and high contrast themes at 346px.
    got = await sizeTo(NARROW);
    for (const [name, tag] of THEMES.slice(1)) {
      await theme(name);
      await c.f.evaluate(bringIn, 'value_1 = ');
      const x = await rowIn((v) => v.theme === tag && !!v.row);
      const w = x && x.row;
      if (tag === 'light') {
        check(!!w && w.color === x.quiet && w.fill === x.clamped && /^oklab\(0\.48 /.test(w.fill), 'light: the row\'s words in the quiet ink drawn at a lightness of .48', w && { color: w.color, fill: w.fill, quiet: x.quiet, clamped: x.clamped });
        check(!!w && w.before.color === x.hairline && w.deco === 'none', 'light: its hairlines in the hairline\'s ink, its words not underlined', w && { before: w.before, hairline: x.hairline });
      } else {
        check(!!w && w.color === x.quiet && w.fill === x.quiet && w.deco === 'underline', 'high contrast: the row\'s words in the quiet ink, underlined', w && { color: w.color, fill: w.fill, quiet: x.quiet, deco: w.deco });
        check(!!w && w.before.color === x.contrast && w.after.color === x.contrast, 'high contrast: its hairlines the contrast border', w && { before: w.before, after: w.after, contrast: x.contrast });
      }
      check(!!x && x.kinds === folded(2, 12, 3), `${tag}: the same fold`, x && x.kinds);
      await away();
      if (tag === 'light') {
        await shot('claude-removed-fold-03-light-346', { features: ['claude-removed-fold'], part: common.EDITOR,
          expect: 'The page about 346 pixels wide in a light theme. The row "Edit fold14.py": two pink lines, a row "12 more removed lines" in dark grey between two faint hairlines, three pale green lines, "11 more lines" and "Open diff" under them. Not: the words in a pale grey hard to read, or no hairlines.' });
      } else {
        await shot('claude-removed-fold-04-hc-346', { features: ['claude-removed-fold'], part: common.EDITOR,
          expect: 'The page about 346 pixels wide in the high contrast theme, black with white edges. The row "Edit fold14.py": two removed lines with a red bar at their left, "12 more removed lines" underlined between two short and long hairlines in the light blue of the theme\'s borders, three added lines with a green bar; "11 more lines" underlined and "Open diff" under them. Not: the words not underlined, or grey hairlines.' });
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRow };
