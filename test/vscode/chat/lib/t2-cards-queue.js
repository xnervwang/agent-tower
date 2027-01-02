// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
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
 * leaves gamma.txt as it was and closes gamma's. No editor group is added. While several cards wait, none is laid over
 * another, with the log at its end and scrolled to its top, nor is the button to the latest message laid over them; only
 * the card the keys answer draws its lit answer, the first, or the one with the focus in it, and 4 with the focus on an
 * answer of the second card takes the focus to that card's box for other words, not to the first one's; Down there
 * goes to that card's next answer. One figure only stands on the cards' top edge, on the card held over the box.
 */
const C = require('./t2-cards');

const MESSAGE = '[turn:t2-cards-queue] Bump the three versions.';
/* Longer than the wait before the next request's diff opens by itself (chat/src/ui/chat-panel.js NEXT_DIFF_MS). */
const SETTLE_MS = 1500;
/* A file of the folder the turn does not change, open in a group of its own while the requests come. */
const NOTES = 'queue/notes.txt';
/* Each editor group's tabs, left to right: [{ label, front, preview }], and whether the group is the active one. */
const GROUPS = `return vscode.window.tabGroups.all.map((g) => ({ active: g.isActive, tabs: g.tabs.map((t) => ({ label: t.label, front: t === g.activeTab, preview: t.isPreview })) }));`;

/* In the conversation's page: the cards waiting in the log, in its order, each with its place, how its first two
   answers are drawn and whether the focus is in it; the button to the latest message's place while it shows; and the
   log's scroll. */
function readStack() {
  const log = document.getElementById('log');
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const look = (b) => { const s = getComputedStyle(b); return `${s.backgroundColor} | ${s.boxShadow} | ${s.color}`; };
  const cards = [...log.querySelectorAll(':scope > .permission:not(.settled)')].filter(shown).map((c) => {
    const r = c.getBoundingClientRect();
    const answers = [...c.querySelectorAll('.perm-actions > button[data-decision]')].filter(shown);
    return { name: ((c.querySelector('.perm-file') || {}).textContent || '').trim(), top: r.top, bottom: r.bottom,
      first: answers[0] ? look(answers[0]) : '', second: answers[1] ? look(answers[1]) : '', focus: c.contains(document.activeElement),
      box: !!c.querySelector('.perm-deny') && document.activeElement === c.querySelector('.perm-deny') };
  });
  const jump = document.getElementById('toBottom');
  const j = jump && shown(jump) && getComputedStyle(jump).visibility !== 'hidden' && Number(getComputedStyle(jump).opacity) > 0.5 ? jump.getBoundingClientRect() : null;
  return { cards, jump: j ? { top: j.top, bottom: j.bottom } : null, scroll: { top: log.scrollTop, height: log.scrollHeight, client: log.clientHeight } };
}
/* In the conversation's page: the figures drawn on the waiting cards' top edge (media/claude-perch.js), each with the
   bottom of its strip, and the top of the card drawn highest, which the keys answer and which is held over the box. */
