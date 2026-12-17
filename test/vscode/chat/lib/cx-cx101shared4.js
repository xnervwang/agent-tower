// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Codex page a shell call's row carries the marks a Claude Code page draws on it. The step, run by
 * test/vscode/chat/run.js on the fake backend, opens a new Codex conversation in a tab on the stand-in app-server
 * (lib/cx-timeline-rows.js) and posts a made-up turn to its page the way the extension posts one.
 *
 *   cx-cx101shared4  a failed command's exit code at the right of its row as the panel's failure pill, on a fill, its
 *                    words whole, on the line of the command's first line and clear of the command; a command of one
 *                    line that wraps marks the rows after its first with an arrow; a character that turns the text's
 *                    direction in a command is in a thin box that shows
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const cx = require('./cx-timeline-rows');

const EDITOR = '#workbench\\.parts\\.editor';

/* Finds the shell call row whose command contains `words`, and reads its exit code's look, the marks on its input
   rows and the boxes round the unusual characters in its command. */
function readShellMarks(words) {
  const t = [...document.querySelectorAll('#log .tool.cc-shell')].find((n) => (n.querySelector('.tool-in pre') || {}).textContent && n.querySelector('.tool-in pre').textContent.includes(words));
  if (!t) return null;
  const exit = t.querySelector(':scope > .tool-head > .exit-code');
  const es = exit && !exit.hidden ? getComputedStyle(exit) : null;
  const summary = t.querySelector(':scope > .tool-head > .tool-summary');
  /* The bottom of the first line of `n`'s words, where the letters of a line sit. */
  const firstBottom = (n) => { if (!n) return null; const r = document.createRange(); r.selectNodeContents(n); const g = [...r.getClientRects()].filter((x) => x.width > 0); return g.length ? g[0].bottom : null; };
  const inRow = t.querySelector('.tool-in');
  const pre = inRow ? inRow.querySelector('pre') : null;
  const after = pre ? getComputedStyle(pre, '::after') : null;
  const odd = [...t.querySelectorAll('.tool-in pre [data-odd]')].map((o) => { const s = getComputedStyle(o); return { text: o.textContent, outline: s.outlineWidth, style: s.outlineStyle, color: s.outlineColor }; });
  return {
    exit: es ? { text: exit.textContent, bg: es.backgroundColor, height: exit.getBoundingClientRect().height, cut: exit.scrollWidth > exit.clientWidth + 1,
      left: exit.getBoundingClientRect().left, bottom: firstBottom(exit), summaryBottom: firstBottom(summary), summaryRight: summary ? summary.getBoundingClientRect().right : null } : null,
    oneLine: !!inRow && inRow.classList.contains('one-line'),
    arrow: after ? { content: after.content, position: after.position, bg: after.backgroundColor } : null,
    odd,
  };
}

