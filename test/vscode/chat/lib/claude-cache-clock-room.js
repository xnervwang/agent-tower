// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The prompt cache's clock once the cache has gone cold, under the message box of a Claude Code page in a narrow side
 * bar, for test/vscode/chat/run.js on the fake backend. The Claude Code panel's new look draws its cold clock as its
 * icon alone in a box 20px wide and 26px high, the icon in the middle; so in a side bar 240 pixels wide, where the
 * context ring and the clock go up after the model's name and the / button, the clock has room after the ring on that
 * line, and the information, Focus view and sound buttons after it as far as the line has room for them, the rest of
 * them and the selection's pill on the line over it, keep their words. 300 and 344 pixels wide the clock stays right
 * after the ring as well. Each width with and without lines selected, in a dark theme, and 240 pixels in a light one;
 * sizes within half a pixel. The page is given the model list a program of its channel would have listed, so that its
 * model button names the model its Default runs, as once a conversation has run, rather than "Model"
 * (lib/narrow-composer.js nameClaudeModel). The side bar's width, the theme and the engine for new conversations are
 * put back as they were.
 * The secondary side bar is left shown or closed as the step found it (lib/editor-room.js).
 */
const fs = require('fs');
const path = require('path');
const { pointerAway } = require('./pointer-away');
const { sideLeftAsFound } = require('./editor-room');
const { nameClaudeModel, overNow, CLAUDE_MODEL_NAME } = require('./narrow-composer');

const PART = '#workbench\\.parts\\.auxiliarybar';
const TRUST = 'Trust this folder in Claude Code?';
const NARROWEST = 240;
const WIDTHS = [NARROWEST, 300, 344];
const CLOCK_W = 20;
const CLOCK_H = 26;

/* In the page: the row under the message box by lines, top to bottom, each line's parts left to right by id (or
   class); the clock's box and its icon's; the row's inner edge; and whether the model's name, the pill's words and
   the mode's words are cut short. */
function clockRow() {
  const box = (e) => {
    if (!e || e.hidden || !e.getClientRects().length || getComputedStyle(e).display === 'none') return null;
    const b = e.getBoundingClientRect();
    return b.width > 0 && b.height > 0 ? { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height, mid: b.top + b.height / 2 } : null;
  };
  const tools = document.getElementById('tools');
  const name = (e) => e.id || ['model-pill', 'send-group', 'cl-cache'].find((c) => e.classList.contains(c))?.replace('model-pill', 'model') || e.classList[0] || e.tagName;
  const shown = [...tools.children].filter((e) => !e.classList.contains('spacer') && box(e)).map((e) => ({ e, b: box(e) })).sort((a, b) => a.b.mid - b.b.mid);
  const rows = [];
  for (const x of shown) {
    const last = rows[rows.length - 1];
    if (last && x.b.mid - last.mid <= 8) last.parts.push(x); else rows.push({ mid: x.b.mid, parts: [x] });
  }
  const lines = rows.map((r) => r.parts.sort((a, b) => a.b.left - b.b.left).map((x) => name(x.e)));
  const lineOf = (n) => lines.findIndex((l) => l.includes(n));
  const clock = tools.querySelector('.cl-cache');
  const icon = clock && clock.querySelector('.codicon');
  const label = document.getElementById('addSelection');
  const model = document.getElementById('model');
  const select = tools.querySelector('.send-group .mode-pick select');
  let modeCut = 0;
  if (select && select.selectedIndex >= 0 && box(select)) {
    const ctx = document.createElement('canvas').getContext('2d');
    const s = getComputedStyle(select);
    ctx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    modeCut = Math.max(0, Math.round(ctx.measureText(select.options[select.selectedIndex].text).width - select.clientWidth - 1));
  }
  const s = getComputedStyle(tools);
  const t = tools.getBoundingClientRect();
  const round = (b) => b && Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Math.round(v * 10) / 10]));
  return { composer: document.getElementById('composer').clientWidth, lowered: tools.dataset.lowered || '', lines, count: lines.length,
    model: lineOf('model'), buttons: lineOf('send-group'), ringLine: lineOf('ring'), clockLine: lineOf('cl-cache'), pillLine: lineOf('ctxPill'),
    clockWindow: clock ? clock.dataset.cacheWindow || '' : '', clock: round(box(clock)), icon: round(box(icon)), ring: round(box(document.getElementById('ring'))),
    edge: Math.round((t.right - parseFloat(s.paddingRight) - parseFloat(s.borderRightWidth)) * 10) / 10,
    label: label && box(label) ? label.innerText.trim() : '', pillCut: !!label && !!box(label) && label.scrollWidth > label.clientWidth + 1,
    modelWords: model ? model.innerText.trim() : '', modelCut: !!model && model.scrollWidth > model.clientWidth + 1, modeCut,
    theme: document.body.classList.contains('vscode-light') ? 'light' : document.body.classList.contains('vscode-dark') ? 'dark' : '' };
}

