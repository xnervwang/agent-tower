// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How wide the column of a Claude Code page is, as the Claude Code panel's new look lays out its own (chat/media/
 * claude-row-look.css), for test/vscode/chat/run.js on the stand-in claude program, with the turn of
 * helper/stand-in-turns/claude-column.js: an Edit asked for and allowed, then a long reply.
 *
 * The panel keeps its column the same distance from both sides of the page: max(16px, half of what is left of 1280px),
 * its scrollbar counted in the right one. With the side bars closed, the page is laid out about 463, 800, 1280, 1542
 * and 1920 pixels wide (the chat's editor group a share of the editor area for the narrow ones, the window zoomed, in
 * or out, for the wide ones). At each width the log's column, your message, the Edit's box, the reply and the pinned message
 * start at that margin from the left; they end at it from the right, or, while the rail shows, at least the rail's 35px
 * and the scrollbar from the right; the message box keeps the margin at both sides and the header's title starts at it. Measured in a dark
 * theme at every width and in a light and a high contrast theme at two, the pinned message's words in the page's strong
 * ink, as the panel writes a message, with no drop shadow, the page's background over the strip above it and beside it,
 * a 12px fade under it (none in a high contrast theme) and, in a high contrast theme, its arrow 24px square framed 1px
 * inside in the contrast border; then, with agentTower.chat.conversationNavigation
 * off, the rail is gone and the column ends at the margin at a narrow width too. While the Edit's request waits, its card
 * is as wide as the message box and over it. The side bars, the layout, the zoom, the theme and the setting are put back
 * as they were.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { roomFor } = require('./claude-two-sides');
const { helpers } = require('./window');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const MESSAGE = '[turn:claude-column] Give the limit a floor and a ceiling, then list some fruit.';
/* The question an earlier step's Codex conversation can leave for later in the run, a dialog over the window that keeps
   a click from reaching the page; it is put away with Cancel, which leaves it to be asked again. */
const HOOKS_ASK = 'Trust the work plan hooks in Codex?';
/* The widths of the Claude Code panel's page its column was measured at, and how near the page is laid out to each. */
const WIDTHS = [463, 800, 1280, 1542, 1920];
const FIT = 3;
/* The column's least margin, the column's widest, and the room the rail keeps beside the scrollbar while it shows. */
const EDGE = 16;
const COLUMN = 1280;
const RAIL_ROOM = 35;
/* How far two lengths that should be the same may differ, in pixels. */
const NEAR = 0.5;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* Where the page puts the parts of its column, in the page's pixels from its left: the page's width (to a fraction of
   a pixel, as a zoomed page has it), the log's column
   (inside its padding, the scrollbar left out), the scrollbar's width, the rail's box while it shows, your message, the
   frame of the Edit's change with `has`, the last reply, the pinned message while it shows, the message box, an open
   request, the header's title and its padding, whether the log scrolls, and the body's classes. */
