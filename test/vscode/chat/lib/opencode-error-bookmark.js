// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The error a turn ended with on an OpenCode page, for test/vscode/chat/run.js, on the fake backend: in an editor tab
 * about 700px wide and in the secondary side bar about 300px wide (laid out as lib/cc-compare.js lays out its `mid` and
 * `side` places, the primary side bar and the panel left as they were), the failed row has Copy, Bookmark right after it with no gap, and Switch model, as a Claude Code page
 * draws it after the Claude Code panel's failed reply (chat/media/chat.js fillTurnError). Bookmark is named Bookmark
 * response and shows the bookmark icon; pressed, it is Remove bookmark, the tab's Bookmarks panel lists the error by
 * its first words and Show in session goes to it, and the conversation opened again after its tab was closed still
 * has it bookmarked; pressed again, the bookmark is gone. Only the fake backend runs it. The secondary side bar is left
 * shown or closed as the step found it, and the editor area in one group.
 */
const { fit, sideWidth, pictureRegion, regionOf, shown, PLACES } = require('./cc-compare').internals;
const { sideLeftAsFound } = require('./editor-room');

const FAIL = 'Fail with a model the provider does not serve.';
const HEAD = 'Model not enabled';
const ROW = '#log .notice.turn-error';

/* The latest failed row of the page: its id, whether it is the latest, its buttons on show in their order, Copy's and
   Bookmark's boxes and opacity, and Bookmark's state, name, hover and icon; null until the page is idle with one. The
   page's own tip holds a hovered button's title in data-tip while the pointer is on it (media/claude-page-tip.js). */
function readRow(sel) {
  const r = [...document.querySelectorAll(sel)].pop();
  if (!r || document.body.dataset.status !== 'idle') return null;
  const on = (e) => !!e && !e.hidden && getComputedStyle(e).display !== 'none';
  const box = (e) => {
    if (!on(e)) return null;
    const b = e.getBoundingClientRect();
    return { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), width: Math.round(b.width), height: Math.round(b.height), opacity: getComputedStyle(e).opacity };
  };
  const names = { 'error-copy': 'copy', 'error-bookmark': 'bookmark', 'error-model': 'model', 'error-again': 'again' };
  const mark = r.querySelector('.error-bookmark');
  return {
    id: r.dataset.id, latest: r.classList.contains('last-fail'), head: (r.querySelector('.error-head') || {}).textContent || '',
    order: [...r.querySelectorAll('.error-ways > *')].filter(on).map((e) => Object.keys(names).filter((k) => e.classList.contains(k)).map((k) => names[k])[0] || e.className),
    copy: box(r.querySelector('.error-copy')), mark: box(mark),
    pressed: mark ? mark.getAttribute('aria-pressed') : null, name: mark ? mark.getAttribute('aria-label') : null, title: mark ? mark.title || mark.dataset.tip || '' : null,
    icon: !!mark && !!mark.querySelector('.codicon-bookmark'), agent: document.body.dataset.agent || '', conversation: document.body.dataset.conversation || '',
  };
}

