// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows of a Claude Code page's searches, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t3-replies-common.js, helper/stand-in-turns/claude-search-row.js), as the Claude Code panel's new look draws a
 * Grep's and a Glob's (chat/media/claude-search-row.js, claude-row-look.css), in a dark, a light and a high contrast
 * theme: each row names its tool (data-tool); its words are the pattern, then, where the call names a folder, "in" and
 * the folder; the pattern in a part of its own in weight 500, the editor's monospaced font (--mono) at 0.9 of the
 * words' size and the text's colour (--cc-primary), the folder's words in weight 400 and the quiet ink (--cc-quiet), as
 * the theme resolves them; no folder drawn as a file's. A Read's file name before them stays in weight 500 with no part
 * of its own. The theme is put back as it was, and the tab and the channel setting.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { SEARCH } = require('../helper/stand-in-turns/claude-search-row');

const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'high-contrast']]);
/* How far two sizes may be apart and still be the same size. */
const NEAR = 0.5;

/* The page's call rows: each one's tool, name and words, the pattern's part and the words' weight, colour, size and
   font, and the colours and font the page's variables resolve to in this theme. */
function readRows() {
  const log = document.getElementById('log');
  const probe = (prop, expr) => { const s = document.createElement('span'); s.style[prop] = expr; log.append(s); const v = getComputedStyle(s)[prop]; s.remove(); return v; };
  const look = (e) => { const s = getComputedStyle(e); return { weight: s.fontWeight, colour: s.color, size: parseFloat(s.fontSize), family: s.fontFamily }; };
  const rows = [...document.querySelectorAll('#log .tool.tl')].map((row) => {
    const head = row.querySelector(':scope > .tool-head');
    const summary = head.querySelector('.tool-summary');
    const pattern = summary.querySelector(':scope > .tool-pattern');
    return { tool: row.dataset.tool || '', name: head.querySelector('.tool-name').textContent, words: summary.textContent, rest: look(summary),
      pattern: pattern ? { text: pattern.textContent, first: summary.firstChild === pattern, ...look(pattern),
        quotes: [getComputedStyle(pattern, '::before').content, getComputedStyle(pattern, '::after').content] } : null,
      inFolder: (() => { const f = summary.querySelector(':scope > .tool-folder'); return f ? { text: f.textContent, marks: [getComputedStyle(f, '::before').content, getComputedStyle(f, '::after').content] } : null; })(),
      folder: !!head.querySelector(':scope > .tool-dir:not([hidden])') };
  });
  const theme = document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark';
  return { theme, rows, quiet: probe('color', 'var(--cc-quiet)'), primary: probe('color', 'var(--cc-primary)'), mono: probe('fontFamily', 'var(--mono)') };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  const file = path.join(folder, SEARCH.read.file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, SEARCH.read.text);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'search-row');
  if (!c) return;
  try {
    await c.send('[turn:claude-search-row] Find the totals and the tests.');
    const ended = await c.ended(SEARCH.done);
    check(!!ended, 'the turn of a Read, two Greps and two Globs ends with its reply', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the search rows');
    const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;
    for (const [name, tag] of THEMES) {
      await theme(name);
      await c.again();
      const got = await until(async () => { const v = await c.f.evaluate(readRows); return v.theme === tag && v.rows.length >= 1 + SEARCH.calls.length ? v : null; }, 20000, 300)
        || await c.f.evaluate(readRows);
      check(got.theme === tag, `${tag}: the page is in the ${tag} theme`, got.theme);
      const read = got.rows.find((r) => r.tool === 'Read');
      check(!!read && read.name === 'Read' && !read.pattern && read.rest.weight === '500', `${tag}: the Read's file name is in weight 500, with no part of its own`, read);
      SEARCH.calls.forEach((want, i) => {
        const r = got.rows.filter((x) => x.tool === 'Grep' || x.tool === 'Glob')[i];
        const what = `${tag}: the ${want.tool} of "${want.pattern}"${want.folder ? ` in ${want.folder}` : ''}`;
        check(!!r && r.tool === want.tool && r.name === want.tool && r.words === want.words && !r.folder, `${what} names its tool and says "${want.words}", no folder drawn as a file's`, r);
        check(!!r && !!r.pattern && r.pattern.first && r.pattern.text === want.pattern, `${what}: its pattern is a part of its own at the start of its words`, r && r.pattern);
        check(!!r && !!r.pattern && r.pattern.weight === '500' && r.pattern.family === got.mono && near(r.pattern.size, r.rest.size * 0.9) && r.pattern.colour === got.primary,
          `${what}: the pattern in weight 500, the editor's monospaced font at 0.9 of the words' size and the text's colour`, r && { pattern: r.pattern, rest: r.rest, mono: got.mono, primary: got.primary });
        check(!!r && r.rest.weight === '400' && r.rest.colour === got.quiet, `${what}: the words after it in weight 400 and the quiet ink`, r && { rest: r.rest, quiet: got.quiet });
        check(!!r && !!r.pattern && r.pattern.quotes.join() === '"\\"","\\""', `${what}: the pattern drawn in quotes`, r && r.pattern && r.pattern.quotes);
        check(!!r && (want.folder ? !!r.inFolder && r.inFolder.text === `in ${want.folder}` && r.inFolder.marks.join() === '"(",")"' : !r.inFolder),
          `${what}: ${want.folder ? 'the folder\'s words drawn in brackets' : 'no folder\'s words'}`, r && r.inFolder);
      });
      const expect = `A Claude Code conversation in a ${tag === 'high-contrast' ? 'high contrast' : tag} theme. In the log: "Read report.py" with report.py in the link colour, then four rows: 'Grep "def total" (in expenses)', 'Grep "import json"', 'Glob "**/*.py" (in tests)' and 'Glob "*.toml"'. In each the pattern in quotes ("def total", "import json", "**/*.py", "*.toml") is in a monospaced font, slightly smaller and heavier than the words around it and in the text's colour; "(in expenses)" and "(in tests)" are in the same quieter colour as the tool's name and not bold. Not: a pattern in the same font as "in expenses", "in expenses" as bright or as heavy as the pattern, or a folder in small grey words at the end of a search's row. Then the reply "${SEARCH.done}".`;
      const opts = { features: ['claude-search-row'], part: common.EDITOR, expect };
      if (tag === 'dark') await shot('claude-search-row-01-dark', opts);
      else if (tag === 'light') await shot('claude-search-row-02-light', opts);
      else await shot('claude-search-row-03-high-contrast', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRows };
