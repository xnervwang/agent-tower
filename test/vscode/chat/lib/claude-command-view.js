// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The view of Claude Code's command card, from which its command box's height at most is worked out, as the Claude Code
 * panel's new look works it out, for test/vscode/chat/run.js on the stand-in claude program (the turn of
 * helper/stand-in-turns/claude-command-cap.js), its page 346 pixels wide. The view is the log's height and the 35px over
 * it, at most the page's (its body's when that is more, as the panel takes its root's), less the blocks under the card
 * as the panel sums them: the message box and the rows over it, and the panel's button to the latest message, 28px
 * high inside a 1px edge, which it lays out even while it is hidden and which a zoomed-out window draws on one screen
 * pixel (lib/claude-command-end.js viewFrom, lib/screen-px.js). The fade over the bar, the 16px under the message box
 * and a menu placed over it are not among them. The blocks are summed here from the page's own boxes.
 *   a long run of letters   the box held to 40% of the view, scrolling, no higher than that, as the card may squeeze it,
 *       on the page as high as the editor area and on one about three quarters of that, whose view is less by what the
 *       page is less.
 *   a short run of letters  the box at most 40% of the view and 1.85 of the chat's lines, not held, in Dark Modern and in
 *       Light Modern: in each the view from that read's own page, and the blocks under the card as high in Light Modern
 *       as laid out in Dark Modern (lib/claude-view-themes.js says why the two views are not compared with each other).
 * Every length within half a pixel, or one screen pixel where the window is zoomed out. The channel setting, the theme,
 * the layout and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { movedBlocks } = require('./claude-view-themes');
const { viewFrom } = require('./claude-command-end');
const SP = require('./screen-px');
const { CAP } = require('../helper/stand-in-turns/claude-command-cap');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:claude-command-cap]';
/* The page this wide, as the page whose figures were taken from the panel. */
const WIDTH = 346;
/* The share of its height the chat's group is given for the second view. */
const LOWER = 0.75;

/* In the page: the open command card's view as the page gives it, the blocks under the card from the page's boxes, the
   body's height, a 1px edge as the screen draws it, the command's box. */
