// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * More of the parts a Codex page shares with the other agents' pages (the first set is in cx-cx101shared.js) and draws as a
 * Claude Code page does, for test/vscode/chat/run.js on the fake backend: a new Codex conversation in a tab on the
 * stand-in app-server (lib/cx-timeline-rows.js), with made-up turns posted to its page the way the extension posts them.
 *
 *   cx-cx101shared2  a stopped turn's Interrupted fits on its line, its ring level with the word; a patch row's change
 *                    in one column in a box narrower than the side-by-side width (WIDE), whatever it removes; your long
 *                    message folded with Show more drawn over the right end of its last, faded line, its words in the
 *                    strong ink and its time at the start of its first line in a narrow tab; and, for the record, a
 *                    read row's file name, a command row's box and a small table's width; a turn's change card right
 *                    under the reply's words, and the reply's Copy and the buttons after it under the card, as Codex's
 *                    own page closes a turn, the reply's time line over its words
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const cx = require('./cx-timeline-rows');
const { toolCallOf } = require(path.join(ROOT, 'src', 'engines', 'codex', 'mapper.js'));

const EDITOR = '#workbench\\.parts\\.editor';
/* The width at which a call row starts drawing its change side by side (chat/media/claude-row-sides.js WIDE). */
const WIDE = 1200;

/* In the page: the Interrupted row's font size and line height, and whether its word lies inside the row. */
function readStopped() {
  const r = document.querySelector('#log .interrupted-row');
  if (!r) return null;
  const cs = getComputedStyle(r);
  const R = r.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(r);
  const lines = [...range.getClientRects()].filter((q) => q.width > 0);
  const word = lines.length ? { top: Math.min(...lines.map((q) => q.top)), bottom: Math.max(...lines.map((q) => q.bottom)), left: Math.min(...lines.map((q) => q.left)), right: Math.max(...lines.map((q) => q.right)) } : null;
  const ring = getComputedStyle(r, '::before');
  const ringMid = R.top + parseFloat(ring.top) + parseFloat(ring.height) / 2;
  return { size: cs.fontSize, line: cs.lineHeight, words: r.textContent.trim(), px: 1 / window.devicePixelRatio,
    inside: !!word && word.top >= R.top - 0.5 && word.bottom <= R.bottom + 0.5 && word.right <= R.right + 0.5,
    ringOff: word && Number.isFinite(ringMid) ? Math.round(Math.abs(ringMid - (word.top + word.bottom) / 2) * 10) / 10 : null };
}

/* Reads each change box in a call's row: its width and whether it is drawn side by side. */
function readSides() {
  return [...document.querySelectorAll('#log .tool .tool-diff')].filter((b) => b.getClientRects().length > 0).map((b) => ({
    width: Math.round(b.getBoundingClientRect().width), split: !!b.querySelector('.diff-split'), rows: b.querySelectorAll('.diff-row').length,
  }));
}

/* Reads your last message: its box, its text colour and the strong ink to compare it with, where its time sits
   beside its first line, and its fold. */
function readUser() {
  const m = [...document.querySelectorAll('#log .msg.user:not(.queued-msg)')].pop();
  if (!m) return null;
  const box = m.querySelector('.user-box');
  const bubble = m.querySelector('.bubble');
  const time = m.querySelector('.meta .time');
  const clip = m.querySelector('.fold-clip');
  const more = m.querySelector('.fold-more');
  const probe = document.createElement('span');
  probe.style.color = 'var(--at-ink-strong)';
  document.body.append(probe);
  const strong = getComputedStyle(probe).color;
  probe.remove();
  const r = (n) => (n ? n.getBoundingClientRect() : null);
  const bs = box ? getComputedStyle(box) : null;
  /* The top of the text's first line, from a range over its first character. */
  let first = null;
  if (bubble && bubble.firstChild) {
    const walker = document.createTreeWalker(bubble, NodeFilter.SHOW_TEXT);
    const t = walker.nextNode();
    if (t && t.nodeValue.length) {
      const range = document.createRange();
      range.setStart(t, 0);
      range.setEnd(t, 1);
      first = range.getBoundingClientRect();
    }
  }
  const tr = r(time), cr = r(clip), mr = more && !more.hidden ? r(more) : null;
  return {
    pad: bs ? bs.padding : null, bg: bs ? bs.backgroundColor : null, ink: bubble ? getComputedStyle(bubble).color : null, strong,
    boxH: box ? Math.round(r(box).height) : null,
    timeTop: tr ? Math.round(tr.top) : null, timeBottom: tr ? Math.round(tr.bottom) : null, firstTop: first ? Math.round(first.top) : null, firstBottom: first ? Math.round(first.bottom) : null,
    folded: !!clip && clip.classList.contains('folded'), clipH: cr ? Math.round(cr.height) : null, clipBottom: cr ? Math.round(cr.bottom) : null,
    more: mr ? { top: Math.round(mr.top), h: Math.round(mr.height), position: getComputedStyle(more).position, bg: getComputedStyle(more).backgroundColor, text: more.textContent.trim() } : null,
  };
}

