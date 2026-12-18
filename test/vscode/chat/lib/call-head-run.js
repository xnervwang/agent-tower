// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The head of a call's row on a Claude Code page, which the Claude Code panel's new look writes as one run of text
 * (media/tool-file-row.css), for test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js), in
 * an editor tab in Dark 2026. Rows like the ones chat.js builds are put in the log, each held to a narrow width, and read:
 *   HR1  a Grep row 200px wide: its pattern and folder wrap from the tool's name, nothing of them cut, over the row's
 *        whole width; the count beside them or on a line of its own under them, covering none of their words
 *   HR2  a Read row with a range 150px wide: the range wraps between its words
 *   HR3  an Edit row with a long file name and a Declined state 180px wide: the file's name whole and over at least
 *        three quarters of the row's width, Declined covering none of its words
 *   HR4  a row wide enough for its words: all on one line with the state after them, the words 3 to 12px after the
 *        tool's name and within 1.5px of the gap between "Read" and a Read row's file name (each gap read from the
 *        drawn letters, not from the boxes, which a row may end or start with a space of their own)
 *   HR5  an MCP call's row the user declined, 210px wide as on a page 262 pixels wide: "Rates MCP · lookup rate" and
 *        what it works on written from the row's left over at least three quarters of its width, nothing cut;
 *        Declined and Request on one line, neither Declined's pill nor Request's words covering any of the row's
 *        words or each other
 * Lengths within half a pixel. The rows are taken out again and the theme put back as it was.
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');

