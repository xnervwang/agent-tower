// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An open command request on a Codex conversation's page, for test/vscode/chat/run.js, its fold button level with the
 * title's first line in the card's top right corner. At page widths of 262 and 400 pixels the button keeps no line of
 * its own under "Allow this command?" (media/claude-look.css, the request card), sits inside the card's edge clear of the
 * question's words with nothing over it, and is square, its chevron whole inside it. The conversation is a new Codex
 * conversation on the stand-in app-server (lib/cx-timeline-rows.js), with a made-up turn posted to its page the way the
 * extension posts one.
 */
const cx = require('./cx-timeline-rows');
const { sideBarAway } = require('./editor-room');
const { ownTabsClosed } = require('./own-tabs');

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

/* In the page: the open request card and its fold button. */
function readCard() {
  const card = document.querySelector('#log .permission:not(.settled)');
  const title = card && card.querySelector('.perm-title');
  const label = title && title.querySelector('.perm-label');
  const fold = title && title.querySelector('.perm-fold');
  if (!card || !label || !fold || fold.hidden) return null;
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
  const fb = fold.getBoundingClientRect();
  const atMiddle = document.elementFromPoint((fb.left + fb.right) / 2, (fb.top + fb.bottom) / 2);
  /* The caret is the button's ::before (claude-look.css), laid in the middle of the button's flex box. */
  const caret = getComputedStyle(fold, '::before');
  const fs = getComputedStyle(fold);
  const range = document.createRange();
  range.selectNodeContents(label);
  const lines = [...range.getClientRects()].filter((r) => r.width > 0);
  const firstTop = lines.length ? Math.min(...lines.map((r) => r.top)) : 0;
  const first = lines.filter((r) => Math.abs(r.top - firstTop) < 2);
  const count = new Set(lines.map((r) => Math.round(r.top))).size;
  /* The box for other words while it shows its placeholder: how wide the placeholder's words are, the room the box
     gives them, and how the box ends words that do not fit. */
  const deny = card.querySelector('.perm-deny');
  let other = null;
  if (deny && deny.offsetWidth > 0 && deny.placeholder && !deny.value) {
    const ds = getComputedStyle(deny);
    const cv = document.createElement('canvas').getContext('2d');
    cv.font = `${ds.fontStyle} ${ds.fontWeight} ${ds.fontSize} ${ds.fontFamily}`;
    other = { placeholder: deny.placeholder, need: Math.round(cv.measureText(deny.placeholder).width),
      room: Math.round(deny.clientWidth - parseFloat(ds.paddingLeft) - parseFloat(ds.paddingRight)), overflow: ds.textOverflow };
  }
  return {
    innerWidth, card: box(card), title: box(title), label: box(label), fold: box(fold), other,
    chevron: caret.content !== 'none' ? { w: parseFloat(caret.width) || 0, h: parseFloat(caret.height) || 0, room: [fold.clientWidth, fold.clientHeight],
      centred: fs.display.includes('flex') && fs.alignItems === 'center' && fs.justifyContent === 'center' } : null,
    foldOwn: !!atMiddle && (atMiddle === fold || fold.contains(atMiddle)),
    words: label.textContent, line: parseFloat(getComputedStyle(label).lineHeight) || label.getBoundingClientRect().height / Math.max(1, count),
    firstRight: first.length ? Math.max(...first.map((r) => r.right)) : 0,
    lineCount: count,
  };
}

async function run(t) {
  const { page, call, check, shot, until } = t;
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  /* An earlier step can leave the secondary side bar open, which narrows the editor area below the widths here. This
     step closes it and opens it again when done. */
  const putSide = await sideBarAway(t);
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
      /* A button dropped onto a line of its own, or riding high over the card's top, is more than 3px off the first
         line's middle. */
      check(Math.abs(foldMid - lineMid) <= 3, `${at}: the fold button is level with the first line of "Allow this command?"`,
        { foldMid, lineMid, fold: got.fold, card: got.card, label: got.label, line: got.line });
      check(got.fold.right <= got.card.right - 1 + 0.5 && got.fold.top >= got.card.top + 1 - 0.5 && got.fold.left >= got.firstRight && got.foldOwn,
        `${at}: the fold button is inside the card's edge, clear of the question's first line, with nothing drawn over its middle`,
        { fold: got.fold, card: got.card, firstRight: got.firstRight, own: got.foldOwn });
      const c = got.chevron;
      check(Math.abs(got.fold.width - got.fold.height) <= 1 && !!c && c.w > 0 && c.h > 0 && c.w <= c.room[0] && c.h <= c.room[1] && c.centred,
        `${at}: the fold button is square and its chevron lies wholly inside it`, { fold: got.fold, chevron: c });
      check(Math.abs(got.title.height - got.line * got.lineCount) <= 1.5, `${at}: the title is only as tall as the question's ${got.lineCount} line(s), with no line for the button`,
        { title: got.title.height, line: got.line, lines: got.lineCount });
      if (width === 400) check(got.lineCount === 1, `${at}: "Allow this command?" is one line`, got);
      /* Whether the placeholder fits depends on the font; where it does not, it ends in an ellipsis. */
      check(!!got.other && got.other.placeholder === 'Tell Codex what to do instead' && got.other.overflow === 'ellipsis',
        `${at}: the box for other words shows "Tell Codex what to do instead", and a placeholder too wide for the box ends in an ellipsis, not in the middle of a word`, got.other);
      if (width === 262) {
        await cx.pointerAway(chat);
        await shot('cx-cardfold-01-262', { features: ['codex own rows'], part: EDITOR,
          expect: 'A Codex conversation in a narrow tab at the left of the editor area. The open request "Allow this command?" is at the foot of the page in bold, in place of the hidden message box and right above Work locally, with the fold arrow at the right end of its line. Under it are "$ touch approval-test.txt" in a box, the reason "Create the approval test file", and the numbered answers "Allow once", "Deny" and "Deny and stop the turn", then the numbered box for other words, its placeholder "Tell Codex what to do instead" whole or, where the box is too narrow for it, ending in "…". Not: the placeholder stopping in the middle of a word at the box\'s edge.' });
      }
      console.log(`    measured ${at}: ${JSON.stringify({ card: Math.round(got.card.height * 10) / 10, title: got.title.height, line: got.line, lines: got.lineCount, foldTop: Math.round((got.fold.top - got.title.top) * 10) / 10, foldRightGap: Math.round((got.title.right - got.fold.right) * 10) / 10 })}`);
    }
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await cx.closeTab(call, opened.uri);
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await cx.dropStandIn(call);
    await putSide();
  }
}

/* However the step ends, its tab is closed by its id (lib/own-tabs.js). */
module.exports = { run: ownTabsClosed(run), viewOf, readCard };
