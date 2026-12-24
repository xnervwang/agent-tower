// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line down a turn's steps on a Claude Code page, for test/vscode/chat/run.js, as the Claude Code panel's new look
 * draws its rail (media/chat.js markLines, chat-look.css, claude-chat.css, claude-call-says.css). A new Claude Code
 * conversation's page is given one turn's rows, the extension's view of the turn's events posted to it as the extension
 * posts them (chat/src/ui/view-model.js): a one-line remark said with the command after it, a subagent's call and the
 * report it handed back, a command, the end of a background command the program told the model of while the turn ran,
 * a call a PreToolUse hook refused, another remark with its command, and a reply of two paragraphs.
 *   Focus view off  each remark is a step: a dot in the resting ink, its words right of the line; the line runs from
 *                   the first remark down to the last command without a break, past the report's folded line and the
 *                   background command's end, drawn the whole height of each; the refused call's dot is the warning
 *                   mark, not the failed one; the reply stays off the line
 *   Focus view on   the folded rows of the calls and the remarks between them are joined by the line too; the row of
 *                   the run with the refused call says it was blocked and has the warning dot
 * Rows are measured in the page; colours are compared with one another, not with set values. Focus view goes back as it
 * was.
 */
const path = require('path');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));
const { withClaudeProgram } = require('./claude-program');

const EDITOR = '#workbench\\.parts\\.editor';
const RAIL = Object.freeze({
  ask: 'Check the build.',
  remarks: Object.freeze(['I will list the sources first.', 'Now the status.']),
  report: 'The change looks fine.',
  task: 'Background command "Watch the build" completed (exit code 0)',
  hook: 'PreToolUse:mcp__review__publish hook error: publish after the review',
  reply: 'The build is green.\n\nThe review is not published yet.',
});
const TRUST = 'Trust this folder in Claude Code?';

/* The turn's events as Claude Code's engine gives them. */
function events(at) {
  return [
    { type: 'userMessage', text: RAIL.ask, at },
    { type: 'turnStart', turnId: 'rs1', at },
    { type: 'text', delta: RAIL.remarks[0], replyId: 'rs-m1', at: at + 100 },
    { type: 'toolCall', id: 'rs-c1', name: 'Bash', input: { command: 'ls src', description: 'List the sources' }, replyId: 'rs-m1', at: at + 200 },
    { type: 'toolResult', id: 'rs-c1', content: 'a.js', at: at + 300 },
    { type: 'toolCall', id: 'rs-c2', name: 'Agent', input: { description: 'Review the change', prompt: 'Review it.', subagent_type: 'general-purpose' }, replyId: 'rs-m2', at: at + 400 },
    { type: 'toolResult', id: 'rs-c2', content: RAIL.report, at: at + 500 },
    { type: 'userMessage', synthetic: true, origin: 'subagent-report', from: 'Review the change', agentId: 'rs-c2', text: RAIL.report, at: at + 550 },
    { type: 'reasoning', delta: 'The review is in; the tests are next.', at: at + 560 },
    { type: 'toolCall', id: 'rs-c3', name: 'Bash', input: { command: 'npm test', description: 'Run the tests' }, replyId: 'rs-m3', at: at + 600 },
    { type: 'toolResult', id: 'rs-c3', content: 'ok', at: at + 700 },
    { type: 'userMessage', synthetic: true, origin: 'task-notification', at: at + 750,
      text: `<task-notification>\n<task-id>bg1</task-id>\n<status>completed</status>\n<summary>${RAIL.task}</summary>\n</task-notification>` },
    { type: 'toolCall', id: 'rs-c4', name: 'mcp__review__publish', input: { id: 1 }, replyId: 'rs-m4', at: at + 800 },
    { type: 'toolResult', id: 'rs-c4', isError: true, content: RAIL.hook, endWord: 'Blocked', turnedDown: true, at: at + 900 },
    { type: 'text', delta: RAIL.remarks[1], replyId: 'rs-m5', at: at + 950 },
    { type: 'toolCall', id: 'rs-c5', name: 'Bash', input: { command: 'git status --short', description: 'Show the changes' }, replyId: 'rs-m5', at: at + 1000 },
    { type: 'toolResult', id: 'rs-c5', content: ' M a.js', at: at + 1100 },
    { type: 'text', delta: RAIL.reply, replyId: 'rs-m6', at: at + 1200 },
    { type: 'turnEnd', turnId: 'rs1', reason: 'endTurn', at: at + 1300 },
  ];
}

