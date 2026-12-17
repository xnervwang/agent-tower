// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the menu of places of Claude Code's request card opens, as the Claude Code panel's new look puts it, measured in
 * the window (getBoundingClientRect and getComputedStyle) for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-place-menu.js), in Dark Modern and in Light Modern on a wide page, then on a narrow one:
 *
 *   from the arrow   2px under the second answer, its left edge at the arrow's and kept 8px inside the page, which on a
 *                    wide page puts it at the answer's right end, its right edge 8px from the page's; the arrow marked
 *                    open and lit with 12% of the lit answer's ink, the place still dotted
 *   from the place   2px under the place's own words (a span of their own, without the padding that widens where the
 *                    place takes the pointer), at their left edge; the place's span marked open, the place underlined
 *                    solid, the arrow lit
 *   either way       where the panel's rule puts it from the boxes measured (spot): 8px in from the page's sides and
 *                    top, 2px under what opened it and 2px over the page's bottom, its checked row level with what opened
 *                    it without room under it, at the card's left edge when that alone leaves 150px for a tip beside it;
 *                    placed again as the page narrows with it open, each time the card or the menu changes size, from
 *                    the boxes of that moment; a move of the whole card alone (the page's height changing while the
 *                    editor group is resized) leaves it where it was, as in the panel; once closed nothing is marked
 *                    open or lit
 *
 * Lengths within half a pixel; the lit arrow's colour worked out from the theme's button text colour, a channel off by
 * one at most. The theme, the editor layout and the channel setting are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { PLACE } = require('../helper/stand-in-turns/claude-place-menu');
const SP = require('./screen-px');
const { widthTo } = require('./editor-room');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-place-menu] Make the output folder.';
const THEMES = Object.freeze([['dark', 'Default Dark Modern'], ['light', 'Default Light Modern']]);
/* The narrow page's width, about that of a chat beside an editor. */
const NARROW = 347;
const ARROW = '.permission:not(.settled) .perm-actions > button[data-decision] > .perm-more.opens-places';
const PLACE_WORDS = '.permission:not(.settled) .perm-actions > button[data-decision] .perm-place-at > .perm-place';

/* In the page: the second answer of the open request, its arrow, its place, the card, the menu of places when it is
   shown, what is marked open, the arrow's fill and the fill a lit arrow should have. */
function readPlaceMenu() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  const card = document.querySelector('.permission:not(.settled)');
  const arrow = card && card.querySelector('.perm-actions > button[data-decision] > .perm-more.opens-places');
  if (!arrow) return null;
  const button = arrow.parentElement;
  const at = button.querySelector('.perm-place-at');
  const place = at && at.querySelector('.perm-place');
  let words = null;
  if (place) { const r = document.createRange(); r.selectNodeContents(place); words = box(r); }
  const menu = document.querySelector('.cc-place-menu');
  const shown = !!menu && menu.getClientRects().length > 0;
  const checked = shown ? menu.querySelector('.cc-place-item[aria-checked="true"]') : null;
  const probe = document.createElement('span');
  probe.style.color = 'color-mix(in srgb, var(--vscode-button-foreground) 12%, transparent)';
  document.body.append(probe);
  const wantLit = rgba(getComputedStyle(probe).color);
  probe.remove();
  return {
    view: { width: innerWidth, height: innerHeight }, card: box(card), button: box(button), arrow: box(arrow), at: box(at), place: box(place), words,
    lit: button.classList.contains('primary'), open: { arrow: arrow.hasAttribute('data-open'), at: !!at && at.hasAttribute('data-open') },
    arrowFill: rgba(getComputedStyle(arrow).backgroundColor), wantLit, underline: place ? getComputedStyle(place).textDecorationStyle : '',
    menu: shown ? { ...box(menu), size: { width: menu.offsetWidth, height: menu.offsetHeight }, checked: checked ? checked.offsetTop + checked.offsetHeight / 2 : 0 } : null,
  };
}

