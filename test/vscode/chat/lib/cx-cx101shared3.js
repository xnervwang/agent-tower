// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Your message and a shell call's row on a Codex page drawn as a Claude Code page draws them, for
 * test/vscode/chat/run.js on the fake backend: a new Codex conversation in a tab on the stand-in app-server
 * (lib/cx-timeline-rows.js), with made-up turns posted to its page the way the extension posts them.
 *
 *   cx-cx101shared3  your message's box with its bar down its left seen on the box's fill, as much room over its words
 *                    as under them and the words clear of the bar and of the box's right edge; a long one's Show more
 *                    on the message's fill with its arrow; one of exactly as many lines as a message shows folded is
 *                    shown whole; a shell call's box on the page's well, as a Claude Code page's, under its row's head
 *                    and not over it, the words of its command and output clear of its edges, and the programs of a
 *                    command of several parts heavier than the rest of it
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
  /* The fill of your message's buttons on a Claude Code page (claude-own-message.css, b409). */
  probe.style.background = 'var(--own-bg)';
  box.append(probe);
  const fill = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const bs = getComputedStyle(box);
  /* The new look's caret the fold buttons draw (chat.js foldButton). */
  const arrow = more ? more.querySelector(':scope > svg.fold-caret, .codicon') : null;
  /* The room inside the box's edges round its words: over the words' block and under it, before the first letter of
     any line and after the last. */
  const b = box.getBoundingClientRect();
  const inner = { left: b.left + parseFloat(bs.borderLeftWidth), right: b.right - parseFloat(bs.borderRightWidth),
    top: b.top + parseFloat(bs.borderTopWidth), bottom: b.bottom - parseFloat(bs.borderBottomWidth) };
  const range = document.createRange();
  if (clip) range.selectNodeContents(clip);
  const glyphs = clip ? [...range.getClientRects()].filter((r) => r.width > 0) : [];
  const c = clip ? clip.getBoundingClientRect() : null;
  const room = c && glyphs.length ? { top: c.top - inner.top, bottom: inner.bottom - c.bottom,
    left: Math.min(...glyphs.map((r) => r.left)) - inner.left, right: inner.right - Math.max(...glyphs.map((r) => r.right)) } : null;
  return {
    left: bs.borderLeftWidth, bar: bs.borderLeftColor, boxFill: bs.backgroundColor, room,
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
  const programs = [...t.querySelectorAll('.tool-in pre [data-part="program"]')].map((p) => ({ text: p.textContent, weight: getComputedStyle(p).fontWeight }));
  const pre = t.querySelector('.tool-in pre');
  /* Where the box stands against its row's head, and its words against the inside of its edges. */
  const head = t.querySelector(':scope > .tool-head');
  const b = body.getBoundingClientRect();
  const inner = { left: b.left + parseFloat(bs.borderLeftWidth), right: b.right - parseFloat(bs.borderRightWidth) };
  /* The letters of the command's and the output's lines, which a reader sees: not the box's hidden words for a screen
     reader, laid at its edge. */
  const glyphs = [...body.querySelectorAll('pre')].flatMap((p) => { const range = document.createRange(); range.selectNodeContents(p); return [...range.getClientRects()]; }).filter((r) => r.width > 0);
  return { cls: t.className, bg: bs.backgroundColor, well,
    underHead: !!head && b.top >= head.getBoundingClientRect().bottom - 0.5,
    words: glyphs.length ? { left: Math.min(...glyphs.map((r) => r.left)) - inner.left, right: inner.right - Math.max(...glyphs.map((r) => r.right)) } : null,
    rest: pre ? getComputedStyle(pre).fontWeight : '', programs };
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
    /* Read on the message shown whole, whose box ends under its words rather than under Show more. Fails for a bar that
       does not show, words pressed to the top or the foot of the box, or words on the bar or the box's right edge. */
    const plain = await chat.evaluate(readMessage, 'Step 1:');
    check(!!plain && !!plain.room && parseFloat(plain.left) >= 1 && plain.bar !== 'rgba(0, 0, 0, 0)' && plain.bar !== plain.boxFill
      && Math.abs(plain.room.top - plain.room.bottom) <= 1 && plain.room.left >= 2 && plain.room.right >= 2,
      'your message\'s box has its bar down its left, seen on the box\'s fill, as much room over its words as under them, and the words clear of the bar and of the box\'s right edge', plain);
    /* The arrow is an item of Show more's flex row, so it is drawn as a block. */
    check(!!msg && !!msg.more && msg.more.bg === msg.fill && !!msg.more.arrow && msg.more.arrow !== 'none' && msg.more.position === 'static',
      'a long one\'s Show more is on a row of its own on the message\'s fill with its arrow, as on a Claude Code page', msg && { more: msg.more, fill: msg.fill });
    const one = await chat.evaluate(readMessage, 'Step 1:');
    check(!!one && !one.folded && !one.more, `a message of ${lines} lines, as many as a message shows folded, is shown whole`, one);
    console.log(`  note  Codex message ${JSON.stringify(msg)}; whole ${JSON.stringify(one)}`);
    await chat.evaluate(() => { const m = [...document.querySelectorAll('#log .msg.user')].find((n) => n.textContent.includes('Line 1 ')); if (m) m.scrollIntoView({ block: 'start' }); });
    await cx.pointerAway(chat);
    await shot('cxs3-1-your-message', { features: ['codex user message box'], part: EDITOR,
      expect: 'A Codex conversation in a tab: a message of eight short lines "Step 1: check the rows." to "Step 8: …" shown whole, answered "Checked."; then a long message "Line 1 of the plan…" in a box with a green bar down its left side, cut off after a few lines that fade out, and under them at the box\'s right "Show more" with a small down arrow on the box\'s own fill, not a light grey button.' });

    const shell = await until(async () => { const s = await chat.evaluate(readShellBox); return s && s.programs.length ? s : null; }, 8000) || await chat.evaluate(readShellBox);
    /* Fails for a box not set apart from the page, one drawn over its row's head, or words on or past its edges. */
    check(!!shell && shell.bg === shell.well && shell.well !== 'rgba(0, 0, 0, 0)' && shell.underHead && !!shell.words && shell.words.left >= 2 && shell.words.right >= 0,
      'a shell call\'s box is on the page\'s well, as a Claude Code page\'s, under its row\'s head and not over it, the words of its command and output clear of its edges', shell);
    check(!!shell && shell.programs.length >= 2 && shell.programs.every((p) => Number(p.weight) > Number(shell.rest)),
      'the programs of a command of several parts are heavier than the rest of the command, so they stand out', shell && { programs: shell.programs, rest: shell.rest });
    console.log(`  note  Codex shell box ${JSON.stringify(shell)}`);
    await chat.evaluate(() => { const r = document.querySelector('#log .tool.cc-shell'); if (r) r.scrollIntoView({ block: 'center' }); });
    await cx.pointerAway(chat);
    await shot('cxs3-2-shell-box', { features: ['codex shell call box'], part: EDITOR,
      expect: 'A Codex conversation in a tab: a row "Shell echo totals && python3 --version" with its box open under it, a faint well with a thin edge, "echo" and "python3" in bold in the command, a line, then "totals" and "Python 3.12.3"; under it the reply "The totals are in."' });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await cx.dropStandIn(call);
  }
}

module.exports = { run, readMessage, readShellBox };
