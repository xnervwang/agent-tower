// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Codex page a shell call's row carries the marks a Claude Code page draws on it. The step, run by
 * test/vscode/chat/run.js on the fake backend, opens a new Codex conversation in a tab on the stand-in app-server
 * (lib/cx-timeline-rows.js) and posts a made-up turn to its page the way the extension posts one.
 *
 *   cx-cx101shared4  a failed command's exit code shows at the right of its row as the panel's failure pill (round,
 *                    weight 500, on a fill); a one-line command that wraps marks each row after the first with an
 *                    arrow; a bidirectional control character in a command is boxed in a 1px hairline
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
  const inRow = t.querySelector('.tool-in');
  const pre = inRow ? inRow.querySelector('pre') : null;
  const after = pre ? getComputedStyle(pre, '::after') : null;
  const odd = [...t.querySelectorAll('.tool-in pre [data-odd]')].map((o) => { const s = getComputedStyle(o); return { text: o.textContent, outline: s.outlineWidth, style: s.outlineStyle, color: s.outlineColor }; });
  return {
    exit: es ? { text: exit.textContent, radius: es.borderTopLeftRadius, weight: es.fontWeight, bg: es.backgroundColor, height: exit.getBoundingClientRect().height } : null,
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
    check(!!f && !!f.exit && /Exit code 2/.test(f.exit.text) && parseFloat(f.exit.radius) >= 6 && f.exit.weight === '500' && f.exit.bg !== 'rgba(0, 0, 0, 0)',
      'a failed command\'s exit code is the panel\'s failure pill (round, weight 500, on a fill), as on a Claude Code page', f && f.exit);
    const w = await chat.evaluate(readShellMarks, 'October totals');
    check(!!w && w.oneLine && !!w.arrow && w.arrow.position === 'absolute' && w.arrow.bg !== 'rgba(0, 0, 0, 0)',
      'a one-line command that wraps marks each row after the first with an arrow, as on a Claude Code page', w);
    const o = await chat.evaluate(readShellMarks, 'abc');
    check(!!o && o.odd.length >= 1 && o.odd.every((x) => x.outline === '1px' && x.style === 'solid' && x.color !== 'rgba(0, 0, 0, 0)'),
      'a bidirectional control character in a command is boxed in a 1px hairline, as on a Claude Code page', o && o.odd);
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
