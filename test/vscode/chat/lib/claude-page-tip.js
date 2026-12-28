// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The tips a Claude Code page draws for anything with a title, as in the Claude Code panel's new look
 * (chat/media/claude-page-tip.js), on a page 373px wide, the width the panel's own page was measured at, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-page-tip.js) with the profile
 * claude-look-sizes, which offers efforts; and on an OpenCode page behind the fake backend:
 *
 *   the buttons under the box   the first button of the row and Send, in Dark Modern, Light Modern and Default High
 *                       Contrast, and Send on an OpenCode page: the title empty and its words in data-tip at once, the
 *                       tip half a second after the pointer's last move or later, just over the message box, clear of
 *                       it, centred on the button or held in by the box's sides or the page's edge
 *                       Tab onto such a button with no words of its own shows its tip too, and the next key puts it away
 *   the look            the panel's colours over the theme's variables: the raised surface, the control's edge, a
 *                       menu's shadow, the read ink; laid out cleanly: a hairline edge, rounded corners, words no larger
 *                       than the chat's on evenly spaced lines with even room round them, nothing cut, taking no pointer
 *   Copy code           just under or over the block's copy button, clear of it, centred on it or held in by the page,
 *                       or, where the reply's own buttons under the block and the message over it leave both places
 *                       covering something else to click, just left of it level with its middle; covering nothing
 *                       else to click; described by its tip, its name kept
 *   a Monitor's name    its title "Monitor" taken, and no tip drawn: its own words say it whole
 *   the card's fold     the tip "Collapse" just beside the button; in Default High Contrast the button under the
 *                       pointer ringed by a dashed line of the accent inside its edge, with no fill
 *   where it is kept    the second answer's place: the tip just under the answer, from where the place starts;
 *                       the answer then on no fill, the arrow at its end lit with the text colour at 12%
 *   the effort slider   in the model menu, the tip just under the slider, beside it from side to side and inside the
 *                       page; described by its tip, named Effort; in Default High Contrast the Effort row under the
 *                       pointer framed by a dashed line of the accent
 *
 * Lengths are checked for a clean layout rather than for the panel's pixels, within half a pixel; colours as the page
 * resolves them. In a window zoomed out, where a screen pixel is more than a page pixel (lib/screen-px.js), an edge or
 * outline is at least one screen pixel and places are within one screen pixel; there the slider's tip may stand over
 * the slider where under it the tip would come too near the message box (sliderTipUnder). The layout, the theme, the channel setting and the tabs are put back as they were.
 */
const path = require('path');
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');
const { widthTo } = require('./editor-room');
const { TIP } = require('../helper/stand-in-turns/claude-page-tip');

const WIDTH = 373;
const NEAR = 0.5;
/* The space a tip keeps from the page's side, and here from the top of the message box under a menu
   (chat/media/claude-page-tip.js EDGE, GAP). */
const EDGE = 8;
const GAP = 6;
/* One screen pixel in page pixels, read when the step starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
/* How long the panel waits before it shows a tip; a millisecond less for the timer's own rounding. */
const WAIT_MS = 499;
const THEMES = Object.freeze([['dark', 'Default Dark Modern'], ['light', 'Default Light Modern'], ['hc', 'Default High Contrast']]);
const MESSAGE = '[turn:claude-page-tip] Check the tips.';
const ARROW = '.permission:not(.settled) .perm-actions > button[data-decision] > .perm-more.opens-places';
const PLACE = '.permission:not(.settled) .perm-actions > button[data-decision] .perm-place-at > .perm-place';
const FOLD = '.permission:not(.settled) .perm-fold';
const COPY = '#log .msg.reply .code > .copy';
const MONITOR = '#log .tool[data-tool="Monitor"] .tool-head .tool-name';
const SLIDER = '#modelMenu .model-effort-steps[role="slider"]';

/* In the page: from now on the time of the pointer's last move and the time the page's tip shows; and, kept from one
   call to the next, when the tip last went. */
function recordTip() {
  const rec = window.__pageTip || { move: 0, shown: 0, gone: 0 };
  window.__pageTip = rec;
  rec.move = 0;
  rec.shown = 0;
  if (!rec.on) {
    rec.on = true;
    document.addEventListener('pointermove', () => { rec.move = performance.now(); rec.shown = 0; }, true);
    new MutationObserver(() => {
      const t = document.querySelector('body > .cc-page-tip');
      if (t && !t.hidden && !rec.shown) rec.shown = performance.now();
      if (t && t.hidden) rec.gone = performance.now();
    }).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['hidden'] });
  }
  return true;
}

/* In the page: whether the box of the page's tip covers anything to click but the element `sel` and what is in or
   around it, at its four corners, the midpoints of its sides and its centre. */
