// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code page folds a long command output and cuts long lines of a change, as the Claude Code panel's new
 * look does, for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-long-folds.js;
 * chat/media/claude-out-tail.js, claude-line-cut.js capped). On a page about 565 pixels wide, in Dark Modern, Light
 * Modern and Default High Contrast:
 *   the output of 30 lines   its first 3 lines, a row "22 more lines" with a line across in the hairline ink and Open in
 *       editor at the right, a line and a half of the meta size high, 1px under the head and 2px over the tail, then
 *       its last 5 lines, the last wrapping; pressed, more of the middle and Show less at the top right and beside the
 *       count; Show less folds it again.
 *   the output of 11 lines    all of it, no row between.
 *   the output of cat         its first 5 lines and "5 more lines" under them, as before.
 *   the Edit of early.py      its lines of 951 and 953 characters, shown and "… N more characters" making the line's
 *       length; after Show more 498 and 500 of them with "… 453 more characters", the unchanged line of 866 under them
 *       495 and "… 371 more characters".
 *   the Edit of wide.py       its lines of 2398 and 2400 the same way: after Show more "… 1,903 more characters".
 * Colours are compared with the page's variables resolved in the same place; lengths allow 0.5px. The theme, the layout
 * and the tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { FOLD, EARLY_FILE, WIDE_FILE, LISTED, DONE } = require('../helper/stand-in-turns/claude-long-folds');

const WIDTH = 565;
const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'high-contrast']]);

/* In the page: the output box of the Bash call whose command is `command`: its boxes in order, each with its lines, the
   row between (or under) them, and the measures and colours checked. */