/* t: { page, call, check, shot, until, sleep, real } */
async function run(t) {
  const { page, call, check, shot, until, sleep, real } = t;
  if (real) return;
  const exec = (command, ...a) => call(`await vscode.commands.executeCommand(${JSON.stringify(command)}, ...arg); return true;`, a);
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.engine").globalValue;').catch(() => undefined);
  await setting('agentTower.chat.engine', 'opencode');
  const row = (f) => f.evaluate(readRow, ROW).catch(() => null);
  const pressedIs = (f, want) => until(async () => { const r = await row(f); return r && r.pressed === want ? r : null; }, 5000, 100);
  /* No editor open and one editor group; for a tab the secondary side bar closed, for the side bar shown `width` wide. */
  const layout = async (place) => {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (place.where === 'tab') await exec('workbench.action.closeAuxiliaryBar').catch(() => {});
    else await sideWidth(t, place.width);
  };
  try {
    let n = 0;
    for (const key of ['mid', 'side']) {
      const place = PLACES[key];
      const where = place.where === 'sidebar' ? 'in the side bar' : 'in a tab';
      await layout(place);
      const region = await regionOf(t, place);
      await exec(place.where === 'sidebar' ? 'agentTower.chat.newConversationInSidebar' : 'agentTower.chat.newConversation').catch(() => {});
      let f = await shown(t, 'tower', region, '', 30000);
      if (!check(!!f, `a new OpenCode conversation opens ${where}`)) continue;
      const width = await fit(t, place, f);
      await f.fill('#input', FAIL);
      await f.press('#input', 'Enter');
      const failed = await until(async () => { const r = await row(f); return r && r.head === HEAD ? r : null; }, 20000, 100);
      if (!check(!!failed && failed.agent === 'OpenCode', `${where} the turn the provider fails ends in a failed row of an OpenCode page`, failed)) continue;
      await page.mouse.move(2, 450);
      await sleep(300);
      const rest = await row(f);
      check(!!rest && rest.latest && rest.order.join() === 'copy,bookmark,model', `${where}, about ${width}px wide, under the failed row Copy, Bookmark and Switch model, in that order`, rest);
      check(!!rest && !!rest.copy && !!rest.mark && rest.mark.opacity === '1' && rest.copy.opacity === '1' && rest.mark.width === 24 && rest.mark.height === 24
        && Math.abs(rest.mark.left - rest.copy.right) <= 1 && rest.mark.top === rest.copy.top,
      'Bookmark shows at rest as Copy does, 24px square, right after Copy with no gap', rest);
      check(!!rest && rest.icon && rest.name === 'Bookmark response' && rest.title === 'Bookmark response' && rest.pressed === 'false',
        "it has the bookmark icon and the Claude Code panel's words, Bookmark response, and is not pressed", rest);
      n += 1;
      const pic = await pictureRegion(t, place, f);
      await shot(`opencode-error-bookmark-0${n}-${key}`, { part: pic.sel, settle: 0, features: ['turn error row', 'bookmark'],
        expect: `An OpenCode conversation ${where}, about ${place.width}px wide: under the user message "${FAIL}" one failed row with a red dot, its time, "${HEAD}" in red and the rest of the error; under it a copy icon, a bookmark icon right next to it, then a bordered "Switch model" button. Not: the copy icon alone before Switch model.` });

      await f.click(`${ROW} .error-bookmark`);
      const on = await pressedIs(f, 'true');
      check(!!on && on.title === 'Remove bookmark' && on.name === 'Remove bookmark', 'pressed, Bookmark marks the failed row and is named Remove bookmark', on);
      if (place.where === 'tab' && on) {
        /* The Bookmarks panel lists the error, and Show in session goes to it. */
        await f.click('#headMarks');
        const listed = await until(() => f.evaluate(() => {
          const p = document.getElementById('marksPanel');
          if (!p || p.hidden || getComputedStyle(p).display === 'none') return null;
          const rows = [...p.querySelectorAll('.marks-row')].map((r) => ({ id: r.dataset.id, text: (r.querySelector('.marks-text') || {}).textContent || '' }));
          return rows.length ? rows : null;
        }).catch(() => null), 5000, 100);
        check(!!listed && listed.length === 1 && listed[0].id === on.id && listed[0].text.startsWith(HEAD), 'the Bookmarks panel lists the failed row by its first words', listed);
        if (listed) {
          await f.click('#marksPanel .marks-row');
          const link = await until(() => f.evaluate(() => (document.querySelector('#marksPanel .marks-link') ? true : null)).catch(() => null), 5000, 100);
          check(!!link, 'picked in the list, it offers Show in session, the row being shown in the conversation');
          if (link) {
            await f.click('#marksPanel .marks-link');
            const seen = await until(() => f.evaluate((sel) => {
              const r = [...document.querySelectorAll(sel)].pop(), log = document.getElementById('log');
              if (!r || !log) return null;
              const a = r.getBoundingClientRect(), b = log.getBoundingClientRect();
              return a.top >= b.top - 1 && a.bottom <= b.bottom + 1 ? true : null;
            }, ROW).catch(() => null), 5000, 100);
            check(!!seen, 'Show in session leaves the failed row in view');
          }
          await f.click('#headMarks').catch(() => {});
        }
        /* The tab closed and the conversation opened again: the row is still bookmarked. */
        const id = on.conversation;
        await exec('workbench.action.closeAllEditors').catch(() => {});
        await sleep(500);
        await exec('agentTower.chat.openConversation', id).catch(() => {});
        const back = await shown(t, 'tower', await regionOf(t, place), HEAD, 30000);
        const kept = back ? await pressedIs(back, 'true') : null;
        check(!!kept, 'opened again after its tab was closed, the conversation still has the failed row bookmarked', kept || (back ? await row(back) : null));
        if (back) f = back;
      }
      await f.click(`${ROW} .error-bookmark`).catch(() => {});
      const off = await pressedIs(f, 'false');
      check(!!off && off.title === 'Bookmark response', 'pressed again, the bookmark is gone', off);
      if (place.where === 'sidebar') await exec('agentTower.chat.closeSidebarConversation').catch(() => {});
      else await exec('workbench.action.closeAllEditors').catch(() => {});
    }
  } finally {
    await setting('agentTower.chat.engine', was).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run) };