/* In the page: from now on, each time the page places the open menu of places (a new style on it), the boxes of that
   moment, as readPlaceMenu gives them. The panel places it again only when the menu or the card changes size, as
   Claude Code's panel does, so a check of where it is placed reads these, not the boxes of a later moment, when the
   card may have moved as a whole with the page's height. */
function watchPuts() {
  const menu = document.querySelector('.cc-place-menu');
  window.__placeMenuPuts = [];
  if (!menu) return false;
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  const seen = new MutationObserver(() => {
    const card = document.querySelector('.permission:not(.settled)');
    const arrow = card && card.querySelector('.perm-actions > button[data-decision] > .perm-more.opens-places');
    if (!arrow || !window.__placeMenuPuts) return;
    const checked = menu.querySelector('.cc-place-item[aria-checked="true"]');
    window.__placeMenuPuts.push({ view: { width: innerWidth, height: innerHeight }, card: box(card), arrow: box(arrow),
      menu: { ...box(menu), size: { width: menu.offsetWidth, height: menu.offsetHeight }, checked: checked ? checked.offsetTop + checked.offsetHeight / 2 : 0 } });
  });
  seen.observe(menu, { attributes: true, attributeFilter: ['style'] });
  window.__placeMenuSeen = seen;
  return true;
}

/* In the page: what watchPuts recorded, the watch stopped. */
function takePuts() {
  if (window.__placeMenuSeen) window.__placeMenuSeen.disconnect();
  const puts = window.__placeMenuPuts || [];
  window.__placeMenuSeen = null;
  window.__placeMenuPuts = null;
  return puts;
}

/* Where the Claude Code panel puts a menu of `size` opened from `anchor` in `view`, `checked` the middle of its checked
   row from its top and `cardLeft` the card's left edge: the rule its page applies, worked out apart from the page's. */
function spot(anchor, size, view, checked, cardLeft) {
  const lowest = view.height - 2 - size.height;
  const under = anchor.bottom + 2;
  const top = Math.max(8, under <= lowest ? under : Math.min(lowest, (anchor.top + anchor.bottom) / 2 - checked));
  const own = Math.max(8, Math.min(anchor.left, view.width - 8 - size.width));
  const room = (x) => view.width - 8 - 6 - (x + size.width) >= 150 || x - 6 - 8 >= 150;
  const left = [own, ...(top > anchor.top ? [cardLeft] : [])].find(room);
  return { left: left === undefined ? own : left, top };
}

