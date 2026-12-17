// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code page's call rows draw a long line of their change, as the Claude Code panel's new look draws it,
 * for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-long-lines.js;
 * chat/media/claude-line-cut.js and .css, claude-diff-fold.js):
 *   the page 393px wide   the Edit's two lines of 126 and 125 characters wrap whole, the rows they wrap onto 2
 *       columns in from their first; the Write's line indented 4 spaces wraps 6 columns in; each line's text a whole
 *       number of columns wide and half a column more; the unchanged line under the edit, longer than the row, on one
 *       row cut with an ellipsis; no buttons under the lines.
 *   the page narrowed until the change's box is CUT_BOX wide   the long lines cut, each "… N more characters" after it, on a row of its own where it does not fit, in the quiet ink, N
 *       what was cut; under the lines "Show more" and, at the right, "Open diff" underlined in the quiet ink, the row's own
 *       Open diff not shown; a click on "… N more characters" opens the change in a diff; Show more draws the lines
 *       whole and says Show less, which cuts them again; in a light and a high contrast theme the words in the quiet ink
 *       and Open diff in the quiet ink, the read ink in high contrast.
 * Every length within half a pixel. The theme, the layout and the tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { LONG, BEFORE, DONE } = require('../helper/stand-in-turns/claude-long-lines');

const WIDE = 393;
/* How wide the Edit's box is drawn for the cut lines: the panel reckons a box's characters a row as (its width - 98px) /
   (.6 of the lines' 11.05px), 24 here, and cuts a line over 5 rows of them to 3, so on a box this wide it cuts both
   lines of the Edit and draws each in 4 rows with its words; a box some 8px wider cuts neither. The page is narrowed to
   it from what the box is at 393px, which the rail's room and the scrollbar change: the cut follows the box, not the
   page. The page moves more than 32px, so the row measures its box again (claude-diff-fold.js FOLLOW_STEP). */
const CUT_BOX = 258;
const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'high-contrast']]);
const NEAR = 0.5;
const near = (a, b, d = NEAR) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;

/* In the page: the call row whose change has `has` in it, marked `mark` for the test to click in: each of its lines'
   text (its own words, its rows on screen, its columns, indent and width, what a cut added), the buttons and Open diff
   under them, the row's own Open diff, and the inks of the page's theme. */
