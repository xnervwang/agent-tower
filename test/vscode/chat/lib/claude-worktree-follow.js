// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The In worktree bar of a Claude Code conversation that moves into a worktree with EnterWorktree, on the stand-in
 * claude program (stand-in-turns/claude-worktree-follow.js), the window's folder made a repository with a linked
 * worktree under its .claude/worktrees, where Claude Code makes them. Before the turn the page has no bar; once the
 * turn that entered the worktree ends, the bar at the top reads In worktree and the worktree's name, with Open (Open
 * worktree for a screen reader, its tip Open <name> in a new window); after a turn that left it, the bar goes. Each
 * call's row has the name the Claude Code panel's new look gives it, "Enter worktree" or "Exit worktree" and the
 * input's field it reads (the worktree's name, the action), and is open on the call's result, without the program's
 * sentence that the session now works in the worktree where the result came as one text, the box then opening the
 * whole result in an editor, and with that sentence where it came as a block of text, as the panel shows each; with no
 * box of the input. The folder is put back as it was.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { NAME, ENTERED, LEFT, TAIL, treeOf, saidOf } = require('../helper/stand-in-turns/claude-worktree-follow');

/* The bar at the top of the page: whether it shows, its words and its Open button's names. */
function readBar() {
  const bar = document.getElementById('worktreeBar');
  const open = bar ? bar.querySelector('.worktree-open') : null;
  return { shown: !!bar && !bar.hidden && bar.getClientRects().length > 0, words: bar ? bar.textContent.replace(/\s+/g, ' ').trim() : '',
    name: bar && bar.querySelector('.worktree-name') ? bar.querySelector('.worktree-name').textContent : '',
    open: open ? { text: open.textContent, label: open.getAttribute('aria-label'), title: open.title } : null, top: bar ? Math.round(bar.getBoundingClientRect().top) : -1 };
}

/* The rows of the log's calls: their names, words, whether each is open, and what the boxes of its input and result
   show. */
function readRows() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  return [...document.querySelectorAll('#log .tool:not(.other)')].filter(shown).map((r) => ({
    name: text(r.querySelector('.tool-head .tool-name')), summary: text(r.querySelector('.tool-head .tool-summary')), open: r.classList.contains('open'),
    input: shown(r.querySelector('.tool-in')) ? text(r.querySelector('.tool-in')) : '', output: shown(r.querySelector('.tool-out')) ? text(r.querySelector('.tool-out pre')) : '',
    /* Whether the box's OUT label shows, and whether its result is in the font of the row's words. */
    outLabel: (() => { const l = r.querySelector('.tool-out > .tool-row-label'); return !!l && l.getBoundingClientRect().width > 1; })(),
    outFont: (() => { const p = r.querySelector('.tool-out pre'), s = r.querySelector('.tool-head .tool-summary'); return !!p && !!s && getComputedStyle(p).fontFamily === getComputedStyle(s).fontFamily; })() }));
}

/* `folder` made a repository with one commit and the linked worktree NAME under .claude/worktrees: a function that
   undoes what it made. */
function makeTree(folder) {
  const git = (...args) => cp.execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args],
    { cwd: folder, stdio: 'pipe', encoding: 'utf8' });
  const dot = path.join(folder, '.git');
  const made = !fs.existsSync(dot);
  if (made) {
    git('init', '-q');
    fs.writeFileSync(path.join(folder, 'wt-follow.txt'), 'one line\n');
    git('add', 'wt-follow.txt');
    git('commit', '-q', '-m', 'Start');
  }
  const tree = treeOf(folder);
  git('worktree', 'add', '-q', '-b', `${NAME}-branch`, tree);
  return () => {
    try { git('worktree', 'remove', '--force', tree); } catch (_) { /* left */ }
    try { git('branch', '-q', '-D', `${NAME}-branch`); } catch (_) { /* left */ }
    if (made) {
      for (const p of [dot, path.join(folder, 'wt-follow.txt')]) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) { /* left */ } }
    }
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { check, shot, until, sleep, folder } = t;
  let undo = () => {};
  try { undo = makeTree(folder); } catch (e) { check(false, 'the window\'s folder is made a repository with a linked worktree under .claude/worktrees', String(e && e.message)); return; }
  const c = await common.open(t, 'worktree-follow');
  if (!c) { undo(); return; }
  const bar = () => c.f.evaluate(readBar);
  try {
    const before = await bar();
    check(!before.shown, 'before the conversation entered a worktree, the page has no In worktree bar', before);

    await c.send('[turn:claude-worktree-follow] enter');
    if (!check(!!(await c.ended(ENTERED)), "the message plays the stand-in's turn, an EnterWorktree call and a reply", await c.state().catch(() => null))) return;
    const shown = await until(async () => { const x = await bar(); return x.shown ? x : null; }, 10000);
    check(!!shown && shown.words.startsWith('In worktree') && shown.name === NAME,
      `once the turn that entered the worktree ends, the bar at the top reads In worktree ${NAME}`, shown || await bar());
    check(!!shown && !!shown.open && shown.open.text === 'Open' && shown.open.label === 'Open worktree' && shown.open.title === `Open ${NAME} in a new window`,
      'with Open, named Open worktree for a screen reader, its tip naming the worktree', shown && shown.open);
    /* The program may give the worktree's path with a link in it resolved, so the result is read by its start and its
       end. */
    const [intoHead] = saidOf(true, '\u0000').split('\u0000');
    const entered = (await c.f.evaluate(readRows)).find((r) => r.name === 'Enter worktree') || null;
    check(!!entered && entered.summary === NAME, `the call's row is named Enter worktree and ${NAME}, as the panel names it, not EnterWorktree`, await c.f.evaluate(readRows));
    check(!!entered && entered.open && entered.output.startsWith(intoHead) && entered.output.endsWith(`${path.basename(treeOf(folder))}.`) && !entered.output.includes(TAIL.trim().split('.')[0])
      && entered.input === '', 'open on its result, without the program\'s sentence that the session now works in the worktree, and with no box of its input', { entered, intoHead });
    check(!!entered && !entered.outLabel && entered.outFont, 'its result in the font of the row\'s words, its OUT label kept for a screen reader only', entered);
    /* The box opens the whole result in an editor, the sentence left off the box at its end, as the panel's box does
       where it leaves the sentence off. Tabs an earlier step left open are closed first. */
    const OUT_PRE = '#log .tool:not(.other) > .tool-body > .tool-out pre';
    await t.call('for (const g of vscode.window.tabGroups.all) for (const x of g.tabs) if (x.input && x.input.uri && x.input.uri.scheme === "agent-tower-content") await vscode.window.tabGroups.close(x); return true;').catch(() => {});
    const pre = c.f.locator(OUT_PRE).first();
    await pre.hover().catch(() => {});
    /* The page's own tip takes the title into data-tip while the pointer is on it (media/claude-page-tip.js). */
    const opens = await until(() => c.f.evaluate((sel) => { const b = document.querySelector(sel).closest('.tool-out'); return b.classList.contains('opens') ? { tip: b.title || b.getAttribute('data-tip') || '' } : null; }, OUT_PRE), 5000, 100);
    check(!!opens && opens.tip === 'Open in an editor', 'pointed at, its box says it opens in an editor', opens);
    await pre.click().catch(() => {});
    const tab = await until(() => t.call(`const e = vscode.window.activeTextEditor;
      return e && e.document.uri.scheme === "agent-tower-content" ? { text: e.document.getText() } : null;`), 15000, 200);
    check(!!tab && tab.text.startsWith(intoHead) && tab.text.endsWith(TAIL.trim()), 'clicked, it opens the whole result in an editor, the sentence at its end too', tab && { text: tab.text.slice(-160) });
    if (tab) await t.call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});
    await shot('claude-worktree-follow-01-entered', { features: ['claude-worktree-follow'], part: common.EDITOR,
      expect: `A Claude Code chat tab after the message "[turn:claude-worktree-follow] enter": a row "Enter worktree" with "${NAME}", open on a box that reads "Switched to worktree ${NAME} at" and the worktree's path, and the reply "${ENTERED}". At the top of the page, under the tab's header, a bar with a forked-branch icon, "In worktree", the name "${NAME}" and a small "Open" button at its right. Not: the page with no such bar, or a red error card.` });

    await c.send('[turn:claude-worktree-follow] leave');
    if (!check(!!(await c.ended(LEFT)), 'a second message plays the turn that leaves the worktree', await c.state().catch(() => null))) return;
    const gone = await until(async () => { const x = await bar(); return x.shown ? null : x; }, 10000);
    check(!!gone, 'once the turn that left the worktree ends, the bar goes', gone || await bar());
    const left = (await c.f.evaluate(readRows)).find((r) => r.name === 'Exit worktree') || null;
    const [leftHead, leftTail] = saidOf(false, '\u0000').split('\u0000');
    check(!!left && left.summary === 'keep' && left.open && left.output.startsWith(leftHead) && left.output.endsWith(leftTail) && left.input === '',
      'the call that left it has its row named Exit worktree, its action keep, and is open on its result', await c.f.evaluate(readRows));

    /* A result that came as a block of text shows whole, the sentence too, as the panel shows such a result. */
    await c.send('[turn:claude-worktree-follow] enter blocks');
    if (!check(!!(await c.ended(ENTERED)), 'a third message enters the worktree again, the call\'s result a block of text', await c.state().catch(() => null))) return;
    const again = await until(async () => { const rows = (await c.f.evaluate(readRows)).filter((r) => r.name === 'Enter worktree'); return rows.length >= 2 ? rows[rows.length - 1] : null; }, 10000);
    check(!!again && again.open && again.output.startsWith(intoHead) && again.output.endsWith(TAIL.trim()),
      'its row is open on the whole result, the sentence that the session now works in the worktree at its end', again);
    common.drewCleanly(check, await c.state(), 'the conversation that entered and left a worktree');
  } finally {
    await c.close();
    undo();
    await sleep(300);
  }
}

module.exports = { run, readBar };
