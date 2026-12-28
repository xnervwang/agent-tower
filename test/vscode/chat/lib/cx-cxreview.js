// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A code review on a Codex conversation's page, in a tab and in the side bar, for test/vscode/chat/run.js, as Codex's
 * own page draws it: the prompt Codex wrote for the review is drawn as a message of yours is, with the same box, type,
 * room and colours as the page's own message above it and its time on the first line; under it one line, Worked, with a
 * chevron, folds the review's work away and a click opens it on that work and folds it again; the review's reply comes
 * after that line. The conversation is a new Codex conversation on the stand-in app-server (lib/cx-timeline-rows.js),
 * with made-up turns posted to its page the way the extension posts them.
 */
const cx = require('./cx-timeline-rows');
const { ownTabsClosed } = require('./own-tabs');

const PROMPT = 'Review the current code changes (staged, unstaged, and untracked files) and provide prioritized findings.';
const REPLY = 'The check is right for categories that have a limit.';
const EDITOR = '#workbench\\.parts\\.editor';
const AUX = '#workbench\\.parts\\.auxiliarybar';
const SIDE = '#workbench\\.parts\\.sidebar';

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

/* Whether the Worked line, from `top` to `bottom`, lies between the prompt's box ending at `prompt` and the reply starting
   at `reply`, to within 0.5px: the page lays them edge to edge, and in a window zoomed out (lib/screen-px.js) the line's
   bottom and the reply's top it reads come out a rounding error apart, the line's the larger by some millionths. */
const lineBetween = (prompt, top, bottom, reply) => [prompt, top, bottom, reply].every((n) => typeof n === 'number')
  && top >= prompt - 0.5 && bottom <= reply + 0.5;

/* The checks on a page `chat` the review was posted to, `where` naming it ("in a tab", "in the side bar"); its look `look`
   and the screen part shown, `part`. */
async function measure(t, chat, where, look, part) {
  const { check, shot, until } = t;
  await chat.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), viewOf(Date.now()));
  const seen = await until(async () => { const r = await chat.evaluate(readReview); return r.review && r.own && r.worked ? r : null; }, 10000);
  if (!check(!!seen, `${where}: the page draws the review's prompt as a message of yours, with a line under it`, seen || await chat.evaluate(readReview))) return;
  const { review: rv, own } = seen;
  check(rv.words === PROMPT && !seen.line, `${where}: the review's prompt is drawn in place of the review's line across the log`, { words: rv.words, line: seen.line });
  const differ = ['x', 'w', 'font', 'line', 'pad', 'radius', 'edge', 'bar', 'bg'].filter((k) => rv[k] !== own[k]);
  check(!differ.length, `${where}: it has the box, type, room and colours of your own message above it`, { differ, review: rv, own });
  check(/\d\d:\d\d:\d\d$/.test(rv.time) && rv.timeFirst, `${where}: its time is on its first line, as your message has it`, { time: rv.time, first: rv.timeFirst });
  const w = seen.worked;
  check(/\bcx-worked\b/.test(w.cls) && w.text === 'Worked' && w.chev, `${where}: under it one line, Worked, with a chevron, as a turn’s Worked for is drawn`, w);
  check(lineBetween(rv.bottom, w.top, w.bottom, seen.replyTop), `${where}: the line lies between the prompt and the review’s reply`, { prompt: rv.bottom, line: [w.top, w.bottom], reply: seen.replyTop });
  check(w.expanded === 'false' && seen.work >= 1 && seen.workShown === 0, `${where}: it folds the review’s work away`, { expanded: w.expanded, work: seen.work, shown: seen.workShown });
  /* The pictures are named where they are taken, as the feature list looks for them. */
  const pic = { features: ['codex review prompt'], part,
    expect: `A Codex conversation ${where}: your message "Draft a dry-run for the importer." in its box of Codex's green, a faint green fill with a green bar down its left, and its time on its first line, the reply "Here is the plan.", then the review's prompt "${PROMPT}" in the same kind of box, as wide, with its time on its first line; under it a grey line "Worked" with a chevron pointing right; under that the reply "${REPLY}". No line across the log saying Code review, and no Shell git diff row.` };
  if (look === 'cx-cxreview-02-side') await shot('cx-cxreview-02-side', pic);
  else await shot('cx-cxreview-01-folded', pic);
  await chat.evaluate(() => document.querySelector('#log .review-start + .cx-worked').click());
  const open = await until(async () => { const r = await chat.evaluate(readReview); return r.worked && r.worked.expanded === 'true' && r.workShown >= 1 ? r : null; }, 5000);
  check(!!open, `${where}: a click on Worked opens it on the review’s work`, open || await chat.evaluate(readReview));
  await chat.evaluate(() => document.querySelector('#log .review-start + .cx-worked').click());
  const folded = await until(async () => { const r = await chat.evaluate(readReview); return r.worked && r.worked.expanded === 'false' && r.workShown === 0 ? r : null; }, 5000);
  check(!!folded, `${where}: and a second click folds it again`, folded || await chat.evaluate(readReview));
  const pick = (b) => ({ w: b.w, font: b.font, line: b.line, pad: b.pad, radius: b.radius, edge: b.edge, bar: b.bar, time: b.time });
  console.log(`  note  ${where}: review prompt ${JSON.stringify(pick(rv))}; your message ${JSON.stringify(pick(own))}; Worked ${JSON.stringify({ font: w.font, color: w.color, h: Math.round(w.bottom - w.top) })}`);
}