function readFigures() {
  const log = document.getElementById('log');
  const drawn = [...log.querySelectorAll(':scope > .cc-perch')].filter((e) => e.getClientRects().length > 0 && e.dataset.off === undefined
    && getComputedStyle(e.querySelector('.cc-perch-stage')).visibility !== 'hidden');
  const tops = [...log.querySelectorAll(':scope > .permission:not(.settled)')].filter((c) => c.getClientRects().length > 0)
    .map((c) => c.getBoundingClientRect().top);
  return { figures: drawn.map((e) => Math.round(e.getBoundingClientRect().bottom)), cardTop: tops.length ? Math.round(Math.min(...tops)) : null, cards: tops.length };
}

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
  /* The cards waiting, none over another, at the log's end and with the log scrolled to its top, and the button to the
     latest message, while it shows, over them; the log is left at its end. */
  const apart = (r) => r.cards.every((c, i) => i === 0 || r.cards[i - 1].bottom <= c.top + 0.5);
  const stacked = async (what) => {
    const end = await f.evaluate(() => { const log = document.getElementById('log'); log.scrollTop = log.scrollHeight; return true; }) && await until(async () => { const r = await f.evaluate(readStack); return r.scroll.top + r.scroll.client >= r.scroll.height - 1 ? r : null; }, 3000, 100);
    check(!!end && apart(end), `${what}: at the log's end no card is laid over another`, end);
    await f.evaluate(() => { document.getElementById('log').scrollTop = 0; });
    const top = await until(async () => { const r = await f.evaluate(readStack); return r.scroll.top === 0 ? r : null; }, 3000, 100);
    const scrolls = !!end && end.scroll.height > end.scroll.client + 1;
    check(!scrolls || (!!top && apart(top)), `${what}: with the log scrolled to its top, no card is laid over another, the last one lifted onto the bar included`, { scrolls, top });
    if (scrolls) {
      const jump = await until(async () => { const r = await f.evaluate(readStack); return r.jump ? r : null; }, 3000, 100);
      check(!jump || !jump.cards.length || jump.jump.bottom <= jump.cards[0].top + 0.5, `${what}: the button to the latest message stands over the cards, not on them`, jump);
    }
    await f.evaluate(() => { const log = document.getElementById('log'); log.scrollTop = log.scrollHeight; });
    await until(async () => { const r = await f.evaluate(readStack); return r.scroll.top + r.scroll.client >= r.scroll.height - 1 ? true : null; }, 3000, 100);
    /* As the Claude Code panel draws one request at a time, one figure only, on the card held over the box: the
       others' figures, left where those cards were, would stand one over another above it. */
    const figs = await f.evaluate(readFigures);
    check(figs.cards > 1 && figs.figures.length === 1 && Math.abs(figs.figures[0] - figs.cardTop) <= 1,
      `${what}: one figure only is drawn, on the top edge of the card held over the message box`, figs);
  };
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
    /* First in that title bar, as the Claude Code panel orders its own: behind Agent Tower's and the other extensions'
       buttons VS Code would put them in the bar's ... menu once it holds nine. */
    const answerAt = ['Accept Proposed Changes', 'Reject Proposed Changes'].map((l) => shown.indexOf(l));
    const towerAt = shown.findIndex((l) => /^Agent Tower[: ]/.test(l));
    check(answerAt[0] >= 0 && answerAt[0] < answerAt[1] && (towerAt < 0 || answerAt[1] < towerAt),
      "Accept Proposed Changes, then Reject Proposed Changes, come before Agent Tower's own buttons in the diff's title bar", shown);
    /* The three waiting: none over another, and only the first, which the keys answer, with its answer lit. */
    await stacked('three cards waiting');
    const lit = await f.evaluate(readStack);
    check(lit.cards.length === 3 && lit.cards[0].first !== lit.cards[0].second && lit.cards.slice(1).every((c) => c.first === c.second),
      'with the focus in the message box only the first card, which its keys answer, draws its first answer lit; the others draw it as their other answers', lit);
    /* 4 with the focus on beta's Yes goes to beta's box, where Enter and Esc on beta go too, and beta then draws its
       answers as the one the keys answer, alpha none lit. */
    /* The page takes the keys with a click in its message box, as a person's would, and the focus then goes to beta's
       Yes, as Tab would take it there, without pressing it. */
    await f.click('#input');
    await f.focus(`#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${cardOf(all, 'beta.txt').request}"]`);
    const onBeta = await f.evaluate(() => document.hasFocus() && !!document.activeElement && document.activeElement.dataset.decision === 'allowOnce');
    if (!check(onBeta, "the focus on the second card's Yes, in the page that has the keys", onBeta)) return;
    await page.keyboard.press('4');
    const four = await until(async () => { const r = await f.evaluate(readStack); return r.cards.some((c) => c.box) ? r : null; }, 3000, 100) || await f.evaluate(readStack);
    check(four.cards.length === 3 && !four.cards[0].box && four.cards[1].box && four.cards[0].first === four.cards[0].second,
      "4 with the focus on the second card's answer takes it to that card's box for other words, not the first one's, and the first then draws none lit", four);
    /* Down on beta's Yes goes to beta's next answer, as the keys follow the card with the focus in it. */
    await f.focus(`#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${cardOf(all, 'beta.txt').request}"]`);
    await page.keyboard.press('ArrowDown');
    const down = await until(() => f.evaluate((req) => {
      const a = document.activeElement;
      return a && a.dataset && a.dataset.decision === 'allowSession' ? { decision: a.dataset.decision, request: a.dataset.request || '', mine: a.dataset.request === req } : null;
    }, cardOf(all, 'beta.txt').request), 3000, 100) || await f.evaluate(() => { const a = document.activeElement; return { tag: a && a.tagName, decision: a && a.dataset && a.dataset.decision, request: a && a.dataset && a.dataset.request }; });
    check(!!down && down.mine === true, "Down on the second card's Yes goes to that card's second answer, not nowhere nor the first card's", down);
    await f.focus('#input');
    const back = await until(async () => { const r = await f.evaluate(readStack); return r.cards.every((c) => !c.focus) && r.cards[0].first !== r.cards[0].second ? r : null; }, 3000, 100);
    check(!!back, 'the focus back in the message box, the first card draws its answer lit again', back || await f.evaluate(readStack));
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
    /* Two waiting now, beta and gamma: neither over the other, wherever the log is scrolled. */
    await stacked('two cards waiting');
    await shot('cards-queue-02-next-opens', { features: ['claude-diff-queue', 'claude-diff-group'],
      expect: 'Left, two cards wait, "Make this edit to beta.txt?" and "Make this edit to gamma.txt?", neither with a "View diff" line, one over the other with a gap between them and neither laid over the other, beta\'s "1 Yes" lit and gamma\'s not; the alpha.txt one is gone. In the middle group, the tab notes.txt alone. In the right group, the tab "alpha.txt" and, in front, the diff "beta.txt · Claude Code", which opened by itself, cut short to "beta.t…"; each group\'s tabs may wrap onto two rows. No diff tab\'s name is in italics; no diff of alpha.txt or gamma.txt is open, and there is no fourth editor group.' });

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
