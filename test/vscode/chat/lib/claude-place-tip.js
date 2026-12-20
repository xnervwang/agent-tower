// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The tips of the places in the menu of places of Claude Code's request card, as the Claude Code panel's new look shows
 * them, measured in the window (getBoundingClientRect and getComputedStyle) for test/vscode/chat/run.js on the stand-in
 * claude program (helper/stand-in-turns/claude-place-menu.js), in Dark Modern, Light Modern and Default High Contrast:
 *
 *   room      on a wide page each place's label carries its tip (data-tip, data-tip-on-keys) and fills its row up to the
 *             check; every place's button is described by its tip (aria-description) and none has a title, which would
 *             raise the browser's tooltip as well; on a page 347px wide no label carries a tip
 *   pointer   resting on a label, its tip, the one in the menu's cover and no other the page draws in the same box (the
 *             plan link's), shows half a second after the pointer's last move or later, at the side with room, its
 *             left from the arrow and its right from the place: close to the menu and not over it, level with the
 *             label within 2px, inside the page, its words neither cut short nor split; it goes once the pointer
 *             leaves the label
 *   keys      Down shows the tip of the row the focus moved to half a second after the key went up or later; a key
 *             down puts it away
 *   look      the panel's colours over the theme's variables: the raised surface, the control's edge, the read ink; a
 *             shadow but in high contrast, a thin edge, round corners, room round its words, which are no bigger than
 *             the chat's text, on lines with room between them
 *   narrowed  on a page at most 400px wide and narrow enough that the room at the menu's left is less than the tip's
 *             words need, from the arrow, the tip between the page's left side and the menu over two lines or more,
 *             nothing of it cut short or split; the page with no room is narrow enough that neither side leaves 150px.
 *             Both widths are worked out from the menu's width and the tip's on the wide page, which the fonts of the
 *             system change
 *
 * Colours a channel off by one at most. The theme, the editor layout and the channel setting are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { PLACE } = require('../helper/stand-in-turns/claude-place-menu');
const SP = require('./screen-px');
const { widthTo } = require('./editor-room');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-place-menu] Make the output folder.';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'], ['hc', 'Default High Contrast', 'vscode-high-contrast']]);
const ARROW = '.permission:not(.settled) .perm-actions > button[data-decision] > .perm-more.opens-places';
const PLACE_WORDS = '.permission:not(.settled) .perm-actions > button[data-decision] .perm-place-at > .perm-place';
const LABEL = '.cc-place-menu .cc-place-item > .cc-place-label';
const CHECKED = '.cc-place-menu .cc-place-item[aria-checked="true"]';
/* The page widths of the narrow checks at the most: one with no room for a tip beside the menu, one with less than a
   tip needs. */
const NO_ROOM = 347;
const SOME_ROOM = 400;
/* The panel's room for a tip at a menu's side and the lengths it is worked out from: the menu 8px from the page's right
   side, the tip 6px from the menu and 8px from the page's left side. */
const TIP_ROOM = 150;
const MENU_EDGE = 8;
const TIP_GAP = 6;
const TIP_EDGE = 8;
/* The widths of the narrow pages for a menu `menu` px wide at the page's right side and a tip `tip` px wide on one line:
   the page with no room leaves 10px less than a tip's 150px at the menu's left, the other 20px less than the tip's
   words, and 160px at least, so that they wrap; each no wider than the most above. */
function narrowPages(menu, tip) {
  const page = (room) => Math.floor(room + TIP_EDGE + TIP_GAP + menu + MENU_EDGE);
  return { none: Math.min(NO_ROOM, page(TIP_ROOM - 10)), some: Math.min(SOME_ROOM, page(Math.max(TIP_ROOM + 10, tip - 20))) };
}
/* How long the panel waits before it shows a tip; a millisecond less is allowed for the timer's own rounding. */
const WAIT_MS = 499;

