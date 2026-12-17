// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the menu of places of Claude Code's request card closes besides a click beside it, Esc, Tab or a place picked, as
 * the Claude Code panel's new look closes it, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-place-menu.js), in Dark Modern and in Light Modern:
 *
 *   wheel         a turn of the wheel over the menu leaves it open; over the cover beside it, it closes the menu with
 *                 nothing picked and the second answer has the focus again
 *   right click   on the menu it leaves the menu open, on the cover beside it it closes the menu, the second answer having
 *                 the focus again; neither reaches VS Code as a right click, so VS Code shows no menu of its own, while a
 *                 right click on the conversation with no menu open does
 *   focus         the focus moved into the message box closes the menu and stays in the box; VS Code's focus moved to the
 *                 Explorer, so that the page's window loses it, closes the menu, which is still closed once the focus is
 *                 back on the page, and the second answer, which the card lights, has the focus again (lib/focus-back.js)
 *   focus back    once, as the Claude Code panel puts the focus back when the page has it again with nothing on it
 *                 focused: from the message box, in the message box; from the second answer, even after a button
 *                 outside the card had the focus, on the second answer; once the request is answered, in the box.
 *                 A click on the log's empty room gives the log the focus, as the panel's list of messages takes it,
 *                 the second answer still lit; coming back by one puts the focus where coming back by the tab does;
 *                 Enter on the log answers the request with the answer lit; with nothing waiting a letter typed on
 *                 the log goes to the message box
 *
 * Whether a right click reaches VS Code is read where VS Code reads it: whether the page's own handlers prevented it by
 * the time it reaches the document. The theme, the editor layout and the channel setting are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { PLACE } = require('../helper/stand-in-turns/claude-place-menu');
const { awayAndBack, awayAndBackByLog, clickLog, counter } = require('./focus-back');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-place-menu] Make the output folder.';
const THEMES = Object.freeze([['dark', 'Default Dark Modern'], ['light', 'Default Light Modern']]);
const ARROW = '.permission:not(.settled) .perm-actions > button[data-decision] > .perm-more.opens-places';
const ITEM = '.cc-place-menu .cc-place-item';

/* In the page: counters of the turns of the wheel and the right clicks the page heard once its own handlers ran, the
   right clicks with whether they were prevented by then, as VS Code reads them. Put once. */
function listen() {
  if (window.__placeClose) return;
  const heard = { wheel: 0, right: [] };
  window.__placeClose = heard;
  window.addEventListener('wheel', () => { heard.wheel++; }, { passive: true });
  document.addEventListener('contextmenu', (e) => { heard.right.push(e.defaultPrevented); });
}

/* In the page: whether the menu of places is shown, what is marked open, what has the focus, whether the page has it,
   the place the second answer names, and what the page heard (listen). */
function readClose() {
  const card = document.querySelector('.permission:not(.settled)');
  const arrow = card && card.querySelector('.perm-actions > button[data-decision] > .perm-more.opens-places');
  if (!arrow) return null;
  const button = arrow.parentElement;
  const menu = document.querySelector('.cc-place-menu');
  const shown = !!menu && menu.getClientRects().length > 0;
  const a = document.activeElement;
  const input = document.getElementById('input');
  let focus = 'elsewhere';
  if (!a || a === document.body) focus = 'body';
  else if (shown && menu.contains(a)) focus = 'menu';
  else if (a === button) focus = 'second answer';
  else if (a === input) focus = 'message box';
  const place = button.querySelector('.perm-place');
  const heard = window.__placeClose || { wheel: 0, right: [] };
  return { menu: shown, open: document.querySelectorAll('[data-open]').length, focus, hasFocus: document.hasFocus(),
    place: place ? place.textContent : '', wheel: heard.wheel, right: heard.right.slice() };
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
  const log = path.join(root, 'claude-place-menu-close.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in place menu close', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-place-menu]'))), 'the message goes to the stand-in program', sentIn(log));
    const asked = await until(() => f.evaluate(readClose), 30000, 300);
    if (!check(!!asked, `the turn asks to run ${PLACE.command}, its second answer with the arrow that opens the menu of places`, asked)) return;
    await f.evaluate(listen);

    const read = () => f.evaluate(readClose);
    /* What the workbench shows of a menu of its own, as a right click opens one. */
    const benchMenu = () => page.evaluate(() => { const m = document.querySelector('.context-view .monaco-menu'); return !!m && m.getClientRects().length > 0; });
    const open = async () => {
      await f.locator(ARROW).first().click();
      return until(async () => { const x = await read(); return x && x.menu && x.focus === 'menu' ? x : null; }, 5000, 100);
    };
    const closedNow = async () => (await until(async () => { const x = await read(); return x && !x.menu ? x : null; }, 5000, 100)) || await read();
    /* A turn of the wheel at the pointer, and the page as it is once the page heard it. */
    const wheel = async () => {
      const before = (await read()).wheel;
      await page.mouse.wheel(0, 120);
      return until(async () => { const x = await read(); return x && x.wheel > before ? x : null; }, 5000, 50);
    };
    /* A right click on `what` at `position`, and the page as it is once the page heard it. */
    const rightClick = async (what, position) => {
      const before = (await read()).right.length;
      await what.click({ button: 'right', position });
      return until(async () => { const x = await read(); return x && x.right.length > before ? x : null; }, 5000, 50);
    };
    const shut = (x, what) => check(!!x && !x.menu && x.open === 0 && x.place === 'this project (just you)',
      `${what}: the menu is closed, nothing is marked open and the second answer keeps its place`, x);

    for (const [name, idOf] of THEMES) {
      await theme(idOf);
      const kind = name === 'dark' ? 'vscode-dark' : 'vscode-light';
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      const tag = `${name === 'dark' ? 'Dark' : 'Light'} Modern`;

      // PC1. The wheel: over the menu, then over the cover beside it.
      if (check(!!await open(), `${tag}: a click on the arrow opens the menu of places, the place checked having the focus`, await read())) {
        await f.locator(ITEM).nth(1).hover();
        const over = await wheel();
        check(!!over && over.menu && over.focus === 'menu', `${tag}: a turn of the wheel over the menu leaves it open`, over);
        await f.locator('.cc-place-cover').hover({ position: { x: 4, y: 4 } });
        const beside = await wheel();
        shut(beside, `${tag}, a turn of the wheel over the cover beside the menu`);
        check(!!beside && beside.focus === 'second answer', `${tag}: and the second answer has the focus again`, beside);
        if (name === 'dark') {
          await shot('place-menu-close-01-wheel-dark', { features: ['claude-place-menu-close'], part: EDITOR,
            expect: `A Claude Code chat tab in ${tag} with the request card "Allow this bash command?" over the message box, its second answer "2 Yes, allow ${PLACE.rule} for this project (just you)" filled in the button colour, the words "this project (just you)" underlined dotted. No menu of places under the answer or anywhere on the page, and the arrow at the answer's end on no lighter strip.` });
        }
      }

      // PC2. A right click: on the menu, then on the cover beside it; a right click on the conversation for comparison.
      if (check(!!await open(), `${tag}: the menu opens again`, await read())) {
        const onMenu = await rightClick(f.locator(ITEM).nth(2));
        check(!!onMenu && onMenu.menu && onMenu.right[onMenu.right.length - 1] === true, `${tag}: a right click on the menu leaves it open and does not reach VS Code as a right click`, onMenu);
        const beside = await rightClick(f.locator('.cc-place-cover'), { x: 4, y: 4 });
        check(!!beside && beside.right[beside.right.length - 1] === true, `${tag}: a right click on the cover beside the menu does not reach VS Code as a right click`, beside);
        const after = await closedNow();
        shut(after, `${tag}, a right click on the cover beside the menu`);
        check(after.focus === 'second answer', `${tag}: and the second answer has the focus again`, after);
        if (name === 'light') {
          await shot('place-menu-close-02-right-click-light', { features: ['claude-place-menu-close'], part: EDITOR,
            expect: `The same card in ${tag}, right after a right click on the page beside the menu of places: the second answer filled in the button colour, no menu of places, and no menu of VS Code's own (Cut, Copy, Paste and the conversation's items) anywhere in the window.` });
        }
        check(!await benchMenu(), `${tag}: VS Code shows no menu of its own`);
      }
      const plain = await rightClick(f.locator('#log'), { x: 30, y: 30 });
      check(!!plain && plain.right[plain.right.length - 1] === false, `${tag}: a right click on the conversation with no menu of places open reaches VS Code`, plain);
      const shown = await until(benchMenu, 5000, 100);
      check(!!shown, `${tag}: and VS Code shows its menu for it`);
      if (shown) {
        await page.keyboard.press('Escape');
        await until(async () => !(await benchMenu()) || null, 5000, 100);
      }

      // PC3. The focus moved into the message box.
      await exec('workbench.action.focusActiveEditorGroup');
      if (check(!!await open(), `${tag}: the menu opens again`, await read())) {
        await f.evaluate(() => document.getElementById('input').focus());
        const moved = await closedNow();
        shut(moved, `${tag}, the focus moved into the message box`);
        check(moved.focus === 'message box', `${tag}: and the focus stays in the message box`, moved);
      }

      // PC4. VS Code's focus moved to the Explorer, so that the page's window loses it, then back to the page.
      if (check(!!await open(), `${tag}: the menu opens again`, await read())) {
        await f.evaluate(counter);
        const backs = await f.evaluate(() => window.__focusBacks);
        await exec('workbench.view.explorer');
        const away = await until(async () => { const x = await read(); return x && !x.hasFocus && !x.menu ? x : null; }, 5000, 100);
        shut(away, `${tag}, VS Code's focus moved to the Explorer`);
        if (name === 'dark' && away) {
          await shot('place-menu-close-03-explorer-dark', { features: ['claude-place-menu-close'],
            expect: `The window in ${tag} with the Explorer shown on the left and the Claude Code chat tab on the right, its request card's second answer filled in the button colour. No menu of places over the card or anywhere in the chat.` });
        }
        await exec('workbench.action.focusActiveEditorGroup');
        const back = await until(async () => { const x = await read(); return x && x.hasFocus ? x : null; }, 5000, 100);
        check(!!back && !back.menu && back.open === 0, `${tag}: back on the page, the menu is still closed`, back || await read());
        const settled = await until(async () => ((await f.evaluate(() => window.__focusBacks)) > backs ? await read() : null), 5000, 100);
        check(!!settled && settled.focus === 'second answer', `${tag}: and the second answer, which the card lights, has the focus again, as the focus was last on the card`, settled || await read());
      }
    }

    // FB. Where the focus goes back to once the page has it again with nothing on it focused (lib/focus-back.js).
    const SECOND = '.permission:not(.settled) .perm-actions > button[data-decision="allowSession"]';
    await exec('workbench.action.focusActiveEditorGroup');
    await f.evaluate(() => document.getElementById('input').focus());
    const fromBox = await awayAndBack(t, f);
    check(fromBox.left && fromBox.back && fromBox.at === 'message box', 'from the message box, with the request waiting: the message box has the focus again', fromBox);
    await f.evaluate((sel) => document.querySelector(sel).focus(), SECOND);
    const outside = await f.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => !x.closest('.permission') && !x.hidden && !x.disabled && x.getClientRects().length > 0); if (b) b.focus(); return b ? (b.getAttribute('aria-label') || b.title || b.textContent || '').trim().slice(0, 40) : null; });
    const fromSecond = await awayAndBack(t, f);
    check(!!outside && fromSecond.left && fromSecond.back && fromSecond.at === 'answer allowSession',
      `from the second answer, and a button outside the card (${outside}) after it: the second answer has the focus again`, fromSecond);
    await shot('focus-back-01-claude-light', { features: ['focus-back'], part: EDITOR,
      expect: `A Claude Code chat tab in Light Modern with the request card "Allow this bash command?" over the message box, its second answer "2 Yes, allow ${PLACE.rule} for this project (just you)" filled in the button colour, as the answer that has the focus; the message box under the card shows no caret. No menu of places anywhere on the page.` });
    // FL. The log's empty room, as the panel's list of messages: a click there with the page keeping the focus, and coming back by one.
    await f.evaluate((sel) => document.querySelector(sel).focus(), SECOND);
    const onLog = await clickLog(t, f);
    check(onLog.clicked && onLog.at === 'log' && onLog.lit === 'allowSession', "a click on the log's empty room with the page keeping the focus: the log has it, the second answer still lit", onLog);
    await f.evaluate((sel) => document.querySelector(sel).focus(), SECOND);
    const secondByLog = await awayAndBackByLog(t, f);
    check(secondByLog.left && secondByLog.clicked && secondByLog.back && secondByLog.at === 'answer allowSession',
      "from the second answer, back by a click on the log's empty room: the second answer has the focus again", secondByLog);
    await f.evaluate(() => document.getElementById('input').focus());
    const boxByLog = await awayAndBackByLog(t, f);
    check(boxByLog.left && boxByLog.clicked && boxByLog.back && boxByLog.at === 'message box', "from the message box, back by a click on the log's empty room: the message box", boxByLog);

    // FE. Enter with the focus on the log answers the request with the answer lit, the first after the focus was on it.
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().focus();
    const firstOnLog = await clickLog(t, f);
    await page.keyboard.press('Enter');
    const byEnter = await until(async () => ((await f.evaluate(() => !document.querySelector('.permission:not(.settled) .perm-actions > button[data-decision]:not([hidden])'))) ? true : null), 5000, 100);
    check(firstOnLog.at === 'log' && firstOnLog.lit === 'allowOnce' && !!byEnter, 'Enter with the focus on the log answers the request with the answer lit', firstOnLog);
    if (!byEnter) await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once the request is answered', await f.evaluate(() => document.body.innerText.slice(-300)));
    const answered = await awayAndBack(t, f);
    check(answered.left && answered.back && answered.at === 'message box', 'the request answered, nothing waits: the message box has the focus once the page has it back', answered);
    const idleLog = await clickLog(t, f);
    check(idleLog.clicked && idleLog.at === 'log', "nothing waits, a click on the log's empty room: the log has the focus", idleLog);
    await page.keyboard.press('z');
    const typed = await until(async () => { const x = await f.evaluate(() => ({ id: document.activeElement && document.activeElement.id, value: document.getElementById('input').value })); return x.id === 'input' && x.value === 'z' ? x : null; }, 3000, 100);
    check(!!typed, 'a letter typed then goes to the message box, as on the panel', typed || await f.evaluate(() => ({ id: document.activeElement && document.activeElement.id, value: document.getElementById('input').value })));
    await f.evaluate(() => { const i = document.getElementById('input'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); });
    const idleByLog = await awayAndBackByLog(t, f);
    check(idleByLog.left && idleByLog.clicked && idleByLog.back && idleByLog.at === 'message box', "nothing waits, from the message box back by a click on the log's empty room: the message box", idleByLog);
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (!sideWas && await sideShown().catch(() => false)) await call('await vscode.commands.executeCommand("workbench.action.closeSidebar"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readClose, listen };