const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const nearBox = (a, b) => !!a && !!b && ['left', 'top', 'right', 'bottom'].every((k) => near(a[k], b[k]));

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  /* The chat's group `share` of the editor area, an empty group beside it. */
  const layout = (share) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', share);
  const log = path.join(root, 'claude-place-menu.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in place menu', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-place-menu]'))), 'the message goes to the stand-in program', sentIn(log));
    const asked = await until(() => f.evaluate(readPlaceMenu), 30000, 300);
    if (!check(!!asked && !!asked.at, `the turn asks to run ${PLACE.command}, its second answer with a place to change and the arrow at its end`, asked)) return;

    const read = () => f.evaluate(readPlaceMenu);
    /* Opens the menu with a click on `what`; the page as it is once the menu is shown, the pointer moved off what was
       clicked onto the cover over the page, so that nothing below it is under the pointer. */
    const open = async (what) => {
      await f.locator(what).first().click();
      if (!(await until(async () => { const x = await read(); return x && x.menu ? x : null; }, 5000, 100))) return null;
      await f.locator('.cc-place-cover').hover({ position: { x: 4, y: 4 } });
      return read();
    };
    /* Closes it with Esc; the page as it is then, the pointer at the top left of the log, away from the card. */
    const close = async () => {
      await f.locator('.cc-place-menu .cc-place-item[aria-checked="true"]').press('Escape').catch(() => {});
      if (!(await until(async () => { const x = await read(); return x && !x.menu ? x : null; }, 5000, 100))) return read();
      await f.locator('#log').hover({ position: { x: 4, y: 4 }, force: true });
      return read();
    };
    /* The menu where the panel's rule puts it, opened from `from` ('arrow' or 'at'). */
    const placed = (x, from, what) => {
      const want = spot(x[from], x.menu.size, x.view, x.menu.checked, x.card.left);
      check(near(x.menu.left, want.left) && near(x.menu.top, want.top), `${what}: the menu where the panel puts it from the ${from === 'arrow' ? 'arrow' : 'place'} (${Math.round(want.left * 10) / 10}, ${Math.round(want.top * 10) / 10})`,
        { menu: x.menu, want, anchor: x[from], card: x.card.left, view: x.view });
    };
    const closed = (x, what) => check(!!x && !x.open.arrow && !x.open.at && x.arrowFill[3] === 0 && x.underline === 'dotted',
      `${what}: once closed, nothing is marked open, the arrow has no fill and the place is dotted again`, x);

    for (const [name, idOf] of THEMES) {
      await theme(idOf);
      const kind = name === 'dark' ? 'vscode-dark' : 'vscode-light';
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      await sleep(400);
      const tag = `${name === 'dark' ? 'Dark' : 'Light'} Modern`;

      // PM1. From the arrow.
      const a = await open(ARROW);
      if (check(!!a, `${tag}: a click on the arrow at the end of the second answer opens the menu of places`, a || await read())) {
        placed(a, 'arrow', tag);
        check(a.arrow.left > a.view.width - 8 - a.menu.size.width && near(a.menu.left + a.menu.size.width, a.view.width - 8) && near(a.menu.top, a.button.bottom + 2) && a.menu.left < a.arrow.left,
          `${tag}: on a page ${a.view.width}px wide it comes 2px under the answer at its right end, under the arrow, its right edge 8px from the page's`, { menu: a.menu, button: a.button, arrow: a.arrow, view: a.view });
        check(a.open.arrow && !a.open.at && a.lit && same(a.arrowFill, a.wantLit) && a.underline === 'dotted',
          `${tag}: the arrow is marked open and lit with 12% of the lit answer's ink, the place still dotted`, { open: a.open, lit: a.lit, fill: a.arrowFill, want: a.wantLit, underline: a.underline });
        const look = { features: ['claude-place-menu-spot'], part: EDITOR,
          expect: `A Claude Code chat tab in ${tag} with the request card "Allow this bash command?" over the message box and, under its second answer "2 Yes, allow ${PLACE.rule} for this project (just you)" (filled in the button colour), a small menu of "This session", "This project (just you)" (checked), "This project (shared)" and "All projects" just under the answer's right end, its right edge close to the page's right edge, the arrow at the answer's end on a lighter strip. Not under the words "this project (just you)", which keep their dotted underline; the menu does not cover the second answer.` };
        if (name === 'dark') await shot('place-menu-01-arrow-dark', look);
        else await shot('place-menu-03-arrow-light', look);
        closed(await close(), `${tag}, from the arrow`);
      }

      // PM2. From the place.
      const p = await open(PLACE_WORDS);
      if (check(!!p, `${tag}: a click on the underlined place opens the menu of places`, p || await read())) {
        check(nearBox(p.at, p.words) && near(p.place.left, p.at.left - 3) && near(p.place.right, p.at.right + 3) && p.place.top < p.at.top - 2 && p.place.bottom > p.at.bottom + 2,
          `${tag}: the place's words are in a span of their own, as wide and high as the words, inside the padding where the place takes the pointer`, { at: p.at, words: p.words, place: p.place });
        placed(p, 'at', tag);
        check(near(p.menu.left, p.at.left) && near(p.menu.top, p.at.bottom + 2), `${tag}: on a wide page it comes 2px under the place's words, at their left edge`, { menu: p.menu, at: p.at });
        check(p.open.at && !p.open.arrow && p.lit && same(p.arrowFill, p.wantLit) && p.underline === 'solid',
          `${tag}: the place is marked open and underlined solid, the arrow lit`, { open: p.open, lit: p.lit, fill: p.arrowFill, want: p.wantLit, underline: p.underline });
        const look = { features: ['claude-place-menu-spot'], part: EDITOR,
          expect: `The same card in ${tag}, the menu of places now just under the words "this project (just you)" of the second answer, its left edge at their first letter, those words underlined solid and the arrow at the answer's end on a lighter strip. Not at the answer's right end; the menu does not cover the words.` };
        if (name === 'dark') await shot('place-menu-02-place-dark', look);
        else await shot('place-menu-04-place-light', look);
        closed(await close(), `${tag}, from the place`);
      }
    }
    await theme('Default Dark Modern');
    await sleep(400);

    // PM3. A narrow page, and the page narrowing with the menu open.
    const widthNow = async () => (await read() || {}).view;
    /* The page made `w` wide, read once the layout under it is done (lib/editor-room.js). */
    const sized = async (w) => {
      await widthTo(t, f, w, { most: 0.8, layout });
      return widthNow();
    };
    const wide = await open(ARROW);
    if (check(!!wide, 'Dark Modern: the menu opens from the arrow again on the wide page', wide || await read())) {
      await f.evaluate(watchPuts);
      const v = await sized(NARROW);
      const n = await until(async () => { const x = await read(); return x && x.menu && Math.abs(x.view.width - NARROW) <= 1 ? x : null; }, 5000, 100);
      const puts = await f.evaluate(takePuts);
      const last = puts[puts.length - 1];
      if (check(!!n && !!v, `with the menu open, the page narrows to ${NARROW}px and the menu stays open`, n || await read())
        && check(!!last && last.menu && near(last.view.width, n.view.width), `narrowed to ${n.view.width}px: the page placed the menu again at that width`, { puts: puts.length, last, view: n.view })) {
        placed(last, 'arrow', `narrowed to ${n.view.width}px with the menu open, as last placed`);
        check(near(last.menu.left + last.menu.size.width, last.view.width - 8) && near(last.menu.top, last.arrow.bottom + 2),
          `narrowed to ${n.view.width}px with the menu open: it follows the arrow, 2px under it, kept 8px from the page's right side`, { menu: last.menu, arrow: last.arrow, view: last.view });
        const dx = n.card.left - last.card.left;
        const dy = n.card.top - last.card.top;
        check(near(n.card.width, last.card.width) && near(n.card.height, last.card.height) && near(n.arrow.left - last.arrow.left, dx) && near(n.arrow.top - last.arrow.top, dy)
          && near(n.menu.left, last.menu.left) && near(n.menu.top, last.menu.top),
          `narrowed to ${n.view.width}px: since the menu was last placed the card has at most moved as a whole, without changing size, and the menu stays where it was placed`,
          { card: n.card, placedCard: last.card, arrow: n.arrow, placedArrow: last.arrow, menu: n.menu, placedMenu: last.menu, view: n.view, placedView: last.view });
        await shot('place-menu-05-narrow-arrow', { features: ['claude-place-menu-spot'], part: EDITOR,
          expect: `The chat about ${NARROW}px wide on the left, an empty group on the right. The request card with its second answer over several lines, and the menu of places just under the answer, its right edge close to the page's right edge, the arrow at the answer's end on a lighter strip. The menu is not cut off at the page's right edge and is not left where it was on the wide page.` });
      }
      closed(await close(), `narrowed to ${NARROW}px, from the arrow`);
      const q = await open(PLACE_WORDS);
      if (check(!!q, `${NARROW}px: a click on the place opens the menu`, q || await read())) {
        placed(q, 'at', `${NARROW}px`);
        check(q.open.at && q.underline === 'solid', `${NARROW}px: the place is marked open and underlined solid`, { open: q.open, underline: q.underline });
        closed(await close(), `${NARROW}px, from the place`);
      }
    }

    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once the request is answered', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readPlaceMenu, spot, watchPuts, takePuts };