/* t: { page, call, check, shot, until, sleep } */
async function run(t) {
  const { call, check, shot, until } = t;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-101shared4-'));
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  try {
    const opened = await cx.codexPage(t, {}, 'Shared parts stand-in, command marks');
    if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const chat = opened.chat;
    const post = (v) => chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
    const folder = (await call('const f = vscode.workspace.workspaceFolders; return f && f[0] ? f[0].uri.fsPath : "";')) || dir;
    const now = Date.now();
    const at = (s) => now - 120000 + s * 1000;
    const failed = 'ls missing-report-folder';
    const long = 'grep -rn "the October totals and the November totals of every region" ' + Array.from({ length: 12 }, (_, i) => `reports/region-${i + 1}.csv`).join(' ');
    const odd = 'echo "abc\u202edef"';
    const shell = (id, command) => ({ id, name: 'shell', input: { command: `/bin/bash -lc '${command.replace(/'/g, "'\\''")}'`, cwd: folder, commandActions: [{ type: 'unknown', command }] } });
    const calls = [shell('sh4a', failed), shell('sh4b', long), shell('sh4c', odd)];
    await post(cx.viewOf([
      { type: 'userMessage', text: 'Look for the reports.', at: at(1) }, { type: 'turnStart', turnId: 'w1', at: at(1) },
      { type: 'toolCall', id: calls[0].id, name: calls[0].name, input: calls[0].input, at: at(2) },
      { type: 'toolResult', id: calls[0].id, content: "ls: cannot access 'missing-report-folder': No such file or directory\nExit code: 2", isError: true, at: at(3) },
      { type: 'toolCall', id: calls[1].id, name: calls[1].name, input: calls[1].input, at: at(4) },
      { type: 'toolResult', id: calls[1].id, content: 'reports/region-3.csv:4:the October totals and the November totals of every region\n', isError: false, at: at(5) },
      { type: 'toolCall', id: calls[2].id, name: calls[2].name, input: calls[2].input, at: at(6) },
      { type: 'toolResult', id: calls[2].id, content: 'abcfed\n', isError: false, at: at(7) },
      { type: 'text', delta: 'The report is in region 3.', at: at(8) }, { type: 'turnEnd', turnId: 'w1', reason: 'endTurn', at: at(9) },
    ], now));
    /* Each row's box opened, so that its command shows. */
    await chat.evaluate(() => { for (const h of document.querySelectorAll('#log .tool.cc-shell > .tool-head')) if (h.getAttribute('aria-expanded') !== 'true') h.click(); });

    const f = await until(async () => { const s = await chat.evaluate(readShellMarks, 'missing-report-folder'); return s && s.exit ? s : null; }, 8000) || await chat.evaluate(readShellMarks, 'missing-report-folder');
    /* Fails for a pill cut short, one dropped off the command's first line, or one drawn over the command's words. */
    check(!!f && !!f.exit && /Exit code 2/.test(f.exit.text) && f.exit.bg !== 'rgba(0, 0, 0, 0)' && !f.exit.cut
      && f.exit.bottom !== null && f.exit.summaryBottom !== null && Math.abs(f.exit.bottom - f.exit.summaryBottom) <= 1 && f.exit.summaryRight !== null && f.exit.summaryRight <= f.exit.left + 0.5,
      'a failed command\'s exit code is the panel\'s failure pill on a fill, its words whole, on the line of the command\'s first line and clear of the command', f && f.exit);
    const w = await chat.evaluate(readShellMarks, 'October totals');
    check(!!w && w.oneLine && !!w.arrow && w.arrow.position === 'absolute' && w.arrow.bg !== 'rgba(0, 0, 0, 0)',
      'a one-line command that wraps marks each row after the first with an arrow, as on a Claude Code page', w);
    const o = await chat.evaluate(readShellMarks, 'abc');
    /* Fails for a box that does not show, and for one so heavy that it crowds the letters beside it (over 2px). */
    check(!!o && o.odd.length >= 1 && o.odd.every((x) => parseFloat(x.outline) > 0 && parseFloat(x.outline) <= 2 && x.style !== 'none' && x.color !== 'rgba(0, 0, 0, 0)'),
      'a character that turns the text\'s direction in a command is in a thin box that shows, not one heavy enough to crowd the letters beside it', o && o.odd);
    console.log(`  note  Codex shell marks ${JSON.stringify({ failed: f && f.exit, wrapped: w && { oneLine: w.oneLine, arrow: w.arrow }, odd: o && o.odd })}`);
    await chat.evaluate(() => { const r = document.querySelector('#log .tool.cc-shell'); if (r) r.scrollIntoView({ block: 'start' }); });
    await cx.pointerAway(chat);
    await shot('cxs4-1-shell-marks', { features: ['codex shell call marks'], part: EDITOR,
      expect: 'A Codex conversation in a tab: a row "Shell ls missing-report-folder" with a red round "Exit code 2" pill at its right; a row whose long grep command wraps, the rows after its first starting with a small arrow; a row "echo \\"abc\\u202Edef\\"" whose escape is in a thin box; then the reply "The report is in region 3."' });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await cx.dropStandIn(call);
  }
}

module.exports = { run, readShellMarks };
