// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A code review on a Codex conversation's page, for test/vscode/chat/run.js, as Codex's own page draws it: the prompt
 * Codex wrote for the review is drawn as a message of yours is, with the same box, type, room and colours as the
 * page's own message above it and its time on the first line; under it one line, Worked, with a chevron, folds the
 * review's work away and a click opens it on that work and folds it again; the review's reply comes after that line.
 * The conversation is a new Codex conversation on the stand-in app-server (lib/cx-timeline-rows.js), with made-up turns
 * posted to its page the way the extension posts them.
 */
const cx = require('./cx-timeline-rows');

const PROMPT = 'Review the current code changes (staged, unstaged, and untracked files) and provide prioritized findings.';
const REPLY = 'The check is right for categories that have a limit.';
const EDITOR = '#workbench\\.parts\\.editor';

/* The view of a Codex conversation with a turn of yours and a review after it, whose work is one command. */
function viewOf(now) {
  const at = (s) => now - 60000 + s * 1000;
  return cx.viewOf([
    { type: 'userMessage', text: 'Draft a dry-run for the importer.', at: at(1) },
    { type: 'turnStart', turnId: 'rv0', at: at(1) },
    { type: 'text', delta: 'Here is the plan.', at: at(2) },
    { type: 'turnEnd', turnId: 'rv0', reason: 'endTurn', at: at(3) },
    { type: 'turnStart', turnId: 'rv1', at: at(4) },
    { type: 'other', kind: 'enteredReviewMode', title: 'Code review: current changes', id: 'review:w1', status: 'running', text: PROMPT, at: at(4) },
    { type: 'toolCall', id: 'rvc1', name: 'shell', input: { command: 'git diff', commandActions: [{ type: 'unknown', command: 'git diff' }] }, at: at(5) },
    { type: 'toolResult', id: 'rvc1', content: 'diff --git a/budget.py b/budget.py', isError: false, at: at(5) },
    { type: 'other', kind: 'exitedReviewMode', title: 'Code review: current changes', id: 'review:w1', status: 'done', text: PROMPT, at: at(6) },
    { type: 'text', delta: REPLY, at: at(7) },
    { type: 'turnEnd', turnId: 'rv1', reason: 'endTurn', at: at(8) },
  ], now);
}

/* In the page: the review's prompt and the page's own message, each { box, font, line, pad, radius, edge, bar, bg, time },
   the Worked line under the prompt, the rows it folds and the reply after it. */
function readReview() {
  const log = document.getElementById('log');
  const rs = log.querySelector('.review-start');
  const look = (m) => {
    const b = m && m.querySelector('.user-box');
    if (!b) return null;
    const s = getComputedStyle(b);
    const words = m.querySelector('.bubble');
    const ws = getComputedStyle(words);
    const r = b.getBoundingClientRect();
    return { x: Math.round(r.left), w: Math.round(r.width), top: r.top, bottom: r.bottom, font: ws.fontSize, line: ws.lineHeight, pad: s.padding, radius: s.borderRadius,
      edge: s.borderTopColor, bar: `${s.borderLeftWidth} ${s.borderLeftColor}`, bg: s.backgroundColor, words: words.textContent,
      time: ((m.querySelector('.meta .time') || {}).textContent || '').trim(), timeFirst: !!m.querySelector('.fold-clip > .meta:first-child') };
  };
  const shown = (x) => !!x && getComputedStyle(x).display !== 'none' && x.getBoundingClientRect().height > 0;
  const kids = [...log.children];
  const worked = rs ? rs.nextElementSibling : null;
  const reply = kids.find((x) => x.classList.contains('reply') && x.textContent.includes('The check is right'));
  const between = worked && reply ? kids.slice(kids.indexOf(worked) + 1, kids.indexOf(reply)) : [];
  const wr = worked ? worked.getBoundingClientRect() : null;
  return {
    review: look(rs && rs.querySelector('.msg.user')),
    own: look(kids.find((x) => x.matches('.msg.user'))),
    line: !!rs && shown(rs.querySelector('.compaction-line')),
    worked: worked ? { cls: worked.className, text: (worked.querySelector('.cx-worked-label') || {}).textContent || '', chev: !!worked.querySelector('.chev'),
      top: wr.top, bottom: wr.bottom, font: getComputedStyle(worked).fontSize, color: getComputedStyle(worked).color, expanded: worked.getAttribute('aria-expanded') } : null,
    replyTop: reply ? reply.getBoundingClientRect().top : null,
    work: between.filter((x) => x.classList.contains('tool') || x.querySelector('.tool')).length,
    workShown: between.filter(shown).length,
  };
}