/* In the page: the menu of places, its rows, the tip and what the theme's variables make of the panel's rules for it. */
function readTip() {
  const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  const menu = document.querySelector('.cc-place-menu');
  if (!menu || menu.getClientRects().length === 0) return { view: { width: innerWidth, height: innerHeight }, menu: null };
  const rows = [...menu.querySelectorAll('.cc-place-item')].map((b) => {
    const l = b.querySelector('.cc-place-label');
    const check = b.querySelector('.cc-place-check');
    const cs = getComputedStyle(b);
    return { tip: l.dataset.tip, onKeys: l.getAttribute('data-tip-on-keys'), described: b.getAttribute('aria-description'), titles: [b.getAttribute('title'), l.getAttribute('title')],
      label: box(l), check: box(check), row: box(b), padRight: parseFloat(cs.paddingRight), labelGap: parseFloat(getComputedStyle(l).marginRight), focused: document.activeElement === b };
  });
  /* The menu's own tip, in the cover the menu is in: the page draws other tips in the same box (the plan link's,
     claude-plan-link.js keyTips), which come first in the page; and how many of those show. */
  const tip = document.querySelector('.cc-place-cover > .cc-place-tip');
  const shown = !!tip && !tip.hidden && tip.getClientRects().length > 0;
  const others = [...document.querySelectorAll('.cc-place-tip')].filter((t) => t !== tip && !t.hidden && t.getClientRects().length > 0).length;
  const cs = shown ? getComputedStyle(tip) : null;
  const dark = document.body.classList.contains('vscode-dark');
  const hc = document.body.classList.contains('vscode-high-contrast') || document.body.classList.contains('vscode-high-contrast-light');
  /* The panel's --app-raised, --app-control-border, --app-ink-read and --app-menu-shadow, over the page's own fill
     (--at-bg), text colour (--cc-primary) and quiet ink (--cc-quiet). */
  const want = hc
    ? { bg: 'var(--at-bg)', edge: 'var(--vscode-contrastBorder)', ink: 'var(--vscode-foreground)', shadow: 'none' }
    : dark
      ? { bg: 'oklab(from var(--at-bg) max(calc(l + 0.05), 0.195) a b)', edge: 'color-mix(in srgb, var(--cc-quiet) 75%, transparent)', ink: 'oklab(from var(--cc-primary) max(l, min(l + 0.07, 0.9)) a b / 1)', shadow: '0 1px 3px #0003, 0 8px 24px #00000052' }
      : { bg: 'color-mix(in srgb, white 40%, var(--at-bg))', edge: 'color-mix(in srgb, var(--cc-quiet) 75%, transparent)', ink: 'oklab(from var(--cc-primary) min(l, max(l - 0.04, 0.24)) a b / 1)', shadow: '0 1px 3px #00000014, 0 8px 24px #0000001a' };
  const probe = document.createElement('span');
  probe.style.cssText = `position: fixed; background-color: ${want.bg}; border: 1px solid ${want.edge}; color: ${want.ink}; box-shadow: ${want.shadow}; font-size: calc(var(--vscode-chat-font-size, 13px) * 12 / 13);`;
  document.body.append(probe);
  const p = getComputedStyle(probe);
  const wanted = { bg: p.backgroundColor, edge: p.borderTopColor, ink: p.color, shadow: p.boxShadow, size: parseFloat(p.fontSize) };
  probe.remove();
  /* The tip's words that a line break splits: each word's range drawn on more than one line. */
  const broken = [];
  if (shown) {
    const walk = document.createTreeWalker(tip, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      for (const m of n.textContent.matchAll(/\S+/g)) {
        const r = document.createRange();
        r.setStart(n, m.index);
        r.setEnd(n, m.index + m[0].length);
        const tops = new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top)));
        if (tops.size > 1) broken.push(m[0]);
      }
    }
  }
  return {
    view: { width: innerWidth, height: innerHeight }, menu: box(menu), rows, wanted,
    tip: tip ? { shown, others, text: tip.textContent, hiddenToReaders: tip.getAttribute('aria-hidden'), box: shown ? box(tip) : null, width: tip.offsetWidth, height: tip.offsetHeight, maxWidth: tip.style.maxWidth,
      scrollWidth: tip.scrollWidth, clientWidth: tip.clientWidth, clientHeight: tip.clientHeight, broken,
      style: cs ? { bg: cs.backgroundColor, edge: cs.borderTopColor, edgeWidth: cs.borderTopWidth, edgeStyle: cs.borderTopStyle, radius: cs.borderTopLeftRadius, ink: cs.color, shadow: cs.boxShadow, size: parseFloat(cs.fontSize), line: parseFloat(cs.lineHeight),
        padding: cs.padding, pad: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(parseFloat), pointer: cs.pointerEvents, wrap: cs.whiteSpace } : null } : null,
  };
}