/* Reads each Read row: the file name it shows, whether that is a link, and its colour. */
function readReads() {
  return [...document.querySelectorAll('#log .tool')].filter((t) => (t.querySelector('.tool-name') || {}).textContent === 'Read').map((t) => {
    const s = t.querySelector('.tool-summary');
    return { summary: s ? s.textContent : '', link: !!s && s.classList.contains('file-link'), color: s ? getComputedStyle(s).color : null, path: s ? s.dataset.path || '' : '' };
  });
}

/* Reads the box holding the first command row's command: its fill, its width and where the command starts. */
function readShell() {
  const t = [...document.querySelectorAll('#log .tool')].find((n) => (n.querySelector('.tool-name') || {}).textContent === 'Shell');
  if (!t) return null;
  const inBox = t.querySelector('.tool-in, .tool-body');
  const cs = inBox ? getComputedStyle(inBox) : null;
  return { cls: t.className, inCls: inBox ? inBox.className : null, bg: cs ? cs.backgroundColor : null, width: inBox ? Math.round(inBox.getBoundingClientRect().width) : null };
}

/* Reads each reply's table: its width and the width of the reply's text. */
function readTables() {
  return [...document.querySelectorAll('#log .msg.reply .md table')].map((t) => ({ width: Math.round(t.getBoundingClientRect().width),
    words: Math.round((t.closest('.md') || t).getBoundingClientRect().width) }));
}

/* Reads the top, bottom and left of the last reply's text, the turn's change card and its box, the reply's time line
   and its actions on that line, and whether the card is inside the reply and before the time line. */
function readCard() {
  const card = document.querySelector('#log .changes-card');
  if (!card) return null;
  const reply = [...document.querySelectorAll('#log .msg.reply')].pop();
  const words = reply ? reply.querySelector('.md, .bubble, .text') : null;
  const box = card.querySelector('.changes-box');
  const acts = reply ? reply.querySelector(':scope > .reply-acts') : null;
  const meta = reply ? reply.querySelector(':scope > .meta') : null;
  const r = (n) => { if (!n) return null; const b = n.getBoundingClientRect(); return { top: Math.round(b.top * 10) / 10, bottom: Math.round(b.bottom * 10) / 10, left: Math.round(b.left), width: Math.round(b.width) }; };
  return { inReply: !!reply && card.parentElement === reply, beforeActs: !!acts && card.nextElementSibling === acts, words: r(words), card: r(card), box: r(box), acts: r(acts), meta: r(meta),
    dot: getComputedStyle(card, '::before').display };
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { call, check, shot, until, sleep } = t;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-101shared2-'));
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  try {
    const opened = await cx.codexPage(t, {}, 'Shared parts stand-in, more');
    if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const chat = opened.chat;
    const post = (v) => chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
    const folder = (await call('const f = vscode.workspace.workspaceFolders; return f && f[0] ? f[0].uri.fsPath : "";')) || dir;
    const now = Date.now();
    const at = (s) => now - 120000 + s * 1000;

    /* A turn you stopped ends with Interrupted, as on a Claude Code page. */
    await post(cx.viewOf([
      { type: 'userMessage', text: 'Count the rows.', at: at(1) }, { type: 'turnStart', turnId: 'i1', at: at(1) },
      { type: 'text', delta: 'Counting the rows now.', at: at(2) }, { type: 'turnEnd', turnId: 'i1', reason: 'aborted', at: at(3) },
    ], now));
    const stopped = await until(() => chat.evaluate(readStopped), 8000) || await chat.evaluate(readStopped);
    check(!!stopped && stopped.words === 'Interrupted' && stopped.inside && !(parseFloat(stopped.line) < parseFloat(stopped.size))
      && typeof stopped.ringOff === 'number' && stopped.ringOff <= Math.max(1, stopped.px),
      'a stopped turn ends with Interrupted whole inside its row, its line height no smaller than its font size, and the ring before it level with the word', stopped);
    await cx.pointerAway(chat);
    await shot('cxs2-1-interrupted', { features: ['codex interrupted size'], part: EDITOR,
      expect: 'A Codex conversation: "Count the rows." answered "Counting the rows now.", then a row with a small hollow ring at its left and the word "Interrupted" a little smaller than the reply\'s words.' });

    /* In a tab narrower than the side-by-side width, an edit that adds and removes lines is drawn in one column. */
    await call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: 0.5 }, { size: 0.5 }] }); return true;').catch(() => {});
    await sleep(600);
    const edit = toolCallOf({ type: 'fileChange', id: 'sd1', status: 'completed', changes: [
      { path: path.join(folder, 'budget.py'), kind: { type: 'update' }, diff: '@@ -1,3 +1,3 @@\n def total(rows):\n-    return sum(rows)\n+    return round(sum(rows), 2)\n \n' },
    ] });
    await post(cx.viewOf([
      { type: 'userMessage', text: 'Round the total.', at: at(1) }, { type: 'turnStart', turnId: 's1', at: at(1) },
      { type: 'toolCall', id: edit.id, name: edit.name, input: edit.input, at: at(2) }, { type: 'toolResult', id: edit.id, content: 'Success.', isError: false, at: at(3) },
      { type: 'text', delta: 'The total is rounded.', at: at(4) }, { type: 'turnEnd', turnId: 's1', reason: 'endTurn', at: at(5) },
    ], Date.now()));
    let sides = await until(async () => { const s = await chat.evaluate(readSides); return s.length && s[0].rows ? s : null; }, 3000);
    if (!sides) {
      await chat.click('#log .tool .tool-head >> nth=0', { timeout: 5000 }).catch(() => {});
      sides = await until(async () => { const s = await chat.evaluate(readSides); return s.length && s[0].rows ? s : null; }, 8000);
    }
    const box = sides && sides[0];
    check(!!box && box.width < WIDE && !box.split, `in a box narrower than ${WIDE}px the change that adds and removes a line is in one column, as on a Claude Code page`, sides);
    await cx.pointerAway(chat);
    await shot('cxs2-2-one-column', { features: ['codex change box sides'], part: EDITOR,
      expect: 'The editor area split in two: on the left a Codex conversation about half the window wide, "Round the total." and an edit row for budget.py, expanded to show its lines: the removed line on a red fill and the added line on a green fill, one under the other in a single column.' });

    /* Your long message (folded, its text colour, its time in the narrow tab), then a read row, a command row and a
       small table. */
    await call('const f = vscode.workspace.workspaceFolders; return !!(f && f[0]);');
    fs.writeFileSync(path.join(folder, 'report.py'), 'print("report")\n');
    const long = Array.from({ length: 31 }, (_, i) => `Line ${i + 1} of the plan: check the October rows and the November rows.`).join('\n');
    const readCall = { id: 'rd1', name: 'shell', input: { command: "/bin/bash -lc 'cat report.py'", cwd: folder, commandActions: [{ type: 'read', command: 'cat report.py', name: 'report.py', path: path.join(folder, 'report.py') }] } };
    const shellCall = { id: 'sh1', name: 'shell', input: { command: "/bin/bash -lc 'echo totals && python3 --version'", cwd: folder, commandActions: [{ type: 'unknown', command: 'echo totals && python3 --version' }] } };
    await post(cx.viewOf([
      { type: 'userMessage', text: long, at: at(1) }, { type: 'turnStart', turnId: 'u1', at: at(1) },
      { type: 'toolCall', id: readCall.id, name: readCall.name, input: readCall.input, at: at(2) }, { type: 'toolResult', id: readCall.id, content: 'print("report")\n', isError: false, at: at(3) },
      { type: 'toolCall', id: shellCall.id, name: shellCall.name, input: shellCall.input, at: at(4) }, { type: 'toolResult', id: shellCall.id, content: 'totals\nPython 3.12.3\n', isError: false, at: at(5) },
      { type: 'text', delta: 'The rows:\n\n| Month | Rows | Sum |\n|---|---|---|\n| Oct | 12 | 412 |\n| Nov | 9 | 388 |\n', at: at(6) },
      { type: 'turnEnd', turnId: 'u1', reason: 'endTurn', at: at(7) },
    ], Date.now()));
    const user = await until(async () => { const u = await chat.evaluate(readUser); return u && u.folded && u.more ? u : null; }, 8000) || await chat.evaluate(readUser);
    check(!!user && user.folded && !!user.more && user.more.position === 'absolute' && user.more.top < user.clipBottom && user.more.top + user.more.h > user.clipBottom,
      'your long message is folded, with Show more drawn over the end of its last, faded line and no extra row under it', user);
    check(!!user && user.ink === user.strong, "its text is in the strong ink of the panel's new look, as on a Claude Code page", user && { ink: user.ink, strong: user.strong });
    check(!!user && user.timeTop != null && user.firstTop != null && user.timeTop < user.firstBottom && user.timeBottom > user.firstTop,
      'in a tab about half the window wide its time is at the start of its first line, not on a line of its own', user);
    const reads = await until(async () => { const r = await chat.evaluate(readReads); return r.length && r[0].link ? r : null; }, 5000) || await chat.evaluate(readReads);
    /* Codex names a read's file by its path relative to the folder the command ran in. */
    const relRead = { id: 'rd2', name: 'shell', input: { command: "/bin/bash -lc 'cat report.py'", cwd: folder, commandActions: [{ type: 'read', command: 'cat report.py', name: 'report.py', path: 'report.py' }] } };
    const shell = await chat.evaluate(readShell);
    const tables = await chat.evaluate(readTables);
    console.log(`  note  Codex read rows ${JSON.stringify(reads)}; command row ${JSON.stringify(shell)}; tables ${JSON.stringify(tables)}; message ${JSON.stringify(user)}`);
    await cx.pointerAway(chat);
    await shot('cxs2-3-long-message', { features: ['codex user message fold'], part: EDITOR,
      expect: 'The editor area split in two: on the left a Codex conversation about half the window wide. Your message, many lines starting "Line 1 of the plan", is a box cut off after a few lines whose last line fades out, with "Show more" at the right end of that faded line and the box ending just under it, with no empty strip below; the time is at the start of the first line. Under the message a row "Read report.py", a row "Shell echo totals && python3 --version" and the reply "The rows:" with a small table of three columns.' });

    /* A turn that changed files: its card right under the reply's words, the reply's actions under the card. */
    const diff = ['diff --git a/budget.py b/budget.py', '--- a/budget.py', '+++ b/budget.py', '@@ -1 +1,2 @@', ' def total(rows):', '+    return round(sum(rows), 2)'].join('\n');
    await post(cx.viewOf([
      { type: 'userMessage', text: 'Round the total, then read the report.', at: at(1) }, { type: 'turnStart', turnId: 'c1', at: at(1) },
      { type: 'toolCall', id: relRead.id, name: relRead.name, input: relRead.input, at: at(2) }, { type: 'toolResult', id: relRead.id, content: 'print("report")\n', isError: false, at: at(3) },
      { type: 'text', delta: 'The total is rounded.', at: at(4) },
      { type: 'other', kind: 'turn/diff/updated', title: 'Changed 1 file (+1 -0)', id: 'diff:c1', status: 'done', text: diff, detail: { files: [{ path: 'budget.py', kind: 'update', added: 1, removed: 0 }] }, at: at(5) },
      { type: 'turnEnd', turnId: 'c1', reason: 'endTurn', at: at(6) },
    ], Date.now()));
    await cx.pointerAway(chat);
    const card = await until(async () => { const c = await chat.evaluate(readCard); return c && c.acts && c.box ? c : null; }, 8000) || await chat.evaluate(readCard);
    check(!!card && card.inReply && card.beforeActs && !!card.meta && !!card.words && card.meta.bottom <= card.words.top + 0.5 && card.acts.top >= card.card.bottom - 0.5,
      "a turn's change card sits right under the reply's words, and the reply's Copy and the other buttons come after the card, as on Codex's own page; the reply's time line is over its words", card);
    check(!!card && !!card.words && card.box.top >= card.words.bottom + 0.5 && card.dot === 'none',
      "the card's box starts below the reply's words, with no dot of its own", card);
    const relReads = await until(async () => { const r = await chat.evaluate(readReads); return r.length && r[0].link ? r : null; }, 5000) || await chat.evaluate(readReads);
    console.log(`  note  Codex read row of a path from the folder ${JSON.stringify(relReads)}; card ${JSON.stringify(card)}`);
    await shot('cxs2-4-card-under-reply', { features: ['codex change card order'], part: EDITOR,
      expect: 'The editor area split in two: on the left a Codex conversation, "Round the total, then read the report.", a row "Read report.py", the reply "The total is rounded." and right under its words a card with an icon, "Edited budget.py" or the file\'s name and "+1 -0", Undo and View changes; under the card one line with small grey buttons (copy, bookmark, three dots) at its left; the time and figures in small grey type on a line of their own right over the reply\'s words. Neither the buttons nor the time are between the reply\'s words and the card.' });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await cx.dropStandIn(call);
  }
}

module.exports = { run, readStopped, readSides, readUser, readReads, readShell, readTables, readCard };
