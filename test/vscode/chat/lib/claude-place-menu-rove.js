// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pointer and the keys taking turns over the menu of places of Claude Code's request card, as the Claude Code
 * panel's new look has them, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-place-menu.js), in Dark Modern, Light Modern and Default High Contrast:
 *
 *   opened      a click on the arrow opens the menu with the focus on the place checked, marked "keys" when that focus
 *               is shown as the keys put it (:focus-visible) and not marked otherwise
 *   pointer     the pointer on All projects marks the menu "pointer": that row alone is on the fill, the row with the
 *               focus loses its fill and its ring
 *   keys        Up moves the focus to This project (shared), the row before the one under the pointer, and marks the
 *               menu "keys": the row with the focus on the fill, All projects under the pointer without it; with the
 *               pointer on This session, Down moves the focus to This project (just you)
 *   leaving     the pointer leaving the menu after the keys moved the focus leaves it marked "keys"
 *   Enter       with the pointer on All projects, Enter picks All projects, not the place with the focus
 *   Space       with the pointer on This project (just you), Space picks it back
 *   between     with the pointer between the rows, Enter presses the row with the focus: the place stays
 *
 * Each fill is compared with the colour the theme's variable resolves to in the menu. The theme and the channel setting
 * are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { PLACE } = require('../helper/stand-in-turns/claude-place-menu');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-place-menu] Make the output folder.';
/* [name, theme, the class the page's body has in it, the variable the lit row's fill is]. */
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark', 'var(--at-fill)'], ['light', 'Default Light Modern', 'vscode-light', 'var(--at-fill)'],
  ['hc', 'Default High Contrast', 'vscode-high-contrast', 'var(--vscode-list-hoverBackground)']]);
const ARROW = '.permission:not(.settled) .perm-actions > button[data-decision] > .perm-more.opens-places';
const MENU = '.cc-place-menu';
const ITEM = '.cc-place-menu .cc-place-item';
const COVER = '.cc-place-cover';
const ORDER = Object.freeze(['session', 'localSettings', 'projectSettings', 'userSettings']);

/* In the page: whether the menu of places is shown and how it is marked, each row's place, whether it has the focus and
   whether that focus is shown as the keys put it, whether the pointer is on it, its fill and its ring as [r, g, b, a],
   the colour `fill` resolves to in the menu, the menu's edge above its first row, and the place the second answer
   names. */
function readRove(fill) {
  const card = document.querySelector('.permission:not(.settled)');
  const arrow = card && card.querySelector('.perm-actions > button[data-decision] > .perm-more.opens-places');
  if (!arrow) return null;
  const place = (arrow.parentElement.querySelector('.perm-place') || {}).textContent || '';
  const menu = document.querySelector('.cc-place-menu');
  if (!menu || !menu.getClientRects().length) return { menu: false, place, focus: document.activeElement === arrow.parentElement ? 'second answer' : 'elsewhere' };
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 100) / 100]; };
  const probe = document.createElement('span');
  probe.style.background = fill;
  menu.append(probe);
  const want = rgba(getComputedStyle(probe).backgroundColor);
  probe.remove();
  const items = [...menu.querySelectorAll('.cc-place-item')];
  const box = menu.getBoundingClientRect();
  return {
    menu: true, place, roving: menu.getAttribute('data-roving'), fill: want,
    edge: { width: box.width, above: items.length ? items[0].getBoundingClientRect().top - box.top : 0 },
    rows: items.map((b) => {
      const c = getComputedStyle(b);
      return { place: b.dataset.place, checked: b.getAttribute('aria-checked') === 'true', focus: document.activeElement === b, shown: b.matches(':focus-visible'),
        hover: b.matches(':hover'), bg: rgba(c.backgroundColor), ring: /inset/.test(c.boxShadow) };
    }),
  };
}

const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === 4 && a.every((v, i) => Math.abs(v - b[i]) <= (i === 3 ? 0.01 : 1));
const clear = (c) => Array.isArray(c) && c[3] === 0;
const at = (x, p) => (x && x.rows ? x.rows.find((r) => r.place === p) : null) || {};
/* The places of the rows of `x` on a fill, in order. */
const lit = (x) => (x && x.rows ? x.rows.filter((r) => !clear(r.bg)).map((r) => r.place) : []);

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-place-menu-rove.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in place menu rove', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-place-menu]'))), 'the message goes to the stand-in program', sentIn(log));
    const asked = await until(() => f.evaluate(readRove, 'transparent'), 30000, 300);
    if (!check(!!asked, `the turn asks to run ${PLACE.command}, its second answer with the arrow that opens the menu of places`, asked)) return;
    const KEPT = asked.place;

    for (const [name, idOf, kind, fill] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x) && (x !== 'vscode-high-contrast' || !document.body.classList.contains('vscode-high-contrast-light')), kind)) || null, 15000, 200);
      const tag = idOf.replace(/^Default (?=\w+ Modern)/, '');
      const read = () => f.evaluate(readRove, fill);
      const when = async (ok) => (await until(async () => { const x = await read(); return x && ok(x) ? x : null; }, 5000, 50)) || read();
      const open = async () => { await f.locator(ARROW).first().click(); return when((x) => x.menu && x.rows.some((r) => r.focus)); };
      const closed = () => when((x) => !x.menu);
      const onto = async (i) => { await f.locator(ITEM).nth(i).hover(); return when((x) => x.menu && x.rows[i].hover && x.roving === 'pointer'); };

      // PR1. Opened by a click on the arrow.
      const first = await open();
      const checked = at(first, 'localSettings');
      if (!check(!!first.menu && first.rows.map((r) => r.place).join() === ORDER.join() && checked.checked && checked.focus,
        `${tag}: a click on the arrow opens the menu of places, This session, This project (just you), This project (shared), All projects, the focus on the place checked, This project (just you)`, first)) continue;
      check(first.roving === (checked.shown ? 'keys' : null),
        `${tag}: opened, the menu is marked keys when the focus on it is shown as the keys put it, and not marked otherwise (${checked.shown ? 'shown so' : 'not shown so'})`, first);

      // PR2. The pointer on All projects.
      const over = await onto(3);
      check(over.roving === 'pointer' && same(at(over, 'userSettings').bg, over.fill) && lit(over).join() === 'userSettings',
        `${tag}: the pointer on All projects marks the menu pointer, and that row alone is on the fill (${over.fill})`, over);
      check(at(over, 'localSettings').focus && clear(at(over, 'localSettings').bg) && !at(over, 'localSettings').ring,
        `${tag}: the pointer on All projects: This project (just you) keeps the focus without its fill or its ring`, at(over, 'localSettings'));
      if (name === 'dark') {
        await shot('claude-place-menu-rove-01-pointer-dark', { features: ['claude-place-menu-rove'], part: EDITOR,
          expect: 'A Claude Code chat tab in Dark Modern with the request card "Allow this bash command?" over the message box and the menu of places open beside its second answer: This session, This project (just you) with a check mark, This project (shared), All projects. The pointer is on All projects, which alone is on a faint grey fill; This project (just you) has its check mark but no fill and no blue ring. No other row is filled or ringed. A tip beside the menu, Saves to ~/.claude/settings.json, may show for the row under the pointer.' });
      }
      if (name === 'hc') {
        await shot('claude-place-menu-rove-03-pointer-high-contrast', { features: ['claude-place-menu-rove'], part: EDITOR,
          expect: 'The same card in Default High Contrast (black ground, cyan edges) with the menu of places open: the pointer is on All projects, which alone has a faint light fill inside a dashed orange line; This project (just you) has its check mark but no fill and no orange ring. No other row is filled. A tip beside the menu, Saves to ~/.claude/settings.json, may show for the row under the pointer.' });
      }

      // PR3. The keys from the row under the pointer.
      await page.keyboard.press('ArrowUp');
      const up = await when((x) => x.menu && at(x, 'projectSettings').focus);
      check(at(up, 'projectSettings').focus && up.roving === 'keys',
        `${tag}: with the pointer on All projects, Up moves the focus to This project (shared), the row before it, not the row after the place checked, and marks the menu keys`, up);
      check(same(at(up, 'projectSettings').bg, up.fill) && lit(up).join() === 'projectSettings' && at(up, 'userSettings').hover,
        `${tag}: once the keys took over, the row with the focus is on the fill and All projects, still under the pointer, is not`, up);
      if (name === 'light') {
        await shot('claude-place-menu-rove-02-keys-light', { features: ['claude-place-menu-rove'], part: EDITOR,
          expect: 'The same card in Light Modern (white ground) with the menu of places open: This project (shared) has the focus, on a faint grey fill and framed in blue; All projects, where the pointer still rests, has no fill; This project (just you) keeps its check mark with no fill. No other row is filled. A tip beside the menu, Saves to .claude/settings.json (shared with team), may show for the row with the focus.' });
      }
      await onto(0);
      await page.keyboard.press('ArrowDown');
      const down = await when((x) => x.menu && at(x, 'localSettings').focus);
      check(at(down, 'localSettings').focus && down.roving === 'keys',
        `${tag}: with the pointer on This session, Down moves the focus to This project (just you), the row after it, and marks the menu keys`, down);

      // PR4. The pointer leaving the menu once the keys moved the focus.
      await onto(3);
      await f.locator(COVER).hover({ position: { x: 20, y: 20 } });
      const away = await when((x) => x.menu && x.rows.every((r) => !r.hover) && x.roving !== 'pointer');
      check(away.roving === 'keys' && at(away, 'localSettings').shown && at(away, 'localSettings').focus,
        `${tag}: the pointer leaving the menu after the keys moved the focus leaves it marked keys, the focus still on This project (just you)`, away);
      await page.keyboard.press('Escape');
      const shut = await closed();
      check(!shut.menu && shut.place === KEPT, `${tag}: Esc closes the menu, the second answer still naming ${KEPT}`, shut);

      // PR5. Enter with the pointer on All projects.
      if (check(!!(await open()).menu, `${tag}: the menu opens again`, await read())) {
        await onto(3);
        await page.keyboard.press('Enter');
        const picked = await closed();
        check(!picked.menu && /all projects/i.test(picked.place),
          `${tag}: with the pointer on All projects and the focus on This project (just you), Enter picks All projects`, picked);
      }

      // PR6. Space with the pointer on This project (just you).
      const back = await open();
      if (check(!!back.menu && at(back, 'userSettings').focus, `${tag}: opened again, the focus on All projects, now checked`, back)) {
        await onto(1);
        await page.keyboard.press(' ');
        const picked = await closed();
        check(!picked.menu && picked.place === KEPT, `${tag}: with the pointer on This project (just you), Space picks it back`, picked);
      }

      // PR7. Enter with the pointer between the rows.
      const again = await open();
      if (check(!!again.menu && again.edge.above >= 2, `${tag}: the menu opens again, with an edge above its first row`, again)) {
        await onto(3);
        await f.locator(MENU).hover({ position: { x: Math.round(again.edge.width / 2), y: again.edge.above / 2 } });
        const between = await when((x) => x.menu && x.rows.every((r) => !r.hover) && x.roving === 'pointer');
        check(between.roving === 'pointer' && lit(between).length === 0, `${tag}: the pointer on the menu's edge above its rows keeps the menu marked pointer, no row on the fill`, between);
        await page.keyboard.press('Enter');
        const pressed = await closed();
        check(!pressed.menu && pressed.place === KEPT && pressed.focus === 'second answer',
          `${tag}: with the pointer between the rows, Enter presses the row with the focus: the menu closes, the second answer has the focus and still names ${KEPT}`, pressed);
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

module.exports = { run, readRove };
