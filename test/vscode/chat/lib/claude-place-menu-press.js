// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a mouse button pressed on the menu of places of Claude Code's request card does to the focus, as the Claude Code
 * panel's new look has it, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-place-menu.js), in Dark Modern and in Light Modern:
 *
 *   opened          opened from the mouse, the pointer not yet over the menu, the place checked, This project (just
 *                   you), has the focus on the faint fill inside the ring of the page's accent
 *   right, middle   a right and a middle press on the third item, This project (shared), leave the menu open and the
 *                   focus on the place checked; the pointer having moved over the menu to press, the row under it is
 *                   the one on the faint fill, and the row with the focus gives up its fill and its ring
 *   edge, keys      a left press on the menu's own edge above its first item leaves the focus there too, no row lit;
 *                   Down then moves it to This project (shared), and a right press on All projects leaves it there,
 *                   All projects alone on the fill and no row inside the ring
 *   closing         Esc closes the menu and the second answer has the focus again, the place kept; so does a click on
 *                   the place checked, the click still reaching the item once its press was prevented
 *
 * Whether a press moved no focus is read where the browser reads it: whether the page's own handlers prevented the
 * mousedown by the time it reaches the window. The fill and the ring are each row's as drawn, against the page's faint
 * fill and accent as its rules resolve them. The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { PLACE } = require('../helper/stand-in-turns/claude-place-menu');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-place-menu] Make the output folder.';
const THEMES = Object.freeze([['dark', 'Default Dark Modern'], ['light', 'Default Light Modern']]);
const ARROW = '.permission:not(.settled) .perm-actions > button[data-decision] > .perm-more.opens-places';
const MENU = '.cc-place-menu';
const ITEM = '.cc-place-menu .cc-place-item';
const KEPT = 'this project (just you)';

/* In the page: the mousedowns that reached the window once the page's own handlers ran, with whether they were
   prevented by then, and counters of the right clicks, middle clicks and clicks heard there. Put once. */
function listen() {
  if (window.__placePress) return;
  const heard = { down: [], right: 0, middle: 0, click: 0 };
  window.__placePress = heard;
  window.addEventListener('mousedown', (e) => { heard.down.push({ button: e.button, prevented: e.defaultPrevented }); });
  window.addEventListener('contextmenu', () => { heard.right++; });
  window.addEventListener('auxclick', (e) => { if (e.button === 1) heard.middle++; });
  window.addEventListener('click', () => { heard.click++; });
}

/* In the page: whether the menu of places is shown, what is marked open, which place has the focus (or the second
   answer, the body) and whether a key put it there, the place the second answer names, what the page heard (listen),
   each item's ring and fill as drawn, the ring of the page's accent and its faint fill as the page's rules resolve
   them, the item under the pointer, how the menu is marked, and where the menu's edge is above its first item. */
function readPress() {
  const card = document.querySelector('.permission:not(.settled)');
  const arrow = card && card.querySelector('.perm-actions > button[data-decision] > .perm-more.opens-places');
  if (!arrow) return null;
  const button = arrow.parentElement;
  const menu = document.querySelector('.cc-place-menu');
  const shown = !!menu && menu.getClientRects().length > 0;
  const a = document.activeElement;
  let focus = 'elsewhere';
  if (!a || a === document.body) focus = 'body';
  else if (shown && menu.contains(a)) focus = a.dataset.place || 'menu';
  else if (a === button) focus = 'second answer';
  const place = button.querySelector('.perm-place');
  const heard = window.__placePress || { down: [], right: 0, middle: 0, click: 0 };
  let ring = '';
  let fill = '';
  let rings = {};
  let fills = {};
  let under = null;
  let edge = null;
  if (shown) {
    const probe = document.createElement('span');
    probe.style.boxShadow = 'inset 0 0 0 1px var(--at-accent)';
    probe.style.backgroundColor = 'var(--at-fill)';
    card.append(probe);
    ring = getComputedStyle(probe).boxShadow;
    fill = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const items = [...menu.querySelectorAll('.cc-place-item')];
    rings = Object.fromEntries(items.map((b) => [b.dataset.place, getComputedStyle(b).boxShadow]));
    fills = Object.fromEntries(items.map((b) => [b.dataset.place, getComputedStyle(b).backgroundColor]));
    const hovered = items.find((b) => b.matches(':hover'));
    under = hovered ? hovered.dataset.place : null;
    const box = menu.getBoundingClientRect();
    edge = { width: box.width, above: items.length ? items[0].getBoundingClientRect().top - box.top : 0 };
  }
  return { menu: shown, open: document.querySelectorAll('[data-open]').length, focus, keyed: !!a && a.matches(':focus-visible'),
    place: place ? place.textContent : '', down: heard.down.slice(), right: heard.right, middle: heard.middle, click: heard.click,
    ring, fill, rings, fills, under, roving: shown ? menu.getAttribute('data-roving') : null, edge };
}

/* An inset ring as getComputedStyle writes it, "<colour> Xpx Ypx Bpx Spx inset", split into its colour and lengths. */
const ringOf = (s) => {
  const m = String(s || '').match(/^(.*\))\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+inset$/);
  return m ? { colour: m[1], px: m.slice(2).map(Number) } : null;
};
/* Whether two rings are the same colour and their lengths within half a pixel. */
const sameRing = (a, b) => {
  const x = ringOf(a);
  const y = ringOf(b);
  return !!x && !!y && x.colour === y.colour && x.px.every((v, i) => Math.abs(v - y.px[i]) <= 0.5);
};
/* Whether a background colour as getComputedStyle writes it is no fill at all. */
const clear = (c) => c === 'transparent' || /^rgba\(0, 0, 0, 0\)$/.test(String(c));
/* Whether, in reading `x`, only row `lit` (or no row, when null) is on the page's faint fill and the others have none,
   and whether only row `ringed` (or no row) has the ring of the page's accent and the others no ring. */
const litAs = (x, lit, ringed) => {
  if (!x || !x.fill || !x.ring) return false;
  const places = Object.keys(x.fills);
  return places.length === 4
    && places.every((p) => (p === lit ? x.fills[p] === x.fill : clear(x.fills[p])))
    && places.every((p) => (p === ringed ? sameRing(x.rings[p], x.ring) : x.rings[p] === 'none'));
};

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-place-menu-press.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in place menu press', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-place-menu]'))), 'the message goes to the stand-in program', sentIn(log));
    const asked = await until(() => f.evaluate(readPress), 30000, 300);
    if (!check(!!asked, `the turn asks to run ${PLACE.command}, its second answer with the arrow that opens the menu of places`, asked)) return;
    await f.evaluate(listen);

    const read = () => f.evaluate(readPress);
    /* A click in the message box first, so that the menu opens from the mouse whatever key was pressed last. */
    const open = async () => {
      await f.locator('textarea#input').click();
      await f.locator(ARROW).first().click();
      return until(async () => { const x = await read(); return x && x.menu && x.focus === 'localSettings' ? x : null; }, 5000, 100);
    };
    const closedNow = async () => (await until(async () => { const x = await read(); return x && !x.menu ? x : null; }, 5000, 100)) || await read();
    /* A press of mouse `button` on `what` at `position`, and the page as it is once the window heard what follows it:
       the right click, the middle click or the click named by `heard`. */
    const press = async (what, button, heard, position) => {
      const before = (await read())[heard];
      await what.click({ button, position });
      return until(async () => { const x = await read(); return x && x[heard] > before ? x : null; }, 5000, 50);
    };
    /* After `what`: the menu open, the press prevented by the time it reached the window, the focus on `on`, the second
       answer still naming the place checked; the pointer on the menu, `under` (an item, or null on the menu's edge)
       alone on the page's faint fill, and no row inside the ring of the page's accent, `on` among them. */
    const kept = (x, what, on, button, under) => {
      const last = x && x.down[x.down.length - 1];
      check(!!last && last.button === button && last.prevented === true, `${what}: the press is prevented by the time it reaches the window`, x && x.down);
      check(!!x && x.menu && x.open === 1 && x.focus === on && x.place === KEPT, `${what}: the menu is still open, the focus on ${on} and the second answer still names ${KEPT}`, x);
      check(!!x && x.under === under && litAs(x, under, null),
        `${what}: ${under ? `${under}, under the pointer, alone is on the page's faint fill (${x && x.fill})` : 'no row, none being under the pointer, is on the page\'s faint fill'}, and no row has the ring of the page's accent, ${on} with the focus giving up both`,
        x && { under: x.under, roving: x.roving, fills: x.fills, rings: x.rings });
    };
    /* Opened from the mouse: the place checked has the focus on the page's faint fill inside the ring of the page's
       accent, and no other row is lit. */
    const fresh = (x, tag) => check(!!x && !x.keyed && litAs(x, 'localSettings', 'localSettings'),
      `${tag}: opened from the mouse, localSettings with the focus is on the page's faint fill (${x && x.fill}) inside the ring of the page's accent (${x && x.ring}), no other row lit`,
      x && { keyed: x.keyed, roving: x.roving, fills: x.fills, rings: x.rings });

    for (const [name, idOf] of THEMES) {
      await theme(idOf);
      const kind = name === 'dark' ? 'vscode-dark' : 'vscode-light';
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      const tag = `${name === 'dark' ? 'Dark' : 'Light'} Modern`;

      // PP1. A right and a middle press on This project (shared).
      const opened = await open();
      if (check(!!opened, `${tag}: a click on the arrow opens the menu of places, the place checked having the focus`, await read())) {
        fresh(opened, tag);
        const right = await press(f.locator(ITEM).nth(2), 'right', 'right');
        kept(right, `${tag}, a right press on This project (shared)`, 'localSettings', 2, 'projectSettings');
        if (name === 'dark') {
          await shot('place-menu-press-01-right-dark', { features: ['claude-place-menu-press'], part: EDITOR,
            expect: `A Claude Code chat tab in ${tag} with the request card "Allow this bash command?" over the message box and the menu of places open beside its second answer: This session, This project (just you) with a check mark, This project (shared), All projects. This project (shared), under the pointer, is on a faint fill; This project (just you) keeps its check mark but is on no fill and has no ring. No row has a ring in the accent blue, no other row is on a fill, and no menu of VS Code's own (Cut, Copy, Paste) is anywhere in the window.` });
        }
        const middle = await press(f.locator(ITEM).nth(2), 'middle', 'middle');
        kept(middle, `${tag}, a middle press on This project (shared)`, 'localSettings', 1, 'projectSettings');

        // PP2. A left press on the menu's own edge above its first item, then the keys.
        const e = (middle && middle.edge) || { width: 0, above: 0 };
        if (check(e.above >= 2, `${tag}: the menu has an edge above its first item to press`, e)) {
          const edge = await press(f.locator(MENU), 'left', 'click', { x: Math.round(e.width / 2), y: e.above / 2 });
          kept(edge, `${tag}, a left press on the menu's edge above its first item`, 'localSettings', 0, null);
          if (name === 'light') {
            await shot('place-menu-press-02-edge-light', { features: ['claude-place-menu-press'], part: EDITOR,
              expect: `The same card in ${tag} with the menu of places still open after a press on its edge above This session: no row is on a fill and no row has a ring in the accent blue; This project (just you) keeps its check mark. No menu of VS Code's own (Cut, Copy, Paste) is anywhere in the window.` });
          }
        }
        await page.keyboard.press('ArrowDown');
        const moved = await until(async () => { const x = await read(); return x && x.focus === 'projectSettings' ? x : null; }, 5000, 50);
        check(!!moved && moved.menu, `${tag}: after the presses Down still moves the focus to This project (shared)`, moved || await read());
        const after = await press(f.locator(ITEM).nth(3), 'right', 'right');
        kept(after, `${tag}, a right press on All projects after Down`, 'projectSettings', 2, 'userSettings');

        // PP3. Esc.
        await page.keyboard.press('Escape');
        const shut = await closedNow();
        check(!shut.menu && shut.open === 0 && shut.focus === 'second answer' && shut.place === KEPT,
          `${tag}: Esc closes the menu, the second answer has the focus again and still names ${KEPT}`, shut);
      }

      // PP4. A click on the place checked.
      if (check(!!await open(), `${tag}: the menu opens again`, await read())) {
        await f.locator(`${ITEM}[aria-checked="true"]`).click();
        const shut = await closedNow();
        check(!shut.menu && shut.open === 0 && shut.focus === 'second answer' && shut.place === KEPT,
          `${tag}: a click on the place checked still reaches it once its press is prevented: the menu closes, the second answer has the focus again and still names ${KEPT}`, shut);
      }
    }

    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once the request is answered', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readPress, listen, ringOf, sameRing, litAs };
