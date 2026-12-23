// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A thought the model wrote as narration on a Claude Code page, for test/vscode/chat/run.js on the stand-in claude
 * program (lib/t3-replies-common.js, the turn helper/stand-in-turns/claude-narration-words.js), drawn as the Claude Code
 * panel's new look draws one (media/chat.js createNarration, claude-reply-prose.css):
 *   streaming  while its words have come and its signature has not (gate `mark`), they are in a thinking row, and no
 *              row is drawn as the model's words for them
 *   marked     once the block is whole, the same place holds one row for them, drawn as the model's words: a reply's
 *              row with its time line over them, " · summary" after their last line in the quiet ink at a smaller size,
 *              no Thinking, no caret and no Copy or Bookmark; the thought before it stays a thinking row
 *   rail       once the turn has ended the narration is a step of the turn's line, as the panel's row of it is: a 7px dot
 *              on the line, in the middle of its words' first line, its words right of it, and the line drawn on from
 *              the command before it through its row to the command after it; with Focus view on, between the two
 *              folded lines
 *   focus      with Focus view on the narration stays in view between two folded lines, the thought folded away
 *   copy       /copy copies the reply, not the narration
 * The settings go back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { STEPS } = require('../helper/stand-in-turns/claude-narration-words');

const ASK = 'Check how the upload client retries.';

/* In the page: the log's rows that show, each with its kind ('user', 'line', 'narration', 'reply', 'thought', 'tool' or
   'other'), its tag and words; for a narration, whether its time line comes before its words, its hint's words, ink and
   size against its words', whether the hint is on the line of their last paragraph, and whether it has Copy or
   Bookmark or any part of a thinking row. */
function readRows() {
  const log = document.getElementById('log');
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  const kind = (n) => (n.classList.contains('focus-line') ? 'line' : n.matches('.msg.user') ? 'user' : n.matches('.msg.reply.narration') ? 'narration'
    : n.matches('.msg.reply') ? 'reply' : n.matches('details.reasoning') ? 'thought' : n.classList.contains('tool') ? 'tool' : 'other');
  const rows = log ? [...log.children].filter((n) => n.id !== 'status' && n.id !== 'queued' && shown(n)).map((n) => {
    const k = kind(n);
    const row = { k, tag: n.tagName, text: (n.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 300) };
    if (k !== 'narration') return row;
    const md = n.querySelector(':scope > .md');
    const hint = n.querySelector(':scope > .narration-hint');
    const last = md && md.lastElementChild;
    const range = document.createRange();
    if (last) range.selectNodeContents(last);
    const lines = last ? [...range.getClientRects()].filter((x) => x.width > 0) : [];
    const end = lines[lines.length - 1];
    const hb = hint && hint.getBoundingClientRect();
    return { ...row, metaFirst: !!n.firstElementChild && n.firstElementChild.classList.contains('meta'), hint: hint ? hint.textContent : '',
      inks: md && hint ? [getComputedStyle(md).color, getComputedStyle(hint).color] : [], sizes: md && hint ? [parseFloat(getComputedStyle(md).fontSize), parseFloat(getComputedStyle(hint).fontSize)] : [],
      onLine: !!end && !!hb && hb.top < end.bottom && hb.bottom > end.top && hb.left >= end.right - 1,
      acts: !!n.querySelector('.reply-acts'), thoughtParts: !!n.querySelector('summary, .label, .thought-caret') };
  }) : [];
  return { focus: document.body.classList.contains('focus-view'), status: document.body.dataset.status || '', rows,
    all: log ? [...log.children].filter((n) => (n.textContent || '').includes(document.body.dataset.narrationWords || '\u0000')).map((n) => `${n.tagName}.${n.className}`) : [] };
}

/* In the page: the narration whose words hold `words` on its turn's line: the kind and place on the line (data-steps)
   of the row before it, its own and the row after it, among the rows that show; its dot's box and ink, the middle of
   the dot and of the line beside it, its words' first line, and the line drawn in its row and in the row after it. */
