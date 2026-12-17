// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An open command request on a Codex conversation's page, for test/vscode/chat/run.js, its fold button level with the
 * title's first line in the card's top right corner as on the Claude Code panel, with the page 262 and 400 pixels wide:
 * the button keeps no line of its own under "Allow this command?" (media/claude-look.css, the request card). The conversation is a new Codex conversation
 * on the stand-in app-server (lib/cx-timeline-rows.js), with a made-up turn posted to its page the way the extension
 * posts one.
 */
const cx = require('./cx-timeline-rows');

const EDITOR = '#workbench\\.parts\\.editor';
const WIDTHS = [262, 400];
const CHOICES = [
  { id: 'accept', label: 'Allow once' },
  { id: 'decline', label: 'Deny' },
  { id: 'cancel', label: 'Deny and stop the turn' },
];

/* The view of a Codex conversation whose turn waits on Codex asking to run a command outside the sandbox. */
function viewOf(now) {
  const at = (s) => now - 60000 + s * 1000;
  return cx.viewOf([
    { type: 'userMessage', text: 'Create the approval test file.', at: at(1) },
    { type: 'turnStart', turnId: 'cf1', at: at(1) },
    { type: 'toolCall', id: 'cfc1', name: 'shell', input: { command: 'touch approval-test.txt' }, at: at(2) },
    { type: 'permission', requestId: 'cf-perm-1', toolId: 'cfc1',
      request: { kind: 'command', tool: 'shell', title: 'Create the approval test file', summary: 'touch approval-test.txt', command: 'touch approval-test.txt', cwd: '/w', choices: CHOICES } },
  ], now);
}

/* In the page: the open request card, its title, the question's lines and the fold button. */
function readCard() {
  const card = document.querySelector('#log .permission:not(.settled)');
  const title = card && card.querySelector('.perm-title');
  const label = title && title.querySelector('.perm-label');
  const fold = title && title.querySelector('.perm-fold');
  if (!card || !label || !fold || fold.hidden) return null;
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
  const range = document.createRange();
  range.selectNodeContents(label);
  const lines = [...range.getClientRects()].filter((r) => r.width > 0);
  const firstTop = lines.length ? Math.min(...lines.map((r) => r.top)) : 0;
  const first = lines.filter((r) => Math.abs(r.top - firstTop) < 2);
  const count = new Set(lines.map((r) => Math.round(r.top))).size;
  return {
    innerWidth, card: box(card), title: box(title), label: box(label), fold: box(fold), foldFont: parseFloat(getComputedStyle(fold).fontSize),
    words: label.textContent, line: parseFloat(getComputedStyle(label).lineHeight) || label.getBoundingClientRect().height / Math.max(1, count),
    firstRight: first.length ? Math.max(...first.map((r) => r.right)) : 0,
    lineCount: count,
  };
}

async function run(t) {
  const { page, call, check, shot, until } = t;
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  try {
    const opened = await cx.codexPage(t);
    if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const { chat } = opened;
    await chat.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), viewOf(Date.now()));
    const seen = await until(() => chat.evaluate(readCard), 15000, 200);
    if (!check(!!seen && seen.words === 'Allow this command?', 'the page draws the open request "Allow this command?" with its fold button', seen)) return;
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    for (const width of WIDTHS) {
      /* The chat's group the share of the editor area that makes its page `width` wide, an empty group beside it. */
      let share = area > 0 ? Math.min(0.85, Math.max(0.1, width / area)) : 0.3;
      let got = null;
      for (let i = 0; i < 6; i++) {
        await layout(share);
        got = await until(async () => { const x = await chat.evaluate(readCard); return x && Math.abs(x.innerWidth - share * area) < share * area * 0.2 ? x : null; }, 5000, 200) || await chat.evaluate(readCard);
        if (got && Math.abs(got.innerWidth - width) <= 2) break;
        share = Math.min(0.85, Math.max(0.08, share + (width - (got ? got.innerWidth : 0)) / area));
      }
      const at = `${got ? Math.round(got.innerWidth) : '?'} wide`;
      if (!check(!!got && Math.abs(got.innerWidth - width) <= 4, `the Codex page is brought to about ${width} pixels wide`, got)) continue;
      const lineMid = got.label.top + got.line / 2;
      const foldMid = (got.fold.top + got.fold.bottom) / 2;
      /* As on the other pages: .8em less 2px under the card's edge, level with the title's first line. */
      const foldTop = got.card.top + 1 + got.foldFont * 0.8 - 2;
      check(Math.abs(got.fold.top - foldTop) <= 1 && Math.abs(foldMid - lineMid) <= 3, `${at}: the fold button is level with the first line of "Allow this command?", .8em less 2px under the card's edge, not on a line of its own`,
        { foldMid, lineMid, foldTop, fold: got.fold, card: got.card, label: got.label, line: got.line });
      check(Math.abs(got.fold.right - (got.card.right - 1 - 8)) <= 1 && got.fold.left >= got.firstRight, `${at}: the fold button is 8px in from the card's right edge, right of the question's first line`,
        { fold: got.fold, card: got.card, firstRight: got.firstRight });
      check(Math.abs(got.fold.width - 24) <= 0.5 && Math.abs(got.fold.height - 24) <= 0.5, `${at}: the fold button is 24px square, as on the other pages`, got.fold);
      check(Math.abs(got.title.height - got.line * got.lineCount) <= 1.5, `${at}: the title is only as tall as the question's ${got.lineCount} line(s), with no line for the button`,
        { title: got.title.height, line: got.line, lines: got.lineCount });
      if (width === 400) check(got.lineCount === 1, `${at}: "Allow this command?" is one line`, got);
      if (width === 262) {
        await cx.pointerAway(chat);
        await shot('cx-cardfold-01-262', { features: ['codex own rows'], part: EDITOR,
          expect: 'A Codex conversation in a narrow tab at the left of the editor area: right above the message box the open request "Allow this command?" in bold, the fold arrow at the right end of that line, not under it; under it "$ touch approval-test.txt" in a box, the reason "Create the approval test file", and the numbered answers Allow once, Deny and Deny and stop the turn.' });
      }
      console.log(`    measured ${at}: ${JSON.stringify({ card: Math.round(got.card.height * 10) / 10, title: got.title.height, line: got.line, lines: got.lineCount, foldTop: Math.round((got.fold.top - got.title.top) * 10) / 10, foldRightGap: Math.round((got.title.right - got.fold.right) * 10) / 10 })}`);
    }
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await cx.dropStandIn(call);
  }
}

module.exports = { run, viewOf, readCard };
