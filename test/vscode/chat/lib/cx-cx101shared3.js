// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Your message and a shell call's row on a Codex page, drawn as on a Claude Code page, for test/vscode/chat/run.js on
 * the fake backend: a new Codex conversation in a tab on the stand-in app-server (lib/cx-timeline-rows.js), with
 * made-up turns posted to its page the way the extension posts them.
 *
 *   cx-cx101shared3  your message's box with a transparent 1px edge and a 3px bar at its left, 7px over and under its
 *                    words, 11px after them and 9px after the bar; a long one's Show more on the message's fill with
 *                    its arrow; one with exactly as many lines as a folded message shows is shown whole; a shell call's
 *                    box on the page's well, as on a Claude Code page, inside a 1px edge, its rows 6px in, and the
 *                    programs of a command of several parts in the strong ink at font weight 600
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const cx = require('./cx-timeline-rows');

const EDITOR = '#workbench\\.parts\\.editor';

/* In the page: your message whose words start with `start`, its box's edges and room, its fold and Show more, and the
   message's fill as a colour. */
function readMessage(start) {
  const m = [...document.querySelectorAll('#log .msg.user:not(.queued-msg)')].find((n) => (n.querySelector('.bubble') || {}).textContent.startsWith(start));
  if (!m) return null;
  const box = m.querySelector('.user-box');
  const clip = m.querySelector('.fold-clip');
  const more = m.querySelector('.fold-more');
  const probe = document.createElement('span');
  /* The fill of your message's buttons on a Claude Code page (claude-own-message.css). */
  probe.style.background = 'var(--own-bg)';
  box.append(probe);
  const fill = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const bs = getComputedStyle(box);
  /* The new look's caret the fold buttons draw (chat.js foldButton). */
  const arrow = more ? more.querySelector(':scope > svg.fold-caret, .codicon') : null;
  return {
    pad: bs.padding, left: bs.borderLeftWidth, top: bs.borderTopWidth, topColor: bs.borderTopColor, bar: bs.borderLeftColor,
    folded: !!clip && clip.classList.contains('folded'), fill,
    more: more && !more.hidden ? { bg: getComputedStyle(more).backgroundColor, arrow: arrow ? getComputedStyle(arrow).display : null, position: getComputedStyle(more).position } : null,
  };
}

/* In the page: the first shell call's row with a box, its box's fill against the well the row is given, its edge, its
   rows' room and the weight of its programs' names. */
function readShellBox() {
  const t = [...document.querySelectorAll('#log .tool.cc-shell')].find((n) => n.querySelector(':scope > .tool-body'));
  if (!t) return null;
  const body = t.querySelector(':scope > .tool-body');
  const probe = document.createElement('span');
  probe.style.background = 'var(--cc-well)';
  t.append(probe);
  const well = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const bs = getComputedStyle(body);
  const row = body.querySelector(':scope > .tool-row');
  const programs = [...t.querySelectorAll('.tool-in pre [data-part="program"]')].map((p) => ({ text: p.textContent, weight: getComputedStyle(p).fontWeight }));
  return { cls: t.className, bg: bs.backgroundColor, well, edge: bs.borderTopWidth, edgeStyle: bs.borderTopStyle, rowPad: row ? getComputedStyle(row).padding : null,
    marginTop: bs.marginTop, programs };
}

