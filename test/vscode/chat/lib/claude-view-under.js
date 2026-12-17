// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's command card on a low view, narrowed as the Claude Code panel's new look narrows its card under each step
 * of its view, for test/vscode/chat/run.js on the stand-in claude program (the turn of
 * helper/stand-in-turns/claude-command-cap.js), its page 346 pixels wide. The chat's group is made lower step by step
 * until the card's view is over 600 and then under 600, 480, 400, 360, 330 and 300 in turn; at each the card lists the
 * steps its view is under (data-view-under) as worked out here from its view and its text size, with 360 for a view
 * under 400 alone, as its long command is held and scrolls; the margin its room leaves (118px, then 90px, 82px, 74px and
 * 64px under 300), its height at most from that room, its padding over and under (8px under 360), its command box 1px
 * over and under its lines and 2px higher under 360, the row under the box 2px over what follows it under 400 and the
 * description under it, the last block before the answers, with no margin under it there, and the fold button 2px
 * higher under 360. The same in Dark Modern and Light Modern. Every length within half a pixel. The channel setting, the
 * theme, the layout and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { CAP } = require('../helper/stand-in-turns/claude-command-cap');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:claude-command-cap]';
const WIDTH = 346;
/* The views aimed at, one in each step and one over them all. */
const AIMS = [640, 540, 440, 380, 345, 315, 285];
/* The panel's steps, and the margin its room leaves under each. */
const STEPS = [600, 480, 400, 360, 330, 300];

