// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The queue of Claude Code's proposed change diffs, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t2-cards.js, helper/stand-in-turns/t2-cards-queue.js). Three subagents ask to edit alpha.txt, beta.txt and
 * gamma.txt at once. While the three wait, only the first one's diff opens by itself, named "alpha.txt · Claude Code",
 * in the group Claude Code's panel picks: with notes.txt in front of a second group, the text editor last in front, and
 * alpha.txt in front of a third, the third, which shows its file, as a tab of its own. No card has View diff, as the
 * panel's has none: the others' diffs wait for their turn. Accept Proposed Changes in alpha's title bar writes alpha.txt
 * and closes its diff, and beta's then opens by itself in front of the active group, the third; Yes on beta's card
 * writes beta.txt and closes beta's, and gamma's then opens by itself; Reject Proposed Changes in gamma's title bar
 * leaves gamma.txt as it was and closes gamma's. No editor group is added.
 */
const C = require('./t2-cards');

const MESSAGE = '[turn:t2-cards-queue] Bump the three versions.';
/* Longer than the wait before the next request's diff opens by itself (chat/src/ui/chat-panel.js NEXT_DIFF_MS). */
const SETTLE_MS = 1500;
/* A file of the folder the turn does not change, open in a group of its own while the requests come. */
const NOTES = 'queue/notes.txt';
/* Each editor group's tabs, left to right: [{ label, front, preview }], and whether the group is the active one. */
const GROUPS = `return vscode.window.tabGroups.all.map((g) => ({ active: g.isActive, tabs: g.tabs.map((t) => ({ label: t.label, front: t === g.activeTab, preview: t.isPreview })) }));`;

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder } = t;
  const { viaUi, setting } = require('./window').helpers(call);
  const { FILES, BEFORE, AFTER } = C.turnOf('t2-cards-queue');
  C.putFiles(folder, { ...Object.fromEntries(FILES.map((x) => [x, BEFORE])), [NOTES]: 'notes\n' });
  const tab = (name) => `${name}${C.CLAUDE_TAB}`;
  /* The message goes without the file open in the editor, whose reference would come before the turn's name, which the
     stand-in reads at the start of the message's words. */
  const attached = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.attachOpenFile").globalValue;');
  await setting('agentTower.chat.attachOpenFile', false);
  const conv = await C.open(t, { channel: 'Stand-in cards' });
  if (!conv) { await setting('agentTower.chat.attachOpenFile', attached === undefined ? null : attached).catch(() => {}); return; }
  const { f } = conv;
  const cardOf = (r, name) => r.cards.find((c) => c.tool === `${name}?`) || null;
  const ours = (g) => g.tabs.filter((x) => x.label.endsWith(C.CLAUDE_TAB));
  try {
    // TQ0. notes.txt in a second group, alpha.txt in a third, notes.txt the text editor last in front; then the
    // conversation, in the first group, in front.
    const laid = await call(`const p = require("path");
      const show = async (rel, column) => vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(p.join(arg.folder, rel))), { viewColumn: column, preview: false });
      await show(arg.notes, 2);
      await show(arg.alpha, 3);
      await vscode.commands.executeCommand("workbench.action.focusSecondEditorGroup");
      await vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup");
      ${GROUPS}`, { folder, notes: NOTES, alpha: FILES[0] });
    check(!!laid && laid.length === 3 && laid[0].active && (laid[1].tabs[0] || {}).label === 'notes.txt' && (laid[2].tabs[0] || {}).label === 'alpha.txt',
      'before the requests: the conversation in the first group, the active one; notes.txt in a second group and alpha.txt in a third', laid);
    await C.send(f, MESSAGE);
    const all = await until(async () => { const r = await f.evaluate(C.readCards); return r.cards.length === 3 ? r : null; }, 30000, 300);
    if (!check(!!all && ['alpha.txt', 'beta.txt', 'gamma.txt'].every((n) => cardOf(all, n) && cardOf(all, n).label === 'Make this edit to'),
      'three subagents ask to edit alpha.txt, beta.txt and gamma.txt', all || await f.evaluate(C.readCards))) return;

    // TQ1. Only the head of the queue opens by itself.
    await until(async () => ((await C.diffLabels(call)).length ? true : null), 15000, 300);
    await sleep(SETTLE_MS);
    const head = await C.diffLabels(call);
    check(JSON.stringify(head) === JSON.stringify([tab('alpha.txt')]), 'while the three wait, only the first request\'s diff opens by itself', head);
    const placed = await C.diffTabs(call);
    check(placed.length === 1 && placed[0].column === 3,
      'in the third group, which shows alpha.txt: not beside the conversation in the second, where the text editor last in front is, nor in a group of its own', placed);
    const first = await call(GROUPS);
    const alphaTab = first && first[2] ? ours(first[2])[0] : null;
    check(!!first && first.length === 3 && !!alphaTab && alphaTab.front && !alphaTab.preview && first[2].tabs.some((x) => x.label === 'alpha.txt'),
      "in front of alpha.txt's own tab there, as a tab of its own rather than a preview one, and no fourth group", first);
    /* As Claude Code's panel opens it, the diff leaves the focus in the conversation's message box, and its group, the
       third, is the active one, its title bar having the answers before any click on its tab. */
    const kept = await f.evaluate(() => ({ box: document.activeElement === document.getElementById('input'), page: document.hasFocus() }));
    const shown = await C.titleButtons(page);
    check(kept.box && kept.page && !!first && first[2].active && shown.includes('Accept Proposed Changes') && shown.includes('Reject Proposed Changes'),
      "the diff opening by itself leaves the focus in the conversation's message box, its group the active one with Accept Proposed Changes and Reject Proposed Changes in its title bar",
      { focus: kept, active: first && first.map((g) => g.active), buttons: shown });
    await shot('cards-queue-01-head-only', { features: ['claude-diff-queue', 'claude-diff-group'],
      expect: 'Three editor groups. Left, the Claude Code chat tab with the cards that wait over the message box: "Make this edit to beta.txt?" and "Make this edit to gamma.txt?", each with "#from subagent Bump …" and no "View diff" line under its answers, and above them the bottom of alpha.txt\'s card, scrolled up. In the middle group, notes.txt, unchanged. In the right group, whose tabs wrap onto two rows as it is narrow, the tab "alpha.txt" and, in front, one diff tab only, "alpha.txt · Claude Code" cut short to "alpha.t…", its name upright, not in italics, showing version = 1 against version = 2, with a check and a reverting arrow among the buttons at the right end of its tab row. No fourth group, and no diff of beta.txt or gamma.txt is open.' });

    // TQ2. No card has View diff, as the panel's has none.
    const views = await f.evaluate(() => [...document.querySelectorAll('#log .permission:not(.settled) button.diff')].filter((b) => b.getClientRects().length > 0).length);
    check(views === 0, 'no card waiting has a View diff line under its answers, as on the Claude Code panel', views);
    const columnOf = (list, name) => ((list || []).find((x) => x.label === tab(name)) || {}).column;

    // TQ3. Accept in alpha's title bar, and beta's opens by itself.
    const onAlpha = await C.onDiffTab(t, tab('alpha.txt'));
    const accepted = onAlpha && await viaUi('agentTower.chat.acceptProposedDiff', () => C.titleButton(page, 'Accept Proposed Changes'));
    check(!!accepted, "alpha's diff comes to the front with a click on its tab, and its title bar has Accept Proposed Changes", { onAlpha, accepted });
    const alpha = await until(() => (C.fileText(folder, FILES[0]) === AFTER ? true : null), 15000, 300);
    const next = await until(async () => { const d = await C.diffLabels(call); return JSON.stringify(d) === JSON.stringify([tab('beta.txt')]) ? d : null; }, 10000, 300);
    check(!!alpha && !!next, "Accept Proposed Changes writes alpha.txt and closes its diff, and beta's, now first, opens by itself", { alpha: C.fileText(folder, FILES[0]), tabs: next || await C.diffLabels(call) });
    const groups = await C.diffTabs(call);
    check(columnOf(groups, 'beta.txt') === 3,
      "beta's opens in the third group, the active one, whose diff was just allowed, not in a group of its own", groups);
    const after = await call(GROUPS);
    const betaTab = after && after[2] ? ours(after[2]).find((x) => x.label === tab('beta.txt')) : null;
    check(!!after && after.length === 3 && !!betaTab && betaTab.front && after.every((g) => ours(g).every((x) => !x.preview)),
      'in front of alpha.txt there, as the user goes through the diffs still, though the conversation is behind; no fourth group, and each diff a tab of its own', after);
    await shot('cards-queue-02-next-opens', { features: ['claude-diff-queue', 'claude-diff-group'],
      expect: 'Left, two cards wait, "Make this edit to beta.txt?" and "Make this edit to gamma.txt?", neither with a "View diff" line; the alpha.txt one is gone. In the middle group, the tab notes.txt alone. In the right group, the tab "alpha.txt" and, in front, the diff "beta.txt · Claude Code", which opened by itself, cut short to "beta.t…"; each group\'s tabs may wrap onto two rows. No diff tab\'s name is in italics; no diff of alpha.txt or gamma.txt is open, and there is no fourth editor group.' });

    // TQ4. Yes on beta's card, then Reject in gamma's title bar.
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${cardOf(all, 'beta.txt').request}"]`);
    const beta = await until(async () => (C.fileText(folder, FILES[1]) === AFTER && JSON.stringify(await C.diffLabels(call)) === JSON.stringify([tab('gamma.txt')]) ? true : null), 15000, 300);
    check(!!beta, "Yes on beta's card writes beta.txt and closes its diff, and gamma's, now first, opens by itself", { beta: C.fileText(folder, FILES[1]), tabs: await C.diffLabels(call) });
    const onGamma = await C.onDiffTab(t, tab('gamma.txt'));
    const rejected = onGamma && await viaUi('agentTower.chat.rejectProposedDiff', () => C.titleButton(page, 'Reject Proposed Changes'));
    const gone = await until(async () => ((await C.diffLabels(call)).length === 0 ? true : null), 15000, 300);
    check(!!rejected && !!gone && C.fileText(folder, FILES[2]) === BEFORE, 'Reject Proposed Changes in gamma\'s title bar leaves gamma.txt as it was and closes its diff', { rejected, tabs: await C.diffLabels(call), gamma: C.fileText(folder, FILES[2]) });
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes('Changed alpha.txt, beta.txt.') ? r : null; }, 20000, 300);
    const seen = ended || await f.evaluate(C.readCards);
    check(!!ended && !seen.broken.length && !C.BROKEN.test(seen.log) && !seen.errors.length, 'the turn ends with the two files changed, nothing drawn as a part that could not be shown and no error logged',
      { status: seen.status, broken: seen.broken, errors: seen.errors });
  } finally {
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && /\\/queue\\//.test(x.input.uri.path))); return true;').catch(() => false);
    await conv.close();
    await setting('agentTower.chat.attachOpenFile', attached === undefined ? null : attached).catch(() => {});
    await sleep(300);
  }
}

module.exports = { run };
