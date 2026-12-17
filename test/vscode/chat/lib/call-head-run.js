// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The head of a call's row on a Claude Code page as one run of text, as the Claude Code panel's new look writes it
 * (media/tool-file-row.css), for test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js), in
 * an editor tab in Dark 2026. Rows built as chat.js builds them go in the log, each held to a narrow width, and read:
 *   HR1  a Grep row 200px wide: its pattern and folder wrap onto a second line that starts under the tool's name, the
 *        count stays at the end of the first line, nothing of the words is cut
 *   HR2  a Read row with a range 150px wide: the range wraps between its words
 *   HR3  an Edit row with a long file name and a Declined state 180px wide: the file's name whole on two lines or more,
 *        the state on the first line
 *   HR4  a row wide enough for its words: one line, the state after them on it, the words 3px after the name's box,
 *        which ends with its space
 * Lengths within half a pixel. The rows are taken out again and the theme put back as it was.
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');

/* In the page: the rows put in at the log's end, read. */
function readRuns() {
  const log = document.getElementById('log');
  const status = document.getElementById('status');
  const mk = (html, width) => { const t = document.createElement('template'); t.innerHTML = html.trim(); const e = t.content.firstElementChild; e.classList.add('hr-probe'); if (width) e.style.width = `${width}px`; log.insertBefore(e, status); return e; };
  const head = (tool, words, state, extra = '') => `<div class="tool tl" data-tool="${tool}"><div class="tool-head" role="button" tabindex="0"><span class="tool-lead"><span class="tool-name">${tool}</span><span class="tool-summary">${words}</span>${extra}</span><span class="tool-dir" hidden></span><span class="tool-state">${state}</span><span class="chev"></span></div></div>`;
  const rects = (e) => [...e.getClientRects()].filter((r) => r.width > 0);
  const lines = (e) => { const tops = new Set(); for (const r of rects(e)) tops.add(Math.round(r.top)); return tops.size; };
  const read = (row) => {
    const h = row.querySelector('.tool-head');
    const lead = h.querySelector('.tool-lead');
    const name = h.querySelector('.tool-name');
    const words = h.querySelector('.tool-summary');
    const state = h.querySelector('.tool-state');
    const range = h.querySelector('.tool-range');
    const nr = name.getBoundingClientRect();
    const wr = rects(words);
    const sr = state.getBoundingClientRect();
    const cs = getComputedStyle(words);
    return { head: h.getBoundingClientRect().left, nameLeft: nr.left, nameRight: nr.right, nameTop: nr.top, stateTop: sr.top, stateLeft: sr.left,
      wordsLeft: wr.length ? wr[0].left : null, lastLeft: wr.length ? wr[wr.length - 1].left : null, wordsRight: wr.length ? Math.max(...wr.map((r) => r.right)) : null,
      lines: lines(words), leadRight: lead.getBoundingClientRect().right, leadDisplay: getComputedStyle(lead).display,
      cut: cs.textOverflow !== 'clip' || cs.whiteSpace !== 'normal', rangeLines: range ? lines(range) : 0, rangeSpace: range ? getComputedStyle(range).whiteSpace : '',
      text: words.textContent };
  };
  const grep = mk(head('Grep', '<span class="tool-pattern">expense_total_for_the_month</span> <span class="tool-folder">expenses</span>', '3 files'), 200);
  const readRow = mk(head('Read', 'report.py', '', '<span class="tool-range"> (from line 20)</span>'), 150);
  const edit = mk(head('Edit', 'a_rather_long_name_for_the_file_it_changes.ts', 'Declined'), 180);
  const wide = mk(head('Glob', '<span class="tool-pattern">*.ts</span>', '2 files'), 600);
  return { grep: read(grep), read: read(readRow), edit: read(edit), wide: read(wide) };
}

function clearRuns() {
  for (const e of document.querySelectorAll('#log > .hr-probe')) e.remove();
  return true;
}

const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme('Dark 2026');
  const c = await common.open(t, 'call-head-run');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    await c.send('Reply with the single word READY');
    check(!!(await c.ended('READY')), 'the stand-in answers a first message', await c.state().catch(() => null));
    await pointerAway(page, c.f, until);
    const r = await c.f.evaluate(readRuns).catch((e) => ({ error: String(e) }));
    if (!check(!!r && !r.error, 'the rows go in', r)) return;
    // HR1.
    check(r.grep.leadDisplay === 'flow-root' && r.grep.lines >= 2 && near(r.grep.lastLeft, r.grep.nameLeft) && !r.grep.cut,
      "a Grep row 200px wide: its words wrap onto a line that starts under the tool's name, nothing cut", r.grep);
    check(near(r.grep.stateTop, r.grep.nameTop, 2) && r.grep.stateLeft >= r.grep.leadRight - 0.5, 'its count at the end of the first line', r.grep);
    // HR2.
    check(r.read.rangeSpace === 'pre-wrap' && r.read.rangeLines >= 2, "a Read's range wraps between its words on a row 150px wide", r.read);
    // HR3.
    check(r.edit.lines >= 2 && !r.edit.cut && near(r.edit.stateTop, r.edit.nameTop, 2), "an Edit's long file name whole on two lines or more, Declined on the first line", r.edit);
    // HR4.
    check(r.wide.lines === 1 && r.wide.stateLeft >= r.wide.leadRight + 5.5 && near(r.wide.stateTop, r.wide.nameTop, 2) && near(r.wide.wordsLeft - r.wide.nameRight, 3),
      "a row wide enough: one line, the state after the words on it, the words 3px after the name's box, which ends with its space", r.wide);
    await shot('call-head-run-01-dark', { features: ['call-head-run'], part: common.EDITOR,
      expect: 'A Claude Code chat tab in Dark 2026 after one reply, with four narrow call rows at the end of the log: "Grep expense_total_for_the_month expenses" wrapped onto a second line that starts under "Grep", with "3 files" at the end of the first line; "Read report.py (from line 20)" with the range wrapped between its words; "Edit" with a long file name written whole over two lines and "Declined" at the end of the first; "Glob *.ts" on one line with "2 files" at its right. Not: any of the words cut short with "…".' });
  } finally {
    await c.f.evaluate(clearRuns).catch(() => {});
    await c.close();
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readRuns };
