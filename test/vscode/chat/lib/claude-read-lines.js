// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lines a Claude Code Read reads, on its row, for test/vscode/chat/run.js, on the stand-in claude program
 * (lib/t3-replies-common.js, helper/stand-in-turns/claude-read-lines.js), as the Claude Code panel's new look writes them
 * (chat/media/claude-read-lines.js, claude-read-lines.css), in Dark 2026, Light 2026 and Default High Contrast:
 *   "lines 1-5", "line 1", "lines 1-40"   at the row's right, for a Read with a limit and no offset that got as many
 *                                         lines as it asked for, and for one the program cut short: at 12/13 of the
 *                                         chat's text, figures of one width, weight 400, in the panel's quiet ink, its
 *                                         end at the end of the row's words, on the folder's line
 *   " (lines 10-13)", " (from line 25)"   right after the file's name, for a Read with an offset: the same size,
 *                                         weight and ink, its space before it kept; nothing at the row's right then
 *   nothing                               for a whole file, and for a limit past the file's end
 * Each colour is compared with what the theme's variable gives on the page. The theme and the tab are put back as they
 * were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { FILES, READS, BIG, LEDGER_LINES, BIG_LINES, textOf, DONE } = require('../helper/stand-in-turns/claude-read-lines');

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast']];
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;

/* The page's theme, its chat's text size, the panel's quiet ink on it, and for each Read row the words after its file's
   name and at its right, how they are drawn and where. */
function readRows() {
  const probe = document.createElement('span');
  probe.style.color = 'var(--cc-quiet)';
  document.body.append(probe);
  const quiet = getComputedStyle(probe).color;
  probe.remove();
  const r2 = (n) => Math.round(n * 100) / 100;
  const look = (e) => {
    if (!e || e.hidden || !e.getClientRects().length) return null;
    const s = getComputedStyle(e);
    const b = e.getBoundingClientRect();
    return { text: e.textContent, size: parseFloat(s.fontSize), figures: s.fontVariantNumeric, weight: s.fontWeight, color: s.color,
      left: r2(b.left), right: r2(b.right), top: r2(b.top) };
  };
  const cls = document.body.classList;
  return { theme: cls.contains('vscode-high-contrast') ? 'high-contrast' : cls.contains('vscode-light') ? 'light' : 'dark',
    chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13, quiet,
    rows: [...document.querySelectorAll('#log .tool.tl[data-tool="Read"]')].map((row) => {
      const head = row.querySelector(':scope > .tool-head');
      const hs = getComputedStyle(head);
      const end = head.querySelector(':scope > .tool-state');
      return { file: (head.querySelector('.tool-summary') || {}).textContent || '', summary: look(head.querySelector('.tool-summary')),
        range: look(head.querySelector('.tool-range')), end: end && end.textContent ? look(end) : null, dir: look(head.querySelector(':scope > .tool-dir')),
        wordsEnd: r2(head.getBoundingClientRect().right - parseFloat(hs.paddingRight)) };
    }) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  fs.mkdirSync(path.join(folder, path.dirname(FILES.ledger)), { recursive: true });
  fs.writeFileSync(path.join(folder, FILES.ledger), textOf(LEDGER_LINES));
  fs.writeFileSync(path.join(folder, FILES.big), textOf(BIG_LINES));
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'read-lines');
  if (!c) return;
  try {
    await c.send('[turn:claude-read-lines]');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn of seven Reads of the ledger and one of a file cut short ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the Read rows and their words');
    const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;
    const want = [...READS, BIG];

    for (const [name, tag] of THEMES) {
      await theme(name);
      await c.again();
      const got = await until(async () => { const v = await c.f.evaluate(readRows); return v.theme === tag && v.rows.length === want.length ? v : null; }, 20000, 300)
        || await c.f.evaluate(readRows);
      check(got.theme === tag && got.rows.length === want.length, `${name}: the page is in the theme, with a row for each of the ${want.length} Reads`, { theme: got.theme, rows: got.rows.length });
      const size = got.chat * 12 / 13;
      want.forEach((w, i) => {
        const r = got.rows[i] || {};
        const what = `${name}: the Read of ${i < READS.length ? `${FILES.ledger} with ${JSON.stringify(w.input)}` : `${FILES.big} the program cut short`}`;
        check((r.range ? r.range.text : '') === w.range, `${what} says ${w.range ? `"${w.range.trim()}" after the file's name` : 'nothing after the file\'s name'}`, r.range);
        check((r.end ? r.end.text : '') === w.end, `${what} says ${w.end ? `"${w.end}" at its right` : 'nothing at its right'}`, r.end);
        for (const [part, words] of [[r.range, w.range], [r.end, w.end]]) {
          if (!words || !part) continue;
          check(near(part.size, size) && part.weight === '400' && part.color === got.quiet,
            `${what}: "${words.trim()}" is at 12/13 of the chat's text (${size.toFixed(2)}px), weight 400, in the panel's quiet ink`, { part, quiet: got.quiet });
        }
        if (w.range && r.range && r.summary) check(near(r.range.left, r.summary.right), `${what}: its range starts where the file's name ends`, { range: r.range, summary: r.summary });
        if (w.end && r.end) {
          check(r.end.figures === 'tabular-nums', `${what}: "${w.end}" has figures of one width`, r.end);
          check(near(r.end.right, r.wordsEnd), `${what}: "${w.end}" ends where the row's words end`, { end: r.end, wordsEnd: r.wordsEnd });
          check(!r.dir || near(r.end.top, r.dir.top), `${what}: "${w.end}" is on the folder's line`, { end: r.end, dir: r.dir });
        }
      });

      const opts = { features: ['claude-read-lines'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name}. In the log, eight rows "Read accounts.txt ledger" or "Read journal.txt ledger". The first says "lines 1-5" at its right end in small ${tag === 'high-contrast' ? 'dim white' : 'grey'} words; the second has " (lines 10-13)" right after "accounts.txt", in the same small words, before the folder; the third " (from line 25)" there; the fourth nothing after the file's name and nothing at its right; the fifth " (lines 1-3)" after the file's name; the sixth nothing; the seventh "line 1" at its right end; the last, "Read journal.txt", "lines 1-40" at its right end. Then the reply "${DONE}". Not: "lines" words at the right of a row that has a range after its file's name, nor those words larger than the folder's.` };
      if (tag === 'dark') await shot('claude-read-lines-01-dark', opts);
      else if (tag === 'light') await shot('claude-read-lines-02-light', opts);
      else await shot('claude-read-lines-03-high-contrast', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRows };
