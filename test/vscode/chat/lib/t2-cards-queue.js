// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The queue of Claude Code's proposed change diffs, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t2-cards.js, helper/stand-in-turns/t2-cards-queue.js). Three subagents ask to edit alpha.txt, beta.txt and
 * gamma.txt at once. While the three wait, only the first one's diff opens by itself, beside the conversation and named
 * "alpha.txt · Claude Code"; View diff on gamma's card opens gamma's. Accept Proposed Changes in alpha's title bar
 * writes alpha.txt and closes its diff, and beta's then opens by itself; Yes on beta's card writes beta.txt and closes
 * beta's; Reject Proposed Changes in gamma's title bar leaves gamma.txt as it was and closes gamma's.
 */
const C = require('./t2-cards');

const MESSAGE = '[turn:t2-cards-queue] Bump the three versions.';
/* Longer than the wait before the next request's diff opens by itself (chat/src/ui/chat-panel.js NEXT_DIFF_MS). */
const SETTLE_MS = 1500;

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder } = t;
  const { viaUi } = require('./window').helpers(call);
  const { FILES, BEFORE, AFTER } = C.turnOf('t2-cards-queue');
  C.putFiles(folder, Object.fromEntries(FILES.map((x) => [x, BEFORE])));
  const tab = (name) => `${name}${C.CLAUDE_TAB}`;
  const conv = await C.open(t, { channel: 'Stand-in cards' });
  if (!conv) return;
  const { f } = conv;
  const cardOf = (r, name) => r.cards.find((c) => c.tool === `${name}?`) || null;
  try {
    await C.send(f, MESSAGE);
    const all = await until(async () => { const r = await f.evaluate(C.readCards); return r.cards.length === 3 ? r : null; }, 30000, 300);
    if (!check(!!all && ['alpha.txt', 'beta.txt', 'gamma.txt'].every((n) => cardOf(all, n) && cardOf(all, n).label === 'Make this edit to' && cardOf(all, n).viewDiff),
      'three subagents ask to edit alpha.txt, beta.txt and gamma.txt, each card with View diff', all || await f.evaluate(C.readCards))) return;

    // TQ1. Only the head of the queue opens by itself.
    await until(async () => ((await C.diffLabels(call)).length ? true : null), 15000, 300);
    await sleep(SETTLE_MS);
    const head = await C.diffLabels(call);
    check(JSON.stringify(head) === JSON.stringify([tab('alpha.txt')]), 'while the three wait, only the first request\'s diff opens by itself', head);
    const placed = await C.diffTabs(call);
    check(placed.length === 1 && placed[0].column === 2, 'beside the conversation, in the group to its right', placed);
    await shot('cards-queue-01-head-only', { features: ['claude-diff-queue'],
      expect: 'Left, the Claude Code chat tab with the cards that wait over the message box: "Make this edit to beta.txt?" and "Make this edit to gamma.txt?" whole, each with "#from subagent Bump …" and View diff, and above them the bottom of alpha.txt\'s card, scrolled up. Right, one diff tab only, "alpha.txt · Claude Code", showing version = 1 against version = 2, with a check and a reverting arrow among the buttons at the right end of its tab row. No diff of beta.txt or gamma.txt is open.' });

    // TQ2. View diff opens any of them.
    await C.tap(f, `#log .permission:not(.settled) button.diff[data-request="${cardOf(all, 'gamma.txt').request}"]`);
    const both = await until(async () => { const d = await C.diffLabels(call); return d.length === 2 ? d : null; }, 10000, 300);
    check(JSON.stringify(both) === JSON.stringify([tab('alpha.txt'), tab('gamma.txt')]), "View diff on gamma's card opens gamma's diff, though it is not first", both || await C.diffLabels(call));

    // TQ3. Accept in alpha's title bar, and beta's opens by itself.
    const onAlpha = await C.onDiffTab(t, tab('alpha.txt'));
    const accepted = onAlpha && await viaUi('agentTower.chat.acceptProposedDiff', () => C.titleButton(page, 'Accept Proposed Changes'));
    check(!!accepted, "alpha's diff comes to the front with a click on its tab, and its title bar has Accept Proposed Changes", { onAlpha, accepted });
    const alpha = await until(() => (C.fileText(folder, FILES[0]) === AFTER ? true : null), 15000, 300);
    const next = await until(async () => { const d = await C.diffLabels(call); return JSON.stringify(d) === JSON.stringify([tab('beta.txt'), tab('gamma.txt')]) ? d : null; }, 10000, 300);
    check(!!alpha && !!next, "Accept Proposed Changes writes alpha.txt and closes its diff, and beta's, now first, opens by itself", { alpha: C.fileText(folder, FILES[0]), tabs: next || await C.diffLabels(call) });
    const groups = await C.diffTabs(call);
    check(groups.length === 2 && groups.every((x) => x.column === 2), "beta's opens in the group the other diff is in, beside the conversation, not in a group of its own further right", groups);
    await shot('cards-queue-02-next-opens', { features: ['claude-diff-queue'],
      expect: 'Left, two cards wait, "Make this edit to beta.txt?" and "Make this edit to gamma.txt?"; the alpha.txt one is gone. Right, one editor group beside the conversation, in front the diff "beta.txt · Claude Code", which opened by itself, and a tab "gamma.txt · Claude Code" beside it in the same tab row; no tab of alpha.txt and no third editor group.' });

    // TQ4. Yes on beta's card, then Reject in gamma's title bar.
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${cardOf(all, 'beta.txt').request}"]`);
    const beta = await until(async () => (C.fileText(folder, FILES[1]) === AFTER && JSON.stringify(await C.diffLabels(call)) === JSON.stringify([tab('gamma.txt')]) ? true : null), 15000, 300);
    check(!!beta, "Yes on beta's card writes beta.txt and closes its diff", { beta: C.fileText(folder, FILES[1]), tabs: await C.diffLabels(call) });
    const onGamma = await C.onDiffTab(t, tab('gamma.txt'));
    const rejected = onGamma && await viaUi('agentTower.chat.rejectProposedDiff', () => C.titleButton(page, 'Reject Proposed Changes'));
    const gone = await until(async () => ((await C.diffLabels(call)).length === 0 ? true : null), 15000, 300);
    check(!!rejected && !!gone && C.fileText(folder, FILES[2]) === BEFORE, 'Reject Proposed Changes in gamma\'s title bar leaves gamma.txt as it was and closes its diff', { rejected, tabs: await C.diffLabels(call), gamma: C.fileText(folder, FILES[2]) });
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes('Changed alpha.txt, beta.txt.') ? r : null; }, 20000, 300);
    const seen = ended || await f.evaluate(C.readCards);
    check(!!ended && !seen.broken.length && !C.BROKEN.test(seen.log) && !seen.errors.length, 'the turn ends with the two files changed, nothing drawn as a part that could not be shown and no error logged',
      { status: seen.status, broken: seen.broken, errors: seen.errors });
  } finally {
    await conv.close();
    await sleep(300);
  }
}

module.exports = { run };