function readRail(words) {
  const log = document.getElementById('log');
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  const rows = log ? [...log.children].filter((n) => n.id !== 'status' && n.id !== 'queued' && shown(n)) : [];
  const i = rows.findIndex((n) => n.matches('.msg.reply.narration') && (n.textContent || '').includes(words));
  if (i < 0) return null;
  const n = rows[i];
  const kind = (r) => (!r ? '' : r.matches('.msg.reply.narration') ? 'narration' : r.matches('.msg.reply') ? 'reply' : r.classList.contains('focus-line') ? 'line'
    : r.matches('details.reasoning') ? 'thought' : r.classList.contains('tool') ? 'tool' : 'other');
  const place = (r) => (r ? `${kind(r)}:${r.dataset.steps || ''}` : '');
  const box = n.getBoundingClientRect();
  const dot = getComputedStyle(n, '::before');
  const line = getComputedStyle(n, '::after');
  const md = n.querySelector(':scope > .md');
  const walk = md ? document.createTreeWalker(md, NodeFilter.SHOW_TEXT) : null;
  let text = walk ? walk.nextNode() : null;
  while (text && !text.data.trim()) text = walk.nextNode();
  const range = document.createRange();
  if (text) range.selectNodeContents(text);
  const first = text ? [...range.getClientRects()].filter((r) => r.width > 0)[0] : null;
  const top = box.top + parseFloat(dot.top);
  const left = box.left + parseFloat(dot.left);
  const after = rows[i + 1] || null;
  const next = after ? getComputedStyle(after, '::after') : null;
  return {
    places: [place(rows[i - 1]), place(n), place(after)],
    dot: { display: dot.display, width: parseFloat(dot.width), height: parseFloat(dot.height), ink: dot.backgroundColor },
    middle: { x: left + parseFloat(dot.width) / 2, y: top + parseFloat(dot.height) / 2 }, lineX: box.left + parseFloat(line.left) + parseFloat(line.width) / 2,
    line: { display: line.display, top: parseFloat(line.top), height: parseFloat(line.height), rowHeight: box.height },
    words: first ? { top: first.top, bottom: first.bottom, left: first.left } : null,
    next: next ? { display: next.display, height: parseFloat(next.height) } : null,
  };
}

/* Whether rail `r` has the narration's dot on the line in the middle of its words' first line, its words right of the
   dot, and the line drawn through its row on to the row after it. Sizes are taken to half a pixel: a window drawn at
   another scale measures the 7 px dot a little under 7. */
const onLine = (r) => !!r && r.dot.display === 'block' && Math.abs(r.dot.width - 7) <= 0.5 && Math.abs(r.dot.height - 7) <= 0.5 && Math.abs(r.middle.x - r.lineX) <= 1
  && !!r.words && r.middle.y > r.words.top && r.middle.y < r.words.bottom && Math.abs(r.middle.y - (r.words.top + r.words.bottom) / 2) <= 2
  && r.words.left >= r.middle.x + 3.5 && r.line.display === 'block' && Math.abs(r.line.top) <= 0.5 && Math.abs(r.line.height - r.line.rowHeight) <= 1
  && !!r.next && r.next.display === 'block' && r.next.height > 0;

async function run(t) {
  const { call } = t;
  const { setting } = require('./window').helpers(call);
  const focusWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.focusView").globalValue;');
  let c = null;
  try {
    await setting('agentTower.chat.focusView', false);
    c = await steps(t);
  } finally {
    if (c) await c.close();
    await setting('agentTower.chat.focusView', focusWas === undefined ? null : focusWas).catch(() => {});
  }
}

