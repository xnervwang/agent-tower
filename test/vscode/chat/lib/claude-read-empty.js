// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * "Empty file" at the right of a Claude Code Read's row, for test/vscode/chat/run.js, on the stand-in claude program
 * (lib/t3-replies-common.js, helper/stand-in-turns/claude-read-empty.js), as the Claude Code panel's new look writes it
 * for a file with nothing in it (chat/media/claude-read-lines.js), in Dark 2026, Light 2026, Default High Contrast and
 * Default High Contrast Light:
 *   "Empty file"   at the row's right, for a Read of an empty file with no range after the file's name: where
 *                  "lines 1-2" is on another row, at the same size, weight, figures and ink, both at 12/13 of the
 *                  chat's text, weight 400, in the panel's quiet ink, its end at the end of the row's words, on the
 *                  folder's line
 *   nothing        there for a Read of it from an offset with a limit, from an offset past its end that the program
 *                  counts a line for, and for files of newlines or spaces
 * Each colour is compared with what the theme's variable gives on the page. The theme and the tab are put back as they
 * were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { readRows } = require('./claude-read-lines');
const { FOLDER, FILES, READS, DONE } = require('../helper/stand-in-turns/claude-read-empty');

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast'], ['Default High Contrast Light', 'high-contrast-light']];
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;
/* The words' ink as a person sees it in each theme, for what a picture should show. */
const INK = { dark: 'grey', light: 'grey', 'high-contrast': 'dim white', 'high-contrast-light': 'dim dark grey' };

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  fs.mkdirSync(path.join(folder, FOLDER), { recursive: true });
  for (const [name, text] of Object.entries(FILES)) fs.writeFileSync(path.join(folder, FOLDER, name), text);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'read-empty');
  if (!c) return;
  try {
    await c.send('[turn:claude-read-empty]');
    const ended = await c.ended(DONE);
    check(!!ended, `the turn of ${READS.length} Reads of the notes ends`, ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the Read rows and their words');
    const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;
    const lines = READS.findIndex((w) => /^lines /.test(w.end));

    for (const [name, tag] of THEMES) {
      await theme(name);
      await c.again();
      /* readRows() tells the two high contrast themes apart by the page's classes only as high contrast. */
      const kind = tag === 'high-contrast-light' ? 'high-contrast' : tag;
      const light = (v) => tag !== 'high-contrast-light' || v.light;
      const read = () => c.f.evaluate(readRows).then((v) => c.f.evaluate(() => document.body.classList.contains('vscode-high-contrast-light')).then((l) => ({ ...v, light: l })));
      const got = await until(async () => { const v = await read(); return v.theme === kind && light(v) && v.rows.length === READS.length ? v : null; }, 20000, 300)
        || await read();
      check(got.theme === kind && light(got) && got.rows.length === READS.length, `${name}: the page is in the theme, with a row for each of the ${READS.length} Reads`,
        { theme: got.theme, light: got.light, rows: got.rows.length });
      const size = got.chat * 12 / 13;
      const ref = (got.rows[lines] || {}).end;
      READS.forEach((w, i) => {
        const r = got.rows[i] || {};
        const what = `${name}: the Read of ${w.file} with ${JSON.stringify(w.input)}`;
        check((r.range ? r.range.text : '') === w.range, `${what} says ${w.range ? `"${w.range.trim()}" after the file's name` : 'nothing after the file\'s name'}`, r.range);
        check((r.end ? r.end.text : '') === w.end, `${what} says ${w.end ? `"${w.end}" at its right` : 'nothing at its right'}`, r.end);
        if (!w.end || !r.end) return;
        check(near(r.end.size, size) && r.end.weight === '400' && r.end.color === got.quiet && r.end.figures === 'tabular-nums',
          `${what}: "${w.end}" is at 12/13 of the chat's text (${size.toFixed(2)}px), weight 400, figures of one width, in the panel's quiet ink`, { end: r.end, quiet: got.quiet });
        check(near(r.end.right, r.wordsEnd), `${what}: "${w.end}" ends where the row's words end`, { end: r.end, wordsEnd: r.wordsEnd });
        check(!r.dir || near(r.end.top, r.dir.top), `${what}: "${w.end}" is on the folder's line`, { end: r.end, dir: r.dir });
        if (w.end === 'Empty file') {
          check(!!ref && near(r.end.size, ref.size) && r.end.weight === ref.weight && r.end.color === ref.color && r.end.figures === ref.figures && near(r.end.right, ref.right),
            `${what}: "Empty file" is drawn as "${READS[lines].end}" is, at the same size, weight, figures and ink, its end where that one's is`, { end: r.end, ref });
        }
      });

      const opts = { features: ['claude-read-empty'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name}. In the log, eleven rows "Read <file> notes". The first two, "Read empty.txt notes", say "Empty file" at their right end in small ${INK[tag]} words; the third has " (from line 5)" after "empty.txt" and nothing at its right; the fourth " (lines 5-7)" and nothing at its right; the fifth " (from line 3)" and "Empty file" at its right; the sixth "Empty file" at its right; newline.txt, blank3.txt and space.txt nothing; short.txt " (from line 10)" and nothing; the last, short.txt, "lines 1-2" at its right, its right end where the "Empty file" words end, in the same small words. Then the reply "${DONE}". Not: "Empty file" on a row with " (lines 5-7)", nor on the rows of newline.txt, blank3.txt or space.txt, nor "Empty file" larger or darker than "lines 1-2".` };
      if (tag === 'dark') await shot('claude-read-empty-01-dark', opts);
      else if (tag === 'light') await shot('claude-read-empty-02-light', opts);
      else if (tag === 'high-contrast') await shot('claude-read-empty-03-high-contrast', opts);
      else await shot('claude-read-empty-04-high-contrast-light', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run };
