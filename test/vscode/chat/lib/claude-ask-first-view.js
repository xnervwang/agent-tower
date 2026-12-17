// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A request that comes before the conversation's first message, as the Claude Code panel's new look lays it out, for
 * test/vscode/chat/run.js on the stand-in claude program inside helper/claude-ask-first.js, which asks about a Bash call
 * of a long run of letters once the program has answered initialize, the model running auto mode
 * (stand-in-profiles/t2-cards-auto.js). The panel keeps its requests out of its messages, so the conversation has
 * nothing in it yet: the auto mode line stays at the top of the message box with the card over it, and the panel lays
 * out no button to the latest message, so the card's view is the log's height and 35px, at most the page's, less the
 * blocks the bar under the log shows in its flow, the line's among them, and not the 26px of that button.
 *   the page 393 wide, Dark Modern   the log holds the card alone (its pixel figure, right before it and hidden from a
 *                                    screen reader, is the card's); the line shows, inside the bar's blocks; the card has
 *                                    that view, and its command's box is held to 40% of it
 *   Light Modern                     the same view and box
 *   Manual                           the line gone and the view the page less the message box alone, still not the
 *                                    button's
 * The answer goes to the program that asked. Every length within half a pixel. The line's closed state an earlier step
 * kept is cleared first and put back after; the channel setting, the theme, the mode and the layout are put back.
 */
const path = require('path');
const { helpers } = require('./window');
const T2 = require('./t2-cards');
const { ASK } = require('../helper/claude-ask-first');
const PM = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'media', 'claude-permission-mode.js'));

const ASK_FIRST = path.join(__dirname, '..', 'helper', 'claude-ask-first.js');
const CHANNEL = 'Stand-in ask first';
const PROFILE = 't2-cards-auto';
/* The page this wide, as the chat's group beside an editor in a window of common size. */
const WIDTH = 393;
/* The panel's button to the latest message inside its 1px edge, which it does not lay out in an empty conversation. */
const PANEL_JUMP = 28 - 2;

/* In the page: the open request card's view as the card has it, the blocks the bar under the log shows in its flow (each
   inside its edges in whole pixels, as the panel's clientHeight gives them), the auto mode line and whether it lies
   inside them, the command's box, the log's rows but the working line, the queue and the card's figure, and the mode. */
function readAsk() {
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find((c) => !c.hidden && c.getClientRects().length > 0) || null;
  const inFlow = (e) => { const c = getComputedStyle(e); return c.display !== 'none' && c.position !== 'absolute' && c.position !== 'fixed'; };
  const bottom = document.getElementById('bottom');
  const blocks = [...bottom.children].filter(inFlow).map((d) => ({ name: d.id || d.className, height: d.clientHeight }));
  const line = document.querySelector('#composer > .cl-mode-line');
  const shownLine = !!line && line.getClientRects().length > 0;
  const dock = document.getElementById('dock').getBoundingClientRect();
  const lr = shownLine ? line.getBoundingClientRect() : null;
  const box = card ? card.querySelector(':scope > .perm-what.mono:not([hidden])') : null;
  /* The pixel figure on the card's top edge (media/claude-perch.js): the card's, not a row of the log. */
  const perch = document.querySelector('#log > .cc-perch');
  return {
    page: innerHeight, width: innerWidth, log: document.getElementById('log').clientHeight, blocks, under: blocks.reduce((a, b) => a + b.height, 0),
    viewSet: card ? parseFloat(card.style.getPropertyValue('--view')) : null,
    line: shownLine ? { height: lr.height, inBar: lr.top >= dock.top - 0.5 && lr.bottom <= dock.bottom + 0.5, text: line.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) } : null,
    command: box ? { max: parseFloat(getComputedStyle(box).maxHeight), height: box.getBoundingClientRect().height, full: box.hasAttribute('data-full'), text: box.textContent.slice(0, 40) } : null,
    rows: [...document.getElementById('log').children].filter((e) => e.id !== 'status' && e.id !== 'queued' && !e.hidden && !e.classList.contains('cc-perch')).map((e) => e.className),
    perch: perch ? { before: !!card && card.previousElementSibling === perch, hidden: perch.getAttribute('aria-hidden') === 'true' } : null,
    mode: document.getElementById('mode') ? document.getElementById('mode').value : '',
    dark: document.body.classList.contains('vscode-dark'), light: document.body.classList.contains('vscode-light'),
  };
}