/* The frame of the side bar's page that has `selector`, of a Codex page: the one whose webview lies over `area`. */
function inSide(t, area, selector, ms) {
  const { page, until } = t;
  return until(async () => {
    const box = await page.locator(area).first().boundingBox().catch(() => null);
    if (!box) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$(selector)) || (await fr.evaluate(() => document.body.dataset.agent || '')) !== 'Codex') continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= box.x && b.x + b.width / 2 <= box.x + box.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, ext, check, until, frameWith } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  try {
    const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
    const opened = await cx.codexPage(t);
    const id = opened ? await until(async () => (await activeId()) || null, 30000) : null;
    if (!check(!!opened && !!id, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const chat = await frameWith(page, 'body[data-agent="Codex"] #input', 30000, id);
    if (!check(!!chat, 'its page loads')) return;
    await measure(t, chat, 'in a tab', 'cx-cxreview-01-folded', EDITOR);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});

    /* The same in the side bar, where a new conversation is Codex's while Codex is the engine for new ones. */
    const where = typeof ext === 'function' ? await ext('return api.test.sidebar();').catch(() => null) : null;
    if (!check(!!where && !!where.viewId, 'the chat view is in a side bar', where)) return;
    const area = /Secondary$/.test(where.viewId) ? AUX : SIDE;
    const engineWas = await call('const i = vscode.workspace.getConfiguration("agentTower.chat").inspect("engine"); return i ? i.globalValue : undefined;');
    const setEngine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg, vscode.ConfigurationTarget.Global); return true;', v);
    const openWas = await page.locator(area).first().isVisible().catch(() => false);
    try {
      await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
      await setEngine('codex');
      await call(`await vscode.commands.executeCommand("${where.viewId}.focus"); return true;`).catch(() => {});
      const side = await inSide(t, area, '#input', 45000);
      if (check(!!side, 'with Codex for new conversations, the side bar shows a new Codex conversation\'s page', where)) await measure(t, side, 'in the side bar', 'cx-cxreview-02-side', area);
    } finally {
      await setEngine(engineWas);
      await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
      /* The side bar closed again where it was not open: one left open takes room from the editor area of the steps
         after this one. */
      if (!openWas) {
        await call('await vscode.commands.executeCommand(arg); return true;', area === AUX ? 'workbench.action.closeAuxiliaryBar' : 'workbench.action.closeSidebar').catch(() => {});
        const shut = await until(async () => (!(await page.locator(area).first().isVisible().catch(() => false)) ? true : null), 5000);
        check(!!shut, 'the side bar is closed again, as it was before the step');
      }
    }
  } finally {
    await cx.dropStandIn(call);
  }
}

/* Its tab is closed however the step ends, by the id it is named by (lib/own-tabs.js). */
module.exports = { run: ownTabsClosed(run), viewOf, readReview, lineBetween };
