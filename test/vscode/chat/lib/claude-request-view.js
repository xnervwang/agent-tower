// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The view of every Claude Code request card, with a command or not, as the Claude Code panel's new look works out the
 * view of a card over its message box, for test/vscode/chat/run.js on the stand-in claude program (the turn of
 * helper/stand-in-turns/claude-request-view.js), its page 393 pixels wide. The view is the log's height and the 35px
 * over it, at most the page's, less the blocks the bar under the log shows in its flow and the panel's 26px for its
 * button to the latest message; not the fade over the bar nor the 16px under the message box. The blocks are summed
 * here from the page's own boxes.
 *   the Bash of a long run of letters   its card has that view, its command's box held to 40% of it.
 *   the WebFetch of a long address      its card, which has no command, has the same view on the same page, and its
 *       address's box is held to 40% of it; on a page about three quarters as high, a view less by what the page is
 *       less; in Light Modern again the view from that read's own page and the box from that view, and the blocks under
 *       the card as high as laid out in Dark Modern (lib/claude-view-themes.js says why the two views are not compared
 *       with each other).
 * Every length within half a pixel. The channel setting, the theme, the layout and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { movedBlocks } = require('./claude-view-themes');
const { VIEW } = require('../helper/stand-in-turns/claude-request-view');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:claude-request-view]';
/* The page this wide, as the chat's group beside an editor in a window of common size. */
const WIDTH = 393;
/* The panel's button to the latest message inside its 1px edge: 28px less 2. */
const PANEL_JUMP = 28 - 2;
/* The share of its height the chat's group is given for the lower page. */
const LOWER = 0.75;

/* In the page: the open request card's view as the card has it, the blocks the bar under the log shows in its flow,
   each inside its edges in whole pixels as the panel's clientHeight gives them and as laid out, and its command's or
   its address's box. */
function readView() {
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find((c) => !c.hidden && c.getClientRects().length > 0);
  if (!card) return null;
  const inFlow = (e) => { const c = getComputedStyle(e); return c.display !== 'none' && c.position !== 'absolute' && c.position !== 'fixed'; };
  const blocks = [...document.getElementById('bottom').children].filter(inFlow)
    .map((d) => ({ name: d.id || d.className, height: d.clientHeight, laid: d.getBoundingClientRect().height }));
  const boxOf = (e) => {
    if (!e || !e.getClientRects().length) return null;
    const s = getComputedStyle(e);
    return { max: parseFloat(s.maxHeight), height: e.getBoundingClientRect().height, full: e.hasAttribute('data-full'), text: e.textContent,
      scroll: { height: e.scrollHeight, client: e.clientHeight } };
  };
  return {
    page: innerHeight, width: innerWidth, log: document.getElementById('log').clientHeight, blocks, under: blocks.reduce((a, b) => a + b.height, 0),
    viewSet: parseFloat(card.style.getPropertyValue('--view')), chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    command: boxOf(card.querySelector(':scope > .perm-what.mono:not([hidden])')), address: boxOf(card.querySelector('.perm-box-text')),
    dark: document.body.classList.contains('vscode-dark'), light: document.body.classList.contains('vscode-light'),
  };
}