/* Runs in the page; puts the rows in at the log's end and reads them. */
function readRuns() {
  const log = document.getElementById('log');
  const status = document.getElementById('status');
  const mk = (html, width) => { const t = document.createElement('template'); t.innerHTML = html.trim(); const e = t.content.firstElementChild; e.classList.add('hr-probe'); if (width) e.style.width = `${width}px`; log.insertBefore(e, status); return e; };
  const head = (tool, words, state, extra = '') => `<div class="tool tl" data-tool="${tool}"><div class="tool-head" role="button" tabindex="0"><span class="tool-lead"><span class="tool-name">${tool}</span><span class="tool-summary">${words}</span>${extra}</span><span class="tool-dir" hidden></span><span class="tool-state">${state}</span><span class="chev"></span></div></div>`;
  const rects = (e) => [...e.getClientRects()].filter((r) => r.width > 0);
  const lines = (e) => { const tops = new Set(); for (const r of rects(e)) tops.add(Math.round(r.top)); return tops.size; };
  /* The boxes of the letters on the first line of `e`, leaving out any text its ::before or ::after adds. */
  const ink = (e) => { const g = document.createRange(); g.selectNodeContents(e); const all = [...g.getClientRects()].filter((r) => r.width > 0); return all.filter((r) => all.length && Math.abs(r.top - all[0].top) < 2); };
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
    const nameInk = ink(name), wordsInk = ink(words);
    const gap = nameInk.length && wordsInk.length ? Math.min(...wordsInk.map((r) => r.left)) - Math.max(...nameInk.map((r) => r.right)) : null;
    return { head: h.getBoundingClientRect().left, gap, nameLeft: nr.left, nameRight: nr.right, nameTop: nr.top, stateTop: sr.top, stateLeft: sr.left,
      wordsLeft: wr.length ? wr[0].left : null, lastLeft: wr.length ? wr[wr.length - 1].left : null, wordsRight: wr.length ? Math.max(...wr.map((r) => r.right)) : null,
      lines: lines(words), leadRight: lead.getBoundingClientRect().right, leadDisplay: getComputedStyle(lead).display,
      cut: cs.textOverflow !== 'clip' || cs.whiteSpace !== 'normal', rangeLines: range ? lines(range) : 0, rangeSpace: range ? getComputedStyle(range).whiteSpace : '',
      text: words.textContent };
  };
  /* Whether boxes `a` and `b` overlap by more than half a pixel. */
  const over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
  const wordsOf = (row) => [...row.querySelectorAll('.tool-lead > *')].flatMap((e) => rects(e).map((r) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom })));
  const covers = (row, part) => { const p = row.querySelector(part); return !!p && rects(p).length > 0 && wordsOf(row).some((w) => over(w, box(p))); };
  const grep = mk(head('Grep', '<span class="tool-pattern">expense_total_for_the_month</span> <span class="tool-folder">expenses</span>', '3 files'), 200);
  const readRow = mk(head('Read', 'report.py', '', '<span class="tool-range"> (from line 20)</span>'), 150);
  const edit = mk(head('Edit', 'a_rather_long_name_for_the_file_it_changes.ts', 'Declined'), 180);
  const wide = mk(head('Glob', '<span class="tool-pattern">*.ts</span>', '2 files'), 600);
  const mcp = mk('<div class="tool tl open mcp-row mcp-call state-declined" data-tool="mcp__rates__lookup_rate"><div class="tool-head" role="button" tabindex="0"><span class="tool-lead"><span class="tool-name">Rates MCP</span><span class="tool-summary">lookup rate</span> <span class="tool-about">groceries</span></span><span class="tool-dir" hidden></span><span class="tool-state declined">Declined</span><span class="tool-request" role="button"><span class="tool-request-words">Request</span></span><span class="chev"></span></div></div>', 210);
  const both = (row) => ({ ...read(row), headWidth: row.querySelector('.tool-head').getBoundingClientRect().width, leadWidth: row.querySelector('.tool-lead').getBoundingClientRect().width,
    leadLeft: row.querySelector('.tool-lead').getBoundingClientRect().left, requestShown: (() => { const q = row.querySelector('.tool-request'); return !!q && rects(q).length > 0; })(),
    stateOver: covers(row, '.tool-state'), requestOver: covers(row, '.tool-request-words') });
  const m = both(mcp);
  const st = box(mcp.querySelector('.tool-state')), rq = box(mcp.querySelector('.tool-request'));
  m.partsMeet = over(st, rq);
  m.partsLevel = Math.abs((st.top + st.bottom) / 2 - (rq.top + rq.bottom) / 2);
  m.aboutCut = getComputedStyle(mcp.querySelector('.tool-about')).textOverflow !== 'clip';
  return { grep: both(grep), read: read(readRow), edit: both(edit), wide: read(wide), mcp: m };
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
    check(r.grep.leadDisplay === 'flow-root' && r.grep.lines >= 2 && near(r.grep.lastLeft, r.grep.nameLeft) && !r.grep.cut && !r.grep.stateOver,
      "a Grep row 200px wide: its words wrap onto a line that starts under the tool's name, nothing cut, the count covering none of them", r.grep);
    check(r.grep.leadWidth >= r.grep.headWidth * 0.75 || r.grep.lines === 1, "and unless they fit on one line they span at least three quarters of the row's width", r.grep);
    // HR2.
    check(r.read.rangeSpace === 'pre-wrap' && r.read.rangeLines >= 2, "a Read's range wraps between its words on a row 150px wide", r.read);
    // HR3.
    check(!r.edit.cut && !r.edit.stateOver && (r.edit.leadWidth >= r.edit.headWidth * 0.75 || r.edit.lines === 1),
      "an Edit's long file name whole and, unless it fits on one line, at least three quarters of the row wide, Declined covering none of it", r.edit);
    // HR4.
    check(r.wide.lines === 1 && r.wide.stateLeft >= r.wide.leadRight + 5.5 && near(r.wide.stateTop, r.wide.nameTop, 2)
      && r.wide.gap >= 3 && r.wide.gap <= 12 && near(r.wide.gap, r.read.gap, 1.5),
      "a row wide enough: one line with the state after the words, the words 3 to 12px after the tool's name and within 1.5px of the gap between \"Read\" and a Read row's file name",
      { wide: r.wide, readGap: r.read.gap });
    // HR5.
    check(!r.mcp.cut && !r.mcp.aboutCut && near(r.mcp.leadLeft, r.grep.leadLeft, 0.5) && r.mcp.leadWidth >= r.mcp.headWidth * 0.75,
      "a declined MCP call's row 210px wide: its words start at the row's left and span at least three quarters of it, nothing cut", r.mcp);
    check(r.mcp.requestShown && !r.mcp.stateOver && !r.mcp.requestOver && !r.mcp.partsMeet && r.mcp.partsLevel <= 2, 'Declined and Request on one line, covering none of the words or each other', r.mcp);
    await shot('call-head-run-01-dark', { features: ['call-head-run'], part: common.EDITOR,
      expect: 'A Claude Code chat tab in Dark 2026 after one reply, with five call rows at the end of the log, all but the Glob row narrow: "Grep expense_total_for_the_month expenses" wrapped onto a second line that starts under "Grep", with "3 files" beside it or under it; "Read report.py (from line 20)" with the range wrapped between its words; "Edit" with its long file name in full and "Declined" beside it or under it; "Glob *.ts" on one line with "2 files" at its right; "Rates MCP · lookup rate groceries" across the row with "Declined" and "Request" next to each other, beside it or on the line under it. Not: any of the words cut short with "…", words squeezed into a narrow column of one or two words a line, or a pill drawn over words.' });
  } finally {
    await c.f.evaluate(clearRuns).catch(() => {});
    await c.close();
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readRuns };
