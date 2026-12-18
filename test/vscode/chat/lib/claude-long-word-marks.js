// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The characters a Claude Code page's call row marks on a long line it cuts short, as the Claude Code panel's new look
 * marks them, for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-long-word-marks.js;
 * chat/media/claude-card-diff.js changedIn, claude-line-cut.js cutTo): an Edit adds a comment of 240 letters to the end
 * of a 60-character line. On a page about 262 pixels wide the row shows only the start of the comment, and that part
 * ("# " and the letters) is marked as added; on one about 541 pixels wide it shows more of the comment, the two lines
 * as shown are no longer alike enough, and nothing is marked. The step runs in Dark 2026 and puts the layout and the
 * tab back.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { MARKS, BEFORE, DONE } = require('../helper/stand-in-turns/claude-long-word-marks');
const { widthTo } = require('./editor-room');

const NARROW = 262;
const WIDE = 541;

/* In the page, for the call row of file `file`: the text drawn on its added line (without the words a cut adds), the
   words after that text, and the characters marked in it. */
function readLine(file) {
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const tool = [...document.querySelectorAll('#log .tool')].find((t) => shown(t.querySelector('.tool-diff.cc-row')) && (t.querySelector('.tool-head') || t).textContent.includes(file));
  if (!tool) return null;
  tool.scrollIntoView({ block: 'center' });
  const row = tool.querySelector('.tool-diff.cc-row .diff-row.d-add');
  const text = row && row.querySelector(':scope > .diff-text');
  if (!text) return null;
  return {
    text: [...text.childNodes].filter((n) => !(n.nodeType === 1 && n.classList.contains('diff-cut'))).map((n) => n.textContent).join(''),
    end: (text.querySelector(':scope > .diff-cut-end') || {}).textContent || '',
    marked: [...text.querySelectorAll('.cc-word')].map((w) => w.textContent).join(''),
  };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  fs.mkdirSync(path.dirname(path.join(folder, MARKS.file)), { recursive: true });
  fs.writeFileSync(path.join(folder, MARKS.file), BEFORE);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme('Dark 2026');
  const c = await common.open(t, 'long-word-marks');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    const sizeTo = async (px) => {
      const sized = await widthTo(t, () => (c.f && !c.f.isDetached() ? c.f : c.again(5000)), px, { most: 0.8 });
      await c.again(5000);
      return sized;
    };
    const file = path.basename(MARKS.file);
    const lineAt = async (want) => (await until(async () => { const v = await c.f.evaluate(readLine, file); return v && want(v) ? v : null; }, 20000, 200)) || c.f.evaluate(readLine, file);

    let got = await sizeTo(NARROW);
    check(Math.abs(got.width - NARROW) <= 2, `the chat's page is about ${NARROW} pixels wide`, got);
    await c.send('[turn:claude-long-word-marks] Add the note.');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn ends with its reply', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the row with the long line');

    // LW1. Narrow: little of the comment shown, and that marked.
    const narrow = await lineAt((v) => !!v.end && v.marked.length > 0);
    const shownComment = narrow ? narrow.text.slice(MARKS.old.length) : '';
    check(!!narrow && MARKS.new.startsWith(narrow.text) && narrow.text.length < MARKS.new.length && /^… [\d,]+ more characters, with changes$/.test(narrow.end),
      `${NARROW}px: the added line is cut short at its end, "… N more characters, with changes" after it`, narrow);
    check(!!narrow && shownComment.length > 4 && narrow.marked === shownComment,
      `${NARROW}px: the part of the new comment it shows, "  # " and the letters, is marked as added, and nothing else`, narrow && { marked: narrow.marked, comment: shownComment });
    await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
    await shot('claude-long-word-marks-01-narrow-dark', { features: ['claude-long-word-marks'], part: common.EDITOR,
      expect: `A Claude Code conversation in a dark theme, its page about ${NARROW} pixels wide. The row "Edit total.py": a red removed line "TOTAL = sum(item.price * item.count for item in basket_list)", a green added line that starts the same and goes on "# aaaa…" over a row or two, then "… N more characters, with changes" in grey. The "# aaaa…" part sits on a brighter green ground than the rest of the line, its letters white rather than the grey of a comment. Not: the letters grey on the line's own green.` });

    // LW2. Wide: more of the comment shown, the lines no longer alike enough, nothing marked.
    got = await sizeTo(WIDE);
    check(Math.abs(got.width - WIDE) <= 2, `the chat's page is about ${WIDE} pixels wide`, got);
    const wide = await lineAt((v) => v.text.length > (narrow ? narrow.text.length : 0));
    check(!!wide && MARKS.new.startsWith(wide.text) && wide.text.length > (narrow ? narrow.text.length : Infinity) && wide.marked === '',
      `${WIDE}px: the row shows more of the comment, and marks nothing in the line`, wide);
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readLine };
