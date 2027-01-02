// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Requests of Claude Code subagents run in the background that come after the turn that started them has ended, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/t2-cards-late.js), in
 * the conversation host (agentTower.chat.runInBackground, src/agent-host/), where the window hears of the program
 * through the host: the setting is turned on and the window reloaded, and both are put back at the end. Two subagents
 * ask to edit alpha.txt and beta.txt once the turn has ended, and then the turn of another message begins and ends
 * while they wait. Yes on alpha's card still writes alpha.txt; beta's diff then opens by itself, and Accept Proposed
 * Changes in its title bar writes beta.txt, its tab closing once the answer is taken. Once both are answered, neither
 * subagent's line on the call that started it says it waits for your permission.
 */
const path = require('path');
const C = require('./t2-cards');
const tagGap = require('./card-tag-gap');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const MESSAGE = '[turn:t2-cards-late] Bump both versions in the background.';
const ANOTHER = '[turn:echo] Anything new?';

/* t: { page, call, ext, check, shot, until, sleep, frameWith, folder, root, reload, home } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder, reload, home } = t;
  const { setting, viaUi } = require('./window').helpers(call);
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const d = dirs(path.join(home, '.agent-tower'));
  const { FILES, BEFORE, AFTER, STARTED } = C.turnOf('t2-cards-late');
  const tab = (name) => `${name}${C.CLAUDE_TAB}`;
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  C.putFiles(folder, Object.fromEntries(FILES.map((x) => [x, BEFORE])));

  await setting('agentTower.chat.runInBackground', true);
  await reloaded();
  const hosted = await ext('return api.test.usesHost();');
  let conv = null;
  try {
    if (!check(hosted === true, 'with agentTower.chat.runInBackground on, after a reload the chat pages use the conversation host', hosted)) return;
    conv = await C.open(t, { channel: 'Stand-in late' });
    if (!conv) return;
    const { f } = conv;
    await C.send(f, MESSAGE);
    const waiting = await until(async () => { const r = await f.evaluate(C.readCards); return r.status !== 'working' && r.log.includes(STARTED) && r.cards.length === 2 ? r : null; }, 30000, 300);
    if (!check(!!waiting && waiting.cards.every((c) => c.label === 'Make this edit to'),
      "the turn ends, and only then two subagents run in the background ask to edit alpha.txt and beta.txt", waiting || await f.evaluate(C.readCards))) return;
    const alpha = waiting.cards.find((c) => c.tool === 'alpha.txt?');

    // TL1. Another turn begins and ends while they wait: the message and the stand-in's reply with its words.
    await C.send(f, ANOTHER);
    const again = await until(async () => { const r = await f.evaluate(C.readCards);
      return r.status !== 'working' && C.received(conv.log).includes(ANOTHER) && (r.log.match(/Anything new\?/g) || []).length >= 2 ? r : null; }, 30000, 300);
    check(!!again && again.cards.length === 2, 'the turn of another message begins and ends while the two requests wait, and both cards stay open', again || await f.evaluate(C.readCards));
    const opened = await until(async () => { const x = await C.diffLabels(call); return x.includes(tab('alpha.txt')) ? x : null; }, 10000, 300);
    check(JSON.stringify(opened) === JSON.stringify([tab('alpha.txt')]), "the first request's diff is the one open", opened || await C.diffLabels(call));
    await shot('cards-late-01-waiting', { features: ['claude-late-requests'],
      expect: 'Left, the Claude Code chat tab with two cards still waiting, "Make this edit to alpha.txt?" (it may be scrolled partly out of view at the top) and "Make this edit to beta.txt?", each with "#from subagent Bump …" and its answers, with no "View diff" line under them; under them the message "[turn:echo] Anything new?" and its reply "Anything new?", a turn that ended while the two wait. Right, the diff "alpha.txt · Claude Code" with its bar "Accept or reject this change".' });
    /* Each card names the subagent after the question, a space apart from it (lib/card-tag-gap.js). */
    const tagGaps = await f.evaluate(tagGap.readTagGaps);
    check(tagGaps.length === 2 && tagGaps.every((g) => g.gap === null || g.gap >= tagGap.ROOM),
      "on each open card of a background subagent's request, the tag that names the subagent stands a space apart from the question before it", tagGaps);

    // TL2. Yes on alpha's card, after those turns ended.
    if (alpha) await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${alpha.request}"]`);
    const wrote = await until(() => (C.fileText(folder, FILES[0]) === AFTER ? true : null), 15000, 300);
    check(!!wrote, 'Yes on the card of a background subagent\'s request, answered after another turn has ended, reaches the program: alpha.txt is written', C.fileText(folder, FILES[0]));

    // TL3. beta's diff opens by itself, and Accept in its title bar answers it; its tab closes once the answer is taken.
    const next = await until(async () => { const x = await C.diffLabels(call); return JSON.stringify(x) === JSON.stringify([tab('beta.txt')]) ? x : null; }, 15000, 300);
    check(!!next, "alpha's diff closes and beta's opens by itself", next || await C.diffLabels(call));
    const onBeta = next ? await C.onDiffTab(t, tab('beta.txt')) : false;
    const accepted = onBeta && await viaUi('agentTower.chat.acceptProposedDiff', () => C.titleButton(page, 'Accept Proposed Changes'));
    const done = await until(async () => (C.fileText(folder, FILES[1]) === AFTER && !(await C.diffLabels(call)).length ? true : null), 15000, 300);
    const cards = (await f.evaluate(C.readCards)).cards;
    check(!!accepted && !!done && !cards.length, "Accept Proposed Changes in beta's title bar reaches the program, beta.txt is written, and its tab closes with its request answered",
      { accepted, beta: C.fileText(folder, FILES[1]), tabs: await C.diffLabels(call), cards });
    const WAITS = 'Waiting for your permission';
    const settled = await until(async () => (!(await f.evaluate(C.readCards)).log.includes(WAITS) ? true : null), 5000, 300);
    check(!!settled, `once both requests are answered, neither subagent's line says "${WAITS}" any more`, (await f.evaluate(C.readCards)).log.split(WAITS).length - 1);
    await shot('cards-late-02-answered', { features: ['claude-late-requests'],
      expect: 'The Claude Code chat tab with no card waiting over the message box and no diff tab open beside it; the two Agent rows "Bump alpha.txt" and "Bump beta.txt" each have a subagent box saying "alpha.txt is at version 2." and "beta.txt is at version 2.", and neither box says "Waiting for your permission". Then the reply "Two subagents are changing the files in the background.", the message "[turn:echo] Anything new?" and its reply "Anything new?".' });
  } finally {
    if (conv) await conv.close();
    await askHost('stop', { d }).catch(() => null);
    await setting('agentTower.chat.runInBackground', false);
    await reloaded();
    check(await ext('return api.test.usesHost();') === false, 'with the setting back off, the chat pages run their engines in the window again');
    await sleep(300);
  }
}

module.exports = { run };