const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
/* The view the panel gives a card in a conversation with nothing in it on page `x`: no button taken off. */
const panelView = (x) => Math.max(0, Math.min(x.log + 35, x.page) - x.under);
const round = (v) => Math.round(v * 100) / 100;
const asksAlone = (x) => !!x && x.rows.length === 1 && /\bpermission\b/.test(x.rows[0]);

/* t: { page, call, check, shot, until, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, frameWith, root } = t;
  const { setting } = helpers(call);
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const log = path.join(root, 'claude-ask-first-view.jsonl');
  const asks = path.join(root, 'claude-ask-first-view-asks.jsonl');
  /* The lines closed on this computer, as the extension keeps them (chat/src/host/claude-mode-line-kept.js): cleared
     for this step and put back after it. */
  const kept = await call(`const fs = require("fs"), path = require("path");
    const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    const K = require(path.join(e.extensionPath, "chat", "src", "host", "claude-mode-line-kept.js"));
    const file = K.fileOf();
    let text = null;
    try { text = fs.readFileSync(file, "utf8"); } catch (_) { return { file, text: null }; }
    fs.writeFileSync(file, "{}\\n");
    return { file, text };`);
  let id = '';
  try {
    /* The line's closed state in the pages' own storage, cleared on a first page. */
    const first = await T2.open(t, { channel: `${CHANNEL} (clear)`, profile: PROFILE });
    if (!first) return;
    await first.f.evaluate((keys) => { for (const k of keys) localStorage.removeItem(k); }, Object.values(PM.KEYS));
    /* A new conversation starts in the mode used last (chat/src/host/claude-settings.js), which an earlier step may have
       left other than Auto: the first page picks Auto, as the user would, and the program on it takes it. */
    await first.f.selectOption('#mode', 'auto');
    const picked = await until(() => first.f.evaluate(() => (document.getElementById('mode').value === 'auto' && !!document.querySelector('#composer > .cl-mode-line')) || null), 15000, 100);
    check(!!picked, 'Auto picked on the first page, its line shows, for the conversation the step opens to start in it', await first.f.evaluate(() => document.getElementById('mode').value));
    await first.close();

    await setting('agentTower.chat.claude.channels', [{ name: CHANNEL, program: process.execPath, args: [ASK_FIRST, T2.STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_ASK_FIRST_LOG: asks } }]);
    const known = ((await tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    let f = id ? await frameWith(page, '#input', 30000, id) : null;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', `New Claude Code Conversation opens a Claude Code chat tab on the ${CHANNEL} channel`, id)) return;

    /* The chat's group the share of the editor area that leaves its page WIDTH wide, an empty group beside it. */
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, T2.EDITOR);
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, WIDTH / area)) : 0.3;
    for (let i = 0; i < 4; i++) {
      await layout(share);
      const w = await until(async () => { const g = await frameWith(page, '#input', 15000, id); const v = g ? await g.evaluate(() => innerWidth) : 0; return v && Math.abs(v - area * share) < area * share * 0.2 ? v : null; }, 15000, 200);
      f = await frameWith(page, '#input', 15000, id) || f;
      if (!w || Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.8, Math.max(0.15, share * WIDTH / w));
    }
    await theme('Default Dark Modern');
    /* The card and the line, once the card is laid out for the blocks under it as they are. */
    const ready = (x) => asksAlone(x) && !!x.command && x.command.text.startsWith('echo abcdefghij') && !!x.line && near(x.viewSet, panelView(x));
    const x = await until(async () => { const y = await f.evaluate(readAsk); return y.dark && ready(y) ? y : null; }, 30000, 300) || await f.evaluate(readAsk);
    if (!check(asksAlone(x) && !!x.command, `before any message the program asks to run ${ASK.input.command.slice(0, 20)}…, its card alone in the log`, x)) return;
    check(!x.perch || (x.perch.before && x.perch.hidden), 'the figure on the card\'s top edge, if drawn, stands right before the card, hidden from a screen reader', x.perch);
    check(Math.abs(x.width - WIDTH) <= 1, `the page is ${WIDTH}px wide`, x.width);
    check(!!x.line && x.line.inBar && /^Auto mode is (now the default|on) · /.test(x.line.text),
      'the auto mode line stays at the top of the message box over the card, inside the bar\'s blocks: the conversation has nothing in it yet', x.line);
    check(near(x.viewSet, panelView(x)),
      `the card's view is the log's height and 35px, at most the page's, less the ${round(x.under)}px of the bar's blocks, the line's among them, and not the panel's ${PANEL_JUMP}px button: ${round(panelView(x))}px`,
      { set: x.viewSet, page: x.page, log: x.log, blocks: x.blocks, line: x.line });
    check(!!x.command && x.command.full && near(x.command.max, x.viewSet * 0.4) && x.command.height <= x.command.max + 0.5,
      `its command's box is held to 40% of the view, ${round(x.viewSet * 0.4)}px`, x.command);
    await shot('claude-ask-first-view-01-dark', { features: ['claude-ask-first-view'], part: T2.EDITOR,
      expect: `A Claude Code chat tab ${WIDTH} pixels wide in Dark Modern with no message in it: a card "Allow this bash command?" whose box holds "echo" and a run of the letters abcdefghij over many lines, cut off at the box's foot, the box about two fifths of the tab's height, the answers under it inside the card. Under the card the message box, at its top the line "Auto mode is now the default · Runs what it judges lower-risk, blocks the rest, rarely asks" (or "Auto mode is on · …") over two rows with a blue info sign, Learn more and a close cross. Not: the line missing, or the card running under the line or the message box.` });

    await theme('Default Light Modern');
    const lit = await until(async () => { const y = await f.evaluate(readAsk); return y.light && ready(y) ? y : null; }, 15000, 200) || await f.evaluate(readAsk);
    check(!!lit && lit.light && !!lit.line && near(lit.viewSet, x.viewSet) && !!lit.command && near(lit.command.max, x.command.max),
      'in Light Modern the line stays and the card\'s view and its command\'s box are those of Dark Modern', lit && { view: [x.viewSet, lit.viewSet], max: [x.command.max, lit.command && lit.command.max], line: !!lit.line });
    await shot('claude-ask-first-view-02-light', { features: ['claude-ask-first-view'], part: T2.EDITOR,
      expect: `The same Claude Code chat tab ${WIDTH} pixels wide in Light Modern: the card asking to run the long echo over the message box, its box about two fifths of the tab's height, and the auto mode line at the top of the message box under the card. Not: the line missing.` });

    /* Manual: no line, and still no button taken off. */
    const modeWas = lit.mode;
    await f.selectOption('#mode', 'default');
    const manual = await until(async () => { const y = await f.evaluate(readAsk); return y.mode === 'default' && !y.line && asksAlone(y) && near(y.viewSet, panelView(y)) ? y : null; }, 15000, 200)
      || await f.evaluate(readAsk);
    check(manual.mode === 'default' && !manual.line && near(manual.viewSet, panelView(manual)) && manual.viewSet > lit.viewSet,
      `in Manual the line goes and the card's view is the page less the bar's ${round(manual.under)}px alone, ${round(panelView(manual))}px, still not less the panel's button`,
      { set: manual.viewSet, blocks: manual.blocks, before: lit.viewSet });
    await f.selectOption('#mode', modeWas || 'auto').catch(() => {});

    /* The answer goes to the program that asked. */
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click();
    const answered = await until(() => {
      let text = '';
      try { text = require('fs').readFileSync(asks, 'utf8'); } catch (_) { return null; }
      const a = text.split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.answered);
      return a ? a.answered : null;
    }, 15000, 200);
    check(!!answered && answered.subtype === 'success' && answered.response && answered.response.behavior === 'deny',
      'No answers the request of the program that asked, as a denial', answered);
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) {
      await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => {});
      await until(async () => (((await tabs()) || []).some((x) => x.id === id) ? null : true), 10000, 200);
    }
    await setting('agentTower.chat.claude.channels', was === undefined ? null : was).catch(() => {});
    if (kept && kept.text !== null) await call('require("fs").writeFileSync(arg[0], arg[1]); return true;', [kept.file, kept.text]).catch(() => {});
  }
}

module.exports = { run, readAsk, PANEL_JUMP };