/* In the page: from now on the time of the pointer's last move, of the last key up and of the moment the tip shows. */
function recordTip() {
  const rec = { move: 0, keyup: 0, shown: 0 };
  window.__placeTip = rec;
  const tip = document.querySelector('.cc-place-cover > .cc-place-tip');
  document.addEventListener('pointermove', () => { rec.move = performance.now(); }, true);
  document.addEventListener('keyup', () => { rec.keyup = performance.now(); }, true);
  if (tip) new MutationObserver(() => { if (!tip.hidden) rec.shown = performance.now(); }).observe(tip, { attributes: true, attributeFilter: ['hidden'] });
  return true;
}

/* In the page: for each pair of colours [a, b], whether a canvas draws them alike, a channel off by one at most, and
   both were read as colours; the same text is alike as it stands. */
function sameColours(pairs) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const read = (c) => { cx.fillStyle = '#010203'; cx.fillStyle = c; return cx.fillStyle !== '#010203'; };
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3]]; };
  return pairs.map(([a, b]) => {
    if (a === b) return { same: true, a, b };
    const x = read(a) && read(b) ? [rgba(a), rgba(b)] : null;
    return { same: !!x && x[0].every((v, i) => Math.abs(v - x[1][i]) <= 1), a, b, channels: x };
  });
}

/* Where the panel puts a tip of `size` beside the menu `menu` for the label `label` in `view`: the side, the room there
   and its box, the rule worked out apart from the page's. */
function tipRule(menu, label, size, view) {
  const need = Math.min(size.width, 150);
  const right = view.width - 8 - 6 - menu.right;
  const left = menu.left - 6 - 8;
  const side = right >= need ? 'right' : left >= need ? 'left' : '';
  const top = Math.max(8, Math.min((label.top + label.bottom - size.height) / 2, view.height - 8 - size.height));
  return { side, room: side === 'right' ? right : left, left: side === 'right' ? menu.right + 6 : menu.left - 6 - size.width, top };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* What would make the tip shown in `x` for row `i` rough beside the menu at `side`: off that side of the menu or over
   it, further from it than a line of its words, inside the page no longer, off its label's level (unless keeping it
   inside the page moved it), its words cut short or a word split over two lines. */