function readColumn(has) {
  const q = (n) => Math.round(n * 100) / 100;
  const box = (e) => { if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { left: q(b.left), right: q(b.right), top: q(b.top), bottom: q(b.bottom) }; };
  const log = document.getElementById('log');
  const cs = getComputedStyle(log);
  const lb = log.getBoundingClientRect();
  const pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0;
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => d.getClientRects().length && d.textContent.includes(has));
  let frame = diff;
  for (let n = diff; n && n !== log; n = n.parentElement) if (parseFloat(getComputedStyle(n).borderRightWidth) > 0) { frame = n; break; }
  const replies = [...document.querySelectorAll('#log > .msg.reply')];
  const pin = document.getElementById('pinned');
  const pinWords = pin && !pin.hidden ? pin.querySelector('.pinned-text') : null;
  const paint = (c) => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d');
    x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const probe = (v) => { const e = document.createElement('span'); e.style.color = v; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; };
  /* The pinned message's look: its shadows, the band under it (its ::after) and its arrow's size, colour and frame, with
     the theme's page background, text colour and contrast border painted for comparing. The arrow is read as styled
     whether or not it shows. */
  function pinLook(pin, paint, probe) {
    const s = getComputedStyle(pin);
    const band = getComputedStyle(pin, '::after');
    const more = pin.querySelector('.pin-more');
    const m = more ? getComputedStyle(more) : null;
    const lead = (x) => (String(x).match(/^(rgba?|oklab|oklch|color)\([^)]*\)/) || [''])[0];
    return {
      shadow: s.boxShadow, pageBg: paint(probe('var(--page-bg)')), shadowInk: paint(lead(s.boxShadow) || 'transparent'),
      band: { image: band.backgroundImage, height: band.height },
      more: m ? { width: m.width, height: m.height, ink: paint(m.color), frame: m.boxShadow, frameInk: /inset/.test(m.boxShadow) ? paint(lead(m.boxShadow)) : null } : null,
      fg: paint(probe('var(--vscode-foreground)')), contrast: paint(probe('var(--vscode-contrastBorder)')),
    };
  }
  const head = document.getElementById('pageHead');
  /* A Claude Code page's title is the words of its title button (chat/media/claude-page-head.css). */
  const title = head ? head.querySelector('.title-inner, .page-title') : null;
  return {
    vw: q(document.documentElement.getBoundingClientRect().width), body: document.body.className, off: document.body.dataset.off || '',
    column: { left: q(lb.left + pl), right: q(lb.left + log.clientWidth - pr) }, sb: log.offsetWidth - log.clientWidth,
    scrolls: log.scrollHeight > log.clientHeight + 40,
    rail: box(document.getElementById('rail')),
    user: box(document.querySelector('#log > .msg.user')), diff: box(frame), reply: box(replies[replies.length - 1]),
    pinned: pin && !pin.hidden ? box(pin) : null, composer: box(document.getElementById('composer')),
    ink: pinWords ? { words: paint(getComputedStyle(pinWords).color), strong: paint(probe('var(--at-ink-strong)')) } : null,
    card: box(document.querySelector('#log .permission:not(.settled)')),
    railShown: (() => { const r = document.getElementById('rail'); return !!r && r.getClientRects().length > 0 && getComputedStyle(r).visibility !== 'hidden'; })(),
    look: pin && !pin.hidden ? pinLook(pin, paint, probe) : null,
    head: title && title.getClientRects().length ? { title: box(title).left, padLeft: parseFloat(getComputedStyle(head).paddingLeft), padRight: parseFloat(getComputedStyle(head).paddingRight), cc: head.classList.contains('cc-head') } : null,
  };
}

/* Scrolls the log to the Edit's row with `has` (`where` 'edit') or to its end ('end'). */
function scrollLog(where, has) {
  const log = document.getElementById('log');
  if (where === 'edit') {
    const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => d.textContent.includes(has));
    if (diff) diff.closest('.tool').scrollIntoView({ block: 'center' });
  } else log.scrollTop = log.scrollHeight;
  return true;
}

/* The panel's margin for a page `vw` wide, the right side the column keeps with the rail shown or not and a scrollbar
   `sb` wide, and where the column ends. */
const marginOf = (vw) => Math.max(EDGE, (vw - COLUMN) / 2);
const rightOf = (vw, rail, sb) => Math.max(marginOf(vw), rail ? RAIL_ROOM + sb : 0);
const endOf = (vw, rail, sb) => vw - rightOf(vw, rail, sb);