function readRow({ has, mark }) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => !d.hidden && d.getClientRects().length > 0 && d.textContent.includes(has));
  if (!box) return null;
  box.dataset.testLong = mark;
  const ink = (expr) => { const p = document.createElement('span'); p.style.color = expr; box.appendChild(p); const v = getComputedStyle(p).color; p.remove(); return v; };
  /* The rows on screen element `el`'s text takes, top to bottom, each with the left of its first piece. */
  const rowsOf = (el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const out = [];
    for (const r of range.getClientRects()) {
      if (r.width <= 0) continue;
      const at = out.find((x) => Math.abs(x.top - r.top) < 2);
      if (at) at.left = Math.min(at.left, r.left); else out.push({ top: r.top, left: r.left });
    }
    return out.sort((a, b) => a.top - b.top).map((x) => ({ top: r2(x.top), left: r2(x.left) }));
  };
  const lines = [...box.querySelectorAll(':scope > .diff-rows > .diff-row')].filter((row) => row.querySelector(':scope > .diff-text')).map((row) => {
    const text = row.querySelector(':scope > .diff-text');
    const s = getComputedStyle(text);
    const probe = document.createElement('span');
    probe.style.cssText = 'display: inline-block; width: 10ch; padding: 0; border: 0; text-indent: 0';
    text.appendChild(probe);
    const ch = probe.getBoundingClientRect().width / 10;
    probe.remove();
    const tb = text.getBoundingClientRect();
    const rb = row.getBoundingClientRect();
    const end = text.querySelector(':scope > .diff-cut-end');
    const es = end && getComputedStyle(end);
    const own = [...text.childNodes].filter((n) => !(n.nodeType === 1 && n.classList.contains('diff-cut'))).map((n) => n.textContent).join('');
    return {
      kind: row.classList.contains('d-del') ? '-' : row.classList.contains('d-add') ? '+' : ' ', text: own, ch: r2(ch),
      left: r2(tb.left), width: r2(tb.width), avail: r2(rb.right - parseFloat(getComputedStyle(row).paddingRight) - tb.left),
      padding: parseFloat(s.paddingLeft), indent: parseFloat(s.textIndent), hang: text.style.getPropertyValue('--hang'), tab: s.tabSize,
      rows: rowsOf(text), overflow: s.overflowX, ellipsis: s.textOverflow, wraps: s.whiteSpace, scrolls: text.scrollWidth > text.clientWidth + 1,
      end: end ? { words: end.textContent, color: es.color, display: es.display, cursor: es.cursor, size: parseFloat(es.fontSize) } : null,
      front: !!text.querySelector(':scope > .diff-cut:not(.diff-cut-end)'),
    };
  });
  const foot = box.querySelector(':scope > .diff-foot');
  const open = foot && foot.querySelector(':scope > .diff-foot-open');
  const os = open && getComputedStyle(open);
  const head = box.closest('.tool').querySelector(':scope > .tool-head > .tool-open-diff');
  const fb = foot && foot.getBoundingClientRect();
  return {
    width: box.clientWidth, page: innerWidth, lines,
    buttons: foot ? [...foot.querySelectorAll(':scope > .diff-fold-more')].map((b) => ({ text: b.textContent.trim(), icon: (() => { const c = b.querySelector(':scope > svg.diff-fold-caret'); return c ? `caret ${getComputedStyle(c).rotate}` : ''; })(), top: r2(b.getBoundingClientRect().top) })) : [],
    foot: fb ? { left: r2(fb.left), right: r2(fb.right) } : null,
    open: open ? { text: open.textContent, color: os.color, line: os.textDecorationLine, lineColor: os.textDecorationColor, size: parseFloat(os.fontSize),
      right: r2(open.getBoundingClientRect().right), top: r2(open.getBoundingClientRect().top), label: head ? head.getAttribute('aria-label') : '' } : null,
    head: head ? { hidden: head.hidden, display: getComputedStyle(head).display } : null,
    quiet: ink('var(--cc-quiet)'), primary: ink('var(--cc-primary)'), chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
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
  const { page, call, check, shot, until, folder } = t;
  const file = path.join(folder, LONG.edit);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, BEFORE);
  fs.rmSync(path.join(folder, LONG.write), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][0]);
  const c = await common.open(t, 'long-lines');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const diffTabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputTextDiff && x.input.modified.path.endsWith(arg)).length;', `/edit-after/${path.basename(LONG.edit)}`);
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
    const rowOf = (has, mark) => c.f.evaluate(readRow, { has, mark });
    const rowIn = async (has, mark, want) => (await until(async () => { const v = await rowOf(has, mark); return v && want(v) ? v : null; }, 20000, 200)) || rowOf(has, mark);
    const away = async () => {
      await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
      await until(() => c.f.evaluate(() => !document.querySelector('#log .tool-head:hover')), 5000, 50);
    };
    /* Line `l` of a row laid out as the panel's: its text whole columns wide and half one more; its wrapped rows `cols`
       columns in from its first. */
    const judgeText = (tag, l, cols) => {
      const want = l ? Math.floor((l.avail + 0.01) / l.ch) * l.ch + l.ch / 2 : 0;
      check(!!l && near(l.width, want), `${tag}: its text is a whole number of columns wide and half one more, ${Math.round(want * 100) / 100}px`, l && { width: l.width, avail: l.avail, ch: l.ch });
      check(!!l && l.rows.length >= 2 && near(l.rows[1].left - l.left, cols * l.ch) && near(l.rows[0].left, l.left) && near(l.padding, cols * l.ch) && near(l.indent, -cols * l.ch),
        `${tag}: the rows it wraps onto start ${cols} columns in, ${l ? Math.round(cols * l.ch * 100) / 100 : '?'}px, its first at its left`, l && { rows: l.rows, left: l.left, padding: l.padding, indent: l.indent, hang: l.hang });
    };

    let got = await sizeTo(WIDE);
    check(Math.abs(got - WIDE) <= 2, `the chat's page is about ${WIDE} pixels wide`, got);
    await c.send('[turn:claude-long-lines]');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn ends with its reply', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the rows with long lines');

    // LL1. 393px: the long lines whole, wrapped 2 columns in; the indented line 6 in; the unchanged line on one row.
    await c.f.evaluate(bringIn, 'SUMMARY');
    let e = await rowIn('SUMMARY', 'edit', (x) => x.lines.length >= 3);
    const [del, add, note] = e ? e.lines : [];
    check(!!e && !!del && !!add && del.kind === '-' && add.kind === '+' && del.text === LONG.old && add.text === LONG.new && !del.end && !add.end,
      'at 393px the Edit\'s two long lines are drawn whole', e && e.lines.map((l) => ({ kind: l.kind, text: l.text.length, end: l.end })));
    judgeText('the removed line at 393px', del, 2);
    judgeText('the added line at 393px', add, 2);
    check(!!note && note.kind === ' ' && note.text === LONG.note && note.rows.length === 1 && note.scrolls && note.ellipsis === 'ellipsis' && note.wraps === 'pre',
      'the unchanged line under it, longer than the row, stays on one row cut with an ellipsis', note && { rows: note.rows.length, scrolls: note.scrolls, ellipsis: note.ellipsis, wraps: note.wraps });
    check(!!e && e.buttons.length === 0 && !e.open, 'the Edit\'s lines all shown whole: no buttons under them', e && { buttons: e.buttons, open: e.open });
    check(!!del && del.tab === '2', 'a tab is two columns wide', del && del.tab);
    await c.f.evaluate(bringIn, 'def report');
    let w = await rowIn('def report', 'write', (x) => x.lines.length === 2);
    const ind = w && w.lines[1];
    check(!!ind && ind.text === LONG.indented && ind.hang === '4' && !ind.end, 'the Write\'s indented line is drawn whole, its indent 4 columns', ind && { text: ind.text.length, hang: ind.hang, end: ind.end });
    judgeText('the indented line at 393px', ind, 6);
    await c.f.evaluate(bringIn, 'SUMMARY');
    await away();
    await shot('claude-long-lines-01-wrap-393', { features: ['claude-long-lines'], part: common.EDITOR,
      expect: 'A Claude Code conversation in a dark theme, its page about 393 pixels wide. The row "Edit long_line.py" open: the removed line "SUMMARY = "monthly grocery and…" in a red band over four rows, then the added "SUMMARY = "weekly…" in a green band over four rows, each row after the first starting two characters to the right of where the line\'s text starts; under them the grey comment line "# the totals below…" on a single row ending in "…". No "more characters" words and no buttons under the lines. Not: the wrapped rows starting right under the line\'s first character, or the comment wrapping onto a second row.' });

    // LL2. A box CUT_BOX wide: the long lines cut, the button Show more and Open diff under them, the row's own Open diff hidden.
    const narrow = Math.round(WIDE - ((e && e.width) || WIDE) + CUT_BOX);
    got = await sizeTo(narrow);
    check(Math.abs(got - narrow) <= 2, `the chat's page is about ${narrow} pixels wide, the Edit's box ${CUT_BOX}px rather than ${e ? e.width : '?'}px`, got);
    await c.f.evaluate(bringIn, 'SUMMARY');
    const cutOf = (l) => { const m = l && l.end && /^… ([\d,]+) more characters$/.exec(l.end.words); return m ? Number(m[1].replace(/,/g, '')) : 0; };
    e = await rowIn('SUMMARY', 'edit', (x) => x.lines.length >= 2 && !!x.lines[0].end && !!x.lines[1].end && x.buttons.length === 1);
    for (const [l, whole, what] of [[e && e.lines[0], LONG.old, 'removed'], [e && e.lines[1], LONG.new, 'added']]) {
      const n = cutOf(l);
      check(n > 0 && whole.startsWith(l.text) && l.text.length + n === whole.length && !l.front,
        `at ${narrow}px the ${what} line is cut, "… ${n} more characters" after what is left of it, N what was cut`, l && { text: l.text, end: l.end, whole: whole.length });
      check(!!l && !!l.end && l.rows.length >= 2 && l.rows.length <= 4 && l.end.display === 'inline-block' && l.end.color === e.quiet && l.end.cursor === 'pointer',
        `the ${what} line takes at most 3 rows and its words, in the quiet ink`, l && { rows: l.rows.length, end: l.end, quiet: e.quiet });
    }
    check(!!e && !e.lines[2].end, 'the unchanged line is not cut', e && e.lines[2]);
    check(!!e && e.buttons.length === 1 && e.buttons[0].text === 'Show more' && e.buttons[0].icon === 'caret 90deg',
      'under the lines "Show more" with the new look\'s caret turned down, no line being left out', e && e.buttons);
    const o = e && e.open;
    check(!!o && o.text === o.label && o.text === 'Open diff' && o.color === e.quiet && o.line === 'underline' && near(o.size, e.chat * 0.85) && near(o.right, e.foot.right - 2) && near(o.top, e.buttons[0].top),
      'at the right of the button, on its line, "Open diff" underlined in the quiet ink at the meta size', o && { open: o, foot: e.foot, button: e.buttons[0], quiet: e.quiet });
    await c.f.locator('[data-test-long="edit"]').locator('xpath=ancestor::*[contains(concat(" ", @class, " "), " tool ")][1]').locator(':scope > .tool-head').hover({ position: { x: 10, y: 8 } });
    const pointed = await rowOf('SUMMARY', 'edit');
    check(!!pointed && !!pointed.head && pointed.head.display === 'none', 'pointed at, the row shows no Open diff of its own while the one under its lines shows', pointed && pointed.head);
    await away();
    w = await rowIn('def report', 'write', (x) => x.lines.length === 2 && !!x.lines[1].end);
    const wl = w && w.lines[1];
    check(!!wl && wl.text.length + cutOf(wl) === LONG.indented.length && w.buttons.map((b) => b.text).join() === 'Show more' && !!w.open,
      'the Write\'s indented line, any line of a new file, is cut the same way, Show more and Open diff under it', w && { line: wl, buttons: w.buttons, open: w.open });
    await c.f.evaluate(bringIn, 'SUMMARY');
    await away();
    await shot('claude-long-lines-02-cut', { features: ['claude-long-lines'], part: common.EDITOR,
      expect: `The page about ${narrow} pixels wide in a dark theme. The row "Edit long_line.py" open: the removed line "SUMMARY = "monthly grocery and household expense summary for the" over three rows in its red band, its wrapped rows two characters in, then, smaller and grey, "… 61 more characters" after it or on a row of its own where it does not fit there (the number may differ by ten or so);` + ' the added "weekly" line the same way in green; the grey comment line on one row ending in "…"; under the lines, small and grey, "Show more" with a chevron down at the left and "Open diff" underlined at the right. Not: the long lines drawn whole, no words after them, or a second Open diff icon at the row\'s top right.' });

    /* A click on the words after a cut opens the change in a diff, as a click in the panel's lines does; with no cut
       there is nothing to click, which the checks above have said. */
    const words = c.f.locator('[data-test-long="edit"] .diff-cut-end');
    if (await words.count() > 0) {
      const tabsWas = await diffTabs();
      await words.first().click();
      const opened = await until(async () => { const n = await diffTabs(); return n > tabsWas ? n : null; }, 15000, 200);
      check(!!opened, 'a click on "… N more characters" opens the change in a diff', { before: tabsWas, after: opened || await diffTabs() });
    } else {
      console.log(`  note  no line is cut at ${narrow}px, so no "… N more characters" is clicked`);
    }
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputTextDiff && x.input.modified.path.endsWith(arg))); return true;', `/edit-after/${path.basename(LONG.edit)}`).catch(() => {});
    /* The page shows again once the diff's tab is closed, the editor groups laid out anew: the page is sized again and
       its row found and marked again. */
    await c.again(10000);
    got = await sizeTo(narrow);
    check(Math.abs(got - narrow) <= 2, `back on the page, it is about ${narrow} pixels wide again`, got);
    await c.f.evaluate(bringIn, 'SUMMARY');
    e = await rowIn('SUMMARY', 'edit', (x) => x.lines.length >= 2 && !!x.lines[0].end && x.buttons.length === 1);
    if (!check(!!e && !!e.buttons[0] && e.buttons[0].text === 'Show more', 'back on the page, the row is drawn cut as it was',
      e && { width: e.width, page: e.page, line: e.lines[0] && { length: e.lines[0].text.length, end: e.lines[0].end }, buttons: e.buttons })) return;

    /* Show more draws the lines whole and says Show less, which cuts them again. */
    await c.f.locator('[data-test-long="edit"] > .diff-foot > .diff-fold-more').first().click();
    e = await rowIn('SUMMARY', 'edit', (x) => x.lines.length >= 2 && !x.lines[0].end && x.buttons.length === 1);
    check(!!e && e.lines[0].text === LONG.old && e.lines[1].text === LONG.new && !e.lines[1].end && e.buttons[0].text === 'Show less' && e.buttons[0].icon === 'caret -90deg' && !!e.open,
      'Show more draws the lines whole and says Show less, Open diff still beside it', e && { lines: e.lines.map((l) => [l.text.length, l.end]), buttons: e.buttons, open: !!e.open });
    await c.f.locator('[data-test-long="edit"] > .diff-foot > .diff-fold-more').first().click();
    e = await rowIn('SUMMARY', 'edit', (x) => x.lines.length >= 2 && !!x.lines[0].end);
    check(!!e && cutOf(e.lines[0]) > 0 && e.buttons[0].text === 'Show more', 'Show less cuts them again', e && { end: e.lines[0].end, buttons: e.buttons });

    // LL3. The light and high contrast themes: the words in the quiet ink, Open diff in the quiet ink or the read ink.
    for (const [name, tag] of THEMES.slice(1)) {
      await theme(name);
      const x = await rowIn('SUMMARY', 'edit', (v) => v.theme === tag && !!v.lines[0].end && !!v.open);
      check(!!x && x.lines[0].end.color === x.quiet && x.lines[1].end.color === x.quiet, `${tag}: the words after a cut in the quiet ink`, x && { end: x.lines[0].end, quiet: x.quiet });
      const want = tag === 'high-contrast' ? x && x.primary : x && x.quiet;
      check(!!x && x.open.color === want && x.open.line === 'underline' && (tag !== 'high-contrast' || x.open.lineColor === x.open.color),
        `${tag}: Open diff underlined in the ${tag === 'high-contrast' ? 'read ink, its underline the same' : 'quiet ink'}`, x && { open: x.open, quiet: x.quiet, primary: x.primary });
      if (tag === 'high-contrast') {
        await c.f.evaluate(bringIn, 'SUMMARY');
        await away();
        await shot('claude-long-lines-03-cut-hc', { features: ['claude-long-lines'], part: common.EDITOR,
          expect: `The page about ${narrow} pixels wide in the high contrast theme, black with white edges.` + ' The row "Edit long_line.py": each long line over three rows, then "… N more characters" in grey after it or on a row of its own; under the lines "Show more" underlined at the left and "Open diff" underlined in white at the right. Not: the long lines drawn whole, or Open diff in grey.' });
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRow };
