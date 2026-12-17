// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the keys pressed in the menu of places of Claude Code's request card go, as from the Claude Code panel's new
 * look, for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-place-menu.js), in
 * Dark Modern and in Light Modern:
 *
 *   numbers     1, 3 and , reach the page's window, which hands keys to VS Code, and answer nothing: the menu stays
 *               open, the focus on the place checked, the request waiting
 *   moving      Down moves to the next place and goes no further than the menu
 *   Esc, Enter  each closes the menu and reaches the page's window; Esc declines nothing, Enter keeps the place checked,
 *               and the second answer has the focus again
 *   VS Code     Ctrl+Shift+E (Cmd+Shift+E on macOS, where VS Code binds the Explorer to it) reaches VS Code, which
 *               shows the Explorer, and the menu closes as the page loses the focus; F1 shows the Command Palette, and
 *               the menu closes too
 *
 * Whether a key reaches VS Code is read where VS Code reads it: whether it reached the page's window once the page's
 * own handlers ran. Whether it answered the request is read on the card's answers, which the page disables as soon as
 * one is given. Once both themes are done, 1 with the menu closed answers the request, and the turn ends. The theme, the
 * side bar, the editor layout and the channel setting are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { PLACE } = require('../helper/stand-in-turns/claude-place-menu');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-place-menu] Make the output folder.';
const THEMES = Object.freeze([['dark', 'Default Dark Modern'], ['light', 'Default Light Modern']]);
const ARROW = '.permission:not(.settled) .perm-actions > button[data-decision] > .perm-more.opens-places';
const CHECKED = 'This project (just you)';
/* The keys VS Code shows the Explorer with, as Playwright presses them and as they are named: Cmd+Shift+E on macOS,
   Ctrl+Shift+E elsewhere. */
const EXPLORER = process.platform === 'darwin' ? Object.freeze(['Meta+Shift+E', 'Cmd+Shift+E']) : Object.freeze(['Control+Shift+E', 'Ctrl+Shift+E']);

/* In the page: the keys the page heard, on its document before any other handler, and those that reached its window
   once its own handlers ran, with whether their default was prevented by then. Put once. */
function listen() {
  if (window.__placeKeys) return;
  const heard = { page: [], window: [] };
  window.__placeKeys = heard;
  document.addEventListener('keydown', (e) => { heard.page.push(e.key); }, true);
  window.addEventListener('keydown', (e) => { heard.window.push(e.key); });
}

/* In the page: whether the menu of places is shown, the label of the item with the focus or what else has it, whether
   the page has it, whether the request was answered (its answers disabled), the place the second answer names, and the
   keys heard (listen). */
function readKeys() {
  const card = document.querySelector('.permission:not(.settled)');
  const arrow = card && card.querySelector('.perm-actions > button[data-decision] > .perm-more.opens-places');
  if (!arrow) return null;
  const button = arrow.parentElement;
  const menu = document.querySelector('.cc-place-menu');
  const shown = !!menu && menu.getClientRects().length > 0;
  const a = document.activeElement;
  let focus = 'elsewhere';
  if (!a || a === document.body) focus = 'body';
  else if (shown && menu.contains(a)) focus = `menu: ${(a.querySelector('.cc-place-label') || a).textContent.trim()}`;
  else if (a === button) focus = 'second answer';
  const place = button.querySelector('.perm-place');
  const heard = window.__placeKeys || { page: [], window: [] };
  return { menu: shown, focus, hasFocus: document.hasFocus(), answered: [...card.querySelectorAll('.perm-actions > button[data-decision]')].some((b) => b.disabled),
    place: place ? place.textContent : '', page: heard.page.length, window: heard.window.slice() };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const sideShown = () => page.evaluate(() => { const e = document.getElementById('workbench.parts.sidebar'); return !!e && e.offsetWidth > 0; });
  const sideWas = await sideShown();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const exec = (command) => call(`await vscode.commands.executeCommand(${JSON.stringify(command)}); return true;`);
  const log = path.join(root, 'claude-place-menu-keys.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in place menu keys', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-place-menu]'))), 'the message goes to the stand-in program', sentIn(log));
    const asked = await until(() => f.evaluate(readKeys), 30000, 300);
    if (!check(!!asked, `the turn asks to run ${PLACE.command}, its second answer with the arrow that opens the menu of places`, asked)) return;
    await f.evaluate(listen);

    const read = () => f.evaluate(readKeys);
    /* What the workbench shows: the side bar with the Explorer in it, and the Command Palette. */
    const bench = () => page.evaluate(() => {
      const side = document.getElementById('workbench.parts.sidebar');
      const explorer = document.querySelector('#workbench\\.parts\\.sidebar .explorer-folders-view');
      const palette = document.querySelector('.quick-input-widget');
      return { explorer: !!side && side.offsetWidth > 0 && !!explorer && explorer.getClientRects().length > 0,
        palette: !!palette && palette.style.display !== 'none' && palette.getClientRects().length > 0 };
    });
    const open = async () => {
      await exec('workbench.action.focusActiveEditorGroup');
      await until(async () => (await read()).hasFocus || null, 5000, 100);
      await f.locator(ARROW).first().click();
      return until(async () => { const x = await read(); return x && x.menu && x.focus === `menu: ${CHECKED}` ? x : null; }, 5000, 100);
    };
    /* Key `key` pressed with the menu open, and the page as it is once the page heard it, with whether the key reached
       the page's window. A key is dispatched whole before the page can be read again. */
    const press = async (key) => {
      const before = await read();
      await page.keyboard.press(key);
      const x = await until(async () => { const y = await read(); return y && y.page > before.page ? y : null; }, 5000, 50);
      return x && { ...x, reached: x.window.length > before.window.length && x.window[x.window.length - 1] === key.split('+').pop() };
    };
    const waiting = (x, what) => check(!!x && !x.answered && x.place === 'this project (just you)',
      `${what}: the request is still waiting and the second answer keeps its place`, x);

    for (const [name, idOf] of THEMES) {
      await theme(idOf);
      const kind = name === 'dark' ? 'vscode-dark' : 'vscode-light';
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      const tag = `${name === 'dark' ? 'Dark' : 'Light'} Modern`;

      // PK1. Number keys and a comma: on to VS Code, answering nothing.
      if (check(!!await open(), `${tag}: a click on the arrow opens the menu of places, the place checked having the focus`, await read())) {
        for (const key of ['1', '3', ',']) {
          const x = await press(key);
          check(!!x && x.reached, `${tag}: ${key} reaches the page's window, and so VS Code`, x);
          check(!!x && x.menu && x.focus === `menu: ${CHECKED}`, `${tag}: ${key} leaves the menu open and the focus on the place checked`, x);
          waiting(x, `${tag}, ${key} with the menu open`);
        }
        if (name === 'dark') {
          await shot('place-menu-keys-01-numbers-dark', { features: ['claude-place-menu-keys'], part: EDITOR,
            expect: `A Claude Code chat tab in ${tag} with the request card "Allow this bash command?" over the message box and, under its second answer "2 Yes, allow ${PLACE.rule} for this project (just you)", the menu of places open: This session, This project (just you) with a check mark and the focus ring, This project (shared), All projects. The card still waits: its three answers are not dimmed and no line says the command was allowed or run.` });
        }

        // PK2. Down moves in the menu and goes no further.
        const down = await press('ArrowDown');
        check(!!down && !down.reached && down.menu && down.focus === 'menu: This project (shared)', `${tag}: Down moves to the next place and does not reach the page's window`, down);
        waiting(down, `${tag}, Down`);

        // PK3. Esc closes the menu, declining nothing.
        const esc = await press('Escape');
        check(!!esc && esc.reached && !esc.menu, `${tag}: Esc closes the menu and reaches the page's window`, esc);
        waiting(esc, `${tag}, Esc with the menu open`);
        check(!!esc && esc.focus === 'second answer', `${tag}: and the second answer has the focus again`, esc);
      }

      // PK4. Enter keeps the place checked.
      if (check(!!await open(), `${tag}: the menu opens again`, await read())) {
        const x = await press('Enter');
        const after = x && (await until(async () => { const y = await read(); return y && !y.menu ? y : null; }, 5000, 50) || await read());
        check(!!x && x.reached && !!after && !after.menu && after.focus === 'second answer', `${tag}: Enter on the place checked closes the menu, reaches the page's window, and the second answer has the focus again`, after || x);
        waiting(after, `${tag}, Enter on the place checked`);
      }

      // PK5. Ctrl+Shift+E (Cmd+Shift+E on macOS) reaches VS Code, which shows the Explorer.
      if (check(!!await open(), `${tag}: the menu opens again`, await read())) {
        const x = await press(EXPLORER[0]);
        check(!!x && x.reached, `${tag}: ${EXPLORER[1]} reaches the page's window, and so VS Code`, x);
        const away = await until(async () => { const y = await read(); const b = await bench(); return y && !y.hasFocus && !y.menu && b.explorer ? { ...y, ...b } : null; }, 10000, 100);
        check(!!away, `${tag}: VS Code shows the Explorer, and the menu closes as the page loses the focus`, away || { ...(await read()), ...(await bench()) });
        waiting(away || await read(), `${tag}, ${EXPLORER[1]} with the menu open`);
        if (name === 'light' && away) {
          await shot('place-menu-keys-02-explorer-light', { features: ['claude-place-menu-keys'],
            expect: `The window in ${tag} with the Explorer shown on the left, headed Explorer over the workspace's files, and the Claude Code chat tab on the right with the request card still waiting, its second answer filled in the button colour. No menu of places over the card or anywhere in the chat.` });
        }
        if (!sideWas) await exec('workbench.action.closeSidebar');
      }

      // PK6. F1 reaches VS Code, which shows the Command Palette.
      if (check(!!await open(), `${tag}: the menu opens again`, await read())) {
        const x = await press('F1');
        check(!!x && x.reached, `${tag}: F1 reaches the page's window, and so VS Code`, x);
        const shown = await until(async () => { const y = await read(); const b = await bench(); return y && !y.menu && b.palette ? { ...y, ...b } : null; }, 10000, 100);
        check(!!shown, `${tag}: VS Code shows the Command Palette, and the menu closes`, shown || { ...(await read()), ...(await bench()) });
        waiting(shown || await read(), `${tag}, F1 with the menu open`);
        await exec('workbench.action.closeQuickOpen');
        await until(async () => !(await bench()).palette || null, 5000, 100);
      }
    }

    // PK7. With the menu closed, 1 answers the request, as before.
    await exec('workbench.action.focusActiveEditorGroup');
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').nth(1).focus();
    const heardBefore = await f.evaluate(() => window.__placeKeys.page.length);
    await page.keyboard.press('1');
    /* Answered, the card's answers are disabled at once, and the card is settled once the program has the answer. */
    const one = await until(() => f.evaluate((n) => {
      if (window.__placeKeys.page.length <= n) return null;
      const card = document.querySelector('.permission:not(.settled)');
      return { answered: !card || [...card.querySelectorAll('.perm-actions > button[data-decision]')].every((b) => b.disabled), menu: !!document.querySelector('.cc-place-menu') };
    }, heardBefore), 5000, 50);
    check(!!one && one.answered && !one.menu, 'with the menu closed, 1 answers the request', one);
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once the request is answered', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (!sideWas && await sideShown().catch(() => false)) await call('await vscode.commands.executeCommand("workbench.action.closeSidebar"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readKeys, listen };