/* t: { page, call, check, shot, until, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, frameWith } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  try {
    const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
    const opened = await cx.codexPage(t);
    const id = opened ? await until(async () => (await activeId()) || null, 30000) : null;
    if (!check(!!opened && !!id, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const chat = await frameWith(page, 'body[data-agent="Codex"] #input', 30000, id);
    if (!check(!!chat, 'its page loads')) return;
    await chat.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), viewOf(Date.now()));
    const seen = await until(async () => { const r = await chat.evaluate(readReview); return r.review && r.own && r.worked ? r : null; }, 10000);
    if (!check(!!seen, "the page draws the review's prompt as a message of yours, with a line under it", seen || await chat.evaluate(readReview))) return;
    const { review: rv, own } = seen;
    check(rv.words === PROMPT && !seen.line, "the review's prompt is drawn in place of the review's line across the log", { words: rv.words, line: seen.line });
    const same = ['x', 'w', 'font', 'line', 'pad', 'radius', 'edge', 'bar', 'bg'].filter((k) => rv[k] !== own[k]);
    check(!same.length, 'it has the box, type, room and colours of your own message above it', { differ: same, review: rv, own });
    check(/\d\d:\d\d:\d\d$/.test(rv.time) && rv.timeFirst, 'its time is on its first line, as your message has it', { time: rv.time, first: rv.timeFirst });
    const w = seen.worked;
    check(/\bcx-worked\b/.test(w.cls) && w.text === 'Worked' && w.chev, 'under it one line, Worked, with a chevron, as a turn’s Worked for is drawn', w);
    check(w.top >= rv.bottom && seen.replyTop != null && w.bottom <= seen.replyTop, 'the line lies between the prompt and the review’s reply', { prompt: rv.bottom, line: [w.top, w.bottom], reply: seen.replyTop });
    check(w.expanded === 'false' && seen.work >= 1 && seen.workShown === 0, 'it folds the review’s work away', { expanded: w.expanded, work: seen.work, shown: seen.workShown });
    await shot('cx-cxreview-01-folded', { features: ['codex review prompt'], part: EDITOR,
      expect: `A Codex conversation in a tab: your message "Draft a dry-run for the importer." in its blue box with a bar down its left and its time on its first line, the reply "Here is the plan.", then the review's prompt "${PROMPT}" in the same kind of box, as wide, with its time on its first line; under it a grey line "Worked" with a chevron pointing right; under that the reply "${REPLY}". No line across the log saying Code review, and no Shell git diff row.` });
    await chat.evaluate(() => document.querySelector('#log .review-start + .cx-worked').click());
    const open = await until(async () => { const r = await chat.evaluate(readReview); return r.worked && r.worked.expanded === 'true' && r.workShown >= 1 ? r : null; }, 5000);
    check(!!open, 'a click on Worked opens it on the review’s work', open || await chat.evaluate(readReview));
    await chat.evaluate(() => document.querySelector('#log .review-start + .cx-worked').click());
    const folded = await until(async () => { const r = await chat.evaluate(readReview); return r.worked && r.worked.expanded === 'false' && r.workShown === 0 ? r : null; }, 5000);
    check(!!folded, 'and a second click folds it again', folded || await chat.evaluate(readReview));
    console.log(`  note  review prompt: ${JSON.stringify({ x: rv.x, w: rv.w, font: rv.font, line: rv.line, pad: rv.pad, radius: rv.radius, bar: rv.bar, time: rv.time })}; Worked: ${JSON.stringify({ font: w.font, color: w.color, h: Math.round(w.bottom - w.top) })}`);
    await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
  } finally {
    await cx.dropStandIn(call);
  }
}

module.exports = { run, viewOf, readReview };