function tipCovers(sel) {
  const all = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length > 0);
  const el = all[all.length - 1];
  const tip = document.querySelector('body > .cc-page-tip');
  if (!el || !tip || tip.hidden) return null;
  const b = tip.getBoundingClientRect();
  const clickable = 'button, summary, a[href], input, textarea, select, [contenteditable], [role="option"], [role="button"], [role="switch"], [role="radio"], [role="checkbox"], [role="tab"]';
  const out = [];
  for (const fx of [0.02, 0.5, 0.98]) for (const fy of [0.05, 0.5, 0.95]) {
    const hit = document.elementFromPoint(b.left + fx * b.width, b.top + fy * b.height);
    const c = hit && hit.closest(clickable);
    if (c && !c.contains(el) && !el.contains(c) && c.checkVisibility({ opacityProperty: true })) out.push(c.className || c.tagName);
  }
  return out;
}

/* In the page: what else to click the shown tip would cover in the two places the page's own rule offers it under and
   over the element `sel` (the last one), its gap from the element and its margin from the page's sides as the page
   has them (window.ClaudePageTip GAP and EDGE), centred on it: { under, over }, each the class names (or tags) of what
   it would cover there, none of them the element or around it; null with no tip shown or no rule to read. */
function placeCovers(sel) {
  const all = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length > 0);
  const el = all[all.length - 1];
  const tip = document.querySelector('body > .cc-page-tip');
  const { GAP, EDGE } = window.ClaudePageTip || {};
  if (!el || !tip || tip.hidden || !Number.isFinite(GAP) || !Number.isFinite(EDGE)) return null;
  const e = el.getBoundingClientRect();
  const t = tip.getBoundingClientRect();
  const left = Math.max(EDGE, Math.min((e.left + e.right - t.width) / 2, innerWidth - EDGE - t.width));
  const clickable = 'button, summary, a[href], input, textarea, select, [contenteditable], [role="option"], [role="button"], [role="switch"], [role="radio"], [role="checkbox"], [role="tab"]';
  /* At the corners, the middles of the sides, the middle and over the element's middle, as the panel looks. */
  const mid = Math.max(0, Math.min(1, (e.left + e.width / 2 - left) / t.width));
  const covers = (top) => {
    const out = [];
    for (const fx of [0, 0.5, 1, mid]) for (const fy of [0, 0.5, 1]) {
      const hit = document.elementFromPoint(left + fx * t.width, top + fy * t.height);
      const c = hit && hit !== tip && !tip.contains(hit) && hit.closest(clickable);
      if (c && !c.contains(el) && !el.contains(c) && c.checkVisibility({ opacityProperty: true })) out.push(c.className || c.tagName);
    }
    return [...new Set(out)];
  };
  return { under: covers(e.bottom + GAP), over: covers(e.top - GAP - t.height) };
}

/* In the page: the element `sel` (the last one), its tip and what the panel's variables resolve to. */
function readTip(sel) {
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height }; };
  const resolve = (prop, value) => { const p = document.createElement('div'); p.style[prop] = value; document.body.append(p); const c = getComputedStyle(p)[prop]; p.remove(); return c; };
  const all = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length > 0);
  const el = all[all.length - 1] || null;
  const tip = document.querySelector('body > .cc-page-tip');
  const ts = tip && getComputedStyle(tip);
  const shown = !!tip && !tip.hidden && ts.display !== 'none';
  const composer = document.getElementById('composer');
  /* The top of the message box and of what stands on it: the shown cards and lines in the page's flow right over it,
     each less than 32px over the next. */
  let stack = composer ? composer.getBoundingClientRect().top : 0;
  for (let e = composer && composer.previousElementSibling; e; e = e.previousElementSibling) {
    const r = e.getBoundingClientRect();
    const pos = getComputedStyle(e).position;
    if (e.hidden || !r.height || pos === 'absolute' || pos === 'fixed') continue;
    if (r.bottom > stack + 1 || stack - r.bottom >= 32) break;
    stack = r.top;
  }
  const button = el && el.parentElement ? el.parentElement.closest('button') : null;
  const rec = window.__pageTip || {};
  const chat = parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13;
  return {
    view: { width: innerWidth, height: innerHeight }, theme: document.body.className,
    el: el ? { box: box(el), title: el.getAttribute('title'), tip: el.getAttribute('data-tip'), label: el.getAttribute('aria-label'), described: el.getAttribute('aria-description'), over: el.matches(':hover') } : null,
    button: button ? { box: box(button), bg: getComputedStyle(button).backgroundColor } : null,
    composer: box(composer), stack,
    tip: tip ? { shown, words: tip.textContent, box: shown ? box(tip) : null, bg: ts.backgroundColor, edge: ts.borderTopColor, edgeWidth: ts.borderTopWidth, radius: ts.borderTopLeftRadius,
      ink: ts.color, shadow: ts.boxShadow, size: parseFloat(ts.fontSize), line: parseFloat(ts.lineHeight), pad: ts.padding, events: ts.pointerEvents,
      cut: tip.scrollWidth > tip.clientWidth + 1 || tip.scrollHeight > tip.clientHeight + 1 } : null,
    want: { bg: resolve('backgroundColor', 'var(--at-raised)'), edge: resolve('color', 'var(--cc-control-border)'), ink: resolve('color', 'var(--cc-ink-read)'),
      shadow: resolve('boxShadow', 'var(--cc-menu-shadow)'), size: chat * 12 / 13, chat, mix: resolve('backgroundColor', 'color-mix(in srgb, currentColor 12%, transparent)'),
      accent: resolve('color', 'var(--at-accent)') },
    waited: rec.shown && rec.move ? rec.shown - rec.move : null,
  };
}

/* In the page: the answer `sel` is in, its arrow, and the fold button, as the pointer leaves them. */
function readParts() {
  const s = (e) => (e ? getComputedStyle(e) : null);
  /* The background behind the button: the first ancestor with a fill of its own. */
  const underOf = (e) => {
    for (let n = e.parentElement; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c; }
    return 'rgba(0, 0, 0, 0)';
  };
  const place = [...document.querySelectorAll('.permission:not(.settled) .perm-actions > button[data-decision] .perm-place-at > .perm-place')].pop();
  const answer = place ? place.closest('button') : null;
  const arrow = answer ? answer.querySelector(':scope > .perm-more') : null;
  const fold = document.querySelector('.permission:not(.settled) .perm-fold');
  const probe = (c) => { const p = document.createElement('div'); p.style.color = getComputedStyle(arrow).color; p.style.backgroundColor = c; document.body.append(p); const v = getComputedStyle(p).backgroundColor; p.remove(); return v; };
  const accent = (() => { const p = document.createElement('div'); p.style.color = 'var(--at-accent)'; document.body.append(p); const v = getComputedStyle(p).color; p.remove(); return v; })();
  return { answer: answer ? { bg: s(answer).backgroundColor } : null, arrow: arrow ? { bg: s(arrow).backgroundColor, lit: probe('color-mix(in srgb, currentColor 12%, transparent)') } : null,
    fold: fold ? { bg: s(fold).backgroundColor, outline: `${s(fold).outlineWidth} ${s(fold).outlineStyle}`, outlineColor: s(fold).outlineColor, offset: s(fold).outlineOffset, over: fold.matches(':hover'),
      under: underOf(fold), raised: (() => { const p = document.createElement('div'); p.style.backgroundColor = 'var(--at-raised)'; fold.parentElement.append(p); const v = getComputedStyle(p).backgroundColor; p.remove(); return v; })() } : null,
    accent };
}

/* Whether `tip`, as readTip reads it, is drawn as the panel draws one in a window where a screen pixel is `px` page
   pixels: the surface, edge colour, ink and shadow `want` gives, a 1px edge (one screen pixel where that is more),
   corners of 8px, 5px by 10px round its words at the size `want` gives on lines 1.4 high, taking no pointer. */
function drawnAsPanel(tip, want, px = 1) {
  const near = (a, b) => SP.near(a, b, PX, NEAR);
  return !!tip && !!want && tip.shown && tip.bg === want.bg && tip.edge === want.edge && SP.isEdge(tip.edgeWidth, 1, px) && tip.ink === want.ink
    && tip.shadow === want.shadow && tip.radius === '8px' && tip.pad === '5px 10px' && near(tip.size, want.size) && near(tip.line, tip.size * 1.4) && tip.events === 'none';
}

/* Whether `tip`, as readTip reads it, is laid out cleanly in the panel's colours, in a window where a screen pixel is
   `px` page pixels: the surface, edge colour, ink and shadow `want` gives; an edge at least one screen pixel wide;
   corners rounded less than half its height; as much room over its words as under them and at the left as at the
   right; words no larger than the chat's and not much smaller, on lines 1.2 to 1.8 times their size; nothing cut;
   taking no pointer. The window step checks a tip by this; drawnAsPanel above, the panel's own lengths, is kept for
   claude-page-tip-zoom.test.js. */
function drawnCleanly(tip, want, px = 1) {
  if (!tip || !want || !tip.shown || !tip.box) return false;
  const p = String(tip.pad).split(' ').map(parseFloat);
  const [pt, pr, pb, pl] = [p[0], p[1] ?? p[0], p[2] ?? p[0], p[3] ?? p[1] ?? p[0]];
  const edge = parseFloat(tip.edgeWidth);
  return tip.bg === want.bg && tip.edge === want.edge && edge >= SP.edge(1, px) - 0.02 && tip.ink === want.ink && tip.shadow === want.shadow
    && parseFloat(tip.radius) > 0 && parseFloat(tip.radius) < tip.box.height / 2 && Math.abs(pt - pb) <= tol(NEAR) && Math.abs(pl - pr) <= tol(NEAR) && pt > 0 && pl > 0
    && tip.size <= want.chat + tol(NEAR) && tip.size >= want.chat * 0.75 && tip.line >= tip.size * 1.2 && tip.line <= tip.size * 1.8 && !tip.cut && tip.events === 'none';
}