const SP = require('./screen-px');
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* The view the panel would give a card over its message box on page `x`. */
const panelView = (x) => Math.max(0, Math.min(x.log + 35, x.page) - x.under - PANEL_JUMP);
const round = (v) => Math.round(v * 100) / 100;
/* The box's height at most: 40% of the view once held, 1.85 of the chat's lines more before. */
const capOf = (x, box) => x.viewSet * 0.4 + (box.full ? 0 : 1.85 * x.chat);

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  /* The chat's group `left` of the editor area's width and, under it, an empty group when `high` is less than 1. */
  const layout = (left, high) => call(`const [l, h] = arg; await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0,
    groups: [h < 1 ? { size: l, groups: [{ size: h }, { size: 1 - h }] } : { size: l }, { size: 1 - l }] }); return true;`, [left, high]);
  const log = path.join(root, 'claude-request-view.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in request view', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    /* The chat's group the share of the editor area that leaves its page WIDTH wide, an empty group beside it. */
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, WIDTH / area)) : 0.3;
    for (let i = 0; i < 4; i++) {
      await layout(share, 1);
      const w = await until(async () => { const x = await f.evaluate(() => innerWidth); return Math.abs(x - share * area) < share * area * 0.2 ? x : null; }, 5000, 200) || await f.evaluate(() => innerWidth);
      if (Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.8, Math.max(0.15, share * WIDTH / w));
    }
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);

    const went = await k.send(f, log, TURN);
    check(went && !!(await k.readIn(log, (w) => w.startsWith(TURN))), 'the message goes to the stand-in program', sentIn(log));
    /* A card read once the page has laid it out for the blocks under it as they are, or as last read. */
    const settled = async (ok) => (await until(async () => { const y = await f.evaluate(readView); return ok(y) && near(y.viewSet, panelView(y)) ? y : null; }, 5000, 200))
      || await f.evaluate(readView);

    /* The card with a command. */
    const isCommand = (y) => !!y && !!y.command && y.command.text.includes(VIEW.file) && y.command.full && y.viewSet > 0;
    const asked = await until(async () => (isCommand(await f.evaluate(readView)) ? true : null), 30000, 300);
    if (!check(!!asked, 'the turn asks to run a long run of letters, and the card holds it in its box', await f.evaluate(readView))) return;
    const x = await settled(isCommand);
    check(Math.abs(x.width - WIDTH) <= 1, `the page is ${WIDTH}px wide`, x.width);
    check(near(x.viewSet, panelView(x)),
      `the command's card has the view the panel gives a card over its message box: the log's height and 35px, at most the page's, less the ${round(x.under)}px of the bar's blocks and ${PANEL_JUMP}px, ${round(panelView(x))}px`,
      { set: x.viewSet, page: x.page, log: x.log, blocks: x.blocks });
    check(near(x.command.max, x.viewSet * 0.4) && x.command.height <= x.command.max + 0.5,
      `its command's box is held to 40% of the view, ${round(x.viewSet * 0.4)}px`, x.command);

    /* The card without a command, on the same page. */
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click();
    const isFetch = (y) => !!y && !y.command && !!y.address && y.address.text.includes('example.com/klmnopqrst') && y.viewSet > 0;
    const fetched = await until(async () => (isFetch(await f.evaluate(readView)) ? true : null), 30000, 300);
    if (!check(!!fetched, 'the next request is the WebFetch of the long address, a card with no command', await f.evaluate(readView))) return;
    const y = await settled(isFetch);
    /* Each card's view against its own page, and the blocks under the two cards compared, not the two views: two
       readings rounded apart can differ by a pixel. */
    const sameBlocks = movedBlocks(x.blocks, y.blocks);
    check(near(y.viewSet, panelView(y)) && !sameBlocks.length,
      `the card without a command has the same view, ${round(panelView(y))}px, not the page less the whole bar under the log`, { set: y.viewSet, command: x.viewSet, moved: sameBlocks, blocks: y.blocks });
    check(near(y.address.max, capOf(y, y.address)) && y.address.height <= y.address.max + 0.5,
      `its address's box is at most 40% of that view${y.address.full ? '' : ' and 1.85 lines'}, ${round(capOf(y, y.address))}px`, y.address);
    await shot('claude-request-view-01-dark', { features: ['claude-request-view'], part: EDITOR,
      expect: `A Claude Code chat tab ${WIDTH} pixels wide in Dark Modern with a card over the message box asking to fetch a page. Its box holds the long address, "https://example.com/" and a run of the letters klmnopqrst over many lines, cut off at the box's foot and scrolling in it, the box about two fifths of the tab's height; under it the answers, all inside the card; the message box under the card, its bottom about 16 pixels over the tab's foot. Above the card, the end of the declined Bash's box of letters abcdefghij and the row "Web fetch" with the address. Not: the card running under the message box, or the address shown whole.` });

    /* A lower page: the view less by what the page is less. */
    await layout(share, LOWER);
    const isLower = (z) => isFetch(z) && z.page < y.page - 20;
    const lower = await until(async () => (isLower(await f.evaluate(readView)) ? true : null), 15000, 200);
    const low = lower ? await settled(isLower) : null;
    /* The view comes from the log's and the bar's heights, each laid on whole screen pixels in a zoomed-out window: there
       it may be off the panel's sum by a screen pixel for each. */
    const nearSum = (a, b) => (PX > 1 ? typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 2 * PX : near(a, b));
    const lowMoved = low ? movedBlocks(y.blocks, low.blocks) : null;
    check(!!low && nearSum(low.viewSet, panelView(low)) && !lowMoved.length && near(low.address.max, capOf(low, low.address)),
      `on a page about ${LOWER * 100}% as high the card's view is less by what the page is less, the blocks under it laid out as before, and its address's box follows it`,
      low ? { page: [y.page, low.page], view: [y.viewSet, low.viewSet], moved: lowMoved, blocks: low.blocks, address: low.address } : await f.evaluate(readView));
    await layout(share, 1);
    await until(async () => { const z = await f.evaluate(readView); return z && z.page === y.page && near(z.viewSet, y.viewSet) ? z : null; }, 15000, 200);

    /* Light Modern: the read held to its own page, and the theme to the blocks under the card, not the two views to each
       other (lib/claude-view-themes.js). */
    await theme('Default Light Modern');
    const keeps = (z) => !!z && z.light && isFetch(z) && near(z.viewSet, panelView(z)) && near(z.address.max, capOf(z, z.address)) && !movedBlocks(y.blocks, z.blocks).length;
    const lit = await until(async () => { const z = await f.evaluate(readView); return keeps(z) ? z : null; }, 15000, 200) || await f.evaluate(readView);
    const litFetch = !!lit && lit.light && isFetch(lit);
    check(litFetch && near(lit.viewSet, panelView(lit)) && near(lit.address.max, capOf(lit, lit.address)),
      `in Light Modern the card's view is again the one its page gives a card over its message box${litFetch ? `, ${round(panelView(lit))}px (${round(y.viewSet)}px in Dark Modern)` : ''}, and its address's box follows it`,
      lit && { set: lit.viewSet, page: [y.page, lit.page], log: [y.log, lit.log], blocks: lit.blocks, address: lit.address });
    const moved = litFetch ? movedBlocks(y.blocks, lit.blocks) : null;
    check(litFetch && !moved.length,
      `Light Modern lays out the blocks under the card as Dark Modern does, each as high within half a pixel${litFetch ? `: ${lit.blocks.map((b) => `${b.name} ${round(b.laid)}px`).join(', ')}` : ''}`,
      { moved, dark: y.blocks, light: lit && lit.blocks });
    await shot('claude-request-view-02-light', { features: ['claude-request-view'], part: EDITOR,
      expect: `The same Claude Code chat tab ${WIDTH} pixels wide in Light Modern: the card over the message box asking to fetch the long address, its box about two fifths of the tab's height and scrolling, the answers under it inside the card, the message box under the card. Not: the card running under the message box.` });
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click();
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once both are denied', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) {
      await k.close(id);
      await until(async () => (((await k.tabs()) || []).some((x) => x.id === id) ? null : true), 10000, 200);
    }
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readView, PANEL_JUMP };
