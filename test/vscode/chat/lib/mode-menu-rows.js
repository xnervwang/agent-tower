// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The mode menu of a Claude Code page and of an OpenCode page, laid out like the mode menu of the Claude Code panel's
 * new look, for test/vscode/chat/run.js, in Dark Modern at the chat's font size F (13px unless the run sets another):
 *   rows   each mode F/2 - 1.5px over and under its words (43px in all at 13px: its name on an F + 5px line, its line
 *          on an F + 2px line at 0.85 F), each of Claude Code's five lines on one line at the menu's width, the line of
 *          the mode in use reaching under its check as far as the row's words go, so that it is as wide as another
 *          mode's line
 *   head   "Mode" at 12/13 F and weight 500 on an F + 5px line, 4px over and under, and the keys at 0.85 F and weight
 *          400, each key 1.35 times its text high inside a 1px border (16.9px at 13px), at weight 500 with 4px corners,
 *          inside the head, which is clear of the first row
 *   pill   the mode pill as wide as its words and 31px more: 5px, its 16px icon and 4px before them, 6px after them
 * On a Claude Code page with the panel's four modes and Bypass permissions, always listed after them, the menu is 254px
 * high at 13px, the panel's 211px and one more row of 43px. In a window zoomed out (one
 * screen pixel more than a page pixel, as on the macOS runners) a key's and the menu's 1px edges are drawn one screen
 * pixel wide each, and their heights are compared with those edges, within a screen pixel (screen-px.js); at one page
 * pixel to a screen pixel the comparisons are made without that allowance. The Claude Code page runs the stand-in
 * claude program, whose profile (helper/stand-in-profiles/claude-look-sizes-auto.js) lists its models as ones that run
 * auto mode, so that the menu has all four of the panel's modes before Bypass permissions; the OpenCode page is a new conversation with the
 * OpenCode program the run starts.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;

/* Read in the page: the mode menu's rows, head and keys as drawn, the mode pill and the width of its words, and one
   screen pixel in the page's pixels (`screen`, 1 / devicePixelRatio, as screen-px.js screenPx reads it). */
function readModeMenu() {
  const cs = (e) => getComputedStyle(e);
  const px = (v) => parseFloat(v) || 0;
  const rect = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; };
  const chat = px(cs(document.body).getPropertyValue('--vscode-chat-font-size')) || 13;
  const screen = window.devicePixelRatio > 0 ? 1 / window.devicePixelRatio : 1;
  const pick = document.querySelector('.mode-pick:has(#mode)');
  const sel = document.getElementById('mode');
  let pill = null;
  if (pick && sel && pick.getClientRects().length) {
    const cx = document.createElement('canvas').getContext('2d');
    cx.font = cs(sel).font;
    const label = sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : '';
    pill = { width: rect(pick).width, label, words: cx.measureText(label).width, select: rect(sel).width };
  }
  const md = document.querySelector('.mode-menu');
  if (!md || md.hidden || !md.getClientRects().length) return { agent: document.body.dataset.agent || '', chat, screen, pill, menu: null };
  const head = md.querySelector('.mode-menu-head');
  const title = md.querySelector('.mode-menu-title');
  const keys = md.querySelector('.mode-menu-keys');
  const rows = [...md.querySelectorAll('.mode-row')].map((row) => {
    const name = row.querySelector('.menu-name');
    const desc = row.querySelector('.menu-desc');
    const rc = cs(row);
    const dl = desc ? px(cs(desc).lineHeight) : 0;
    return {
      mode: row.dataset.mode, current: row.classList.contains('current'), off: row.classList.contains('off'), box: rect(row),
      pad: [px(rc.paddingTop), px(rc.paddingRight), px(rc.paddingBottom)],
      name: name ? { size: px(cs(name).fontSize), line: px(cs(name).lineHeight) } : null,
      desc: desc ? { text: desc.textContent, size: px(cs(desc).fontSize), line: dl, box: rect(desc), lines: dl ? Math.round(rect(desc).height / dl) : 0 } : null,
    };
  });
  return {
    agent: document.body.dataset.agent || '', chat, screen, pill,
    menu: { box: rect(md), head: head ? { box: rect(head), pad: [px(cs(head).paddingTop), px(cs(head).paddingBottom)] } : null,
      title: title ? { size: px(cs(title).fontSize), weight: cs(title).fontWeight, line: px(cs(title).lineHeight) } : null,
      keys: keys ? { size: px(cs(keys).fontSize), weight: cs(keys).fontWeight, text: keys.textContent } : null,
      kbds: [...md.querySelectorAll('.mode-menu-keys kbd')].map((k) => ({ height: rect(k).height, top: rect(k).top, bottom: rect(k).bottom, size: px(cs(k).fontSize), weight: cs(k).fontWeight, radius: cs(k).borderTopLeftRadius })),
      rows },
  };
}

/* The checks of one page's menu `x`, `name` naming the page. */
function checkMenu(check, x, name) {
  const F = x.chat;
  const m = x.menu;
  const rows = m.rows.filter((r) => !r.off && r.desc);
  check(rows.length > 0 && rows.every((r) => near(r.name.size, F) && near(r.name.line, F + 5) && near(r.desc.size, F * 0.85) && near(r.desc.line, F + 2)),
    `${name}: a mode's name at ${F}px on ${F + 5}px lines, its line at ${(F * 0.85).toFixed(2)}px on ${F + 2}px lines`, rows.map((r) => [r.mode, r.name, r.desc && [r.desc.size, r.desc.line]]));
  /* Each of Claude Code's modes has its line unwrapped at its menu's width; OpenCode's lines are its own, and one of
     them is longer. */
  if (name === 'Claude Code') check(rows.every((r) => r.desc.lines === 1), `${name}: every mode's line unwrapped`, rows.map((r) => [r.mode, r.desc.lines, r.desc.text]));
  check(rows.every((r) => near(r.pad[0], F / 2 - 1.5) && near(r.pad[2], F / 2 - 1.5) && near(r.box.height, (F / 2 - 1.5) * 2 + (F + 5) + (F + 2) * r.desc.lines)),
    `${name}: each mode ${F / 2 - 1.5}px over and under its words, ${(F / 2 - 1.5) * 2 + (F + 5) + (F + 2)}px high when its line fits on one line, and ${F + 2}px more for each further line`, rows.map((r) => [r.mode, r.pad, r.box.height]));
  const cur = rows.find((r) => r.current);
  check(!!cur && near(cur.desc.box.right, cur.box.right - cur.pad[1]), `${name}: the line of the mode in use reaches under its check, as far as the row's words go`,
    cur && { desc: cur.desc.box.right, edge: cur.box.right - cur.pad[1] });
  /* So a mode's line that stays unwrapped without the check (Auto's, the longest of Claude Code's) still does once its
     mode is checked. */
  check(!!cur && rows.filter((r) => r !== cur).every((r) => near(r.desc.box.width, cur.desc.box.width)), `${name}: the line of the mode in use as wide as another mode's`,
    rows.map((r) => [r.mode, r.current, r.desc.box.width]));
  check(!!m.title && near(m.title.size, (F * 12) / 13) && m.title.weight === '500' && near(m.title.line, F + 5) && !!m.head && m.head.pad[0] === 4 && m.head.pad[1] === 4,
    `${name}: "Mode" at ${((F * 12) / 13).toFixed(2)}px and weight 500 on a ${F + 5}px line, 4px over and under`, { title: m.title, head: m.head });
  check(!!m.keys && near(m.keys.size, F * 0.85) && m.keys.weight === '400' && /Shift Tab to switch/.test(m.keys.text.replace(/\s+/g, ' ')),
    `${name}: "Shift Tab to switch" at ${(F * 0.85).toFixed(2)}px and weight 400`, m.keys);
  /* A key's two 1px edges as the screen draws them (1.44px each where a screen pixel is 1.44 page pixels). */
  const px = x.screen > 0 ? x.screen : 1;
  const key = F * 0.85 * 1.35 + 2 * SP.edge(1, px);
  check(m.kbds.length === 2 && m.kbds.every((k) => SP.near(k.height, key, px) && near(k.size, F * 0.85) && k.weight === '500' && k.radius === '4px'),
    `${name}: each key ${(F * 0.85 * 1.35 + 2).toFixed(2)}px high at weight 500 with 4px corners`, { screen: px, height: key, kbds: m.kbds });
  const first = m.rows.find((r) => r.box.height > 0);
  const room = px > 1 ? px : 0.5;
  check(!!m.head && m.kbds.length === 2 && m.kbds.every((k) => k.top >= m.head.box.top - room && k.bottom <= m.head.box.bottom + room)
    && !!first && first.box.top >= m.head.box.bottom - room,
  `${name}: the keys inside the head, which is clear of the first mode`, { head: m.head && m.head.box, kbds: m.kbds.map((k) => [k.top, k.bottom]), first: first && first.box.top });
}