/* Whether `outline` ("<width> <style>" as read) is a dashed line at least one screen pixel wide (`px` page pixels). */
function dashedRing(outline, px = 1) {
  const [width, style] = String(outline || '').split(' ');
  return style === 'dashed' && parseFloat(width) >= SP.edge(1, px) - 0.02;
}

/* Whether an outline offset `offset` draws a line as wide as `outline` ("<width> <style>") wholly inside the edge. */
function insideEdge(offset, outline) {
  const n = parseFloat(offset), w = parseFloat(String(outline || ''));
  return Number.isFinite(n) && Number.isFinite(w) && n < 0 && -n >= w - 0.02;
}

/* Whether `outline` ("<width> <style>" as read) is a dashed line of 1px, one screen pixel where that is more. */
function dashed1px(outline, px = 1) {
  const [width, style] = String(outline || '').split(' ');
  return style === 'dashed' && SP.isEdge(width, 1, px);
}

/* Whether an outline offset `offset` (a length as read) draws the line 1px inside the edge, one screen pixel where that
   is more. */
function inside1px(offset, px = 1) {
  const n = parseFloat(offset);
  return Number.isFinite(n) && n < 0 && SP.isEdge(-n, 1, px);
}

/* Whether the slider's tip `x` (as readTip reads it) belongs under the slider rather than over it, in a window where a
   screen pixel is `px` page pixels. The page puts it under where it then ends 8px or more over the message box, else
   over (chat/media/claude-page-tip.js spot). Unzoomed, the menu leaves that room, so the tip is under; zoomed out, the
   tip's edges are a screen pixel thick each and can take the last of it, and there the room under decides. */