function tipRough(x, i, side) {
  const t = x.tip.box, m = x.menu, l = x.rows[i].label, v = x.view, line = x.tip.style.line;
  const gap = side === 'right' ? t.left - m.right : m.left - t.right;
  const mid = (b) => (b.top + b.bottom) / 2;
  const levelTop = mid(l) - t.height / 2;
  const pressed = levelTop < line || levelTop + t.height > v.height - line;
  const rough = [];
  if (!(gap >= -tol(0.5))) rough.push({ what: 'over the menu', by: -gap });
  if (gap > line) rough.push({ what: 'far from the menu', by: gap });
  if (t.left < -tol(0.5) || t.top < -tol(0.5) || t.right > v.width + tol(0.5) || t.bottom > v.height + tol(0.5)) rough.push({ what: 'out of the page', tip: t, view: v });
  if (!pressed && Math.abs(mid(t) - mid(l)) > tol(2)) rough.push({ what: 'off its label', by: mid(t) - mid(l) });
  if (x.tip.scrollWidth > x.tip.clientWidth + 1) rough.push({ what: 'words cut short', by: x.tip.scrollWidth - x.tip.clientWidth });
  if (x.tip.broken.length) rough.push({ what: 'a word split over two lines', words: x.tip.broken });
  return rough;
}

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
  const log = path.join(root, 'claude-place-tip.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in place tip', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-place-menu]'))), 'the message goes to the stand-in program', sentIn(log));
    const asked = await until(() => f.evaluate((s) => !!document.querySelector(s) || null, ARROW), 30000, 300);
    if (!check(!!asked, `the turn asks to run ${PLACE.command}, its second answer with a place to change and the arrow at its end`, await f.evaluate(() => document.body.innerText.slice(-400)))) return;

    const read = () => f.evaluate(readTip);
    const tipShown = (text) => until(async () => { const x = await read(); return x.tip && x.tip.shown && (!text || x.tip.text === text) ? x : null; }, 5000, 50);
    const tipGone = () => until(async () => { const x = await read(); return x.tip && !x.tip.shown ? x : null; }, 5000, 50);
    const rec = () => f.evaluate(() => ({ ...window.__placeTip }));
    /* Opens the menu with a click on `what`, the pointer then moved onto the cover over the page, off the menu. */
    const open = async (what) => {
      await f.locator(what).first().click();
      if (!(await until(async () => { const x = await read(); return x.menu ? x : null; }, 5000, 100))) return null;
      await f.locator('.cc-place-cover').hover({ position: { x: 4, y: 4 } });
      await f.evaluate(recordTip);
      return read();
    };
    const close = async () => {
      await f.locator(CHECKED).press('Escape').catch(() => {});
      return until(async () => { const x = await read(); return !x.menu ? x : null; }, 5000, 100);
    };
    /* The tip shown for row `i` of `x`, at `side`: the side with room for it, and nothing rough about where it is. */
    const placed = (x, i, side, what) => {
      const want = tipRule(x.menu, x.rows[i].label, { width: x.tip.width, height: x.tip.height }, x.view);
      const rough = tipRough(x, i, side);
      check(want.side === side && rough.length === 0,
        `${what}: the tip at the menu's ${side}, close to it and not over it, level with its label, inside the page, its words whole`,
        { rough, tip: x.tip.box, menu: x.menu, label: x.rows[i].label, view: x.view });
    };
    const roomy = (x, what) => {
      check(x.rows.length === 4 && x.rows.every((r) => !!r.tip && r.tip === r.described && r.onKeys === '' && r.titles.every((v) => v === null)),
        `${what}: each place's label carries its tip, each button is described by it, and none has a title`, x.rows.map((r) => ({ tip: r.tip, onKeys: r.onKeys, described: r.described, titles: r.titles })));
    };

    /* The menu's width from the arrow and the one-line tip of "This session" on the wide page, in Dark Modern. */
    let wide = null;
    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      await until(async () => (await f.evaluate(() => getComputedStyle(document.body).getPropertyValue('--at-bg').trim() !== '')) || null, 5000, 100);
      const tag = { dark: 'Dark Modern', light: 'Light Modern', hc: 'Default High Contrast' }[name];

      // PT1. From the arrow: the pointer on the first place.
      const a = await open(ARROW);
      if (!check(!!a && !!a.menu, `${tag}: a click on the arrow at the end of the second answer opens the menu of places`, a)) continue;
      roomy(a, tag);
      check(a.rows.every((r) => near(r.label.right, r.row.right - r.padRight - r.check.width - r.labelGap, 1)),
        `${tag}: each place's label fills its row up to the check`, a.rows.map((r) => ({ label: r.label, check: r.check, row: r.row })));
      await f.locator(LABEL).nth(0).hover();
      const p = await tipShown(a.rows[0].tip);
      const r1 = await rec();
      if (check(!!p && p.tip.others === 0, `${tag}: the pointer resting on "This session" shows its tip, "${a.rows[0].tip}", beside the menu and no other tip`, p || await read())) {
        check(r1.shown - r1.move >= WAIT_MS, `${tag}: half a second after the pointer's last move or later (${Math.round(r1.shown - r1.move)}ms)`, r1);
        placed(p, 0, 'left', `${tag}, from the arrow`);
        if (name === 'dark') wide = { menu: p.menu.width, tip: p.tip.box.width };
        const s = p.tip.style;
        const col = await f.evaluate(sameColours, [[s.bg, p.wanted.bg], [s.edge, p.wanted.edge], [s.ink, p.wanted.ink]]);
        check(col.every((v) => v.same), `${tag}: the tip's fill, edge and words in the panel's colours for the theme`, col);
        /* The chat's text size, which the page's tip size is worked out from. */
        const chat = p.wanted.size * 13 / 12;
        const edgeW = parseFloat(s.edgeWidth), radius = parseFloat(s.radius);
        check((p.wanted.shadow === 'none' ? s.shadow === 'none' : s.shadow !== 'none') && edgeW >= Math.min(1, PX) - 0.02 && edgeW <= 2 && s.edgeStyle === 'solid'
          && radius > 0 && radius <= p.tip.height / 2 && s.pad.every((v) => v > 0 && v <= s.size * 1.2)
          && s.size >= chat * 0.75 && s.size <= chat + tol(0.5) && s.line >= s.size * 1.15 && s.line <= s.size * 1.7
          && s.pointer === 'none' && s.wrap === 'pre-wrap' && p.tip.hiddenToReaders === 'true',
          `${tag}: ${p.wanted.shadow === 'none' ? 'no shadow' : 'a shadow'}, a thin edge, round corners, room round its words, which are no bigger than the chat's text on lines with room between them; no pointer, hidden from the screen reader`, { style: s, height: p.tip.height, chat });
        const look = { features: ['claude-place-tip'], part: EDITOR,
          expect: `A Claude Code chat tab in ${tag} with the request card "Allow this bash command?" and, under the right end of its second answer, the menu of "This session", "This project (just you)" (checked), "This project (shared)" and "All projects". To the menu's left, level with "This session", a small box with rounded corners saying "Only for this session (not saved)" on one line. Not a tooltip of the browser's own under the pointer, and the box does not cover the menu.` };
        if (name === 'dark') await shot('place-tip-01-arrow-dark', look);
        else if (name === 'light') await shot('place-tip-03-arrow-light', look);
        else await shot('place-tip-04-arrow-hc', look);
      }
      await f.locator('.cc-place-cover').hover({ position: { x: 4, y: 4 } });
      check(!!(await tipGone()), `${tag}: the pointer leaving the label puts its tip away`, await read());

      // PT2. Down from the checked place.
      await f.locator(CHECKED).press('ArrowDown');
      const q = await tipShown();
      const r2 = await rec();
      if (check(!!q && q.rows[2].focused && q.tip.text === q.rows[2].tip, `${tag}: Down moves to "This project (shared)" and shows its tip, "${a.rows[2].tip}"`, q || await read())) {
        check(r2.shown - r2.keyup >= WAIT_MS, `${tag}: half a second after the key went up or later (${Math.round(r2.shown - r2.keyup)}ms)`, r2);
        placed(q, 2, 'left', `${tag}, from the keys`);
        await f.locator('.cc-place-menu .cc-place-item').nth(2).press('Shift');
        const g = await read();
        check(!!g.tip && !g.tip.shown, `${tag}: a key down puts the tip away`, g.tip);
      }
      check(!!(await close()), `${tag}: Esc closes the menu`, await read());

      if (name !== 'dark') continue;
      // PT3. From the place: the pointer on the last place.
      const b = await open(PLACE_WORDS);
      if (check(!!b && !!b.menu, `${tag}: a click on the underlined place opens the menu`, b)) {
        roomy(b, `${tag}, from the place`);
        await f.locator(LABEL).nth(3).hover();
        const u = await tipShown(b.rows[3].tip);
        if (check(!!u, `${tag}, from the place: the pointer on "All projects" shows its tip, "${b.rows[3].tip}"`, u || await read())) {
          placed(u, 3, 'right', `${tag}, from the place`);
          await shot('place-tip-02-place-dark', { features: ['claude-place-tip'], part: EDITOR,
            expect: 'The same card in Dark Modern, the menu of places under the words "this project (just you)" of the second answer and, to its right, level with "All projects", the box saying "Saves to ~/.claude/settings.json". The box is not to the menu\'s left and does not cover it.' });
        }
        await close();
      }
    }
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);

    // PT4. Narrow pages.
    const pages = wide ? narrowPages(wide.menu, wide.tip) : { none: NO_ROOM, some: SOME_ROOM };
    check(!!wide, `the narrow pages worked out from the menu's width and the tip's on the wide page: ${pages.none}px and ${pages.some}px`, { wide, pages });
    /* The page made `w` wide: the group's share set, then the page's width read once the layout under it is done, a
       few times over while it is not yet `w` (lib/editor-room.js). */
    const sized = async (w) => {
      await widthTo(t, f, w, { most: 0.8, layout });
      return (await read()).view;
    };
    const v1 = await sized(pages.none);
    const n = await open(ARROW);
    if (check(!!n && !!n.menu && near(v1.width, pages.none, 1), `on a page ${pages.none}px wide the arrow opens the menu`, n)) {
      check(n.rows.every((r) => r.tip === undefined && r.onKeys === null && !!r.described && r.titles.every((x) => x === null)),
        `${n.view.width}px: no room for a tip at either side of the menu, so no label carries one; the buttons are still described, none titled`, n.rows);
      await f.locator(LABEL).nth(0).hover();
      await shot('place-tip-05-narrow-none', { features: ['claude-place-tip'], part: EDITOR,
        expect: `The chat narrowed on the left, an empty group on the right; the menu of places under the second answer, its right edge close to the page's, the pointer on "This session". No box of words beside the menu, nor a tooltip of the browser's own.` });
      await close();
    }
    const v2 = await sized(pages.some);
    const w = await open(ARROW);
    if (check(!!w && !!w.menu && near(v2.width, pages.some, 1), `on a page ${pages.some}px wide the arrow opens the menu`, w)) {
      roomy(w, `${w.view.width}px`);
      await f.locator(LABEL).nth(0).hover();
      const z = await tipShown(w.rows[0].tip);
      if (check(!!z, `${w.view.width}px: the pointer on "This session" shows its tip`, z || await read())) {
        const st = z.tip.style;
        const lines = Math.round((z.tip.clientHeight - st.pad[0] - st.pad[2]) / st.line);
        check(z.tip.box.left >= -tol(0.5) && z.tip.box.right <= z.menu.left + tol(0.5) && lines >= 2 && z.tip.scrollWidth <= z.tip.clientWidth + 1 && z.tip.broken.length === 0,
          `${z.view.width}px: the tip between the page's left side and the menu, its words over ${lines} lines, none cut short or split`, { tip: z.tip, menu: z.menu, lines });
        placed(z, 0, 'left', `${z.view.width}px`);
        await shot('place-tip-06-narrowed', { features: ['claude-place-tip'], part: EDITOR,
          expect: 'The chat narrowed on the left. The menu of places at the page\'s right side and, between the page\'s left edge and the menu, level with "This session", the box saying "Only for this session (not saved)" over two lines. The box is not cut off at the page\'s left edge, no word is split and it does not cover the menu.' });
      }
      await close();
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

module.exports = { run, readTip, tipRule, narrowPages };