async function steps(t) {
  const { call, check, shot, until, root } = t;
  const gates = path.join(root, 'claude-narration-words-gates');
  fs.mkdirSync(gates, { recursive: true });
  const c = await common.open(t, 'narration-words', { T7_BG_GATES: gates });
  if (!c) return null;
  const read = async () => {
    await c.f.evaluate((w) => { document.body.dataset.narrationWords = w; }, STEPS.narration).catch(() => {});
    return c.f.evaluate(readRows).catch(() => null);
  };
  const when = (ok, ms = 30000) => until(async () => { const r = await read(); return r && ok(r) ? r : null; }, ms, 200);
  const said = (r) => r.rows.filter((x) => x.text.includes(STEPS.narration));
  await c.send(`[turn:claude-narration-words] mark=nw-mark ${ASK}`);

  // NW1. The words have come and the mark has not: a thinking row holds them.
  const streaming = await when((r) => r.all.some((x) => /^DETAILS\.reasoning\b/.test(x)), 30000);
  check(!!streaming && streaming.all.length === 1 && /^DETAILS\.reasoning\b/.test(streaming.all[0]),
    'narration words: while the words have come and the mark has not, they are in one thinking row, and no row draws them as the model\'s words', streaming && streaming.all);
  fs.writeFileSync(path.join(gates, 'nw-mark'), 'go');

  // NW2. Marked: one row for them, drawn as the model's words.
  const marked = await when((r) => said(r).some((x) => x.k === 'narration'), 30000);
  const n = marked ? said(marked).find((x) => x.k === 'narration') : null;
  check(!!marked && marked.all.length === 1 && /^DIV\.msg reply tl narration\b/.test(marked.all[0]),
    'narration words: once the block is whole, one row holds the words, drawn as the model\'s words in their place, no thinking row left for them', marked && marked.all);
  check(!!n && n.metaFirst && n.hint === '\u00a0\u00b7\u00a0summary' && !n.acts && !n.thoughtParts,
    'narration words: its time line comes over its words, " · summary" after them, with no Copy, Bookmark, Thinking or caret', n);
  check(!!n && n.onLine && n.inks.length === 2 && n.inks[0] !== n.inks[1] && n.sizes[1] < n.sizes[0],
    'narration words: the hint is on the line of the words\' last paragraph, after them, in another ink and a smaller size', n);
  const s = await c.ended(STEPS.done);
  check(!!s, 'narration words: the turn ends with its reply', s && s.log.slice(-300));
  common.drewCleanly(check, s, 'narration words');
  const settled = await read();
  check(!!settled && settled.rows.some((x) => x.k === 'thought' && x.text.includes(STEPS.thought)), 'narration words: the thought before it stays a thinking row', settled && settled.rows);

  // NW2b. A step of the turn's line: its dot on the line, the line on from the command before it to the one after it.
  const rail = await c.f.evaluate(readRail, STEPS.narration).catch(() => null);
  check(!!rail && rail.places[0] === 'tool:mid' && rail.places[1] === 'narration:mid' && rail.places[2] === 'tool:last',
    'narration words: the narration is a step of its turn\'s line, between the command before it and the command after it', rail);
  check(onLine(rail), 'narration words: its 7px dot is on the line, in the middle of its words\' first line, its words right of it, and the line runs through its row to the command after it', rail);
  await shot('claude-narration-words-01-marked', { features: ['claude-narration-words'], part: common.EDITOR,
    expect: `A Claude Code conversation: your message "${ASK}", a folded thinking row, the command "rg -n retryCount src", then the words "${STEPS.narration}" drawn as a reply (no "Thought" label, no chevron) with a small grey "· summary" right after them on the same line, then the command "npm test -- retry" and the reply "${STEPS.done}". The narration's words start where the commands' names do, with a small grey dot left of their first line, on the thin vertical line that joins the dots of the thinking row and the two commands. Not: the narration in a thinking row, its words at the left edge with no dot, a break in the line at the narration, or a Copy or Bookmark button under it.` });

  // NW3. Focus view keeps it in view between two folded lines.
  await call('await vscode.commands.executeCommand("agentTower.chat.toggleFocusView"); return true;');
  const focus = await when((r) => r.focus && r.rows.some((x) => x.k === 'line'), 15000);
  const kinds = focus ? focus.rows.filter((x) => x.k !== 'other').map((x) => x.k) : [];
  check(JSON.stringify(kinds) === JSON.stringify(['user', 'line', 'narration', 'line', 'reply']),
    'narration words: with Focus view on, your message, a folded line, the narration, another folded line and the reply', focus && focus.rows);
  const folded = await c.f.evaluate(readRail, STEPS.narration).catch(() => null);
  check(!!folded && folded.places.join(' ') === 'line:first narration:mid line:last' && onLine(folded),
    'narration words: with Focus view on, the line joins the folded line before it, its dot and the folded line after it', folded);
  await call('await vscode.commands.executeCommand("agentTower.chat.toggleFocusView"); return true;');
  await when((r) => !r.focus, 15000);

  // NW4. /copy copies the reply. Enter on the command menu's row puts "/copy " in the box (it takes words); a second
  // Enter, once the menu is shut, sends it (as lib/claude-log-gaps.js sends it).
  await call('await vscode.env.clipboard.writeText("before /copy"); return true;');
  await c.f.fill('#input', '/copy');
  await c.f.press('#input', 'Enter');
  await until(async () => ((await c.f.evaluate(() => { const m = document.getElementById('menu'); return !m || m.hidden || !m.getClientRects().length; }).catch(() => false)) ? true : null), 10000, 100);
  if ((await c.f.evaluate(() => document.getElementById('input').value).catch(() => '')).trim()) await c.f.press('#input', 'Enter');
  const copied = await until(async () => { const x = await call('return vscode.env.clipboard.readText();'); return x && x !== 'before /copy' ? x : null; }, 15000, 200);
  check(copied === STEPS.done, 'narration words: /copy copies the reply, not the narration', copied);
  return c;
}

module.exports = { run };