function readView() {
  const box = document.querySelector('.permission:not(.settled) .perm-what.mono');
  if (!box || !box.getClientRects().length) return null;
  const card = box.closest('.permission');
  const log = document.getElementById('log');
  /* The blocks under the card: those the bar under the log shows in its flow, each inside its edges, in whole pixels as
     the panel's clientHeight gives them, and as laid out; not the bar's own room around them, nor a menu or a button
     placed over them. */
  const inFlow = (e) => { const c = getComputedStyle(e); return c.display !== 'none' && c.position !== 'absolute' && c.position !== 'fixed'; };
  const blocks = [...document.getElementById('bottom').children].filter(inFlow)
    .map((d) => ({ name: d.id || d.className, height: d.clientHeight, laid: d.getBoundingClientRect().height }));
  const c = getComputedStyle(box);
  const r = box.getBoundingClientRect();
  /* A 1px edge as drawn: one screen pixel where the window is zoomed out, else 1px (screen-px.js edge). */
  const edge = typeof devicePixelRatio === 'number' && devicePixelRatio > 0 && 1 / devicePixelRatio > 1 ? 1 / devicePixelRatio : 1;
  return {
    page: innerHeight, body: document.body.offsetHeight || 0, edge, width: innerWidth, log: log.clientHeight, blocks, under: blocks.reduce((a, b) => a + b.height, 0),
    viewSet: parseFloat(card.style.getPropertyValue('--view')), chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    max: parseFloat(c.maxHeight), full: box.hasAttribute('data-full'), takes: card.dataset.commandTakes || '', height: r.height,
    scroll: { height: box.scrollHeight, client: box.clientHeight }, text: box.textContent, dark: document.body.classList.contains('vscode-dark'),
    light: document.body.classList.contains('vscode-light'),
  };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* The view the panel would give a card on page `x`, as readView reads it. */
const panelView = (x) => viewFrom({ log: x.log, page: x.page, body: x.body, blocks: x.under, edge: x.edge });
const round = (v) => Math.round(v * 100) / 100;
/* The panel's button to the latest message as `x` says the page draws its edge. */
const jumpOf = (x) => `the panel's button to the latest message inside its ${round(x.edge || 1)}px edge`;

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
  const log = path.join(root, 'claude-command-view.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in command view', '', log);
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

    const went = await k.send(f, log, `${TURN} tall=3000 mid=200`);
    check(went && !!(await k.readIn(log, (w) => w.startsWith(TURN))), 'the message goes to the stand-in program', sentIn(log));
    /* A card read once the page has laid it out for the blocks under it as they are, or as last read. */
    const settled = async (ok) => (await until(async () => { const y = await f.evaluate(readView); return ok(y) && near(y.viewSet, panelView(y)) ? y : null; }, 5000, 200))
      || await f.evaluate(readView);
    const isTall = (y) => !!y && y.text.includes(CAP.tallFile) && y.full && y.viewSet > 0;
    const tall = await until(async () => (isTall(await f.evaluate(readView)) ? true : null), 30000, 300);
    if (!check(!!tall, 'the turn asks to run a long run of letters, and the card holds it in its box', await f.evaluate(readView))) return;
    const x = await settled(isTall);
    check(Math.abs(x.width - WIDTH) <= 1, `the page is ${WIDTH}px wide`, x.width);
    check(near(x.viewSet, panelView(x)),
      `the card's view is the log's height and 35px, at most the page's, less the ${round(x.under)}px of the blocks under the card and ${jumpOf(x)}: ${round(panelView(x))}px`,
      { set: x.viewSet, page: x.page, body: x.body, log: x.log, edge: x.edge, blocks: x.blocks });
    check(near(x.max, x.viewSet * 0.4) && x.height <= x.max + 0.5 && x.scroll.height > x.scroll.client + 1,
      `the long command's box is held to 40% of the view, ${round(x.viewSet * 0.4)}px, no higher than that, and scrolls`, { max: x.max, height: x.height, scroll: x.scroll });
    await shot('claude-command-view-01-dark', { features: ['claude-command-view'], part: EDITOR,
      expect: `A Claude Code chat tab ${WIDTH} pixels wide in Dark Modern with the card "Allow this bash command?" over the message box. Its command box starts "$ echo" and goes on with a long run of the letters abcdefghij over about ten lines, each after a small ↳, cut off at the box's foot, with a thin scrollbar at the box's far right near the top of its track. Joined under the box, a row with a ↳, "More" and an arrow pointing down at its left, "End of command" in grey at its right, and under both the end of the command after "…", ending "> ${CAP.tallFile}". Under the row "Write a long run of letters", then the answers 1 to 4, all inside the card; the message box under the card, its bottom about 16 pixels over the tab's foot. No line of the command shows under the row, and the card does not run under the message box.` });

    /* A lower page: the view less by what the page is less, the box held to its 40%. */
    await layout(share, LOWER);
    const isLower = (y) => isTall(y) && y.page < x.page - 20;
    const lower = await until(async () => (isLower(await f.evaluate(readView)) ? true : null), 15000, 200);
    const low = lower ? await settled(isLower) : null;
    check(!!low && near(low.viewSet, panelView(low)) && near(low.max, low.viewSet * 0.4),
      `on a page about ${LOWER * 100}% as high the view is again the page less the blocks under the card and ${jumpOf(low || x)}, and the box is held to 40% of it`,
      low ? { page: low.page, body: low.body, set: low.viewSet, under: low.under, edge: low.edge, blocks: low.blocks, max: low.max } : await f.evaluate(readView));
    if (low) {
      /* Each view is checked against its own page above; across the two pages only the blocks under the card are
         compared, since two readings of a view rounded apart can differ by a pixel. */
      const shifted = movedBlocks(x.blocks, low.blocks);
      check(!shifted.length && low.height <= low.max + 0.5,
        `the lower page lays out the blocks under the card as the taller one does, so its view is less by what the page is less, ${x.page - low.page}px, and its box at most ${round(low.max)}px high`,
        { moved: shifted, views: [x.viewSet, low.viewSet], pages: [x.page, low.page], height: low.height });
    }
    await layout(share, 1);
    await until(async () => { const y = await f.evaluate(readView); return y && y.page === x.page && near(y.viewSet, x.viewSet) ? y : null; }, 15000, 200);

    /* The short command: at most 40% of the view and 1.85 of the chat's lines, not held, in a dark and a light theme. */
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click();
    const isShort = (y) => !!y && y.text.includes(CAP.midFile) && !y.full && !y.takes && y.viewSet > 0;
    const shown = await until(async () => (isShort(await f.evaluate(readView)) ? true : null), 30000, 300);
    if (!check(!!shown, 'the next request is the short run of letters, shown whole in its box', await f.evaluate(readView))) return;
    const short = await settled(isShort);
    const cap = (y) => y.viewSet * 0.4 + 1.85 * y.chat;
    check(near(short.viewSet, panelView(short)), `the short command's card has the same view, ${round(panelView(short))}px`, { set: short.viewSet, page: short.page, body: short.body, edge: short.edge, blocks: short.blocks });
    check(near(short.max, cap(short)) && short.height < short.max,
      `the short command's box is at most 40% of the view and 1.85 of the chat's ${short.chat}px lines, ${round(cap(short))}px, and not that high`, { max: short.max, height: short.height, view: short.viewSet });
    /* Light Modern: the read held to its own page, and the theme to the blocks under the card, not the two views to each
       other (lib/claude-view-themes.js). */
    await theme('Default Light Modern');
    const keeps = (y) => !!y && y.light && isShort(y) && near(y.viewSet, panelView(y)) && near(y.max, cap(y)) && !movedBlocks(short.blocks, y.blocks).length;
    const lit = await until(async () => { const y = await f.evaluate(readView); return keeps(y) ? y : null; }, 15000, 200) || await f.evaluate(readView);
    const litShort = !!lit && lit.light && isShort(lit);
    check(litShort && near(lit.viewSet, panelView(lit)),
      `in Light Modern the card's view is again the log's height and 35px, at most the page's, less the blocks under the card and ${jumpOf(lit || short)}${litShort ? `: ${round(panelView(lit))}px, ${round(short.viewSet)}px in Dark Modern` : ''}`,
      lit && { set: lit.viewSet, page: [short.page, lit.page], body: [short.body, lit.body], log: [short.log, lit.log], edge: lit.edge, blocks: lit.blocks });
    check(litShort && near(lit.max, cap(lit)) && lit.height < lit.max,
      `in Light Modern the short command's box is again at most 40% of that view and 1.85 of the chat's lines${litShort ? `, ${round(cap(lit))}px` : ''}, and not that high`,
      lit && { max: lit.max, height: lit.height, view: lit.viewSet });
    const moved = litShort ? movedBlocks(short.blocks, lit.blocks) : null;
    check(litShort && !moved.length,
      `Light Modern lays out the blocks under the card as Dark Modern does, each as high within half a pixel${litShort ? `: ${lit.blocks.map((b) => `${b.name} ${round(b.laid)}px`).join(', ')}` : ''}`,
      { moved, dark: short.blocks, light: lit && lit.blocks });
    await shot('claude-command-view-02-light', { features: ['claude-command-view'], part: EDITOR,
      expect: `A Claude Code chat tab ${WIDTH} pixels wide in Light Modern with the card "Allow this bash command?" over the message box. Its command box holds "$ echo" and a run of the letters abcdefghij over about seven lines, each after a small ↳, the last ending "> ${CAP.midFile}", all of it in view: no scrollbar in the box and no row with "More" or "End of command" under it. Under the box "Write a shorter run of letters", then the answers 1 to 4; the message box under the card. Above the card, the first command's row with "The user refused this call."` });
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

module.exports = { run, readView, panelView };