function readOutput(command) {
  const tool = [...document.querySelectorAll('#log .tool.cc-shell')].find((t) => (t.querySelector('.tool-in') || t).textContent.includes(command));
  if (!tool) return null;
  const wrap = tool.querySelector('.tool-out .out-wrap');
  const probe = (el, expr) => { const s = document.createElement('span'); s.style.color = expr; el.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  const lines = (pre) => [...pre.querySelectorAll(':scope > .out-line')].map((l) => ({ text: l.textContent.replace(/\n$/, '').slice(0, 5), cls: l.className }));
  const foot = wrap.querySelector(':scope > .out-foot');
  const fs = getComputedStyle(foot);
  const after = getComputedStyle(foot, '::after');
  const more = foot.querySelector('.out-more');
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const pres = [...wrap.querySelectorAll(':scope > pre')].filter(shown);
  return {
    order: [...wrap.children].filter(shown).map((c) => (c === foot ? 'row' : c.classList.contains('out-tail') ? 'tail' : 'head')),
    boxes: pres.map(lines),
    fold: foot.classList.contains('out-fold'),
    row: { h: foot.getBoundingClientRect().height, top: parseFloat(fs.marginTop), bottom: parseFloat(fs.marginBottom), size: parseFloat(getComputedStyle(more).fontSize) },
    hair: { width: after.borderTopWidth, color: after.borderTopColor, want: probe(foot, 'var(--at-hairline)'), content: after.content },
    ink: { more: getComputedStyle(more).color, want: probe(foot, 'var(--at-ink-quiet)') },
    words: [...foot.children].filter(shown).map((b) => b.textContent),
    top: shown(tool.querySelector('.out-less-top')),
    scrolls: pres.some((p) => { const cs = getComputedStyle(p); return cs.maxHeight !== 'none' || cs.overflowY !== 'visible' || p.scrollHeight - p.clientHeight > 1; }),
  };
}

/* In the page: the lines of the call row for file `file`, each with its text drawn and the words after it. */
function readDiff(file) {
  const tool = [...document.querySelectorAll('#log .tool')].find((t) => { const d = t.querySelector('.tool-diff.cc-row'); return d && !d.hidden && (t.querySelector('.tool-head') || t).textContent.includes(file); });
  if (!tool) return null;
  const box = tool.querySelector('.tool-diff.cc-row');
  return {
    foot: [...box.querySelectorAll(':scope > .diff-foot > button')].map((b) => b.textContent),
    lines: [...box.querySelectorAll(':scope > .diff-rows > .diff-row')].filter((r) => r.querySelector(':scope > .diff-text')).map((row) => {
      const text = row.querySelector(':scope > .diff-text');
      const own = [...text.childNodes].filter((n) => !(n.nodeType === 1 && n.classList.contains('diff-cut'))).map((n) => n.textContent).join('');
      return { kind: row.classList.contains('d-add') ? '+' : row.classList.contains('d-del') ? '-' : ' ', shown: own.length, end: (text.querySelector(':scope > .diff-cut-end') || {}).textContent || '' };
    }),
  };
}

/* Scrolls the log so that the call whose head or input holds `words` is at the top. */
function bringIn(words) {
  const tool = [...document.querySelectorAll('#log .tool')].find((t) => t.textContent.includes(words));
  if (tool) tool.scrollIntoView({ block: 'start' });
  return !!tool;
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  for (const [rel, text] of [[FOLD.early, EARLY_FILE], [FOLD.wide, WIDE_FILE], [FOLD.list, LISTED]]) {
    fs.mkdirSync(path.dirname(path.join(folder, rel)), { recursive: true });
    fs.writeFileSync(path.join(folder, rel), text);
  }
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][0]);
  const c = await common.open(t, 'long-folds');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, common.EDITOR);
    const frameWidth = async () => { const fe = c.f ? await c.f.frameElement().catch(() => null) : null; const b = fe ? await fe.boundingBox() : null; return b ? Math.round(b.width) : 0; };
    /* The chat's group the share of the editor area that leaves its page `px` wide, an empty group beside it; laid out
       once the frame has its new width and the page inside it has taken it. */
    const sizeTo = async (px) => {
      let share = area > 0 ? Math.min(0.8, Math.max(0.15, px / area)) : 0.4;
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
    const near = (a, b) => Math.abs(a - b) <= 0.5;
    const outIn = async (command, want) => (await until(async () => { const v = await c.f.evaluate(readOutput, command); return v && want(v) ? v : null; }, 20000, 200)) || c.f.evaluate(readOutput, command);
    const diffIn = async (file, want) => (await until(async () => { const v = await c.f.evaluate(readDiff, file); return v && want(v) ? v : null; }, 20000, 200)) || c.f.evaluate(readDiff, file);
    const away = async () => {
      await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
      await until(() => c.f.evaluate(() => !document.querySelector('#log .tool-head:hover, #log .out-foot button:hover')), 5000, 50);
    };
    const LONG = `python3 rows.py ${FOLD.rows} 200`;

    const got = await sizeTo(WIDTH);
    check(Math.abs(got - WIDTH) <= 2, `the chat's page is about ${WIDTH} pixels wide`, got);
    await c.send('[turn:claude-long-folds]');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn ends with its reply', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the long outputs and lines');

    for (const [name, tag] of THEMES) {
      if (tag !== 'dark') await theme(name);
      await c.f.evaluate(bringIn, LONG);
      // LF1. The output of 30 lines: head, the row, tail.
      const o = await outIn(LONG, (v) => v.fold && v.boxes.length === 2);
      check(!!o && JSON.stringify(o.order) === '["head","row","tail"]', `${tag}: the output's head, the row and its tail, in that order`, o && o.order);
      check(!!o && o.boxes[0].map((l) => l.text).join() === 'row01,row02,row03' && o.boxes[0].every((l) => l.cls === 'out-line'),
        `${tag}: its first 3 lines, each on one row`, o && o.boxes[0]);
      check(!!o && o.boxes[1].map((l) => l.text).join() === 'row26,row27,row28,row29,row30' && o.boxes[1][4].cls === 'out-line out-wraps out-clamp' && o.boxes[1].slice(0, 4).every((l) => l.cls === 'out-line'),
        `${tag}: its last 5 lines, the last wrapping to two rows at most`, o && o.boxes[1]);
      check(!!o && o.words.join('|') === '22 more lines|Open in editor', `${tag}: the row says "22 more lines" and Open in editor`, o && o.words);
      check(!!o && near(o.row.h, o.row.size * 1.5) && near(o.row.top, 1) && near(o.row.bottom, 2),
        `${tag}: the row a line and a half of its words high, 1px under the head and 2px over the tail`, o && o.row);
      check(!!o && o.hair.width === '1px' && o.hair.color === o.hair.want && o.hair.content === '""', `${tag}: a line across it in the hairline ink`, o && o.hair);
      check(!!o && o.ink.more === o.ink.want, `${tag}: the count in the quiet ink`, o && o.ink);
      // LF2. The output of 11 lines whole, the output of cat folded as before.
      const short = await outIn(`python3 rows.py ${FOLD.short} 40`, (v) => v.boxes.length === 1);
      check(!!short && !short.fold && short.boxes.length === 1 && short.boxes[0].length === FOLD.short, `${tag}: the output of ${FOLD.short} lines shows whole, no row between`, short && { fold: short.fold, lines: short.boxes.map((b) => b.length) });
      const listed = await outIn(`cat ${FOLD.list}`, (v) => v.boxes.length === 1);
      check(!!listed && !listed.fold && listed.boxes[0].length === 5 && listed.words[0] === '5 more lines', `${tag}: the output of cat, its first 5 lines and "5 more lines" under them`, listed && { lines: listed.boxes[0].length, words: listed.words });
      if (tag === 'dark') {
        await away();
        await shot('claude-long-folds-01-output-dark', { features: ['claude-long-folds'], part: common.EDITOR,
          expect: 'A Claude Code conversation in a dark theme, its page about 565 pixels wide. The row "Bash" for "python3 rows.py 30 200": three lines "row01 xxx…", "row02", "row03" each cut short with "…" at the box\'s edge, then a grey "22 more lines" with a small arrow down, a faint line across and "Open in editor" underlined at the right, then "row26" to "row29" and "row30" over two rows, the second indented. Not: a fold count at the bottom of the box only, or five first lines.' });
        // LF3. Pressed: more of the middle, Show less at the top right and beside the count; Show less folds it again.
        await c.f.locator('#log .tool.cc-shell', { hasText: LONG }).locator('.out-more').click();
        const open = await outIn(LONG, (v) => v.top);
        const left = open && /^(\d+) more lines$/.exec(open.words[0] || '');
        check(!!open && open.top && (left ? Number(left[1]) < 22 && open.words.join('|') === `${left[1]} more lines|Show less|Open in editor` : open.words.join('|') === 'Show less|Open in editor'),
          'pressed, more of the middle shows, Show less at the top right and beside the count or under the lines', open && open.words);
        check(!!open && !open.scrolls, 'the box grows with what it shows, its parts not scrolling in themselves', open && open.scrolls);
        await away();
        await shot('claude-long-folds-02-output-open-dark', { features: ['claude-long-folds'], part: common.EDITOR,
          expect: 'The same row pressed: "Show less" with an arrow up at the box\'s top right, the first lines wrapping onto several rows each, further down a grey count of the lines left, or none when all show, then "Show less" and "Open in editor". Not: the three first lines alone above the count, or a scroll bar inside the box.' });
        await c.f.locator('#log .tool.cc-shell', { hasText: LONG }).locator('.out-less-top').click();
        const again = await outIn(LONG, (v) => !v.top && v.fold);
        check(!!again && again.boxes[0].length === 3 && again.words.join('|') === '22 more lines|Open in editor', 'Show less folds it again', again && again.words);
      }
      if (tag === 'light') {
        await away();
        await shot('claude-long-folds-03-output-light', { features: ['claude-long-folds'], part: common.EDITOR,
          expect: 'The same output in Light Modern, white: three first lines, a grey "22 more lines" with a faint line across and "Open in editor" at the right, then the last five lines. Not: the line across missing or black.' });
      }
    }

    // LF4. The long lines of the two Edits: shown and the words after them making each line's length, as the panel cuts.
    await theme(THEMES[0][0]);
    const sum = (l, length) => l.shown + Number((/… ([\d,]+) more characters/.exec(l.end) || ['', '0'])[1].replace(/,/g, '')) === length;
    const early = path.basename(FOLD.early);
    await c.f.evaluate(bringIn, early);
    const d = await diffIn(early, (v) => v.lines.length >= 4 && v.lines[1].end);
    check(!!d && sum(d.lines[1], FOLD.line.length) && sum(d.lines[2], FOLD.line.length + 2),
      `the lines of ${FOLD.line.length} and ${FOLD.line.length + 2} characters cut, what is shown and the words after them making their lengths`, d && d.lines);
    check(!!d && d.lines[3].shown === 495 && d.lines[3].end === '… 371 more characters', 'the unchanged line of 866 under them cut to 495 characters and "… 371 more characters"', d && d.lines[3]);
    await c.f.locator('#log .tool', { hasText: early }).locator('.diff-foot > .diff-fold-more', { hasText: 'Show more' }).click();
    const more = await diffIn(early, (v) => v.foot[0] === 'Show less');
    check(!!more && more.lines[1].shown === 498 && more.lines[2].shown === 500 && more.lines[1].end === '… 453 more characters' && more.lines[2].end === '… 453 more characters',
      'after Show more 498 and 500 characters, "… 453 more characters" after each, as the panel keeps them', more && more.lines);
    await away();
    await shot('claude-long-folds-04-lines-dark', { features: ['claude-long-folds'], part: common.EDITOR,
      expect: 'The row "Edit early.py" after Show more: its red and green lines "CONFIG = {"alpha_…" over several rows each, ending in a grey "… 453 more characters", the word changed marked; the unchanged line "CONTEXT = {…" on one row under them; "Show less" under the lines. Not: the lines ending in a bare "…" with no count.' });
    const wide = path.basename(FOLD.wide);
    await c.f.evaluate(bringIn, wide);
    const w = await diffIn(wide, (v) => v.lines.length >= 3 && v.lines[1].end);
    check(!!w && sum(w.lines[1], FOLD.wideLine.length) && sum(w.lines[2], FOLD.wideLine.length + 2), `the lines of ${FOLD.wideLine.length} characters counted from their own length`, w && w.lines);
    await c.f.locator('#log .tool', { hasText: wide }).locator('.diff-foot > .diff-fold-more', { hasText: 'Show more' }).click();
    const wm = await diffIn(wide, (v) => v.foot[0] === 'Show less');
    check(!!wm && wm.lines[1].end === '… 1,903 more characters' && wm.lines[1].shown === 495, 'after Show more 495 characters and "… 1,903 more characters"', wm && wm.lines);
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readOutput, readDiff };