/* The checks of the column read in `v`, named by `tag`. */
function columnAs(check, v, tag) {
  if (!check(!!v && !!v.user && !!v.composer, `${tag}: the page shows its log, your message and the message box`, v)) return;
  const m = marginOf(v.vw);
  const rail = !!v.rail;
  const end = endOf(v.vw, rail, v.sb);
  const detail = { vw: v.vw, margin: m, end, rail: v.rail, column: v.column, sb: v.sb, user: v.user, diff: v.diff, reply: v.reply, pinned: v.pinned, composer: v.composer, head: v.head };
  check(near(v.column.left, m) && near(v.column.right, end),
    `${tag}: the log's column runs from ${m}px to ${rail ? `the rail's ${rightOf(v.vw, rail, v.sb)}px` : `${m}px`} from the right, the scrollbar's ${v.sb}px among them`, detail);
  check(near(v.user.left, m) && near(v.user.right, end), `${tag}: your message is as wide as the column`, detail);
  check(!!v.diff && near(v.diff.right, end) && v.diff.left > m, `${tag}: the Edit's box ends where the column does`, detail);
  check(!!v.reply && near(v.reply.left, m) && near(v.reply.right, end), `${tag}: the reply is as wide as the column`, detail);
  check(!v.pinned || (near(v.pinned.left, m) && near(v.pinned.right, end)), `${tag}: the pinned message, while it shows, is over the column`, detail);
  check(near(v.composer.left, m) && near(v.vw - v.composer.right, m), `${tag}: the message box keeps ${m}px from both sides`, detail);
  /* The panel's header reaches 6px past the column on the left, where its title's button starts, and 7px past it on
     the right, where its last button ends. */
  check(!v.head || (near(v.head.title, m) && near(v.head.padLeft, v.head.cc ? m - 6 : m) && near(v.head.padRight, v.head.cc ? m - 7 : m)),
    `${tag}: the header's title starts at the column and its buttons end 7px past it`, detail);
  if (rail) check(v.rail.left >= end + 8 - NEAR, `${tag}: no line of the column runs under the rail`, detail);
  if (v.pinned) check(!!v.ink && v.ink.words.every((x, i) => Math.abs(x - v.ink.strong[i]) <= 1), `${tag}: the pinned message's words in the page's strong ink, as the panel writes a message`, v.ink);
  if (v.pinned) pinLookAs(check, v, tag);
}

/* The pinned message, drawn as the panel draws its sticky message: no drop shadow, the page's background above and
   beside it, over its round corners and 5px under it, and under it 4px of that background, then a 14px fade of it, as
   the gap-page step reads it too. In a
   high contrast theme nothing fades under it, and its arrow is 24px square in the text's colour, framed 1px inside in
   the contrast border. */
function pinLookAs(check, v, tag) {
  const L = v.look;
  if (!check(!!L, `${tag}: the pinned message's look is read`, v.look)) return;
  const same = (a, b) => !!a && !!b && a.every((x, i) => Math.abs(x - b[i]) <= 1);
  const hc = /\bvscode-high-contrast\b/.test(v.body);
  check(/^(rgba?|oklab|oklch|color)\([^)]*\) 0px -5px 0px 5px, (rgba?|oklab|oklch|color)\([^)]*\) 0px 0px 0px 5px$/.test(L.shadow) && same(L.shadowInk, L.pageBg),
    `${tag}: the pinned message casts no shadow; the page's background is over the strip above it, beside it and over its round corners, reaching 5px under it`, L);
  if (hc) check(L.band.image === 'none', `${tag}: nothing fades under the pinned message in a high contrast theme`, L.band);
  else check(/^linear-gradient\(/.test(L.band.image) && /transparent|rgba\([^)]*, 0\)/.test(L.band.image) && /\b4px\b/.test(L.band.image) && near(parseFloat(L.band.height), 18),
    `${tag}: under the pinned message 4px of the page's background, then the rows fade out over 14px`, L.band);
  if (hc) check(!!L.more && near(parseFloat(L.more.width), 24) && near(parseFloat(L.more.height), 24) && same(L.more.ink, L.fg) && same(L.more.frameInk, L.contrast) && /0px 0px 0px 1px inset/.test(L.more.frame),
    `${tag}: the pinned message's arrow is 24px square in the text colour, framed 1px inside in the contrast border`, L.more);
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, frameWith, folder } = t;
  const { FILE, BEFORE, EDIT, REPLY } = C.turnOf('claude-column');
  /* The reply's last line, without the number a list draws before it. */
  const LAST = REPLY.split('\n').pop().replace(/^\d+\.\s*/, '');
  C.putFiles(folder, { [FILE]: BEFORE });
  const added = EDIT.new.split('\n').pop();
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const zoomWas = await call('return vscode.workspace.getConfiguration("window").inspect("zoomLevel").globalValue;');
  const navWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("conversationNavigation").globalValue;');
  const update = (section, key, value) => call(`await vscode.workspace.getConfiguration(arg[0]).update(arg[1], arg[2] === null ? undefined : arg[2], vscode.ConfigurationTarget.Global);
    return true;`, [section, key, value === undefined ? null : value]);
  const themeOf = (ui, re) => call(`const x = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || [])
    .filter((e) => e.uiTheme === arg[0]); const named = x.find((e) => new RegExp(arg[1]).test(e.path || ""));
    const one = named || x[0]; return one ? (one.id || one.label) : null;`, [ui, re]);
  const { setting } = helpers(call);
  const conv = await C.open(t, { channel: 'Stand-in column' });
  if (!conv) return;
  let { f } = conv;
  const read = () => f.evaluate(readColumn, added).catch(() => null);
  /* The chat alone, or in the left of two editor groups with `share` of the editor area. */
  const layout = (share) => call(share ? 'await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;'
    : 'await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;', share || 0);
  /* The page's width once two reads 300 ms apart agree. */
  const settled = async () => {
    f = await frameWith(page, '#input', 20000, conv.id) || f;
    let last = 0;
    return await until(async () => { const v = await f.evaluate(() => document.documentElement.clientWidth).catch(() => 0); const same = v > 0 && v === last; last = v; return same ? v : null; }, 15000, 300) || last;
  };
  /* Lays the page out about `want` pixels wide: a share of the editor area at no zoom for a page narrower than the
     editor area, else the chat alone with the window zoomed in or out until the page is that wide. */
  const widthOf = async (want) => {
    await layout(0);
    await update('window', 'zoomLevel', 0);
    let vw = await settled();
    if (want < vw - 240) {
      const area = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
      let share = want / area;
      for (let i = 0; i < 4 && Math.abs(vw - want) > FIT; i++) {
        await layout(Math.min(0.85, Math.max(0.1, share)));
        vw = await settled();
        share *= want / vw;
      }
      return vw;
    }
    let z = 0;
    for (let i = 0; i < 6 && Math.abs(vw - want) > FIT; i++) {
      const win = await page.evaluate(() => window.innerWidth);
      const chrome = win - vw;
      const device = win * 1.2 ** z;
      z = Math.log(device / (want + chrome)) / Math.log(1.2);
      await update('window', 'zoomLevel', Math.round(z * 1000) / 1000);
      vw = await settled();
    }
    return vw;
  };
  /* The page read with the Edit's row in view and again at the log's end, where the message is pinned. */
  const both = async () => {
    await f.evaluate(scrollLog, 'edit', added).catch(() => {});
    await sleep(400);
    const a = await read();
    await f.evaluate(scrollLog, 'end', added).catch(() => {});
    const pinned = await until(async () => { const v = await read(); return v && v.pinned ? v : null; }, 5000, 250);
    const b = pinned || await read();
    return a && b ? { ...a, reply: b.reply, pinned: b.pinned } : a || b;
  };
  /* HOOKS_ASK put away while it shows, so that the click on the card reaches it. */
  const noHooksAsk = async () => {
    const d = await page.evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return b ? b.innerText : ''; }).catch(() => '');
    if (d.includes(HOOKS_ASK)) await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Cancel$/ }).first().click({ timeout: 5000 }).catch(() => {});
  };
  /* A picture of a page laid out by zooming the window is of the whole window: the editor's box is measured in the
     zoomed page's pixels, which are not the picture's. */
  const partFor = (want) => (want > 1000 ? {} : { part: C.EDITOR });
  let reopen = null;
  let changed = false;
  try {
    reopen = await roomFor(page, call);
    await C.send(f, MESSAGE);
    // CO1. While the Edit's request waits, its card is as wide as the message box and over it.
    const card = await until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((c) => c.label === 'Make this edit to') || null; }, 30000, 300);
    if (!check(!!card, 'the Edit asks with its card', await f.evaluate(C.readCards))) return;
    const waiting = await until(async () => { const v = await read(); return v && v.card && v.composer ? v : null; }, 10000, 300) || await read();
    check(!!waiting && !!waiting.card && near(waiting.card.left, waiting.composer.left) && near(waiting.card.right, waiting.composer.right),
      `a page ${waiting ? waiting.vw : '?'} pixels wide: the Edit's open request is as wide as the message box, over it`, waiting);
    const railMeets = !!waiting && !!waiting.rail && waiting.railShown && !!waiting.card && waiting.rail.right > waiting.card.left + NEAR && waiting.rail.left < waiting.card.right - NEAR
      && waiting.rail.bottom > waiting.card.top + NEAR && waiting.rail.top < waiting.card.bottom - NEAR;
    check(!!waiting && !railMeets, 'the rail does not meet the waiting card', waiting && { rail: waiting.rail, card: waiting.card });
    const allow = `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${card.request}"]`;
    await noHooksAsk();
    await C.tap(f, allow);
    let tapped = Date.now();
    const ended = await until(async () => {
      /* The card still open 3 s after the click: the click did not reach it. */
      if (Date.now() - tapped > 3000 && await f.$(allow).catch(() => null)) { await noHooksAsk(); await C.tap(f, allow, 1000); tapped = Date.now(); }
      const r = await f.evaluate(C.readCards);
      return r.status === 'idle' && r.log.includes(REPLY.split('\n')[0]) && r.log.includes(LAST) ? r : null; }, 30000, 300);
    if (!check(!!ended && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { errors: ended.errors })) return;
    await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputTextDiff);
      await vscode.window.tabGroups.close(tabs); return true;`).catch(() => false);
    changed = true;

    // CO2. A dark theme at each width.
    const dark = (want, opts) => {
      if (want === 463) return shot('column-01-463-dark', opts);
      if (want === 800) return shot('column-02-800-dark', opts);
      if (want === 1280) return shot('column-03-1280-dark', opts);
      if (want === 1542) return shot('column-04-1542-dark', opts);
      return shot('column-05-1920-dark', opts);
    };
    for (const want of WIDTHS) {
      const vw = await widthOf(want);
      check(Math.abs(vw - want) <= FIT, `the page is laid out about ${want} pixels wide`, { vw, want });
      const v = await both();
      columnAs(check, v, `dark, ${v ? v.vw : '?'}px`);
      await pointerAway(page, f, until);
      const m = v ? marginOf(v.vw) : EDGE;
      const r = v ? rightOf(v.vw, true, v.sb) : RAIL_ROOM;
      await dark(want, { features: ['claude-column'], ...partFor(want),
        expect: `A Claude Code conversation about ${want} pixels wide in a dark theme${want > 1000 ? ', the window zoomed so that the page is that wide, the conversation alone in it (a window zoomed in has the picture of the whole window; one zoomed out can give a picture larger than the window, which then fills its top left, the rest blank)' : ', the chat\'s editor group at the left beside an empty one'}, scrolled to its end: your message pinned at the top of the log, the numbered list of fruit to 70. Lemon under it, and the message box at the bottom. The pinned message and the list start where the header's title and the message box start, about ${Math.round(m)} pixels from the page's left side; the pinned message ends about ${Math.round(r)} pixels from the page's right side, ${m < r ? 'just left of the rail\'s buttons at the right edge, a little short of the message box\'s right edge' : 'level with the message box\'s right edge, the rail\'s buttons in the margin beyond it'}. Not: a pinned message that runs on past the message box's right edge in a wide page, or one under the rail's buttons.` });
    }

    // CO3, CO4. A light and a high contrast theme, at the narrowest and a wide width.
    const other = (which, want, opts) => {
      if (which === 'light') return want === 463 ? shot('column-06-463-light', opts) : shot('column-07-1542-light', opts);
      return want === 463 ? shot('column-08-463-high-contrast', opts) : shot('column-09-1542-high-contrast', opts);
    };
    for (const [ui, re, which] of [['vs', 'light_modern|light_plus|light', 'light'], ['hc-black', 'hc_black|hc-black', 'high contrast']]) {
      const id = await themeOf(ui, re);
      if (!check(!!id, `VS Code has a ${which} theme to pick`, id)) continue;
      await update('workbench', 'colorTheme', id);
      const cls = which === 'light' ? 'vscode-light' : 'vscode-high-contrast';
      for (const want of [463, 1542]) {
        const vw = await widthOf(want);
        await until(async () => { const v = await read(); return v && v.body.split(' ').includes(cls) ? v : null; }, 10000, 300);
        const v = await both();
        columnAs(check, v, `${which}, ${v ? v.vw : vw}px`);
        const narrow = marginOf(want) < RAIL_ROOM + (v ? v.sb : 0);
        await pointerAway(page, f, until);
        await other(which, want, { features: ['claude-column'], ...partFor(want),
          expect: `The same conversation about ${want} pixels wide in a ${which} theme${want > 1000 ? ', the window zoomed (a window zoomed in has the picture of the whole window; one zoomed out can give a picture larger than the window, which then fills its top left, the rest blank)' : ''}, scrolled to its end: the pinned message and the list of fruit start where the header's title and the message box start, and the pinned message ends ${narrow ? 'just left of the rail\'s buttons at the right edge' : 'level with the message box\'s right edge'}; the pinned message casts no shadow, ${which === 'high contrast' ? 'and nothing faded under it' : 'and a line of the list just under it shows faded'}. Not: a pinned message past the message box's right edge, or under the rail, or a dark shadow under it.` });
      }
    }
    await update('workbench', 'colorTheme', themeWas);

    // CO5. With conversation navigation off the rail is gone, and the column ends at the margin in a narrow page too.
    await setting('agentTower.chat.conversationNavigation', false);
    const vw = await widthOf(463);
    const off = await until(async () => { const v = await read(); return v && /\bconversationNavigation\b/.test(v.off) && !v.rail ? v : null; }, 10000, 300);
    check(!!off, 'with agentTower.chat.conversationNavigation off the page has no rail', off || await read());
    const v = await both();
    columnAs(check, v, `navigation off, ${v ? v.vw : vw}px`);
    check(!!v && !v.rail && near(v.column.right, v.vw - marginOf(v.vw)), `navigation off, ${v ? v.vw : vw}px: the column ends ${EDGE}px from the right, as the panel's`, v);
    await pointerAway(page, f, until);
    await shot('column-10-463-no-rail', { features: ['claude-column'], part: C.EDITOR,
      expect: 'The same conversation about 463 pixels wide in a dark theme with conversation navigation off, scrolled to its end: no rail at the right edge, and the pinned message at the top ends as far from the right side as it starts from the left, about 16 pixels, level with the message box\'s right edge. Not: an empty strip wider than the message box\'s margin at the right of the pinned message.' });
  } finally {
    if (changed) {
      await setting('agentTower.chat.conversationNavigation', navWas).catch(() => {});
      await update('workbench', 'colorTheme', themeWas).catch(() => {});
      await update('window', 'zoomLevel', zoomWas).catch(() => {});
      await layout(0).catch(() => {});
    }
    if (reopen) await reopen();
    await page.mouse.move(5, 5).catch(() => {});
    await conv.close();
    fs.rmSync(path.join(folder, FILE), { force: true });
  }
}

module.exports = { run, readColumn, marginOf, endOf, WIDTHS, RAIL_ROOM };