/* In the page: the log's rows that show, from the first after your message, each with its kind, its place on the line
   (data-steps), its box, its dot (shown or not, its ink, its middle and its left), the line its row draws (the
   ::after's display, or a background the whole height of the row), where its words start and its words; and the ink of
   a failed call's dot and of the warning mark, from rows made for the purpose and taken out again. */
function readRail(texts) {
  const log = document.getElementById('log');
  const shown = (n) => !!n && !n.classList.contains('log-block') && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' && n.id !== 'status' && n.id !== 'queued';
  const kind = (n) => (n.classList.contains('focus-line') ? 'fold' : n.matches('.msg.user.line-msg') ? 'folded-msg' : n.matches('.msg.user') ? 'user'
    : n.matches('.msg.reply.remark-step') ? 'remark' : n.matches('.msg.reply') ? 'reply' : n.classList.contains('notice') ? 'notice'
      : n.classList.contains('tool') ? 'tool' : n.classList.contains('figures-row') ? 'figures' : 'other');
  const rows = [...log.querySelectorAll('#log > *, #log > .log-block > *')].filter(shown).map((n) => {
    const r = n.getBoundingClientRect();
    const d = getComputedStyle(n, '::before');
    const a = getComputedStyle(n, '::after');
    const md = n.querySelector(':scope > .md');
    const words = md ? md.getBoundingClientRect() : null;
    const bg = getComputedStyle(n).backgroundImage;
    return { kind: kind(n), steps: n.dataset.steps || '', top: r.top, bottom: r.bottom, left: r.left,
      dot: { shown: d.display !== 'none' && parseFloat(d.width) > 0, ink: d.backgroundColor, mid: r.top + parseFloat(d.top) + parseFloat(d.height) / 2, x: r.left + parseFloat(d.left) + parseFloat(d.width) / 2 },
      line: { after: a.display !== 'none', through: /gradient/.test(bg), lineX: r.left + parseFloat(a.left) + 0.5 },
      wordsLeft: words ? words.left - r.left : null, blocked: n.classList.contains('auto-blocked'), state: (/\bstate-(\w+)/.exec(n.className) || [])[1] || '',
      text: (n.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160) };
  });
  const first = rows.findIndex((x) => x.kind === 'user' && x.text.includes(texts.ask));
  /* A failed call's dot and the warning mark, as the page draws them. */
  const probe = (cls) => { const n = document.createElement('div'); n.className = cls; log.append(n); const c = getComputedStyle(n, '::before').backgroundColor; n.remove(); return c; };
  return { focus: document.body.classList.contains('focus-view'), rows: first >= 0 ? rows.slice(first + 1) : rows,
    failedInk: probe('tool tl state-error'), warnInk: probe('tool tl state-error auto-blocked') };
}

/* Whether the rows from the first step to the last are one line: each a step on it or a row it runs through (which
   draws the line beside it), each step's place first, mid and last in order, and no room between two of them where
   nothing is drawn. */
function oneLine(rows) {
  const on = rows.filter((r) => r.steps);
  if (on.length < 2 || on[0].steps !== 'first' || on[on.length - 1].steps !== 'last') return false;
  const a = rows.indexOf(on[0]), b = rows.indexOf(on[on.length - 1]);
  const span = rows.slice(a, b + 1);
  return span.every((r, i) => (i === 0 ? r.steps === 'first' : i === span.length - 1 ? r.steps === 'last' : r.steps === 'mid' || r.steps === 'through'))
    && span.every((r, i) => i === 0 || r.top - span[i - 1].bottom <= 0.5)
    && span.filter((r) => r.steps === 'through').every((r) => r.line.through || r.line.after);
}

async function run(t) {
  await withClaudeProgram(t, () => steps(t));
}