/* t: { page, call, ext, check, shot, until, sleep, folder } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder } = t;
  const state = () => ext('return api.test.sidebar();');
  const where = await state();
  if (!check(!!where && where.viewId === 'agentTower.chat.sidebarSecondary', 'the chat view is in the secondary side bar', where)) return;
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  /* `v` null clears the setting. */
  const setEngine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', v);
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  /* The frame of the side bar's Claude Code page: the one with the message box whose webview lies over the side bar. */
  const inView = (ms) => until(async () => {
    const area = await page.locator(PART).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$('#input')) || (await fr.evaluate(() => document.body.dataset.agent || '')) !== 'Claude Code') continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  /* The side bar's width, dragged by its left edge until it is `want` pixels wide. */
  const widthTo = async (want) => {
    for (let i = 0; i < 4; i++) {
      const edge = await page.evaluate(() => {
        const b = document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect();
        const s = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect())
          .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - b.left) < 4);
        return s && { x: (s.left + s.right) / 2, y: b.top + b.height / 2, width: b.width };
      });
      if (!edge) return 0;
      if (Math.abs(edge.width - want) < 1) break;
      await page.mouse.move(edge.x, edge.y);
      await page.mouse.down();
      await page.mouse.move(edge.x - (want - edge.width), edge.y, { steps: 10 });
      await page.mouse.up();
      await sleep(600);
    }
    return page.evaluate(() => Math.round(document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect().width));
  };
  const widthWas = await page.evaluate(() => Math.round(document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect().width));
  const file = path.join(folder, 'cache-clock.txt');
  fs.writeFileSync(file, ['first rule', 'second rule', 'third rule', 'fourth rule', 'fifth rule', 'sixth rule'].join('\n') + '\n');
  const select = () => call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
    const ed = await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.One, preserveFocus: false, preview: false });
    ed.selection = new vscode.Selection(2, 0, 4, 10); return true;`, file);
  const unselect = () => call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;');
  /* The side bar's page, once found: where the pointer goes before a picture. */
  let view = null;
  const picture = async (name, expect) => { await pointerAway(page, view, until); await shot(name, { part: PART, features: ['claude-cache-clock-room'], expect }); };
  const near = (a, b) => typeof a === 'number' && Math.abs(a - b) <= 0.5;

  try {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await call(`await vscode.commands.executeCommand("${where.viewId}.focus"); return true;`).catch(() => {});
    await setEngine('claude');
    const standby = await until(async () => ((await state()) || {}).standby || null, 20000);
    const f = standby ? await inView(30000) : null;
    view = f;
    if (!check(!!f, 'with Claude Code for new conversations, the side bar shows a Claude Code page', await state())) return;
    const trustBox = page.locator('.monaco-dialog-box', { hasText: TRUST });
    if (await until(async () => ((await trustBox.count()) > 0) || null, 8000)) await trustBox.locator('.monaco-button', { hasText: 'Cancel' }).first().click().catch(() => {});
    /* Claude Code has no sign-in in this window: Cancel puts its sign-in page away to show the conversation's page. */
    const signIn = f.locator('.signin-root:visible');
    if (await until(async () => ((await signIn.count()) > 0) || null, 5000)) await signIn.getByRole('button', { name: 'Cancel', exact: true }).first().click().catch(() => {});
    check(!!await until(async () => ((await signIn.count()) === 0) || null, 5000), "the page's message box shows, its sign-in page put away", await signIn.count());
    /* Manual, whatever mode the page starts in: its words are the ones the row is laid out for here. */
    const modeNow = () => f.evaluate(() => { const s = document.getElementById('mode'); return s && s.selectedIndex >= 0 ? s.options[s.selectedIndex].text : ''; });
    if ((await until(async () => ((await f.locator('#mode:visible').count()) > 0) || null, 10000)) && (await modeNow()) !== 'Manual') {
      await f.selectOption('#mode', { label: 'Manual' }).catch(() => {});
    }
    check(!!await until(async () => ((await modeNow()) === 'Manual') || null, 10000), 'the page is in Manual', await modeNow());
    check((await nameClaudeModel(f, until)) === CLAUDE_MODEL_NAME, `given the models its channel's program would list, the model button names the model the Default runs, ${CLAUDE_MODEL_NAME}`,
      await f.evaluate(() => document.getElementById('model').textContent));
    /* A record of the prompt cache written 20 minutes ago, its 5 minutes long gone: the cache is cold. */
    await f.evaluate((at) => window.postMessage({ type: 'claudeCache', record: { anchorAt: at, ttl: '5m' } }, '*'), Date.now() - 20 * 60000);
    check(!!await until(() => f.evaluate(() => { const c = document.querySelector('#tools .cl-cache'); return (!!c && !c.hidden && c.dataset.cacheWindow === 'cold') || null; }), 10000),
      'the cache\'s clock shows, cold', await f.evaluate(clockRow));

    /* The clock as the panel draws it cold: 20 by 26, its icon in the middle, on the ring's line right after the ring,
       inside the row's edge. */
    const drawn = (r) => !!r && r.clockWindow === 'cold' && !!r.clock && near(r.clock.width, CLOCK_W) && near(r.clock.height, CLOCK_H)
      && !!r.icon && near(r.icon.left - r.clock.left, r.clock.right - r.icon.right)
      && r.clockLine >= 0 && r.clockLine === r.ringLine && r.lines[r.clockLine].indexOf('cl-cache') === r.lines[r.clockLine].indexOf('ring') + 1
      && r.clock.right <= r.edge + 0.5 && !r.modelCut;
    /* 240 pixels: the clock after the ring on the model's line with the / button, the information, Focus view and sound
       buttons after it there or, from the first of them that line has no room for (overNow), on a line over it with the
       pill, each part whole, + and the mode with the send button at the bottom: two lines or three. */
    const upLine = (r, n) => [r.model, r.model - 1].includes(r.lines.findIndex((l) => l.includes(n)));
    const narrowest = (r, withPill) => drawn(r) && (r.count === 2 || r.count === 3) && r.buttons === r.count - 1 && r.model === r.count - 2 && r.clockLine === r.model
      && r.lines[r.model][0] === 'model' && r.lines[r.model].includes('slashBtn') && ['infoBtn', 'focusBtn', 'sound'].every((n) => upLine(r, n))
      && (r.count === 2 ? !r.over : !!r.over && r.over.need > r.over.room - 0.5)
      && r.modeCut === 0 && (withPill ? upLine(r, 'ctxPill') && /^3 lines( selected)?$/.test(r.label) && !r.pillCut : r.pillLine < 0);
    /* The row with the line over the model's line read too. */
    const read = async () => ({ ...(await f.evaluate(clockRow)), over: await f.evaluate(overNow) });
    const row = (test) => until(async () => { const r = await read(); return test(r) ? r : null; }, 10000);

    for (const w of WIDTHS) {
      const got = await widthTo(w);
      check(Math.abs(got - w) <= 1, `the secondary side bar is dragged to ${w} pixels`, got);
      await unselect();
      const test0 = w === NARROWEST ? (r) => narrowest(r, false) : drawn;
      const r0 = (await row(test0)) || await read();
      check(test0(r0), w === NARROWEST
        ? `${w} pixels wide with the cache cold and nothing selected: the cold clock 20 by 26 pixels with its icon in the middle, after the ring on the model's line with the / button; the information, Focus view and sound buttons after it as far as that line has room, the rest on the line over it; the model's name and the mode whole`
        : `${w} pixels wide with the cache cold and nothing selected: the cold clock 20 by 26 pixels with its icon in the middle, right after the ring on the ring's line, inside the row, the model's name whole`, r0);
      if (w === NARROWEST) {
        await picture('claude-cache-clock-room-01-240-dark', `The secondary side bar, ${w} pixels wide, in Default Dark Modern, with a Claude Code page whose prompt cache has gone cold and nothing selected. Under the message box's field: at the bottom + at the left and the mode Manual, whole, with the send button at the right end; over them the model's name and effort, whole, the / button, the round context ring, right after the ring a small clock icon, and as many of the information, Focus view and sound buttons as that line has room for; the rest of them on a line over it. Nothing cut short with an ellipsis; no clock on the top line.`);
      }
      await select();
      const test1 = w === NARROWEST ? (r) => narrowest(r, true) : (r) => drawn(r) && /^3 lines( selected)?$/.test(r.label);
      const r1 = (await row(test1)) || await read();
      check(test1(r1), w === NARROWEST
        ? `${w} pixels wide with the cache cold and 3 lines selected: the same, the pill "3 lines" whole after the sound button, the clock still after the ring on the model's line`
        : `${w} pixels wide with the cache cold and 3 lines selected: the clock still right after the ring, 20 by 26 pixels, and the pill "3 lines"`, r1);
      if (w === NARROWEST) {
        await picture('claude-cache-clock-room-02-240-selection-dark', `As the picture before, with lines 3 to 5 of cache-clock.txt selected in the editor: after the last of the information, Focus view and sound buttons a pill "3 lines" with its × whole, no ellipsis; the clock icon still after the ring on the model's line, not on the top line.`);
      } else if (w === 344) {
        await picture('claude-cache-clock-room-03-344-selection-dark', `The secondary side bar, ${w} pixels wide, in Default Dark Modern, the Claude Code page's cache cold and lines 3 to 5 of cache-clock.txt selected. Under the message box's field two lines: the model's name whole with the ring, the small clock icon right after it and the pill "3 lines selected" or "3 lines"; under them +, the / button, the history, information, Focus view and sound buttons, the mode and the send button. The line about the folder's trust with its Review trust button may sit on top of the message box.`);
      }
    }

    /* 240 pixels in a light theme: the same. */
    await widthTo(NARROWEST);
    await unselect();
    await theme('Default Light Modern');
    check(!!await until(() => f.evaluate(() => document.body.classList.contains('vscode-light') || null), 15000), 'the page takes the light theme');
    await select();
    const r2 = (await row((r) => narrowest(r, true))) || await read();
    check(narrowest(r2, true) && r2.theme === 'light', `and so ${NARROWEST} pixels wide in the light theme, with 3 lines selected`, r2);
    await picture('claude-cache-clock-room-04-240-selection-light', `As the dark picture with lines selected, in Default Light Modern: the pill "3 lines" whole after the last of the information, Focus view and sound buttons, the clock icon after the ring on the model's line, + and the mode with the send button at the bottom.`);
  } finally {
    await unselect().catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await widthTo(widthWas).catch(() => {});
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await setEngine(engineWas === undefined ? null : engineWas).catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run), clockRow };