/* In the page: the open command card and the measures this step checks. */
function readCard() {
  const box = document.querySelector('.permission:not(.settled) .perm-what.mono');
  if (!box || !box.getClientRects().length) return null;
  const card = box.closest('.permission');
  const px = (v) => parseFloat(v) || 0;
  const cs = (e) => (e ? getComputedStyle(e) : null);
  const c = cs(card), b = cs(box);
  const row = card.querySelector(':scope > .cmd-row:not([hidden])');
  const desc = card.querySelector(':scope > .perm-desc:not([hidden])');
  const fold = card.querySelector('.perm-fold');
  return {
    page: innerHeight, width: innerWidth, view: px(card.style.getPropertyValue('--view')), under: card.getAttribute('data-view-under'),
    size: px(c.fontSize), around: px(c.getPropertyValue('--around')), max: px(c.maxHeight), padTop: px(c.paddingTop), padBottom: px(c.paddingBottom),
    chat: px(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    takes: card.dataset.commandTakes || '', full: box.hasAttribute('data-full'), text: box.textContent,
    box: { top: px(b.marginTop), padTop: px(b.paddingTop), padBottom: px(b.paddingBottom) },
    row: row && { bottom: px(cs(row).marginBottom), last: row.hasAttribute('data-last-block') },
    desc: desc && { bottom: px(cs(desc).marginBottom), last: desc.hasAttribute('data-last-block') },
    fold: fold && px(cs(fold).marginTop),
    dark: document.body.classList.contains('vscode-dark'), light: document.body.classList.contains('vscode-light'),
  };
}

const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
const round = (v) => Math.round(v * 100) / 100;
/* The steps a view is under as the panel lists them, the steps between 300 and 600 growing with the card's text, and
   360 for a card under 400 alone that is over: a held command's is. */
function stepsFor(view, size) {
  const scale = size / 13 || 1;
  const s = STEPS.filter((v) => view < v || (v > 300 && v < 600 && view < Math.min(v * scale, 600)));
  return s[s.length - 1] === 400 ? [...s, 360] : s;
}
/* The margin the card's room leaves out of its view under steps `s`. */
function aroundFor(s, card) {
  if (s.includes(300) && card) return 64;
  if (s.includes(600) && s.includes(360)) return 74;
  if (s.includes(600) && s.includes(400)) return 82;
  return s.includes(600) ? 90 : 118;
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const layout = (left, high) => call(`const [l, h] = arg; await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0,
    groups: [h < 1 ? { size: l, groups: [{ size: h }, { size: 1 - h }] } : { size: l }, { size: 1 - l }] }); return true;`, [left, high]);
  const log = path.join(root, 'claude-view-under.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in view under', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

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
    const isTall = (y) => !!y && y.text.includes(CAP.tallFile) && y.full && y.view > 0;
    const tall = await until(async () => (isTall(await f.evaluate(readCard)) ? true : null), 30000, 300);
    if (!check(!!tall, 'the turn asks to run a long run of letters, and the card holds it in its box', await f.evaluate(readCard))) return;

    /* A card read once the page has listed the steps of the view it gives it. */
    const listed = (y) => isTall(y) && y.under !== null && y.under === stepsFor(y.view, y.size).join(' ');
    const settle = async (ok) => (await until(async () => { const y = await f.evaluate(readCard); return ok(y) ? y : null; }, 8000, 200)) || await f.evaluate(readCard);
    /* The page's height less the card's view, from the whole group. */
    const whole = await settle(listed);
    const less = whole.page - whole.view;
    const groupPage = whole.page;
    const seen = {};
    const checkAt = (y, aim) => {
      const s = stepsFor(y.view, y.size);
      const name = `at the view ${round(y.view)}px (aimed at ${aim}px)`;
      check(y.under === s.join(' '), `${name} the card lists the steps "${s.join(' ')}"`, { under: y.under, view: y.view, size: y.size });
      const around = aroundFor(s, true);
      const room = Math.max(y.view * 0.7, Math.min(36 * y.chat, y.view - around));
      const pad = s.includes(360) ? 8 : 10;
      check(near(y.around, around) && near(y.padTop, pad) && near(y.padBottom, pad) && near(y.max, room + 2 * pad + 2),
        `${name} its room leaves ${around}px, it is ${pad}px over and under what is in it, and at most ${round(room + 2 * pad + 2)}px high`,
        { around: y.around, pad: [y.padTop, y.padBottom], max: y.max, takes: y.takes });
      const low = s.includes(360);
      check(near(y.box.top, low ? -2 : 2) && near(y.box.padTop, low ? 1 : 5) && near(y.box.padBottom, low ? 1 : 5),
        `${name} the command's box is ${low ? '1px over and under its lines, 2px higher' : '5px over and under its lines, 2px under the title'}`, y.box);
      check(near(y.fold, low ? -2 : 0), `${name} the fold button is ${low ? '2px higher' : 'where it is'}`, y.fold);
      const under400 = s.includes(400);
      check(!!y.row && !y.row.last && near(y.row.bottom, under400 ? 2 : 6) && !!y.desc && y.desc.last && near(y.desc.bottom, under400 ? 0 : 4),
        `${name} the row under the box keeps ${under400 ? 2 : 6}px under it and the description under the row, the last block before the answers, ${under400 ? 0 : 4}px`,
        { row: y.row, desc: y.desc });
      seen[s.join(' ')] = y;
    };
    checkAt(whole, 'the editor area');
    let shotDark = false;
    for (const aim of AIMS) {
      const high = Math.min(1, Math.max(0.12, (aim + less) / groupPage));
      await layout(share, high);
      const want = (y) => listed(y) && Math.abs(y.page - (aim + less)) < groupPage * 0.15;
      const y = await settle(want);
      if (!check(listed(y), `on a group ${Math.round(high * 100)}% as high the card lists the steps of its view`, y)) continue;
      checkAt(y, aim);
      if (!shotDark && y.under === '600 480') {
        shotDark = true;
        await shot('claude-view-under-01-dark', { features: ['claude-view-under'], part: EDITOR,
          expect: `A Claude Code chat tab ${WIDTH} pixels wide in Dark Modern, about ${y.page} pixels high, with the card "Allow this bash command?" over the message box. Its command box starts "$ echo" with a long run of the letters abcdefghij, each line after a small ↳, cut at the box's foot with a thin scrollbar at its far right; joined under it the row with "More" and an arrow down at its left and "End of command" at its right, then "Write a long run of letters", then the answers 1 to 4 inside the card. The card is not cut by the message box and none of the command shows under the row.` });
      }
    }
    for (const want of ['', '600', '600 480', '600 480 400 360', '600 480 400 360 330', '600 480 400 360 330 300']) {
      check(!!seen[want], `the card was laid out under the steps "${want || 'none'}"`, Object.keys(seen));
    }

    /* Light Modern, under 360: the same measures. */
    const lowest = Object.values(seen).find((y) => y.under === '600 480 400 360');
    if (lowest) {
      await layout(share, Math.min(1, Math.max(0.12, (lowest.view + less) / groupPage)));
      await settle((y) => listed(y) && near(y.view, lowest.view, 2));
      await theme('Default Light Modern');
      const lit = await settle((y) => listed(y) && y.light);
      check(!!lit && lit.light && lit.under === lowest.under && near(lit.around, lowest.around) && near(lit.max, lowest.max) && near(lit.padTop, lowest.padTop)
        && near(lit.box.padTop, lowest.box.padTop) && near(lit.desc && lit.desc.bottom, lowest.desc && lowest.desc.bottom),
      'in Light Modern the card under 360 lists the same steps and has the same margin, height at most and paddings as in Dark Modern',
      lit && { under: [lowest.under, lit.under], around: [lowest.around, lit.around], max: [lowest.max, lit.max] });
      await shot('claude-view-under-02-light', { features: ['claude-view-under'], part: EDITOR,
        expect: `A Claude Code chat tab ${WIDTH} pixels wide in Light Modern, low, with the card "Allow this bash command?" over the message box, its padding over the title and under the answers a little less than in the first screenshot. Its command box starts "$ echo" with the letters abcdefghij over a few lines only, its lines close to its top and foot, then the row with "More" and "End of command", "Write a long run of letters" right over the answers 1 to 4 with no gap left under it. The card may scroll; nothing of it is drawn over the message box.` });
    }
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click();
    await until(async () => { const y = await f.evaluate(readCard); return y && y.text.includes(CAP.midFile) ? true : null; }, 30000, 300);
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

module.exports = { run, readCard, stepsFor, aroundFor };