/* t: { page, call, check, shot, until, sleep } */
async function run(t) {
  const { call, check, shot, until } = t;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-101shared3-'));
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  try {
    const opened = await cx.codexPage(t, {}, 'Shared parts stand-in, your message and commands');
    if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const chat = opened.chat;
    const post = (v) => chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
    const folder = (await call('const f = vscode.workspace.workspaceFolders; return f && f[0] ? f[0].uri.fsPath : "";')) || dir;
    const now = Date.now();
    const at = (s) => now - 120000 + s * 1000;
    const lines = await chat.evaluate(() => parseInt(getComputedStyle(document.body).getPropertyValue('--fold-lines'), 10) || 8);
    const whole = Array.from({ length: lines }, (_, i) => `Step ${i + 1}: check the rows.`).join('\n');
    const long = Array.from({ length: 31 }, (_, i) => `Line ${i + 1} of the plan: check the October rows and the November rows.`).join('\n');
    const shellCall = { id: 'sh3', name: 'shell', input: { command: "/bin/bash -lc 'echo totals && python3 --version'", cwd: folder, commandActions: [{ type: 'unknown', command: 'echo totals && python3 --version' }] } };
    await post(cx.viewOf([
      { type: 'userMessage', text: whole, at: at(1) }, { type: 'turnStart', turnId: 'w1', at: at(1) },
      { type: 'text', delta: 'Checked.', at: at(2) }, { type: 'turnEnd', turnId: 'w1', reason: 'endTurn', at: at(3) },
      { type: 'userMessage', text: long, at: at(4) }, { type: 'turnStart', turnId: 'w2', at: at(4) },
      { type: 'toolCall', id: shellCall.id, name: shellCall.name, input: shellCall.input, at: at(5) }, { type: 'toolResult', id: shellCall.id, content: 'totals\nPython 3.12.3\n', isError: false, at: at(6) },
      { type: 'text', delta: 'The totals are in.', at: at(7) }, { type: 'turnEnd', turnId: 'w2', reason: 'endTurn', at: at(8) },
    ], now));

    const msg = await until(async () => { const u = await chat.evaluate(readMessage, 'Line 1 '); return u && u.folded && u.more ? u : null; }, 8000) || await chat.evaluate(readMessage, 'Line 1 ');
    check(!!msg && msg.pad === '7px 11px 7px 9px' && msg.left === '3px' && msg.top === '1px' && msg.topColor === 'rgba(0, 0, 0, 0)',
      'your message\'s box has a transparent 1px edge and a 3px bar at its left, 7px over and under its words, 11px after them and 9px after the bar, as on a Claude Code page', msg);
    /* The arrow is an item of Show more's flex row, so it is drawn as a block. */
    check(!!msg && !!msg.more && msg.more.bg === msg.fill && !!msg.more.arrow && msg.more.arrow !== 'none' && msg.more.position === 'static',
      'a long one\'s Show more is on a row of its own on the message\'s fill with its arrow, as on a Claude Code page', msg && { more: msg.more, fill: msg.fill });
    const one = await chat.evaluate(readMessage, 'Step 1:');
    check(!!one && !one.folded && !one.more, `a message of ${lines} lines, as many as a folded message shows, is shown whole`, one);
    console.log(`  note  Codex message ${JSON.stringify(msg)}; whole ${JSON.stringify(one)}`);
    await chat.evaluate(() => { const m = [...document.querySelectorAll('#log .msg.user')].find((n) => n.textContent.includes('Line 1 ')); if (m) m.scrollIntoView({ block: 'start' }); });
    await cx.pointerAway(chat);
    await shot('cxs3-1-your-message', { features: ['codex user message box'], part: EDITOR,
      expect: 'A Codex conversation in a tab: a message of eight short lines "Step 1: check the rows." to "Step 8: …" shown whole, answered "Checked."; then a long message "Line 1 of the plan…" in a box with a green bar down its left side, cut off after a few lines that fade out, and under them at the box\'s right "Show more" with a small down arrow on the box\'s own fill, not a light grey button.' });

    const shell = await until(async () => { const s = await chat.evaluate(readShellBox); return s && s.programs.length ? s : null; }, 8000) || await chat.evaluate(readShellBox);
    check(!!shell && shell.bg === shell.well && shell.well !== 'rgba(0, 0, 0, 0)' && shell.edge === '1px' && shell.edgeStyle === 'solid' && shell.rowPad === '6px' && shell.marginTop === '6px',
      'a shell call\'s box is on the page\'s well, as on a Claude Code page, inside a 1px edge, 6px under its row and its rows 6px in', shell);
    check(!!shell && shell.programs.length >= 2 && shell.programs.every((p) => p.weight === '600'),
      'the programs of a command of several parts are in the strong ink at font weight 600, as on a Claude Code page', shell && shell.programs);
    console.log(`  note  Codex shell box ${JSON.stringify(shell)}`);
    await chat.evaluate(() => { const r = document.querySelector('#log .tool.cc-shell'); if (r) r.scrollIntoView({ block: 'center' }); });
    await cx.pointerAway(chat);
    await shot('cxs3-2-shell-box', { features: ['codex shell call box'], part: EDITOR,
      expect: 'A Codex conversation in a tab: a row "Shell echo totals && python3 --version" with its box open under it, a faint well with a thin edge, "echo" and "python3" in bold in the command, a line, then "totals" and "Python 3.12.3"; under the box the reply "The totals are in."' });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await cx.dropStandIn(call);
  }
}

module.exports = { run, readMessage, readShellBox };
