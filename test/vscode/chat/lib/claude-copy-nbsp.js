// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a copy of words holding no-break spaces takes on a Claude Code page, for test/vscode/chat/run.js on the stand-in
 * claude program (helper/stand-in-turns/claude-copy-nbsp.js): the Claude Code panel copies each no-break space as a
 * plain space, and so does the page, which leaves the copy to the browser's own: a selection of a reply's paragraph, of
 * its block of code, of the added line of an Edit's row and of the whole box of that row each copies its words with
 * plain spaces where the page shows no-break spaces, none left. The clipboard is put back.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { NBSP } = require('../helper/stand-in-turns/claude-copy-nbsp');
const { asCopied } = require('./windows-text');

const NB = '\u00a0';
const NOTHING = 'nothing copied yet';
const plain = (s) => s.split(NB).join(' ');

/* In the page: selects `which` of the reply ('words', its paragraph; 'code', its block of code) or of the Edit's row
   ('line', the text of its added line; 'box', its box whole); the text selected, or null when it does not show. */
function selectPart({ which, words, code, line }) {
  const shown = (d) => !!d && !d.hidden && d.getClientRects().length > 0;
  const box = [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => shown(d) && d.textContent.includes(line));
  const target = which === 'words' ? [...document.querySelectorAll('#log .md p')].filter((p) => p.textContent === words).pop()
    : which === 'code' ? [...document.querySelectorAll('#log .md pre code')].filter((c) => c.textContent.includes(code)).pop()
      : which === 'line' ? (box ? [...box.querySelectorAll(':scope > .diff-rows > .diff-row.d-add > .diff-text')].find((t) => t.textContent === line) : null)
        : box;
  if (!shown(target)) return null;
  target.scrollIntoView({ block: 'nearest' });
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  const r = document.createRange();
  if (which === 'box') r.selectNode(target); else r.selectNodeContents(target);
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(r);
  return s.toString();
}

/* t: { page, call, check, shot, until, folder } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  fs.mkdirSync(path.join(folder, path.dirname(NBSP.file)), { recursive: true });
  fs.writeFileSync(path.join(folder, NBSP.file), NBSP.before);
  const clipWas = await call('return await vscode.env.clipboard.readText();').catch(() => '');
  const c = await common.open(t, 'copy-nbsp');
  if (!c) return;
  const key = process.platform === 'darwin' ? 'Meta+C' : 'Control+C';
  try {
    await c.send('[turn:claude-copy-nbsp] Change the gap and say it.');
    const s = await c.ended(plain(NBSP.words), 60000);
    check(!!s, 'the turn ends with its reply', s && s.log.slice(-400));
    if (s) {
      await shot('claude-copy-nbsp-01-reply', { features: ['claude-copy-nbsp'], part: common.EDITOR, settle: 0,
        expect: 'A Claude Code chat tab: an Edit row of nbsp/gap.js whose added line reads "const gap = 2;", then the reply "Keep these words together." and a block of code "const width = 80;", their words spaced as plain words are, with no gap wider than a space.' });
    }
    /* What the clipboard holds once `which` is selected and Ctrl+C (Cmd+C) pressed, its line ends as the page wrote
       them; the clipboard set to NOTHING first and read back until it holds it, so that an earlier copy is not taken for
       this one. */
    const copy = async (which) => {
      const clear = async () => (await call('return await vscode.env.clipboard.readText();')) === NOTHING
        || call('await vscode.env.clipboard.writeText(arg); return null;', NOTHING);
      if (!(await until(clear, 10000, 100))) return { selected: null, got: null };
      await c.f.locator('#log .md p').last().click().catch(() => {});
      const selected = await c.f.evaluate(selectPart, { which, words: NBSP.words, code: NBSP.code, line: NBSP.new });
      if (selected == null) return { selected, got: null };
      await page.keyboard.press(key);
      const got = await until(async () => { const v = await call('return await vscode.env.clipboard.readText();'); return v !== NOTHING ? v : null; }, 10000, 100);
      return { selected, got: asCopied(got) };
    };
    for (const [which, words, what] of [['words', NBSP.words, "a reply's paragraph"], ['code', NBSP.code, "a reply's block of code"],
      ['line', NBSP.new, "the added line of an Edit's row"], ['box', NBSP.new, "an Edit's row, its box whole"]]) {
      const { selected, got } = await copy(which);
      check(typeof selected === 'string' && selected.includes(words),
        `${what} shows the no-break spaces the model wrote, the selection holding them`, selected && JSON.stringify(selected));
      check(typeof got === 'string' && !got.includes(NB) && got.includes(plain(words)),
        `a copy of ${what} takes each no-break space as a plain space, as the Claude Code panel copies it`, got && JSON.stringify(got));
    }
    const st = await c.state().catch(() => null);
    common.drewCleanly(check, st, 'the reply with no-break spaces');
  } finally {
    await c.close();
    await call('await vscode.env.clipboard.writeText(arg); return true;', clipWas || '').catch(() => {});
  }
}

module.exports = { run };