function sliderTipUnder(x, px = 1) {
  if (px <= 1) return true;
  const b = x && x.el && x.el.box, p = x && x.tip && x.tip.box, box = x && x.composer;
  if (!b || !p || !box || b.bottom >= box.top) return true;
  return b.bottom + GAP + p.height <= box.top - EDGE + 1e-6;
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;');
  await theme('Default Dark Modern');
  const c = await common.open(t, 'page-tip', { CLAUDE_STAND_IN_PROFILE: 'claude-look-sizes' });
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  PX = await SP.screenPx(page);
  const r1 = (n) => Math.round(n * 10) / 10;
  const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, common.EDITOR);
  const pageWidth = () => (c.f ? c.f.evaluate(() => innerWidth).catch(() => 0) : 0);
  /* Sets the chat's group to the share of the editor area that leaves its page `px` wide and reads once the layout
     under the page settles (lib/editor-room.js); if VS Code rebuilt the page meanwhile, the page is found again. */
  const live = async () => (c.f && !c.f.isDetached() ? c.f : c.again(5000));
  const sizeTo = async (px) => (await widthTo({ page, call, until }, live, px, { most: 0.8, least: 0.1, tries: 6 })).width || await pageWidth();
  /* Moves the pointer onto `sel` in page `f` (the last match, at `pos` within it), waiting for the page's tip: the
     reading once it shows and half a second has gone since the pointer's last move, or the last reading after 5
     seconds. */
  const tipOf = async (f, sel, pos, wantShown = true) => {
    await pointerAway(page, f, until);
    await f.evaluate(recordTip);
    /* Waits until more than 300ms after the last tip went away, so that the next tip takes its half-second delay; right
       after another tip it takes 60ms. */
    await until(() => f.evaluate(() => { const r = window.__pageTip; return r && (!r.gone || performance.now() - r.gone > 320) ? true : null; }), 3000, 50);
    await f.locator(sel).last().hover(pos ? { position: pos } : {});
    const read = () => f.evaluate(readTip, sel);
    if (wantShown) return (await until(async () => { const x = await read(); return x && x.el && x.tip && x.tip.shown && x.waited !== null ? x : null; }, 5000, 50)) || read();
    /* When the tip should not show, the test reads once the page has waited longer than its delay since the pointer's
       last move. */
    await until(() => f.evaluate((ms) => { const r = window.__pageTip; return r && r.move && performance.now() - r.move > ms ? true : null; }, WAIT_MS + 200), 5000, 50);
    return read();
  };
  /* The tip laid out cleanly in the panel's colours, as the page resolves them. */
  const looks = (x, what) => check(!!x && drawnCleanly(x.tip, x.want, PX),
  `${what}: laid out cleanly in the panel's colours, ${x && x.tip && `${x.tip.bg} on a ${x.tip.edgeWidth} ${x.tip.edge} edge, ${x.tip.ink} words ${r1(x.tip.size)}px on lines ${r1(x.tip.line)}px, shadow ${x.tip.shadow}`}`,
  x && { tip: x.tip, want: x.want });
  const taken = (x, words, what) => check(!!x && !!x.el && x.el.title === '' && x.el.tip === words && !!x.tip && x.tip.words === words && x.waited >= WAIT_MS,
    `${what}: the title empty and "${words}" in data-tip while the pointer is on it, the tip "${words}" ${x && x.waited !== null ? `${Math.round(x.waited)}ms` : '?'} after the pointer's last move`,
    x && { el: x.el, words: x.tip && x.tip.words, waited: x.waited });
  /* A gap `d` between a tip and what it is about: clear of it, by no more than the chat's size. */
  const clear = (d, x) => typeof d === 'number' && d >= -tol(NEAR) && d <= x.want.chat;
  /* Whether tip box `p` is inside the page, and either centred on box `b` within a pixel or held in by the page's edge
     (within the chat's size of it) or by `held`, a box whose side it is on within a pixel. */
  const placed = (x, p, b, held) => p.left >= -tol(NEAR) && p.right <= x.view.width + tol(NEAR)
    && (Math.abs((p.left + p.right) / 2 - (b.left + b.right) / 2) <= tol(1) || p.left <= x.want.chat || x.view.width - p.right <= x.want.chat
      || (!!held && (Math.abs(p.left - held.left) <= tol(1) || Math.abs(p.right - held.right) <= tol(1))));
  /* Just over the message box and what stands on it, clear of it, centred on the button or held in by the box's sides or
     the page's edge. */
  const overBox = (x, what) => {
    const b = x && x.el && x.el.box, p = x && x.tip && x.tip.box, box = x && x.composer;
    check(!!p && !!b && clear(x.stack - p.bottom, x) && placed(x, p, b, box),
      `${what}: just over the message box, ${p && r1(x.stack - p.bottom)}px from the top of it and what stands on it, at (${p && r1(p.left)}, ${p && r1(p.top)}) ${p && r1(p.width)}x${p && r1(p.height)}`, { tip: p, button: b, box, stack: x && x.stack });
  };
  /* Just under `around` (or over it), clear of it, centred on the element or held in by the page (from: 'button', from
     where the part starts; from: 'slider', beside the slider from side to side), or, with `side`, just left of it and
     level with its middle within a pixel; with `side: 'only'`, just left of it alone. */
  const besides = (x, what, { under, from, side = false } = {}) => {
    const b = x && x.el && x.el.box, p = x && x.tip && x.tip.box, a = (x && x.button && from === 'button') ? x.button.box : b;
    const isUnder = !!p && clear(p.top - a.bottom, x);
    const isOver = !!p && clear(a.top - p.bottom, x);
    const isSide = side && !!p && clear(b.left - p.right, x) && Math.abs((p.top + p.bottom) / 2 - (b.top + b.bottom) / 2) <= tol(1);
    const across = !!p && (from === 'button' ? (Math.abs(p.left - b.left) <= tol(1) || p.left <= x.want.chat || x.view.width - p.right <= x.want.chat) && p.left >= -tol(NEAR) && p.right <= x.view.width + tol(NEAR)
      : from === 'slider' ? p.left < b.right && p.right > b.left && p.left >= -tol(NEAR) && p.right <= x.view.width + tol(NEAR) : placed(x, p, b, null));
    check(!!p && (isSide || (side !== 'only' && (under === true ? isUnder : under === false ? isOver : isUnder || isOver) && across)),
      `${what}: ${isUnder ? 'just under' : isOver ? 'just over' : isSide ? 'just left of' : 'neither under nor over'} it, clear of it, at (${p && r1(p.left)}, ${p && r1(p.top)}) ${p && r1(p.width)}x${p && r1(p.height)}`, { tip: p, el: b, around: a, composer: x && x.composer });
  };
  try {
    const w = await sizeTo(WIDTH);
    check(Math.abs(w - WIDTH) <= 1, `the chat's group narrowed to a page ${w}px wide (${WIDTH}px wanted)`, { w, area });

    // PT1. The buttons under the message box, in each theme.
    for (const [tag, name] of THEMES) {
      await theme(name);
      await c.again(5000);
      const first = await c.f.evaluate(() => { const b = [...document.querySelectorAll('#tools button[title]')].find((e) => e.getClientRects().length > 0 && e.id !== 'send'); if (b) b.setAttribute('data-test-first', ''); return b ? b.id || b.className : null; });
      if (first) {
        const x = await tipOf(c.f, '#tools [data-test-first]');
        taken(x, x && x.el && x.el.tip, `${tag}: the first button under the box (${first})`);
        overBox(x, `${tag}: the first button's tip`);
        looks(x, `${tag}: the first button's tip`);
      }
      const s = await tipOf(c.f, '#send');
      taken(s, 'Send message', `${tag}: Send`);
      overBox(s, `${tag}: Send's tip`);
      looks(s, `${tag}: Send's tip`);
      check(!!s && !!s.el && s.el.label === 'Send message' && s.el.described === null, `${tag}: Send keeps its name and gets no description from text identical to its name`, s && s.el);
      if (tag === 'dark') await shot('claude-page-tip-01-send-dark', { features: ['claude-page-tip'], part: common.EDITOR,
        expect: `An empty Claude Code conversation in Dark Modern, its page ${WIDTH} pixels wide on the left. The pointer is on the send arrow at the right end of the row under the message box, and over the message box, just above its top edge and ending at the box's right side, a small box with rounded corners and a thin grey edge reads "Send message" in light text on a raised dark surface. Not: the browser's yellow or system tooltip, a tip under the button, or two tips at once.` });
      if (tag === 'light') await shot('claude-page-tip-02-send-light', { features: ['claude-page-tip'], part: common.EDITOR,
        expect: 'The same page in Light Modern: over the message box near its right end the small rounded box "Send message", dark text on a white surface with a thin grey edge and a soft shadow. Not: a dark tip, or the system tooltip.' });
      if (tag === 'hc') await shot('claude-page-tip-03-send-hc', { features: ['claude-page-tip'], part: common.EDITOR,
        expect: 'The same page in Default High Contrast: over the message box the small box "Send message", white text on black inside a thin light-blue edge, with no shadow. Not: a grey tip, or the system tooltip.' });
    }
    await theme('Default Dark Modern');
    await c.again(5000);

    // PT1b. Tab from the message box onto a button under it that has no text of its own: its tip shows for the
    // keyboard.
    await pointerAway(page, c.f, until);
    await c.f.focus('#input');
    const focusOf = () => c.f.evaluate(() => { const a = document.activeElement; const t = document.querySelector('body > .cc-page-tip');
      return { tag: a ? a.tagName : '', id: a ? a.id || a.className : '', inTools: !!a && !!a.closest('#tools'), words: a ? a.getAttribute('title') || '' : '', wordless: !!a && !a.textContent.trim(),
        shown: !!t && !t.hidden, said: t ? t.textContent : '' }; });
    let reached = null;
    for (let i = 0; i < 8 && !reached; i++) {
      await page.keyboard.press('Tab');
      const x = await focusOf();
      if (x.inTools && x.tag === 'BUTTON' && x.wordless && x.words) reached = x;
    }
    if (check(!!reached, 'Tab from the message box reaches a button under it with no words of its own', reached || await focusOf())) {
      const keyed = await until(async () => { const x = await focusOf(); return x.shown ? x : null; }, 5000, 50) || await focusOf();
      check(keyed.shown && keyed.said === reached.words.split(' \u00b7 ').filter((w) => !/\b(click|drag)\b/i.test(w)).join(' \u00b7 '),
        `the keys on ${reached.id} show its tip "${keyed.said}" half a second later, as the panel's`, keyed);
      await page.keyboard.press('Shift+Tab');
      const gone = await focusOf();
      check(!gone.shown || gone.said !== keyed.said, 'the next key puts it away', gone);
    }
    await c.f.evaluate(() => document.activeElement && document.activeElement.blur());

    // PT2. The turn: a block of code, a Monitor and a card asking to run a command, with a place to change.
    await c.send(MESSAGE);
    const asked = await until(() => c.f.evaluate((s) => !!document.querySelector(s) || null, ARROW), 30000, 300);
    if (!check(!!asked, `the turn answers with code, runs a Monitor and asks to run ${TIP.command}, its second answer with a place to change`, await c.state().catch(() => null))) return;

    const copy = await tipOf(c.f, COPY);
    taken(copy, 'Copy code', 'Copy code');
    /* The block ends the reply, so under its copy button are the reply's own Copy and Bookmark at the end of its time
       line, and over it the message the turn answers: where both places cover something else to click, the tip goes
       left of the button, as the panel's tip does in a narrow row; where one is free, it takes that one. */
    const copyRoom = await c.f.evaluate(placeCovers, COPY);
    check(!!copyRoom, 'the places the page offers Copy code\'s tip under and over its button are read with the page\'s own rule', copyRoom);
    const boxedIn = !!copyRoom && copyRoom.under.length > 0 && copyRoom.over.length > 0;
    besides(copy, `Copy code's tip (${boxedIn ? 'something else to click under and over it' : 'room under or over it'})`, { side: boxedIn ? 'only' : false });
    const copyCovers = await c.f.evaluate(tipCovers, COPY);
    check(Array.isArray(copyCovers) && copyCovers.length === 0, 'Copy code\'s tip covers nothing else to click', { covers: copyCovers, places: copyRoom });
    looks(copy, "Copy code's tip");
    check(!!copy && !!copy.el && copy.el.label === 'Copy code to clipboard' && copy.el.described === 'Copy code', 'Copy code keeps its name and is described by its tip, as the panel\'s', copy && copy.el);
    await shot('claude-page-tip-04-copy-dark', { features: ['claude-page-tip'], part: common.EDITOR,
      expect: 'The Claude Code conversation in Dark Modern: a reply with a block of code print("tips"), the pointer on its copy button at the block\'s top right, and right next to the button the small rounded tip "Copy code" in light text on a raised dark surface: just left of the button, level with its middle, where the reply\'s own copy and bookmark buttons are under the block and the message over it, else just under or over the button. The tip covers none of those buttons. Not: the system tooltip.' });

    const mon = await tipOf(c.f, MONITOR, null, false);
    check(!!mon && !!mon.el && mon.el.title === '' && mon.el.tip === 'Monitor' && mon.el.described === null && (!mon.tip || !mon.tip.shown),
      'a Monitor\'s name: its title "Monitor" taken, and no tip drawn, its own text showing it in full', mon && { el: mon.el, tip: mon.tip && mon.tip.shown });

    const fold = await tipOf(c.f, FOLD);
    taken(fold, 'Collapse', 'the card\'s fold button');
    besides(fold, 'the fold button\'s tip', { side: true });
    const covers = await c.f.evaluate(tipCovers, FOLD);
    check(Array.isArray(covers) && covers.length === 0, 'the fold button\'s tip covers nothing else to click, as the panel picks the place of a tip', covers);
    await shot('claude-page-tip-05-fold-dark', { features: ['claude-page-tip'], part: common.EDITOR,
      expect: 'The request card "Allow this bash command?" over the message box, the pointer on the small arrow button in its top right corner, and just beside that button the small rounded tip "Collapse" in light text on a raised dark surface. Not: the system tooltip.' });

    const place = await tipOf(c.f, PLACE);
    check(!!place && !!place.tip && place.tip.shown && place.tip.words === place.el.tip && !!place.el.tip && place.el.title === '',
      `where the answer keeps it: the tip "${place && place.tip && place.tip.words}"`, place && { el: place.el, tip: place.tip && place.tip.words });
    besides(place, 'the place\'s tip', { under: true, from: 'button' });
    const parts = await c.f.evaluate(readParts);
    check(!!parts.answer && parts.answer.bg === 'rgba(0, 0, 0, 0)' && !!parts.arrow && parts.arrow.bg === parts.arrow.lit,
      `with the pointer on the place, the answer on no fill (${parts.answer && parts.answer.bg}) and its arrow lit (${parts.arrow && parts.arrow.bg})`, parts);
    await shot('claude-page-tip-06-place-dark', { features: ['claude-page-tip'], part: common.EDITOR,
      expect: 'The request card in Dark Modern with the pointer on the underlined place words of its second answer ("this project (just you)" or the like): the answer row has no grey fill, only the arrow cell at its right end is lit, and under the answer, starting where the place words start, a rounded tip says where it is saved ("Saves to .claude/settings.local.json (gitignored)"). Not: the whole row lit, or the system tooltip.' });

    await theme('Default High Contrast');
    await c.again(5000);
    await pointerAway(page, c.f, until);
    await c.f.locator(FOLD).last().hover();
    const hc = await until(async () => { const x = await c.f.evaluate(readParts); return x.fold && x.fold.over ? x : null; }, 5000, 50) || await c.f.evaluate(readParts);
    /* No visible fill: no fill at all, or the same colour as what is behind it, either the nearest ancestor's fill or
       the card's raised black (claude-card-states.css). */
    check(!!hc.fold && dashedRing(hc.fold.outline, PX) && hc.fold.outlineColor === hc.accent && insideEdge(hc.fold.offset, hc.fold.outline) && (hc.fold.bg === 'rgba(0, 0, 0, 0)' || hc.fold.bg === hc.fold.under || hc.fold.bg === hc.fold.raised),
      `Default High Contrast: under the pointer the fold button has a dashed ring in the accent colour inside its edge, and no fill (${hc.fold && `${hc.fold.outline} ${hc.fold.outlineColor} at ${hc.fold.offset}`})`, hc);
    const hcTip = await tipOf(c.f, FOLD);
    looks(hcTip, 'Default High Contrast: the fold button\'s tip');
    await shot('claude-page-tip-07-fold-hc', { features: ['claude-page-tip'], part: common.EDITOR,
      expect: 'The request card in Default High Contrast, the pointer on its fold button in the top right corner: the button ringed by a thin dashed orange line just inside its edge, no fill, and next to it the tip "Collapse" in white on black inside a thin light-blue edge. Not: a grey filled square, or the system tooltip.' });
    await theme('Default Dark Modern');
    await c.again(5000);

    // PT3. The effort slider in the model menu.
    await pointerAway(page, c.f, until);
    await c.f.click('#model');
    const menu = await until(() => c.f.evaluate((s) => !!document.querySelector(s) || null, SLIDER), 10000, 100);
    if (check(!!menu, 'the model menu opens with the effort slider', await c.f.evaluate(() => !!document.querySelector('#modelMenu:not([hidden])')))) {
      const sl = await tipOf(c.f, SLIDER);
      taken(sl, 'Click or drag to set effort level', 'the effort slider');
      besides(sl, 'the slider\'s tip', { under: sliderTipUnder(sl, PX), from: 'slider' });
      check(!!sl && !!sl.el && sl.el.label === 'Effort' && sl.el.described === 'Click or drag to set effort level', 'the slider stays named Effort and is described by its tip, as the panel\'s', sl && sl.el);
      await shot('claude-page-tip-08-effort-dark', { features: ['claude-page-tip'], part: common.EDITOR,
        expect: 'The model menu open over the message box in Dark Modern, the pointer on the dotted effort slider, and just under the slider a rounded tip "Click or drag to set effort level", kept inside the page at its right, over the row under the slider. Not: the system tooltip.' });
      /* In Default High Contrast the Effort row under the pointer is framed by a dashed line of the accent. */
      await theme('Default High Contrast');
      await c.again(5000);
      const ring = () => c.f.evaluate(() => {
        const box = document.querySelector('#modelMenu > .model-effort-box');
        const a = box ? getComputedStyle(box, '::after') : null;
        const p = document.createElement('div'); p.style.color = 'var(--at-accent)'; document.body.append(p); const accent = getComputedStyle(p).color; p.remove();
        return { open: !!document.querySelector('#modelMenu:not([hidden])'), over: !!box && box.matches(':hover'), leads: !!document.querySelector('#modelMenu[data-pointer-leads]'),
          outline: a ? `${a.outlineWidth} ${a.outlineStyle}` : '', color: a ? a.outlineColor : '', accent };
      });
      await c.f.locator('#modelMenu > .model-effort-box').hover({ position: { x: 12, y: 8 } }).catch(() => {});
      const row = await until(async () => { const x = await ring(); return x.over && x.leads && dashedRing(x.outline, PX) ? x : null; }, 5000, 50) || await ring();
      check(row.open && row.over && dashedRing(row.outline, PX) && row.color === row.accent,
        `Default High Contrast: the Effort row under the pointer framed by a dashed line of the accent (${row.outline} ${row.color})`, row);
      await shot('claude-page-tip-10-effort-row-hc', { features: ['claude-page-tip'], part: common.EDITOR,
        expect: 'The model menu open in Default High Contrast, the pointer on the left of the Effort row: the whole Effort row framed by a thin dashed orange line. Not: a filled row, or a solid ring.' });
      await theme('Default Dark Modern');
      await c.again(5000);
      await pointerAway(page, c.f, until);
      await c.f.click('#model').catch(() => {});
    }

    // PT4. Send on an OpenCode page.
    await pointerAway(page, c.f, until);
    /* The new OpenCode conversation's own page, found by its tab: an earlier step may have left another one open. */
    const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
      .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
    const ocTabs = ((await chatTabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");');
    const ocId = await until(async () => { const x = ((await chatTabs()) || []).find((y) => y.active && !ocTabs.includes(y.id)); return x ? x.id : null; }, 30000, 300);
    const oc = ocId ? await until(async () => {
      for (const fr of page.frames()) { try { if (await fr.evaluate((id) => document.body.dataset.agent === 'OpenCode' && document.body.dataset.conversation === id && !!document.getElementById('send'), ocId)) return fr; } catch (_) { /* not ready */ } }
      return null;
    }, 30000, 300) : null;
    if (check(!!oc, 'New OpenCode Conversation opens an OpenCode page', ocTabs)) {
      const os = await tipOf(oc, '#send');
      taken(os, 'Send message', 'OpenCode: Send');
      overBox(os, 'OpenCode: Send\'s tip');
      looks(os, 'OpenCode: Send\'s tip');
      await shot('claude-page-tip-09-opencode-send', { features: ['claude-page-tip'], part: common.EDITOR,
        expect: 'An empty OpenCode conversation in Dark Modern, the pointer on the send arrow under its message box, and over the box just above its top the small rounded tip "Send message" in light text on a raised dark surface. Not: the system tooltip.' });
      await pointerAway(page, oc, until);
      await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.activeTabGroup.activeTab); return true;').catch(() => {});
    }
  } finally {
    await single().catch(() => {});
    if (c.f) await pointerAway(page, c.f, until).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readTip, readParts, tipCovers, drawnAsPanel, drawnCleanly, dashed1px, dashedRing, inside1px, insideEdge, sliderTipUnder };