/* Whether a Claude Code menu `box` with its five modes is 254px high, the panel's 211px with its four and a row of
   43px more, its top and bottom 1px edges as the screen draws them, within a screen pixel where one is more than a page
   pixel (screen-px.js). */
function menuHigh(box, screen) {
  const px = screen > 0 ? screen : 1;
  return SP.near(box.height, 254 - 2 + 2 * SP.edge(1, px), px, 1);
}

/* t: { page, call, check, shot, until, folder, root, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, folder, root, frameWith } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const ids = [];
  const open = async (f, name) => {
    await page.keyboard.press('Escape').catch(() => {});
    await pointerAway(page, f, until);
    await f.click('.mode-pick:has(#mode)');
    const x = await until(async () => { const y = await f.evaluate(readModeMenu).catch(() => null); return y && y.menu ? y : null; }, 15000, 200);
    check(!!x, `${name}: a click on the mode pill opens the mode menu`, x || await f.evaluate(readModeMenu).catch(() => null));
    return x;
  };
  /* OpenCode's page offers Ask before edits, Edit automatically and Plan while agentTower.chat.opencode.askPermissions
     is on, the menu this step looks at. */
  const { setting } = require('./window').helpers(call);
  const asksWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("opencode.askPermissions").globalValue;').catch(() => undefined);
  try {
    await setting('agentTower.chat.opencode.askPermissions', true);
    await theme('Default Dark Modern');
    // The Claude Code page.
    await k.standIn('Stand-in mode rows', 'claude-look-sizes-auto', path.join(root, 'mode-menu-rows.jsonl'));
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code', trust);
    const c = await k.open();
    if (c.id) ids.push(c.id);
    if (check(!!c.f && (await c.f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page', c.id)) {
      await until(async () => (await c.f.evaluate(() => (document.querySelector('#model .model-effort') || {}).textContent || '')) || null, 30000, 300);
      const x = await open(c.f, 'Claude Code');
      if (x) {
        checkMenu(check, x, 'Claude Code');
        const modes = x.menu.rows.filter((r) => !r.off).map((r) => r.mode).join(',');
        if (near(x.chat, 13, 0.01) && modes === 'default,acceptEdits,plan,auto,bypassPermissions') {
          check(menuHigh(x.menu.box, x.screen), 'Claude Code: with its five modes the menu is 254px high, the panel\'s 211px with its four and one row more', { screen: x.screen, ...x.menu.box });
        } else check(true, `Claude Code: the menu's height not compared (chat ${x.chat}px, modes ${modes})`);
        check(!!x.pill && near(x.pill.width - x.pill.words, 31), 'Claude Code: the mode pill 31px wider than its words', x.pill);
        await shot('mode-menu-rows-01-claude', { features: ['mode-menu-rows'], part: EDITOR,
          expect: 'A Claude Code chat tab in Dark Modern with the mode menu open over the message box: "Mode" with the keys Shift and Tab and "to switch" on one line at its top, then Manual, Accept edits, Plan, Auto and Bypass permissions, each name over a grey line on one line, the name and the struck-through shield of Bypass permissions in red; Auto checked at its right, its line "Runs what it judges lower-risk, blocks the rest, rarely asks" on one line, running under the check\'s column. Not: Auto\'s line wrapping onto a second line.' });
        await page.keyboard.press('Escape').catch(() => {});
      }
    }
    for (const id of ids.splice(0)) await k.close(id);

    // The OpenCode page.
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const oid = await until(async () => (await activeId()) || null, 30000);
    if (!check(!!oid, 'a new OpenCode conversation opens in a tab')) return;
    ids.push(oid);
    const f = await frameWith(page, '#input', 30000, oid);
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'OpenCode', 'its page is an OpenCode page')) return;
    const y = await open(f, 'OpenCode');
    if (y) {
      checkMenu(check, y, 'OpenCode');
      check(!!y.pill && near(y.pill.width - y.pill.words, 31), 'OpenCode: the mode pill 31px wider than its words', y.pill);
      await shot('mode-menu-rows-02-opencode', { features: ['mode-menu-rows'], part: EDITOR,
        expect: 'An OpenCode chat tab in Dark Modern with the mode menu open: "Mode" with Shift, Tab and "to switch" at its top, then Ask before edits, Edit automatically and Plan, each name over a grey line on one line, the mode in use checked at its right.' });
      await page.keyboard.press('Escape').catch(() => {});
    }
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    for (const id of ids) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await setting('agentTower.chat.opencode.askPermissions', asksWas === null ? undefined : asksWas).catch(() => {});
  }
}

module.exports = { run, readModeMenu, checkMenu, menuHigh };