async function steps(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");').catch(() => {});
  const tab = await until(async () => (await activeId()) || null, 30000);
  const chat = tab ? await frameWith(page, '#input', 30000, tab) : null;
  const on = chat ? await chat.evaluate(() => document.body.dataset.agent || '') : '';
  if (!check(!!chat && on === 'Claude Code', 'rail steps: a new Claude Code conversation\'s page opens', { tab, on })) return;
  /* Claude Code's question about the folder, which the run's home has no record of: Cancel, so nothing starts. */
  const trustBox = page.locator('.monaco-dialog-box', { hasText: TRUST });
  if (await until(async () => ((await trustBox.count()) > 0) || null, 20000)) await trustBox.locator('.monaco-button', { hasText: 'Cancel' }).first().click();
  await until(async () => ((await trustBox.count()) === 0) || null, 5000);
  const signIn = () => { const p = document.getElementById('clSignIn'); return !!p && !p.hidden && !!p.getClientRects().length; };
  if (await until(() => chat.evaluate(signIn).catch(() => false).then((x) => x || null), 10000)) {
    await chat.locator('#clSignIn button', { hasText: 'Cancel' }).first().click().catch(() => {});
    await until(async () => (!(await chat.evaluate(signIn).catch(() => false))) || null, 5000);
  }
  const setFocus = async (want) => {
    if (((await chat.evaluate(() => document.body.classList.contains('focus-view'))) === want)) return true;
    await chat.evaluate(() => { const b = [...document.querySelectorAll('button.tool-btn.toggle')].find((x) => /focus/i.test(x.getAttribute('aria-label') || x.title || '')); if (b) b.click(); });
    return !!await until(async () => ((await chat.evaluate(() => document.body.classList.contains('focus-view'))) === want) || null, 5000);
  };
  const focusWas = await chat.evaluate(() => document.body.classList.contains('focus-view'));
  try {
    await setFocus(false);
    /* The extension's view of the turn, posted as one update with the turn's head. */
    let st = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
    st = vm.reduceAll(events(Date.now() - 60000), st, Date.now());
    const view = vm.toView(st);
    const msg = { type: 'update', now: Date.now(), items: view.items.map((it) => ({ ...it, id: `rs-${it.id}` })), head: view.head };
    await chat.evaluate((data) => window.dispatchEvent(new MessageEvent('message', { data })), msg);
    const read = () => chat.evaluate(readRail, { ask: RAIL.ask }).catch(() => null);
    const drawn = await until(async () => { const r = await read(); return r && r.rows.some((x) => x.text.includes(RAIL.reply.split('\n')[0])) && r.rows.filter((x) => x.kind === 'remark').length === 2 ? r : null; }, 20000, 200) || await read();
    await chat.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = 0; }).catch(() => {});
    await sleep(300);
    const off = await read() || drawn;
    console.log(`  note  claude-rail-steps, Focus view off: ${JSON.stringify(off && off.rows.map((r) => [r.kind, r.steps, r.state, r.text.slice(0, 30)]))}`);

    // RS1. Focus view off.
    const remarks = off ? off.rows.filter((r) => r.kind === 'remark') : [];
    const tools = off ? off.rows.filter((r) => r.kind === 'tool') : [];
    check(remarks.length === 2 && remarks.every((r) => RAIL.remarks.some((w) => r.text.includes(w))),
      'rail steps: each one-line remark said with the command after it is drawn as a step', off && off.rows.map((r) => [r.kind, r.text.slice(0, 40)]));
    check(remarks.length === 2 && remarks.every((r) => r.dot.shown && r.dot.ink !== tools[0].dot.ink && r.dot.ink !== off.failedInk && r.wordsLeft >= 15 && Math.abs(r.dot.x - r.line.lineX) <= 1),
      'rail steps: a remark has a dot on the line, in another ink than a done call\'s, and its words right of the line', remarks.map((r) => ({ dot: r.dot, wordsLeft: r.wordsLeft, lineX: r.line.lineX, call: tools[0] && tools[0].dot.ink })));
    check(!!off && oneLine(off.rows),
      'rail steps: the line runs from the first remark to the last command without a break, past the subagent\'s report and the background command\'s end', off && off.rows.map((r) => ({ kind: r.kind, steps: r.steps, top: r.top, bottom: r.bottom, through: r.line.through })));
    const report = off ? off.rows.find((r) => r.kind === 'folded-msg') : null;
    const task = off ? off.rows.find((r) => r.kind === 'notice' && r.text.includes('Watch the build')) : null;
    check(!!report && report.steps === 'through' && report.line.through && !!task && task.steps === 'through' && task.line.through,
      'rail steps: the subagent\'s report and the background command\'s end are no steps: the line is drawn the whole height of each', { report, task });
    const hooked = off ? off.rows.find((r) => r.kind === 'tool' && r.text.includes('publish')) : null;
    check(!!hooked && hooked.blocked && hooked.dot.shown && hooked.dot.ink === off.warnInk && hooked.dot.ink !== off.failedInk && !!hooked.steps,
      'rail steps: the call a hook refused has the warning dot, not a failed call\'s, on the line', { hooked, warn: off && off.warnInk, failed: off && off.failedInk });
    const words = off ? off.rows.find((r) => r.kind === 'reply' && r.text.includes(RAIL.reply.split('\n')[0])) : null;
    check(!!words && !words.steps && !words.dot.shown, 'rail steps: the reply of two paragraphs after the steps stays off the line, with no dot', words);
    await shot('claude-rail-steps-01-focus-off', { features: ['claude-rail-steps'], part: EDITOR,
      expect: `A Claude Code conversation: your message "${RAIL.ask}", then "${RAIL.remarks[0]}" with a small grey dot at the left of its words on the thin vertical line, the command "List the sources" with a green dot, the subagent row "Review the change", a small grey line "Report from Review the change" with the vertical line running past it, the command "Run the tests", a small grey line about "Watch the build" with the vertical line running past it, the row of mcp__review__publish with a yellow dot and "Blocked", "${RAIL.remarks[1]}" with a grey dot, the command "Show the changes", then "${RAIL.reply.split('\n')[0]}" at the left edge with no dot. One unbroken thin line joins every dot from the first remark to the last command. Not: a remark at the left edge without a dot, a gap in the line at the report or at the background command's line, a red dot on the refused call.` });

    // RS2. Focus view on.
    const focused = await setFocus(true);
    check(focused, 'rail steps: Focus view turns on from its button');
    const onv = await until(async () => { const r = await read(); return r && r.focus && r.rows.some((x) => x.kind === 'fold') ? r : null; }, 10000, 200) || await read();
    console.log(`  note  claude-rail-steps, Focus view on: ${JSON.stringify(onv && onv.rows.map((r) => [r.kind, r.steps, r.state, r.text.slice(0, 40)]))}`);
    const folds = onv ? onv.rows.filter((r) => r.kind === 'fold') : [];
    const fremarks = onv ? onv.rows.filter((r) => r.kind === 'remark') : [];
    check(fremarks.length === 2 && fremarks.every((r) => r.dot.shown) && folds.length >= 2,
      'rail steps, Focus view on: the remarks stay steps between the folded rows of the calls', onv && onv.rows.map((r) => [r.kind, r.steps, r.text.slice(0, 40)]));
    check(!!onv && oneLine(onv.rows), 'rail steps, Focus view on: one line joins the remarks and the folded rows', onv && onv.rows.map((r) => ({ kind: r.kind, steps: r.steps, top: r.top, bottom: r.bottom, through: r.line.through })));
    const blockedFold = folds.find((r) => /\bblocked\b/.test(r.text));
    check(!!blockedFold && !/\bfailed\b/.test(blockedFold.text) && blockedFold.state === 'warning' && blockedFold.dot.ink === onv.warnInk && blockedFold.dot.ink !== onv.failedInk,
      'rail steps, Focus view on: the folded row of the run with the refused call says it was blocked, not failed, and has the warning dot', { blockedFold, folds: folds.map((r) => [r.text, r.state, r.dot.ink]), warn: onv && onv.warnInk });
    await chat.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = 0; }).catch(() => {});
    await sleep(300);
    await shot('claude-rail-steps-02-focus-on', { features: ['claude-rail-steps'], part: EDITOR,
      expect: `The same conversation with Focus view on: your message "${RAIL.ask}", "${RAIL.remarks[0]}" with a small grey dot, folded rows of the calls ("Ran a command", "Ran an agent" and the like) with their dots, one of them ending "· 1 blocked" or "· blocked" with a yellow dot, "${RAIL.remarks[1]}" with a grey dot, and a thin vertical line joining all these dots without a break; then "${RAIL.reply.split('\n')[0]}" at the left edge with no dot. Not: a red dot or the word "failed" on the row with the refused call, a remark at the left edge without a dot, a break in the line.` });
  } finally {
    await setFocus(focusWas).catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
  }
}

module.exports = { run, events, RAIL };
